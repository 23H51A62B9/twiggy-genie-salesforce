// Candidate single Node entry behind a trusted TLS terminator. Do not expose directly.
import {application} from '../frontend/live.mjs'
import {binding} from '../mcp/salesforce.mjs'
import {planner} from '../mcp/genie.mjs'
let serve
const windows=new Map()
export default function gateway(req,res){
  const origin=process.env.TWIGGY_PUBLIC_ORIGIN
  if(!origin || !/^https:\/\/[a-z0-9.-]+$/.test(origin) || req.headers['x-forwarded-proto']!=='https'){
    res.writeHead(403);return res.end()
  }
  // Coarse per-process ceiling only. Require shared ingress quotas before launch.
  if(req.method==='POST'){
    const bucket=['/api/signup','/api/login','/api/eval/token'].includes(req.url)?'issue':'api'
    const minute=Math.floor(Date.now()/60000)
    const window=windows.get(bucket)
    if(window?.minute!==minute)windows.set(bucket,{minute,count:0})
    if(++windows.get(bucket).count>(bucket==='issue'?60:600)){
      res.writeHead(429,{'retry-after':'60'});return res.end()
    }
  }
  serve??=application(origin,binding(process.env).salesforce,planner(process.env))
  return serve(req,res)
}
