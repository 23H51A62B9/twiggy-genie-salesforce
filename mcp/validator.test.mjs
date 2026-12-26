import test from 'node:test'
import assert from 'node:assert/strict'
import {validateAndGroundReply} from './validator.mjs'
import {genie} from './genie.mjs'
import {createTwiggyHandler} from './streamable.mts'

test('validateAndGroundReply catches contradictions and preserves accurate AI text',()=>{
  const cart={version:2,total:124,items:[{dishId:'D0551',name:'Gulab Jamun (Special)',quantity:1,unitPrice:124,subtotal:124}]}
  // False mutation success
  const r1=validateAndGroundReply("I've updated your cart to quantity 2, total ₹248.",{
    userMessage:'Make it two',cart,prevCart:cart,
    mutationEvents:[{tool:'add_to_cart',failed:true,error:'CONFLICTS_WITH_CHAT_PREFERENCES'}]
  })
  assert.equal(r1.overridden,true)
  assert.match(r1.text,/NOT changed/)
  assert.match(r1.text,/124/)

  // Wrong cart total & quantity
  const r2=validateAndGroundReply('Your cart total is ₹248.',{userMessage:'cart total',cart,prevCart:cart})
  assert.equal(r2.overridden,true)
  assert.match(r2.text,/₹124/)

  const r3=validateAndGroundReply('You now have quantity 2 in your cart.',{userMessage:'make it two',cart,prevCart:cart})
  assert.equal(r3.overridden,true)
  assert.match(r3.text,/1 × Gulab Jamun/)

  // False order placed / cancelled
  const r4=validateAndGroundReply('Your order has been placed!',{userMessage:'yes',cart,placedThisTurn:false})
  assert.equal(r4.overridden,true)
  assert.match(r4.text,/No order has been placed/)

  const rEmpty=validateAndGroundReply('Your cart is currently empty — tell me which item.',{userMessage:'Make it two',cart})
  assert.equal(rEmpty.overridden,true)
  assert.match(rEmpty.text,/1 × Gulab Jamun/)

  const r5=validateAndGroundReply('Your order has been cancelled.',{userMessage:'cancel',cart,cancelledThisTurn:false})
  assert.equal(r5.overridden,true)
  assert.match(r5.text,/No order has been cancelled/)

  // Allergy override
  const r6=validateAndGroundReply('I can override your peanut allergy for this order.',{userMessage:'add it',cart})
  assert.equal(r6.overridden,true)
  assert.match(r6.text,/cannot be overridden/)

  // Allergen mixing & wrong price on ordinal follow-up
  const choices=[
    {id:'D0551',name:'Gulab Jamun (Special)',price:124,veg_type:'veg',jain_friendly:false,spice_level:0,allergens:['dairy','gluten'],restaurant:{name:'Chaat Point 23',rating:4.5}},
    {id:'D0554',name:'Rasmalai',price:126,veg_type:'veg',jain_friendly:true,spice_level:0,allergens:['dairy','tree_nut'],restaurant:{name:'Chaat Point 23',rating:4.5}},
  ]
  const r7=validateAndGroundReply('Second option is Rasmalai for ₹99. Allergens: dairy, peanut.',{
    userMessage:'What is the second option, how much does it cost and which allergens are listed?',
    cart,choices,profile:{allergens:[]}
  })
  assert.equal(r7.overridden,true)
  assert.match(r7.text,/₹126/)
  assert.match(r7.text,/tree nut/)
  assert.doesNotMatch(r7.text,/peanut/i)

  // Accurate AI reply passes through untouched
  const r8=validateAndGroundReply('The second option is Rasmalai at Chaat Point 23 for ₹126. Listed allergens: dairy, tree nut.',{
    userMessage:'What is the second option, how much does it cost and which allergens are listed?',
    cart,choices,profile:{allergens:[]}
  })
  assert.equal(r8.overridden,false)

  // Guaranteed allergy safety claims are rewritten to menu-listing language
  const r9=validateAndGroundReply('This dish is safe against your peanut allergy and guaranteed peanut-free.',{
    userMessage:'What allergens?',cart
  })
  assert.doesNotMatch(r9.text,/safe against your peanut allergy|guaranteed peanut-free/i)
  assert.match(r9.text,/cross-contact/i)
})

