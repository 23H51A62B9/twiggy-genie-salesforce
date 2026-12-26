import test from 'node:test'
import assert from 'node:assert/strict'
import {genie,planner,detectLanguagePreference,spendingRequest} from './genie.mjs'
import {discovery} from './discovery.mjs'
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

test('topic and city switches drop stale search filters while keeping chat allergen exclusions and formatting clean text',async()=>{
  const origin='https://localhost'
  const secret='test-signing-secret-topic-switch'
  let city='Hyderabad'
  const observedSnapshots=[]
  const handler=createTwiggyHandler(origin,async req=>{
    const name=req.url.split('/').pop()
    if(name==='profile') return Response.json({city,diet:'veg',allergens:[]})
    if(name==='history') return Response.json({orders:[]})
    if(name==='view_cart') return Response.json({version:1,restaurantId:null,items:[],total:0})
    if(name==='search_restaurants') return Response.json({restaurants:[
      {id:'R023',name:'Chaat Point 23',city,cuisine:'Desserts',is_open:true,rating:4.5,price_band:1,matchingDishes:[
        {id:'D0554',restaurant_id:'R023',name:'Rasmalai',veg_type:'veg',jain_friendly:true,spice_level:0,allergens:['dairy','tree_nut'],price:126,rating:4.6,etaMinutes:18}
      ]}
    ]})
    throw Error('unexpected '+name)
  })
  let step=0
  const plan=async messages=>{
    step++
    observedSnapshots.push(JSON.parse(messages[1].content).state)
    if(step===1) return {provider:'groq',model:'openai/gpt-oss-120b',message:{role:'assistant',tool_calls:[
      {id:'s1',type:'function',function:{name:'search_restaurants',arguments:'{"query":"chicken biryani","filters":{"minSpice":3,"maxPrice":350}}'}}
    ]}}
    if(step===2) return {provider:'groq',model:'openai/gpt-oss-120b',message:{role:'assistant',content:'**Option 1** veg_type jain_friendly tree_nut'}}
    if(step===3) return {provider:'groq',model:'openai/gpt-oss-120b',message:{role:'assistant',tool_calls:[
      {id:'s2',type:'function',function:{name:'search_restaurants',arguments:'{"query":"","filters":{"cuisine":"Desserts"}}'}}
    ]}}
    return {provider:'groq',model:'openai/gpt-oss-120b',message:{role:'assistant',content:'1. **Rasmalai** — Rs 126 (veg_type: veg, jain_friendly, tree_nut)'}}
  }
  plan.kind='agent'
  plan.schemas=[]
  const chat=genie(handler,origin,plan,{stateSecret:secret,weather:async()=>({city:'Pune',tempC:24,condition:'pleasant',label:'Pleasant',idea:'Fresh meal'})})
  const auth='Bearer '+'d'.repeat(64)
  const r1=await chat(auth,'spicy chicken biryani without peanuts',()=>{})
  assert.doesNotMatch(r1.text,/\*\*/)
  assert.doesNotMatch(r1.text,/\bveg_type\b|\bjain_friendly\b|\btree_nut\b/)
  assert.match(r1.text,/Jain-friendly/)
  assert.match(r1.text,/tree nut/)

  // Simulate user switching city from Hyderabad to Pune
  city='Pune'
  const r2=await chat(auth,'pune mei kuch veg desert dhikhavo',()=>{},r1.thread)
  const snapAfterSwitch=observedSnapshots[2]
  assert.deepEqual(snapAfterSwitch.activeFilters,{excludeAllergens:['peanut']})
  assert.equal(snapAfterSwitch.weather.city,'Pune')
  assert.doesNotMatch(r2.text,/\*\*/)
  assert.match(r2.text,/Rasmalai/)
})

test('two portions use distinct eligible catalogue choices, totals and read-only tools',async()=>{
  const origin='https://localhost'
  const dish={restaurant_id:'R001',name:'Chicken Biryani',price:228,allergens:[],veg_type:'nonveg',rating:4.5}
  const handler=createTwiggyHandler(origin,async req=>{
    switch(req.url.split('/').pop()){
      case 'profile':return Response.json({city:'Hyderabad',diet:'nonveg',allergens:[]})
      case 'history':return Response.json({orders:[]})
      case 'view_cart':return Response.json({version:0,items:[],total:0,defaultBudget:500})
      case 'search_restaurants':return Response.json({restaurants:[{id:'R001',name:'Test Kitchen',is_open:true,matchingDishes:[
        {...dish,id:'D0001'},{...dish,id:'D0002'},{...dish,id:'D0003',name:'Family pack',price:300}
      ]}]})
      default:throw Error('unexpected action')
    }
  })
  const plan=async()=>({provider:'groq',model:'test',message:{role:'assistant',tool_calls:[
    {id:'c1',type:'function',function:{name:'search_restaurants',arguments:'{"query":"chicken biryani"}'}}
  ]}})
  plan.kind='agent'
  plan.schemas=[]
  const chat=genie(handler,origin,plan,{weather:async()=>null})
  const result=await chat('Bearer '+'b'.repeat(64),'chicken biryani for two',()=>{})
  assert.equal(result.choices.length,1)
  assert.match(result.text,/₹456/)
  assert.match(result.text,/Cross-contact/)
  assert.deepEqual(result.executedTools,['view_cart','search_restaurants'])
})

