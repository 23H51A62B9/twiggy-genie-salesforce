// Restrict the local Inspector adapter to discovery. Never put a bearer in argv.
import {createServer} from 'node:https'
import {readFileSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {resolve} from 'node:path'
import {createTwiggyHandler} from './streamable.mts'
import {tools} from './registry.mjs'
const live=process.argv.includes('--live')
const origin='https://127.0.0.1:4443'
const profile={city:'Pune',diet:'veg',allergens:[]}
const send=live?fetch:createTwiggyHandler(origin,async()=>Response.json(profile))
const tls={key:readFileSync('.local-twiggy.key'),cert:readFileSync('.local-twiggy.pem')}
let token='a'.repeat(64)
if(live){
  const response=await fetch(origin+'/api/eval/token',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(profile)})
  if(!response.ok) throw Error('evaluation session unavailable')
  token=(await response.json()).token
}
const server=createServer(tls,async(req,res)=>{
  try{
    if(req.method==='GET'){res.writeHead(405,{Allow:'POST'});return res.end()}
    if(req.method!=='POST'||req.url!=='/mcp'||req.headers.origin) throw Error()
    let body=''
    for await(const chunk of req){body+=chunk;if(body.length>8192)throw Error()}
    if(!['initialize','notifications/initialized','tools/list'].includes(JSON.parse(body).method)) throw Error()
    const reply=await send(new Request(origin+'/mcp',{method:'POST',redirect:'error',body,headers:{
      'content-type':'application/json',accept:'application/json, text/event-stream',authorization:'Bearer '+token}}))
    res.writeHead(reply.status,Object.fromEntries(reply.headers))
    res.end(Buffer.from(await reply.arrayBuffer()))
  }catch{res.writeHead(403);res.end()}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
try{
  const uri='https://127.0.0.1:'+server.address().port+'/mcp'
  const {stdout}=await promisify(execFile)('cmd.exe',['/d','/c','npx.cmd','--offline','--yes','@modelcontextprotocol/inspector@latest','--cli',uri,'--transport','http','--method','tools/list'],{
    windowsHide:true,timeout:60000,env:{...process.env,NODE_EXTRA_CA_CERTS:resolve('.local-twiggy.pem')}})
  const count=tools.filter(t=>stdout.includes(t.name)).length
  if(count!==8){
    throw Error()
  }
  console.log('Inspector CLI discovery OK: eight expected tools;',live?'live':'synthetic Salesforce')
}catch(e){
  console.error('Inspector failed',e.code??'unexpected output')
  process.exitCode=1
}finally{server.close()}

