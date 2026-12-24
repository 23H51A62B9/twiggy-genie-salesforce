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
