import {createServer} from 'node:https'
import {readFileSync} from 'node:fs'
import {Readable} from 'node:stream'
import {assets} from './server.mjs'
import {binding,config} from '../mcp/salesforce.mjs'
import {createTwiggyHandler} from '../mcp/streamable.mjs'
import {genie,planner} from '../mcp/genie.mjs'
import {getCityWeather} from '../mcp/weather.mjs'
import {pathToFileURL} from 'node:url'
export function application(origin,salesforce,plan){
const handler=createTwiggyHandler(origin,salesforce)
const chat=genie(handler,origin,plan)
return async(req,res)=>{
  res.setHeader('cache-control','no-store')
  res.setHeader('x-content-type-options','nosniff')
  try{
    if(req.url.includes('\\') || /(?:^|\/)\.{1,2}(?:\/|$)|%|\?|#/.test(req.url)){res.writeHead(400);return res.end()}
    const expectedHost=new URL(origin).host
    const bearerPublicCors=req.url==='/mcp' || req.url==='/api/eval/token'
    if(req.headers.host!==expectedHost || !req.url.startsWith('/') || req.url.startsWith('//')){
      res.writeHead(403);return res.end()
    }
    if(bearerPublicCors){
      res.setHeader('access-control-allow-origin','*')
      res.setHeader('access-control-allow-methods','POST, OPTIONS')
      res.setHeader('access-control-allow-headers','Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id')
      res.setHeader('access-control-expose-headers','Mcp-Session-Id')
      if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
    } else if((req.headers.origin && req.headers.origin!==origin) ||
      (req.method!=='GET' && req.headers['sec-fetch-site']==='cross-site')){
      res.writeHead(403);return res.end()
    }
    if(req.method==='GET' && !req.url.startsWith('/api/') && req.url!=='/mcp') return await assets(req,res,true)
    if(req.method!=='POST'){res.writeHead(405,{Allow:'POST'});return res.end()}
    const headers=new Headers()
    for(const key of ['authorization','origin','content-type','accept','mcp-protocol-version'])
      if(req.headers[key]) headers.set(key,req.headers[key])
    // External MCP Inspector / Bearer eval clients send non-matching Origin headers.
    // Cookies are never accepted on /mcp or /api/eval/token, so CSRF is impossible there.
    if(bearerPublicCors && headers.get('origin') && headers.get('origin')!==origin){
      headers.delete('origin')
    }
    const browser=req.headers['x-twiggy-browser']==='1' && req.url.startsWith('/api/') && req.url!=='/api/eval/token'
    if(browser){
      if(req.headers.origin!==origin || headers.has('authorization')){res.writeHead(403);return res.end()}
      const token=/(?:^|; *)__Host-twiggy=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie??'')?.[1]
      if(token) headers.set('authorization','Bearer '+token)
    }
    const cookie=(value,age)=>res.setHeader('set-cookie','__Host-twiggy='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age)
    const chatCookie=(value,age)=>res.appendHeader('set-cookie','__Host-twiggy-chat='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age)
    const readChatCookie=()=>/(?:^|; *)__Host-twiggy-chat=([A-Za-z0-9._-]+)(?:;|$)/.exec(req.headers.cookie??'')?.[1]
    const request=new Request(origin+req.url,{method:'POST',headers,body:Readable.toWeb(req),duplex:'half'})
    if(req.url==='/api/demo'){
      if(!browser){res.writeHead(403);return res.end()}
      // Fresh isolated Bengaluru veg account per click — NEVER a shared account.
      const demoRes=await handler(new Request(origin+'/api/eval/token',{
        method:'POST',
        headers:{'content-type':'application/json'},
        body:JSON.stringify({city:'Bengaluru',diet:'veg',allergens:[],budget:500})
      }))
      if(!demoRes.ok){
        res.writeHead(demoRes.status,{'content-type':'application/json'})
        return res.end(await demoRes.text())
      }
      const {token,expiresAt}=await demoRes.json()
      cookie(token,Math.max(0,Math.floor((Date.parse(expiresAt)-Date.now())/1000)))
      chatCookie('',0)
      res.setHeader('content-type','application/json')
      return res.end(JSON.stringify({expiresAt,demo:true}))
    }
    if(req.url==='/api/weather'){
      if(!/^application\/json(?:;|$)/i.test(headers.get('content-type')??'')) throw Error()
      let size=0
      const chunks=[]
      for await(const part of request.body){
        if((size+=part.length)>1024) throw Error()
        chunks.push(part)
      }
      const {city}=JSON.parse(Buffer.concat(chunks).toString())
      const weather=typeof city==='string'?await getCityWeather(city):null
      res.setHeader('content-type','application/json')
      return res.end(JSON.stringify(weather?{available:true,...weather}:{available:false}))
    }
    if(req.url==='/api/genie'){
      const auth=headers.get('authorization')
      if(!/^Bearer [a-f0-9]{64}$/.test(auth??'')){res.writeHead(401);return res.end()}
      if(!/^application\/json(?:;|$)/i.test(headers.get('content-type')??'')) throw Error()
      let size=0
      const chunks=[]
      for await(const part of request.body){
        if((size+=part.length)>24576) throw Error()
        chunks.push(part)
      }
      const {text,thread}=JSON.parse(Buffer.concat(chunks).toString())
      if(typeof text!=='string'||!text.trim()||text.length>1000) throw Error()
      const incomingThread=typeof thread==='string'&&thread.length<=12288?thread:(browser?readChatCookie():undefined)
      res.setHeader('content-type','application/x-ndjson')
      const emit=data=>res.write(JSON.stringify(data)+'\n')
      try{
        const reply=await chat(auth,text,emit,incomingThread)
        if(browser && typeof reply.thread==='string'){
          if(!res.headersSent) chatCookie(reply.thread,reply.thread?3600:0)
        }
        emit({reply})
      }
      catch(e){if(e.message==='MCP_HTTP_401')emit({error:'SESSION_EXPIRED'})
        else emit({error:'Unable to confirm the result. Check your cart or orders before retrying.'})}
      return res.end()
    }
    const response=await handler(request)
    if(browser && (response.status===401 || (req.url==='/api/logout' && response.ok))){cookie('',0);chatCookie('',0)}
    // Clear stale chat memory cookie whenever the browser mutates cart or profile outside /api/genie
    if(browser && response.ok && (req.url==='/api/tools/add_to_cart' || req.url==='/api/profile/update')) chatCookie('',0)
    if(response.ok && (req.url==='/api/eval/token' || (browser && ['/api/login','/api/signup'].includes(req.url)))){
      const {token,expiresAt}=await response.json()
      if(browser)cookie(token,Math.max(0,Math.floor((Date.parse(expiresAt)-Date.now())/1000)))
      res.setHeader('content-type','application/json')
      return res.end(JSON.stringify(browser?{expiresAt}:{token}))
    }
    res.writeHead(response.status,Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  }catch{
    if(!res.headersSent) res.writeHead(400)
    res.end()
  }
}}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const origin='https://127.0.0.1:4443'
  const env=config(),plan=planner(env)
  const tls={key:readFileSync('.local-twiggy.key'),cert:readFileSync('.local-twiggy.pem')}
  createServer(tls,application(origin,binding(env).salesforce,plan))
    .listen(4443,'127.0.0.1',()=>console.log(origin,plan?'Model enabled':'Catalogue chat'))
}