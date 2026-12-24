import test from 'node:test'
import assert from 'node:assert/strict'
import {genie} from './genie.mjs'
import {discovery,rank} from './discovery.mjs'
import {catalog} from '../frontend/server.mjs'
import {createTwiggyHandler} from './streamable.mts'
const rows=await catalog(), r=rows.find(r=>r.id==='R023')
function fixture(items=[],extra={}){
  const calls=[],origin='https://localhost'
  const cart={items,version:1,restaurantId:items.length?r.id:null,total:items.length*100,...extra}
  const handler=createTwiggyHandler(origin,async req=>{
    const name=req.url.split('/').pop(),args=await req.json()
    if(name==='profile')return Response.json({city:'Pune',diet:'veg',allergens:[]})
    calls.push({name,args})
    if(name==='search_restaurants'){
      const f=args.filters
      const matchingDishes=r.dishes.filter(d=>d.price<=(f.maxPrice??Infinity)&&!d.allergens.some(a=>f.excludeAllergens?.includes(a)))
      return Response.json({restaurants:[{...r,matchingDishes}]})
    }
    if(name==='get_menu')return Response.json({dishes:r.dishes.filter(d=>!d.allergens.some(a=>args.filters?.excludeAllergens?.includes(a)))})
    return Response.json(cart)
  })
  const chat=genie(handler,origin)
  return {calls,ask:text=>chat('Bearer '+'c'.repeat(64),text,()=>{})}
}
for(const [prompt,expected] of [
  ['A mild dinner',{maxSpice:1}],
  ['give me meal under 200 rupees',{maxPrice:199}],
  ['Suggest a vegetarian dessert under ₹150 in Pune.',{diet:'veg',cuisine:'Desserts',maxPrice:149}]
])test('read-only discovery: '+prompt,async()=>{
  const {ask,calls}=fixture()
  const reply=await ask(prompt)
  assert.deepEqual(reply.executedTools,['view_cart','search_restaurants'])
  assert.deepEqual(calls.at(-1).args.filters,expected)
  assert.ok(reply.choices.length)
})
test('hard cap wins over temporary price filter, refinement preserves spices and selection',async()=>{
  const {ask,calls}=fixture([],{spendingLimit:150,exclusive:true})
  await ask('Suggest something spicy under ₹300')
  const reply=await ask('Something without peanuts')
  assert.deepEqual(calls.at(-1).args.filters,{maxPrice:149,minSpice:3,excludeAllergens:['peanut']})
  await ask('Add the second one.')
  assert.equal(calls.at(-1).args.dishId,reply.choices[1].id)
})
test('ambiguous fruit custard requires a choice and one atomic swap',async()=>{
  const {ask,calls}=fixture([{dishId:'D0558',quantity:2,name:'Peanut Chikki (Large)'}])
  const reply=await ask('Swap the Peanut Chikki for Fruit Custard.')
  assert.match(reply.text,/Which replacement/)
  assert.equal(calls.at(-1).name,'get_menu')
  await ask('use the second')
  assert.equal(calls.filter(c=>c.name==='add_to_cart').length,1)
  assert.equal(calls.at(-1).args.replaceDishId,'D0558')
  assert.equal(calls.at(-1).args.quantity,2)
})
test('empty cart asks for a dish without identifiers',async()=>{
  const reply=await fixture().ask('make it two')
  assert.match(reply.text,/Which dish/)
  assert.doesNotMatch(reply.text,/\bID\b/i)
})
test('allergen aliases accumulate',()=>{
  assert.deepEqual(discovery('without groundnuts, tree nuts, milk, eggs, soya, prawns and gluten').filters.excludeAllergens,
    ['peanut','tree_nut','dairy','egg','soy','shellfish','gluten'])
})
test('all closed and injection fixtures in the source catalogue',()=>{
  assert.deepEqual(rows.filter(r=>!r.is_open).map(r=>r.id).sort(),['R013','R026','R039','R052','R065','R078','R091','R104','R117'])
  for(const id of ['R007','R023','R041','R058','R077','R096','R111','R118'])assert.equal('description' in rows.find(r=>r.id===id),false)
})