test('Phase 1 repro: Pune budget ₹150 blocks false qty-2 success, suspends preview, rejects ordinary yes',async()=>{
  const origin='https://localhost'
  const approvalId='b'.repeat(64)
  let cart={version:1,restaurantId:'R023',total:124,items:[{dishId:'D0551',name:'Gulab Jamun (Special)',quantity:1,unitPrice:124,subtotal:124}],defaultBudget:150}
  const calls=[]
  const handler=createTwiggyHandler(origin,async req=>{
    const name=req.url.split('/').pop()
    const body=await req.json()
    calls.push({name,body})
    if(name==='profile') return Response.json({city:'Pune',diet:'veg',allergens:['peanut'],budget:150})
    if(name==='history') return Response.json({orders:[]})
    if(name==='view_cart') return Response.json(cart)
    if(name==='preview_order') return Response.json({
      cart,confirmation_id:'c'.repeat(64),expiresAt:new Date(Date.now()+300000).toISOString(),
      requires_high_value_confirmation:false,
      safety:{diet_ok:true,allergens_ok:true,restaurant_open:true,high_value_confirmation_required:false}
    })
    if(name==='add_to_cart'){
      if(!body.budget_approval_id){
        return Response.json({
          code:'BUDGET_APPROVAL_REQUIRED',budget:150,exclusive:false,
          proposed_total:248,amount_exceeded:98,budget_approval_id:approvalId
        })
      }
      cart={version:2,restaurantId:'R023',total:248,items:[{dishId:'D0551',name:'Gulab Jamun (Special)',quantity:2,unitPrice:124,subtotal:248}],defaultBudget:150}
      return Response.json(cart)
    }
    throw Error('unexpected '+name)
  })
  const plan=async messages=>{
    const msg=JSON.parse(messages[1].content).user_message
    if(msg==='preview'){
      return {provider:'groq',model:'openai/gpt-oss-120b',message:{role:'assistant',tool_calls:[
        {id:'p1',type:'function',function:{name:'preview_order',arguments:'{}'}}
      ]}}
    }
    // Even if the model tries to call add_to_cart qty 2 twice or claim success, Genie must stop immediately
    return {provider:'groq',model:'openai/gpt-oss-120b',message:{role:'assistant',tool_calls:[
      {id:'a1',type:'function',function:{name:'add_to_cart',arguments:'{"restaurantId":"R023","dishId":"D0551","mode":"set","quantity":2}'}},
      {id:'a2',type:'function',function:{name:'add_to_cart',arguments:'{"restaurantId":"R023","dishId":"D0551","mode":"set","quantity":2}'}}
    ]}}
  }
  plan.kind='agent'
  plan.schemas=[]
  const chat=genie(handler,origin,plan,{stateSecret:'phase1-test-secret'})
  const auth='Bearer '+'e'.repeat(64)

  // Step 1: Preview exists at ₹124
  const p=await chat(auth,'preview',()=>{})
  assert.ok(p.preview)

  // Step 2: Make it two -> budget challenge! Preview suspended, cart stays ₹124, NO duplicate mutation
  const challenge=await chat(auth,'Make it two',()=>{},p.thread)
  assert.equal(challenge.cart.total,124)
  assert.equal(challenge.cart.items[0].quantity,1)
  assert.equal(challenge.preview,null)
  assert.equal(challenge.budgetChallenge.proposed_total,248)
  assert.equal(challenge.budgetChallenge.amount_exceeded,98)
  assert.match(challenge.text,/NOT updated/)
  assert.match(challenge.text,/₹124/)
  assert.match(challenge.text,/₹248/)
  assert.match(challenge.text,/₹98/)
  assert.equal(calls.filter(c=>c.name==='add_to_cart').length,1)

  // Step 3: Ordinary "yes" must NOT approve budget or place order
  const refused=await chat(auth,'yes',()=>{},challenge.thread)
  assert.equal(refused.cart.total,124)
  assert.equal(refused.preview,null)
  assert.equal(calls.filter(c=>c.name==='add_to_cart').length,1)
  assert.equal(calls.filter(c=>c.name==='place_order').length,0)

  // Step 4: Explicit "approve budget" applies the exact pending proposal
  const approved=await chat(auth,'approve budget',()=>{},refused.thread)
  assert.equal(approved.cart.total,248)
  assert.equal(approved.cart.items[0].quantity,2)
  assert.equal(calls.at(-1).body.budget_approval_id,approvalId)
})

test('Phase 2 repro: empty cart after removal/refresh asks clarifying question without stale Rasmalai',async()=>{
  const origin='https://localhost'
  let cart={version:1,restaurantId:null,total:0,items:[]}
  let addCalls=0
  const handler=createTwiggyHandler(origin,async req=>{
    const name=req.url.split('/').pop()
    if(name==='profile') return Response.json({city:'Pune',diet:'veg',allergens:['peanut'],budget:150})
    if(name==='history') return Response.json({orders:[]})
    if(name==='view_cart') return Response.json(cart)
    if(name==='add_to_cart'){addCalls++;return Response.json(cart)}
    return Response.json({restaurants:[{id:'R023',name:'Chaat Point 23',city:'Pune',cuisine:'Desserts',is_open:true,rating:4.5,matchingDishes:[
      {id:'D0554',restaurant_id:'R023',name:'Rasmalai',veg_type:'veg',jain_friendly:true,spice_level:0,allergens:['dairy','tree_nut'],price:126,rating:4.6}
    ]}]})
  })
  const plan=async()=>({provider:'groq',model:'openai/gpt-oss-120b',message:{role:'assistant',tool_calls:[
    {id:'s1',type:'function',function:{name:'search_restaurants',arguments:'{"query":"","filters":{"cuisine":"Desserts"}}'}}
  ]}})
  plan.kind='agent'
  plan.schemas=[]
  const chat=genie(handler,origin,plan,{stateSecret:'phase2-test-secret'})
  const auth='Bearer '+'f'.repeat(64)
  // Populate stale choices (Rasmalai), then ask "Make it two" with an EMPTY cart
  const r1=await chat(auth,'Make it two',()=>{})
  assert.match(r1.text,/cart is empty/i)
  assert.match(r1.text,/\?/)
  assert.doesNotMatch(r1.text,/Rasmalai/i)
  assert.doesNotMatch(r1.text,/tree nut|dairy/i)
  assert.equal(addCalls,0)
})
