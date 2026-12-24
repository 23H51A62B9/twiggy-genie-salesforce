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