test('fresh agent reads delivered history and tracks through MCP without a model round trip',async()=>{
  const origin='https://localhost'
  const order={orderId:'a'.repeat(18),status:'DELIVERED',cart:{items:[{dishId:'D0001',name:'Biryani',quantity:2}],total:456}}
  const handler=createTwiggyHandler(origin,async req=>{
    switch(req.url.split('/').pop()){
      case 'profile':return Response.json({city:'Hyderabad',diet:'nonveg',allergens:[]})
      case 'view_cart':return Response.json({version:1,items:[],total:0})
      case 'history':return Response.json({orders:[order]})
      case 'track_order':return Response.json(order)
      default:throw Error('unexpected endpoint')
    }
  })
  const plan=async()=>{throw Error('unexpected model call')}
  plan.kind='agent'
  const ask=text=>genie(handler,origin,plan)('Bearer '+'a'.repeat(64),text,()=>{})
  assert.match((await ask('my usual')).text,/2 x Biryani/)
  const result=await ask('Where is my order?')
  assert.deepEqual(result.executedTools,['view_cart','track_order'])
  assert.equal(result.order.orderId,order.orderId)
  const hinglish=await ask('Order ka status kya hai?')
  assert.deepEqual(hinglish.executedTools,['view_cart','track_order'])
  assert.equal(hinglish.order.orderId,order.orderId)
})

test('three portions parses cleanly and rejects turn-1 add_to_cart',async()=>{
  const origin='https://localhost'
  const handler=createTwiggyHandler(origin,async req=>{
    switch(req.url.split('/').pop()){
      case 'profile':return Response.json({city:'Hyderabad',diet:'nonveg',allergens:[]})
      case 'history':return Response.json({orders:[]})
      case 'view_cart':return Response.json({version:0,items:[],total:0,defaultBudget:1000})
      case 'search_restaurants':return Response.json({restaurants:[{id:'R001',name:'Test Kitchen',is_open:true,matchingDishes:[
        {id:'D0001',restaurant_id:'R001',name:'Chicken Biryani',price:228,allergens:[],veg_type:'nonveg',rating:4.5}
      ]}]})
      default:throw Error('unexpected action')
    }
  })
  const plan=async()=>({provider:'groq',model:'test',message:{role:'assistant',tool_calls:[
    {id:'c1',type:'function',function:{name:'search_restaurants',arguments:'{"query":"chicken biryani"}'}}
  ]}})
  plan.kind='agent'
  plan.schemas=[]
  const chat=genie(handler,origin,plan,{weather:async()=>null})
  const result=await chat('Bearer '+'c'.repeat(64),'chicken biryani for three people',()=>{})
  assert.equal(result.choices.length,1)
  assert.match(result.text,/₹228 × 3 = ₹684/)
  assert.match(result.text,/Cross-contact/)
  assert.deepEqual(result.executedTools,['view_cart','search_restaurants'])
})

