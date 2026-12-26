import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {setTimeout as sleep} from 'node:timers/promises'

export const instance='https://orgfarm-d41468ac96-dev-ed.develop.my.salesforce.com'
export const rest=instance+'/services/apexrest/twiggy/v1/'

const IDEMPOTENT_ACTIONS=new Set([
  'profile','history','login',
  'tools/search_restaurants','tools/get_menu','tools/view_cart','tools/track_order'
])
const TRANSIENT_STATUS=new Set([502,503,504])

export function config(){
  if(process.env.TWIGGY_PUBLIC_ORIGIN || process.env.VERCEL) return process.env
  try {
    return {...parseEnv(readFileSync(new URL('../.env',import.meta.url),'utf8')),...process.env}
  } catch {
    return process.env
  }
}

async function isOAuthExpired(response){
  try {
    const text=await response.clone().text()
    // Apex returns {"error":"UNAUTHORIZED"} for an expired END-USER token.
    // Salesforce OAuth itself returns [{"errorCode":"INVALID_SESSION_ID",...}] or similar.
    return /INVALID_SESSION_ID|Session expired or invalid/i.test(text)
  } catch {
    return false
  }
}

function actionFromUrl(url){
  return url.startsWith(rest)?url.slice(rest.length):''
}

export function binding(env=config(),send=fetch){
  const {SF_CLIENT_ID,SF_CLIENT_SECRET}=env
  const SF_INSTANCE_URL=env.SF_INSTANCE_URL||instance
  const SALESFORCE_REST_BASE_URL=env.SALESFORCE_REST_BASE_URL||rest
  if(SF_INSTANCE_URL!==instance || SALESFORCE_REST_BASE_URL!==rest || !SF_CLIENT_ID || !SF_CLIENT_SECRET)
    throw Error('Invalid Salesforce configuration')
  let session, pending
  async function authorize(force=false){
    if(!force && session && session.until>Date.now()) return
    if(force) session=undefined
    pending??=(async()=>{
      let lastError
      for(let attempt=0;attempt<2;attempt++){
        try {
          const response=await send(instance+'/services/oauth2/token',{
            method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),
            body:new URLSearchParams({grant_type:'client_credentials',client_id:SF_CLIENT_ID,client_secret:SF_CLIENT_SECRET})
          })
          if(TRANSIENT_STATUS.has(response.status) && attempt===0){
            await sleep(300)
            continue
          }
          const data=await response.json()
          if(!response.ok || data.instance_url!==instance || typeof data.access_token!=='string' || !data.access_token)
            throw Error('OAuth failed '+response.status+' '+(['invalid_client','invalid_grant','invalid_client_id','unsupported_grant_type'].includes(data.error)?data.error:''))
          session={token:data.access_token,until:Date.now()+15*60*1000}
          return
        } catch (err) {
          lastError=err
          if(attempt===0 && !/OAuth failed 4\d\d/.test(err?.message??'')){
            await sleep(300)
            continue
          }
          throw err
        }
      }
      throw lastError
    })().finally(()=>{pending=undefined})
    await pending
  }
  async function salesforce(request){
    if(request.method!=='POST' || !request.url.startsWith(rest)) throw Error('Destination denied')
    const action=actionFromUrl(request.url)
    const retryable=IDEMPOTENT_ACTIONS.has(action)
    const body=request.body?await request.clone().arrayBuffer():undefined
    const baseHeaders=new Headers(request.headers)
    const delays=[250,700]
    let refreshed=false
    for(let attempt=0;attempt<=delays.length;attempt++){
      await authorize(false)
      const current=session
      const headers=new Headers(baseHeaders)
      headers.set('authorization','Bearer '+current.token)
      let response
      try {
        // WHY: Tighter timeout on idempotent reads keeps latency bounded; mutations get more headroom and never auto-retry.
        response=await send(new Request(request.url,{
          method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(retryable?15000:25000)
        }))
      } catch (err) {
        if(retryable && attempt<delays.length){
          await sleep(delays[attempt])
          continue
        }
        throw err
      }
      if(response.status===401){
        if(!refreshed && await isOAuthExpired(response)){
          refreshed=true
          if(current===session) session=undefined
          await authorize(true)
          continue
        }
        // User-level 401 from Apex (invalid/expired bearer) must NOT invalidate OAuth token.
        return response
      }
      if(TRANSIENT_STATUS.has(response.status) && retryable && attempt<delays.length){
        await sleep(delays[attempt])
        continue
      }
      return response
    }
  }
  return {authorize,salesforce}
}
