import test from 'node:test'
import assert from 'node:assert/strict'
import {genie,planner} from './genie.mjs'
import {createTwiggyHandler} from './streamable.mts'
test('Genie streams real SDK calls, blocks model checkout and requires two explicit replies',async()=>{
  const origin='https://localhost'
  let placed=0
  const cart={version:1,restaurantId:'R023',items:[{dishId:'D0558',quantity:21,name:'Test dish'}],total:2100}
  const handler=createTwiggyHandler(origin,async req=>{
    const args=await req.json()
    switch(req.url.split('/').pop()){
      case 'profile':return Response.json({city:'Pune',diet:'veg',allergens:[]})
      case 'view_cart':return Response.json(cart)
      case 'preview_order':return Response.json({cart,confirmation_id:'e'.repeat(64),
        expiresAt:new Date(Date.now()+300000).toISOString(),requires_high_value_confirmation:true,
        safety:{diet_ok:true,allergens_ok:true,restaurant_open:true,high_value_confirmation_required:true}})
      case 'place_order':
        assert.equal(args.confirm_high_value,true)
        placed++
        return Response.json({cart,status:'PLACED',orderId:'A'.repeat(18)})
      case 'track_order':return Response.json({cart,status:'ACCEPTED',orderId:args.orderId})
      default:throw Error()
    }
  })
  const agent=genie(handler,origin,async()=>({name:'place_order'}))
  const events=[]
  const ask=(text,user='a')=>agent('Bearer '+user.repeat(64),text,event=>events.push(event.tool))
  await ask('buy it')
  await ask('yes')
  await ask('preview')
  await ask('yes','b')
  await ask('yes')
  assert.equal(placed,0)
  await ask('yes')
  assert.equal(placed,1)
  assert.equal((await ask('track')).order.status,'ACCEPTED')
  assert.match((await ask('my usual')).text,/Test dish/)
  assert.doesNotMatch((await ask('my usual','b')).text,/Test dish/)
  assert.ok(events.includes('place_order'))
  assert.equal(planner({GROQ_API_KEY:'synthetic'}),undefined)
})

test('planner fails over from Groq 429 to Gemini and preserves zero-cost gate',async()=>{
  const seen=[]
  const plan=planner({
    GENIE_ZERO_COST_CONFIRMED:'true',
    GROQ_API_KEY:'g-key',
    GEMINI_API_KEY:'m-key',
    GROQ_MODEL:'openai/gpt-oss-120b',
    GEMINI_MODEL:'gemini-2.5-flash'
  },async(url,init)=>{
    const body=JSON.parse(init.body)
    seen.push({url,model:body.model})
    if(url.includes('groq')) return new Response('rate limit',{status:429,headers:{'retry-after':'0'}})
    return Response.json({choices:[{message:{role:'assistant',content:'Here are safe dishes.'}}]})
  })
  assert.equal(plan.kind,'agent')
  const result=await plan([{role:'user',content:'hi'}])
  assert.equal(result.provider,'gemini')
  assert.equal(result.model,'gemini-2.5-flash')
  assert.ok(seen.some(s=>s.url.includes('groq')))
  assert.ok(seen.some(s=>s.url.includes('generativelanguage')))
})

test('LLM tool-calling loop persists state across serverless instances, blocks unsafe calls and answers follow-ups',async()=>{
  const origin='https://localhost'
  const secret='test-signing-secret-1234567890'
  const r23={id:'R023',name:'Sweet House 23',city:'Pune',cuisine:'Desserts',is_open:true,rating:4.5,price_band:1,matchingDishes:[
    {id:'D0551',restaurant_id:'R023',name:'Gulab Jamun',veg_type:'veg',jain_friendly:true,spice_level:0,allergens:['dairy'],price:80,rating:4.4,etaMinutes:20},
    {id:'D0558',restaurant_id:'R023',name:'Peanut Chikki (Large)',veg_type:'veg',jain_friendly:true,spice_level:0,allergens:['peanut'],price:100,rating:4.6,etaMinutes:18}
  ]}
  const handler=createTwiggyHandler(origin,async req=>{
    const name=req.url.split('/').pop()
    if(name==='profile')return Response.json({city:'Pune',diet:'veg',allergens:[]})
    if(name==='history')return Response.json({orders:[]})
    if(name==='view_cart')return Response.json({version:1,restaurantId:null,items:[],total:0})
    if(name==='search_restaurants')return Response.json({restaurants:[r23]})
    throw Error('unexpected '+name)
  })
  let round=0
  const fakePlan=async(messages)=>{
    round++
    if(round===1) return {provider:'groq',model:'openai/gpt-oss-120b',message:{role:'assistant',tool_calls:[
      {id:'c1',type:'function',function:{name:'search_restaurants',arguments:'{"query":"","filters":{"cuisine":"Desserts"}}'}},
      {id:'c2',type:'function',function:{name:'place_order',arguments:'{"confirmation_id":"'+'a'.repeat(64)+'"}'}}
    ]}}
    if(round===2){
      const blocked=messages.find(m=>m.tool_call_id==='c2')
      assert.match(blocked.content,/BLOCKED_BY_SAFETY_POLICY/)
      return {provider:'groq',model:'openai/gpt-oss-120b',message:{role:'assistant',content:'1. Peanut Chikki (Large) — Rs 100\n2. Gulab Jamun — Rs 80'}}
    }
    // Turn 2+ on a brand-new genie() instance simulating another serverless Lambda
    const payload=JSON.parse(messages[1].content)
    const second=payload.state.lastChoices[1]
    if(!second) return {provider:'groq',model:'openai/gpt-oss-120b',message:{role:'assistant',content:'I do not have any previous options to reference.'}}
    return {provider:'groq',model:'openai/gpt-oss-120b',message:{role:'assistant',content:`The second option is ${second.name} at Rs ${second.price}. Listed allergens: ${second.allergens.join(', ')}.`}}
  }
  fakePlan.kind='agent'
  fakePlan.schemas=[]

  const instance1=genie(handler,origin,fakePlan,{stateSecret:secret})
  const events1=[]
  const r1=await instance1('Bearer '+'a'.repeat(64),'Suggest desserts',e=>e.tool&&events1.push(e.tool))
  assert.ok(events1.includes('search_restaurants'))
  assert.ok(!events1.includes('place_order'))
  assert.ok(r1.thread?.startsWith('v1.'))

  const instance2=genie(handler,origin,fakePlan,{stateSecret:secret})
  const r2=await instance2('Bearer '+'a'.repeat(64),'What is the second option, how much does it cost and what allergens are listed?',()=>{},r1.thread)
  assert.match(r2.text,/Gulab Jamun/)
  assert.match(r2.text,/80/)
  assert.match(r2.text,/dairy/)

  // Cross-user state token must fail closed (cannot see user A's choices)
  const r3=await instance2('Bearer '+'b'.repeat(64),'What is the second option?',()=>{},r1.thread)
  assert.doesNotMatch(r3.text,/Gulab Jamun/)
})