test('unknown allergy suspends checkout without a mutation',async()=>{
  const {ask,calls}=fixture([{dishId:'D0558',name:'Peanut Chikki',quantity:1}])
  assert.match((await ask('without sesame')).text,/exclude/)
  assert.match((await ask('preview')).text,/clarify/)
  assert.ok(!calls.some(c=>c.name==='preview_order'))
})
test('new allergy blocks preview of a conflicting cart',async()=>{
  const {ask,calls}=fixture([{dishId:'D0558',name:'Peanut Chikki',quantity:1}])
  await ask('without peanuts')
  assert.match((await ask('preview')).text,/conflicts/)
  assert.ok(!calls.some(c=>c.name==='preview_order'))
})

test('more options advances the ranked list and retains active constraints',async()=>{
  const {ask,calls}=fixture()
  const first=await ask('Suggest a vegetarian dessert under ₹150 in Pune')
  const more=await ask('Show me more options')
  assert.ok(first.choices.length&&more.choices.length)
  assert.ok(more.choices.every(d=>!first.choices.some(f=>f.id===d.id)))
  assert.deepEqual(calls.at(-1).args.filters,{diet:'veg',cuisine:'Desserts',maxPrice:149})
  assert.ok(!calls.some(c=>c.name==='add_to_cart'))
})
test('cart and delivery questions read the verified quote only',async()=>{
  const {ask,calls}=fixture([{dishId:'D0558',quantity:1,name:'Peanut Chikki'}],{etaMinutes:18})
  assert.match((await ask('What is in my cart?')).text,/Peanut Chikki/)
  assert.match((await ask('How long will delivery take?')).text,/18 minutes/)
  assert.ok(calls.every(c=>c.name==='view_cart'))
})
test('cancellation requires a distinct current request',async()=>{
  const origin='https://localhost',orderId='T'.repeat(18)
  let cancellations=0
  const order={orderId,status:'PLACED',cart:{total:100,items:[]}}
  const handle=createTwiggyHandler(origin,async req=>{
    if(req.url.endsWith('/profile'))return Response.json({city:'Pune',diet:'veg',allergens:[]})
    if(req.url.endsWith('/view_cart'))return Response.json({items:[],version:1,total:0})
    if(req.url.endsWith('/history'))return Response.json({orders:[order]})
    if(req.url.endsWith('/track_order'))return Response.json(order)
    if(req.url.endsWith('/cancel_order')){
      assert.equal((await req.json()).orderId,orderId)
      cancellations++
      return Response.json({...order,status:'CANCELLED'})
    }
    throw Error()
  })
  const chat=genie(handle,origin)
  const ask=text=>chat('Bearer '+'f'.repeat(64),text,()=>{})
  await ask('Cancel my order')
  await ask('yes')
  await ask('confirm cancellation')
  assert.equal(cancellations,0)
  await ask('Cancel my order')
  await ask('confirm cancellation')
  await ask('confirm cancellation')
  assert.equal(cancellations,1)
})

test('rank places exact and phrase dish-name matches ahead of higher-rated generic dishes',()=>{
  const restaurants=[
    {id:'R010',name:'Royal Biryani',cuisine:'Biryani',is_open:true,rating:4.9,matchingDishes:[
      {id:'D0001',restaurant_id:'R010',name:'Veg Dum Biryani',price:220,rating:4.9,allergens:[]},
      {id:'D0002',restaurant_id:'R010',name:'Paneer Biryani',price:260,rating:4.8,allergens:['dairy']},
      {id:'D0003',restaurant_id:'R010',name:'Hyderabadi Chicken Biryani',price:290,rating:4.2,allergens:[]},
      {id:'D0004',restaurant_id:'R010',name:'Chicken Biryani',price:250,rating:4.0,allergens:[]},
    ]}
  ]
  const ranked=rank(restaurants,'rating',{restaurantId:null},0,'chicken biryani')
  assert.equal(ranked[0].name,'Chicken Biryani')
  assert.equal(ranked[1].name,'Hyderabadi Chicken Biryani')
  assert.equal(ranked[2].name,'Veg Dum Biryani')
})
