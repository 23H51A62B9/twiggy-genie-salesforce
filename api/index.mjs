// Single Vercel Serverless HTTPS entry point serving the UI, REST API, Genie, and stateless /mcp.
import {application} from '../frontend/live.mjs'
import {binding} from '../mcp/salesforce.mjs'
import {planner} from '../mcp/genie.mjs'

const handlers=new Map()
const windows=new Map()

function resolveOrigin(req){
  const configured=process.env.TWIGGY_PUBLIC_ORIGIN?.trim()
  if(configured && /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(configured)){
    return configured.replace(/\/$/,'')
  }
  const host=req.headers.host
  if(host && /^[a-z0-9-]+\.vercel\.app$/i.test(host)){
    return 'https://'+host.toLowerCase()
  }
  return null
}

function getHandler(origin){
  let serve=handlers.get(origin)
  if(!serve){
    serve=application(origin,binding(process.env).salesforce,planner(process.env))
    handlers.set(origin,serve)
  }
  return serve
}

export default function gateway(req,res){
  const origin=resolveOrigin(req)
  if(!origin || (req.headers['x-forwarded-proto'] && req.headers['x-forwarded-proto']!=='https')){
    res.writeHead(403);return res.end()
  }
  // Normalize Vercel rewrite query string if present on static/API paths
  if(req.url?.startsWith('/api/index.mjs')){
    res.writeHead(404);return res.end()
  }
  // Coarse per-instance ceiling; Salesforce Apex remains authoritative for user isolation & data integrity.
  if(req.method==='POST'){
    const bucket=['/api/signup','/api/login','/api/eval/token'].includes(req.url)?'issue':'api'
    const minute=Math.floor(Date.now()/60000)
    const window=windows.get(bucket)
    if(window?.minute!==minute) windows.set(bucket,{minute,count:0})
    if(++windows.get(bucket).count>(bucket==='issue'?60:600)){
      res.writeHead(429,{'retry-after':'60'});return res.end()
    }
  }
  return getHandler(origin)(req,res)
}
