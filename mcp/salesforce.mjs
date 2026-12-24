import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'

export const instance='https://orgfarm-d41468ac96-dev-ed.develop.my.salesforce.com'
export const rest=instance+'/services/apexrest/twiggy/v1/'
export function config(){
  if(process.env.TWIGGY_PUBLIC_ORIGIN)return process.env
  return {...parseEnv(readFileSync(new URL('../.env',import.meta.url),'utf8')),...process.env}
}

export function binding(env=config(),send=fetch){
  const {SF_CLIENT_ID,SF_CLIENT_SECRET}=env
  const SF_INSTANCE_URL=env.SF_INSTANCE_URL||instance
  const SALESFORCE_REST_BASE_URL=env.SALESFORCE_REST_BASE_URL||rest
  if(SF_INSTANCE_URL!==instance || SALESFORCE_REST_BASE_URL!==rest || !SF_CLIENT_ID || !SF_CLIENT_SECRET)
    throw Error('Invalid Salesforce configuration')
  let session, pending
  async function authorize(){
    if(session && session.until>Date.now()) return
    pending??=(async()=>{
      const response=await send(instance+'/services/oauth2/token',{
        method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),
        body:new URLSearchParams({grant_type:'client_credentials',client_id:SF_CLIENT_ID,client_secret:SF_CLIENT_SECRET})
      })
      const data=await response.json()
      if(!response.ok || data.instance_url!==instance || typeof data.access_token!=='string' || !data.access_token)
        throw Error('OAuth failed '+response.status+' '+(['invalid_client','invalid_grant','invalid_client_id','unsupported_grant_type'].includes(data.error)?data.error:''))
      session={token:data.access_token,until:Date.now()+15*60*1000}
    })().finally(()=>{pending=undefined})
    await pending
  }
  async function salesforce(request){
    if(request.method!=='POST' || !request.url.startsWith(rest)) throw Error('Destination denied')
    await authorize()
    const current=session
    const headers=new Headers(request.headers)
    headers.set('authorization','Bearer '+current.token)
    const response=await send(new Request(request,{headers,redirect:'error',signal:AbortSignal.timeout(30000)}))
    if(response.status===401 && current===session) session=undefined
    return response
  }
  return {authorize,salesforce}
}
