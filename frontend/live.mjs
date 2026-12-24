import {createServer} from 'node:https'
import {readFileSync} from 'node:fs'
import {Readable} from 'node:stream'
import {assets} from './server.mjs'
import {binding,config} from '../mcp/salesforce.mjs'
import {createTwiggyHandler} from '../mcp/streamable.mts'
import {genie,planner} from '../mcp/genie.mjs'
const origin='https://127.0.0.1:4443'
const env=config()
const handler=createTwiggyHandler(origin,binding(env).salesforce)
const plan=planner(env)
const chat=genie(handler,origin,plan)
const tls={key:readFileSync('.local-twiggy.key'),cert:readFileSync('.local-twiggy.pem')}
const server=createServer(tls,async(req,res)=>{
  res.setHeader('cache-control','no-store')
  res.setHeader('x-content-type-options','nosniff')
  try{
    if(req.headers.host!==new URL(origin).host || (req.headers.origin && req.headers.origin!==origin) ||
      req.headers['sec-fetch-site']==='cross-site' || !req.url.startsWith('/') || req.url.startsWith('//')){
      res.writeHead(403);return res.end()
    }
    if(req.method==='GET' && !req.url.startsWith('/api/') && req.url!=='/mcp') return await assets(req,res,true)
    if(req.method!=='POST'){res.writeHead(405,{Allow:'POST'});return res.end()}
    const headers=new Headers()
    for(const key of ['authorization','origin','content-type','accept','mcp-protocol-version'])
      if(req.headers[key]) headers.set(key,req.headers[key])
    const request=new Request(origin+req.url,{method:'POST',headers,body:Readable.toWeb(req),duplex:'half'})
    if(req.url==='/api/genie'){
      const auth=headers.get('authorization')
      if(!/^Bearer [a-f0-9]{64}$/.test(auth??'')){res.writeHead(401);return res.end()}
      if(!/^application\/json(?:;|$)/i.test(headers.get('content-type')??'')) throw Error()
      let size=0
      const chunks=[]
      for await(const part of request.body){
        if((size+=part.length)>8192) throw Error()
        chunks.push(part)
      }
      const {text}=JSON.parse(Buffer.concat(chunks).toString())
      if(typeof text!=='string'||!text.trim()||text.length>1000) throw Error()
      res.setHeader('content-type','application/x-ndjson')
      const emit=data=>res.write(JSON.stringify(data)+'\n')
      try{emit({reply:await chat(auth,text,emit)})}
      catch{emit({error:'Unable to confirm the result. Check your cart or orders before retrying.'})}
      return res.end()
    }
    const response=await handler(request)
    res.writeHead(response.status,Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  }catch{
    if(!res.headersSent) res.writeHead(400)
    res.end()
  }
})
server.listen(4443,'127.0.0.1',()=>console.log(origin,plan?'Model enabled':'Command chat only'))
