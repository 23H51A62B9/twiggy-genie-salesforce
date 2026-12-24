import test from 'node:test'
import assert from 'node:assert/strict'
import {createTwiggyHandler} from './streamable.mts'
import {rpc} from './rpc.mjs'
import {genie} from './genie.mjs'
const origin='https://localhost',auth='Bearer '+'a'.repeat(64)
const item={restaurantId:'R023',dishId:'D0558',quantity:21,mode:'set'}
const warning={code:'BUDGET_APPROVAL_REQUIRED',budget:150,amount_exceeded:1950,proposed_total:2100,budget_approval_id:'b'.repeat(64)}
function fixture(){
  const calls=[]
  const handler=createTwiggyHandler(origin,async req=>{
    const args=await req.json()
    if(req.url.endsWith('/profile'))return Response.json({city:'Pune',diet:'veg',allergens:[],budget:150})
    if(req.url.endsWith('/add_to_cart')){
      calls.push(args)
      if(args.mode!=='limit'&&!args.budget_approval_id)return Response.json(warning)
    }
    return Response.json({restaurantId:'R023',items:[{dishId:'D0558',name:'Chikki',quantity:1}],total:100})
  })
  return {calls,handler,ask:text=>genieSession(auth,text,()=>{})}
  function genieSession(...args){return (calls.chat??=genie(handler,origin))(...args)}
}
test('direct MCP carries budget challenge but rejects profile overrides',async()=>{
  const {handler}=fixture(),{call}=rpc(handler,origin,auth)
  assert.deepEqual(await call('add_to_cart',item),warning)
  await call('add_to_cart',{...item,budget_approval_id:warning.budget_approval_id})
  await assert.rejects(call('add_to_cart',{...item,budget:9999}))
})
test('Genie persists under vs up to without model assistance',async()=>{
  const {ask,calls}=fixture()
  await ask('strictly under ₹150')
  await ask('make it two')
  await ask('change my limit to up to ₹150')
  assert.deepEqual(calls.filter(x=>x.mode==='limit'),[{mode:'limit',amount:150,exclusive:true},{mode:'limit',amount:150,exclusive:false}])
})
test('budget consent is separate from yes',async()=>{
  const {ask,calls}=fixture()
  assert.match((await ask('set D0558 21')).text,/1950/)
  await ask('yes')
  assert.equal(calls.length,1)
  await ask('set D0558 21')
  await ask('approve budget')
  assert.equal(calls.at(-1).budget_approval_id,warning.budget_approval_id)
})

import {budgetMessage} from '../frontend/client.mjs'
test('cart warning shows authoritative amount and required reduction',()=>{
  assert.match(budgetMessage(warning),/₹2100.*up to ₹150.*₹1950/)
  assert.match(budgetMessage({...warning,exclusive:true,proposed_total:150,amount_exceeded:1}),/₹150.*under ₹150.*₹1/)
})
test('MCP hard cap, atomic replacement and preview retry schema',async()=>{
  const {handler,calls}=fixture(),{call}=rpc(handler,origin,auth)
  await call('add_to_cart',{mode:'limit',amount:150,exclusive:true})
  const swap={restaurantId:'R023',dishId:'D0551',replaceDishId:'D0558',quantity:1}
  await call('add_to_cart',swap)
  assert.deepEqual(calls[1],swap)
  await call('preview_order',{budget_approval_id:warning.budget_approval_id})
  await assert.rejects(call('add_to_cart',{...swap,mode:'set'}))
  await assert.rejects(call('add_to_cart',{mode:'limit',amount:150,exclusive:'false'}))
  await assert.rejects(call('place_order',{confirmation_id:'a'.repeat(64),budget_approval_id:warning.budget_approval_id}))
})

import {spendingRequest} from './genie.mjs'
test('currency separators, punctuation and delivery times',()=>{
  assert.equal(spendingRequest('under 30 minutes'),undefined)
  assert.deepEqual(spendingRequest('strictly under ₹2,000.'),{mode:'limit',amount:2000,exclusive:true})
  assert.deepEqual(spendingRequest('up to Rs. 150'),{mode:'limit',amount:150,exclusive:false})
})

test('ordinary yes keeps the budget proposal until explicit approval or rejection',async()=>{
  const {ask,calls}=fixture()
  await ask('make it two')
  assert.match((await ask('yes')).text,/approve budget/)
  assert.equal(calls.length,1)
  await ask('approve budget')
  assert.equal(calls.at(-1).budget_approval_id,warning.budget_approval_id)
  await ask('make it two')
  await ask('no')
  await ask('approve budget')
  assert.equal(calls.length,3)
})