test('multilingual state persists across turns, preserves cart/budget/preview, and localizes guardrails',async()=>{
  assert.deepEqual(detectLanguagePreference('Explain in Telugu.','en'),{lang:'te',explicitOnly:true})
  assert.deepEqual(detectLanguagePreference('Telugu lo cheppu.','en'),{lang:'te',explicitOnly:true})
  assert.deepEqual(detectLanguagePreference('Hindi mein batao.','te'),{lang:'hi',explicitOnly:true})
  assert.deepEqual(detectLanguagePreference('Continue in English.','hi'),{lang:'en',explicitOnly:true})
  assert.deepEqual(detectLanguagePreference('హైదరాబాదీ బిర్యానీ చూపించండి','en'),{lang:'te',explicitOnly:false})
  assert.deepEqual(detectLanguagePreference('मुझे मिठाई दिखाओ','en'),{lang:'hi',explicitOnly:false})
  assert.deepEqual(detectLanguagePreference('Make it two','te'),{lang:'te',explicitOnly:false})

  const origin='https://localhost'
  const approvalId='b'.repeat(64)
  let cart={version:1,restaurantId:'R023',total:124,items:[{dishId:'D0551',name:'Gulab Jamun (Special)',quantity:1,unitPrice:124,subtotal:124}],defaultBudget:150}
  const handler=createTwiggyHandler(origin,async req=>{
    const name=req.url.split('/').pop()
    const body=await req.json()
    if(name==='profile') return Response.json({city:'Pune',diet:'veg',allergens:['peanut'],budget:150})
    if(name==='history') return Response.json({orders:[]})
    if(name==='view_cart') return Response.json(cart)
    if(name==='add_to_cart'){
      if(!body.budget_approval_id){
        return Response.json({code:'BUDGET_APPROVAL_REQUIRED',budget:150,exclusive:false,proposed_total:248,amount_exceeded:98,budget_approval_id:approvalId})
      }
      cart={version:2,restaurantId:'R023',total:248,items:[{dishId:'D0551',name:'Gulab Jamun (Special)',quantity:2,unitPrice:124,subtotal:248}],defaultBudget:150}
      return Response.json(cart)
    }
    throw Error('unexpected '+name)
  })
  const seenLangs=[]
  const plan=async messages=>{
    seenLangs.push(JSON.parse(messages[1].content).state.responseLanguage)
    return {provider:'gemini',model:'test',message:{role:'assistant',content:'ఇది తెలుగు సమాధానం: Gulab Jamun (Special) — ₹124.'}}
  }
  plan.kind='agent'
  plan.schemas=[]
  const chat=genie(handler,origin,plan,{stateSecret:'ml-test-secret',weather:async()=>null})
  const auth='Bearer '+'d'.repeat(64)

  // 1. Explicit Telugu switch preserves cart without mutating it
  const swTe=await chat(auth,'Telugu lo cheppu.',()=>{})
  assert.equal(swTe.lang,'te')
  assert.match(swTe.text,/[\u0C00-\u0C7F]/)
  assert.equal(swTe.cart.total,124)

  // 2. Follow-up in English stays in Telugu and receives responseLanguage='te'
  const follow=await chat(auth,'tell me about my dish',()=>{},swTe.thread)
  assert.equal(follow.lang,'te')
  assert.equal(seenLangs.at(-1),'te')

  // 3. Budget challenge is localized in Telugu while keeping exact ₹ values & literal "approve budget"
  const ch=await chat(auth,'Make it two',()=>{},follow.thread)
  assert.equal(ch.lang,'te')
  assert.match(ch.text,/[\u0C00-\u0C7F]/)
  assert.match(ch.text,/₹124/)
  assert.match(ch.text,/₹248/)
  assert.match(ch.text,/₹98/)
  assert.match(ch.text,/approve budget/)

  // 4. Switching to Hindi mid-challenge PRESERVES pending budgetChallenge and refuses ordinary हाँ!
  const swHi=await chat(auth,'Hindi mein batao.',()=>{},ch.thread)
  assert.equal(swHi.lang,'hi')
  assert.match(swHi.text,/[\u0900-\u097F]/)
  assert.ok(swHi.budgetChallenge)
  const refusedHi=await chat(auth,'हाँ',()=>{},swHi.thread)
  assert.equal(refusedHi.cart.total,124)
  assert.match(refusedHi.text,/[\u0900-\u097F]/)

  // 5. Explicit English switch preserves challenge, then explicit "approve budget" updates cart
  const swEn=await chat(auth,'Continue in English.',()=>{},refusedHi.thread)
  assert.equal(swEn.lang,'en')
  assert.ok(swEn.budgetChallenge)
  const approved=await chat(auth,'approve budget',()=>{},swEn.thread)
  assert.equal(approved.cart.total,248)
  assert.equal(approved.cart.items[0].quantity,2)
})

test('Romanized Telugu (Tenglish) budget, quantity and deterministic order tracking',async()=>{
  assert.deepEqual(spendingRequest('Naaku 300 lopu veg food kavali'),{mode:'limit',amount:300,exclusive:true})
  assert.equal(discovery('Rendu plates biryani').quantity,2)
  assert.equal(discovery('Naaku biryani kavali').query,'biryani')
  const origin='https://localhost'
  const order={orderId:'a'.repeat(18),status:'PREPARING',cart:{items:[{dishId:'D0001',name:'Biryani',quantity:2}],total:456}}
  const handler=createTwiggyHandler(origin,async req=>{
    switch(req.url.split('/').pop()){
      case 'profile':return Response.json({city:'Hyderabad',diet:'nonveg',allergens:[]})
      case 'view_cart':return Response.json({version:1,items:[],total:0})
      case 'history':return Response.json({orders:[order]})
      case 'track_order':return Response.json(order)
      default:throw Error('unexpected endpoint')
    }
  })
  const plan=async()=>{throw Error('unexpected model call')}
  plan.kind='agent'
  const res=await genie(handler,origin,plan)('Bearer '+'a'.repeat(64),'Na order ekkada undi',()=>{})
  assert.deepEqual(res.executedTools,['view_cart','track_order'])
  assert.equal(res.order.orderId,order.orderId)
})
