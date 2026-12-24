import test from 'node:test'
import assert from 'node:assert/strict'
import {createTwiggyHandler} from './streamable.mts'
import {binding,instance,rest} from './salesforce.mjs'
import {rpc} from './rpc.mjs'
import {tools} from './registry.mjs'
test('SDK stateless discovery, authentication, structured results and tool errors',async()=>{
  const origin='https://localhost'
  const handler=createTwiggyHandler(origin,async req=>Response.json(req.url.endsWith('profile')
    ?{city:'Pune',diet:'veg',allergens:[]}:{total:0}))
  const {invoke,call}=rpc(handler,origin,'Bearer '+'a'.repeat(64))
  assert.deepEqual((await invoke('tools/list')).tools.map(t=>t.name),tools.map(t=>t.name))
  assert.equal((await call('view_cart')).total,0)
  await assert.rejects(call('place_order',{}),/INVALID_INPUT/)
  await assert.rejects(rpc(handler,origin,'').invoke('tools/list'),/401/)
})
test('OAuth cache coalesces calls and rejects other domains',async()=>{
  let requests=0
  const env={SF_CLIENT_ID:'synthetic',SF_CLIENT_SECRET:'synthetic'}
  const {authorize,salesforce}=binding(env,async req=>{
    if(typeof req==='string'){
      requests++
      return Response.json({instance_url:instance,access_token:'synthetic'})
    }
    assert.ok(req.headers.has('authorization'))
    return Response.json({})
  })
  await Promise.all([authorize(),authorize()])
  await salesforce(new Request(rest+'profile',{method:'POST'}))
  assert.equal(requests,1)
  await assert.rejects(salesforce(new Request('https://example.invalid/',{method:'POST'})))
  assert.throws(()=>binding({...env,SF_INSTANCE_URL:'https://example.invalid'}))
})

test('Salesforce binding retries idempotent 502s, refreshes only on INVALID_SESSION_ID, never retries mutations',async()=>{
  const env={SF_CLIENT_ID:'synthetic',SF_CLIENT_SECRET:'synthetic'}
  let oauthCalls=0, profileCalls=0, placeCalls=0, userAuthCalls=0
  const {salesforce}=binding(env,async req=>{
    if(typeof req==='string'){
      oauthCalls++
      return Response.json({instance_url:instance,access_token:'tok-'+oauthCalls})
    }
    if(req.url.endsWith('/profile')){
      profileCalls++
      if(profileCalls===1) return new Response('bad gateway',{status:502})
      if(profileCalls===2) return Response.json([{errorCode:'INVALID_SESSION_ID',message:'Session expired or invalid'}],{status:401})
      return Response.json({city:'Pune',diet:'veg',allergens:[]})
    }
    if(req.url.endsWith('/tools/view_cart')){
      userAuthCalls++
      return Response.json({error:'UNAUTHORIZED'},{status:401})
    }
    if(req.url.endsWith('/tools/place_order')){
      placeCalls++
      return new Response('bad gateway',{status:502})
    }
    return Response.json({})
  })
  const prof=await salesforce(new Request(rest+'profile',{method:'POST'}))
  assert.equal(prof.status,200)
  assert.equal(oauthCalls,2) // initial + refreshed on INVALID_SESSION_ID
  assert.equal(profileCalls,3) // 502 -> 401 INVALID_SESSION_ID -> 200

  const user401=await salesforce(new Request(rest+'tools/view_cart',{method:'POST'}))
  assert.equal(user401.status,401)
  assert.equal(userAuthCalls,1)
  assert.equal(oauthCalls,2) // end-user 401 must NOT refresh OAuth

  const mut502=await salesforce(new Request(rest+'tools/place_order',{method:'POST',body:'{}'}))
  assert.equal(mut502.status,502)
  assert.equal(placeCalls,1) // NEVER retry non-idempotent mutation
})
