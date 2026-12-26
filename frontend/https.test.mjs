import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {application} from './live.mjs'
import {randomBytes} from 'node:crypto'

// Loopback test harness for host and cookie handling, using only a synthetic transport.
test('browser credentials stay HttpOnly and isolated from evaluation and MCP',async t=>{
  let issued
  const origin='https://127.0.0.1:4443'
  const server=createServer(application(origin,async req=>{
    if(req.url.endsWith('/login')||req.url.endsWith('/eval/token')){
      issued=randomBytes(32).toString('hex')
      return Response.json({token:issued,expiresAt:new Date(Date.now()+3600000).toISOString()})
    }
    if(!issued||req.headers.get('x-twiggy-user-token')!==issued)return Response.json({error:'UNAUTHORIZED'},{status:401})
    if(req.url.endsWith('/logout')){issued=null;return Response.json({signedOut:true})}
    return Response.json({city:'Pune',allergens:[],diet:'veg'})
  }))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const {request}=await import('node:http')
  function call(path,body,headers={}){
    return new Promise((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port:server.address().port,path,method:body?'POST':'GET',
        headers:{host:'127.0.0.1:4443',origin,'content-type':'application/json','x-twiggy-browser':'1',...headers}},res=>{
        let data=''
        res.on('data',chunk=>data+=chunk)
        res.on('end',()=>resolve({code:res.statusCode,data,cookie:res.headers['set-cookie']?.[0]}))
      })
      req.on('error',reject)
      req.end(body?JSON.stringify(body):undefined)
    })
  }
  assert.equal((await call('/',null,{'sec-fetch-site':'cross-site'})).code,200)
  assert.equal((await call('/',null,{host:'evil.invalid'})).code,403)
  const login=await call('/api/login',{email:' USER@example.invalid ',password:randomBytes(16).toString('hex')})
  assert.equal(login.code,200)
  assert.ok(!login.data.includes(issued))
  assert.ok(login.cookie.includes('HttpOnly; Secure; SameSite=Strict'))
  const cookie=login.cookie.split(';')[0]
  assert.equal((await call('/api/profile',{},{cookie})).code,200)
  assert.equal((await call('/api/profile',{},{cookie,origin:'https://other.invalid'})).code,403)
  assert.equal((await call('/mcp',{},{cookie})).code,401)
  assert.ok((await call('/api/logout',{},{cookie})).cookie.endsWith('Max-Age=0'))
  assert.equal((await call('/api/profile',{},{cookie})).code,401)
  const evaluation=await call('/api/eval/token',{diet:'veg',city:'Pune',allergens:['groundnuts']})
  assert.deepEqual(Object.keys(JSON.parse(evaluation.data)),['token'])
  assert.equal(evaluation.cookie,undefined)
  const demo=await call('/api/demo',{})
  assert.equal(demo.code,200)
  assert.equal(JSON.parse(demo.data).demo,true)
  assert.ok(!demo.data.includes(issued))
  assert.ok(demo.cookie.includes('HttpOnly; Secure; SameSite=Strict'))
})
