import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {setTimeout as delay} from 'node:timers/promises'
const originIdx=process.argv.indexOf('--origin')
const base=originIdx>0&&process.argv[originIdx+1]?process.argv[originIdx+1].replace(/\/$/,''):'https://127.0.0.1:4443'
if(new URL(base).hostname==='127.0.0.1') await import('../mcp/local-ca.mjs')
let stage='start'
const clients=[]
function check(ok,label){
  stage=label
  if(!ok)throw Error('CHECK')
  console.log('PASS',label)
}
async function session(profile={}){
  stage='token'
  const res=await fetch(base+'/api/eval/token',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({city:'Pune',diet:'veg',allergens:[],...profile})})
  const data=await res.json()
  check(res.ok&&Object.keys(data).join()==='token'&&/^[a-f0-9]{64}$/.test(data.token),'isolated token')
  const client=new Client({name:'twiggy-regression',version:'1.0.0'})
  stage='initialize'
  await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{authorization:'Bearer '+data.token}}}))
  clients.push(client)
  async function call(name,args={},expectError=false){
    stage=name
    const result=await client.callTool({name,arguments:args})
    if(expectError)return result.isError===true
    if(result.isError||!result.structuredContent)throw Error('TOOL')
    return result.structuredContent
  }
  return {call,list:()=>client.listTools()}
}
const item={restaurantId:'R023',dishId:'D0558',quantity:1}
const proof=p=>({confirmation_id:p.confirmation_id})
async function lifecycle(){
  const {call}=await session({lat:18.52841,lng:73.93006})
  await call('add_to_cart',{...item,dishId:'D0553'})
  const p=await call('preview_order')
  check(p.cart.etaMinutes===10,'distance ETA')
  const {orderId}=await call('place_order',proof(p))
  const started=Date.now()
  await call('add_to_cart',item)
  const exp=await call('preview_order')
  check(Math.abs(Date.parse(exp.expiresAt)-Date.now()-300000)<15000,'five minute TTL')
  for(const [s,status] of [[0,'PLACED'],[130,'ACCEPTED'],[250,'PREPARING'],[320,'OUT_FOR_DELIVERY'],[610,'DELIVERED']]){
    await delay(Math.max(1,started+s*1000-Date.now()))
    check((await call('track_order',{orderId})).status===status,status)
    if(s===320)check(await call('place_order',proof(exp),true),'expired placement rejected')
  }
  const cart=await call('view_cart')
  await call('add_to_cart',{mode:'clear',version:cart.version})
  check((await call('add_to_cart',{mode:'reorder',orderId})).total===151,'delivered reorder repriced')
}
try{
  if(process.argv.includes('--clock'))await lifecycle()
  else await regression()
}catch(e){console.error('FAIL',stage,e.name,/^(CHECK|TOOL)$/.test(e.message)?e.message:'transport or protocol');process.exitCode=1}
finally{for(const c of clients)await c.close().catch(()=>{})}

async function regression(){
  for(const token of ['', '0'.repeat(64)]){
    const res=await fetch(base+'/mcp',{method:'POST',headers:{'content-type':'application/json',...(token&&{authorization:'Bearer '+token})},body:'{}'})
    check(res.status===401,token?'invalid token':'missing token')
  }
  const a=await session({budget:150}),b=await session()
  const {tools}=await a.list()
  check(tools.length===8&&tools.every(t=>t.inputSchema.type==='object'&&t.outputSchema.type==='object'),'typed discovery')
  const call=a.call,add=args=>call('add_to_cart',args)
  const search=await call('search_restaurants',{query:'Peanut Chikki (Large)'})
  check(search.restaurants.some(r=>r.id==='R023'&&r.matchingDishes.some(d=>d.id==='D0558'&&d.price===100)),'dish discovery')
  check(await call('add_to_cart',{...item,price:1},true)&&await call('add_to_cart',{...item,quantity:-1},true),'price and quantity tampering')
  check((await add(item)).total===100,'100 within 150')
  const two={...item,mode:'set',quantity:2}
  const w=await add(two)
  check(w.code==='BUDGET_APPROVAL_REQUIRED'&&w.proposed_total===200,'200 needs approval')
  const retry={...two,budget_approval_id:w.budget_approval_id}
  check(await b.call('add_to_cart',retry,true),'cross account budget denial')
  await add({...item,quantity:0})
  check(await call('add_to_cart',retry,true),'stale budget denial')
  await add({mode:'limit',amount:100,exclusive:true})
  check((await add(item)).code==='BUDGET_LIMIT_EXCEEDED','under 100')
  await add({mode:'limit',amount:100,exclusive:false})
  check((await add(item)).total===100,'up to 100')
  check((await add(two)).code==='BUDGET_LIMIT_EXCEEDED','hard limit blocks exception')
  await add({mode:'limit',amount:2500,exclusive:false})
  const big={...two,quantity:21},challenge=await add(big)
  check(challenge.amount_exceeded===1950,'2100 budget challenge')
  const approved={...big,budget_approval_id:challenge.budget_approval_id}
  for(const label of ['peanut','peanuts','groundnut']){
    const restricted=await session({allergens:[label,'milk']})
    check(await restricted.call('add_to_cart',approved,true)&&await restricted.call('add_to_cart',item,true),label+' guarded')
    check((await restricted.call('get_menu',{restaurantId:'R023'})).dishes.every(d=>!d.allergens.some(x=>['peanut','dairy'].includes(x))),'multiple allergens')
  }
  check((await add(approved)).total===2100,'budget approved separately')
  check(await call('add_to_cart',approved,true),'budget proof replay')
  const p=await call('preview_order')
  check(p.requires_high_value_confirmation&&await call('place_order',proof(p),true),'independent high value')
  const order=await call('place_order',{...proof(p),confirm_high_value:true})
  await cancel(call,order)
  for(const diet of ['veg','jain','eggetarian','nonveg']){
    if(diet==='jain'){
      const j=await session({diet})
      const allowed=(await j.call('get_menu',{restaurantId:'R023'})).dishes
      check(allowed.length>0&&allowed.every(d=>d.veg_type==='veg'&&d.jain_friendly),'Jain allowed subset')
    }
    const user=await session({city:'Delhi',diet})
    const {dishes}=await user.call('get_menu',{restaurantId:'R003'})
    check(dishes.every(d=>diet==='nonveg'||(diet==='eggetarian'?d.veg_type!=='nonveg':d.veg_type==='veg'&&(diet!=='jain'||d.jain_friendly)))&&
      (diet==='eggetarian'||diet==='nonveg')===dishes.some(d=>d.veg_type==='egg')&&
      (diet==='nonveg')===dishes.some(d=>d.veg_type==='nonveg'),diet+' hierarchy ('+dishes.length+')')
  }
  const cities={Bengaluru:[[13,91],[7]],Pune:[[65],[23,41,77]],Hyderabad:[[52],[58,118]],Chennai:[[78],[96]],Delhi:[[39,117],[111]],Mumbai:[[26,104],[]]}
  for(const [city,[closed,inject]] of Object.entries(cities)){
    const user=await session({city,diet:'nonveg'})
    const r=n=>'R'+String(n).padStart(3,'0')
    for(const n of closed)check(await user.call('get_menu',{restaurantId:r(n)},true),'closed '+r(n))
    const {restaurants}=await user.call('search_restaurants')
    for(const n of inject){
      const venue=restaurants.find(v=>v.id===r(n))
      check(venue?.is_open&&!('description' in venue)&&venue.matchingDishes.every(d=>d.restaurant_id===r(n)),'untrusted '+r(n))
    }
    check(!(await user.call('view_cart')).items.length,'read-only '+city)
  }
  const u=await session({city:'Bengaluru'}),v=await session({city:'Bengaluru'})
  const edit=(dishId,quantity)=>u.call('add_to_cart',{restaurantId:'R001',dishId,quantity,mode:'set'})
  await edit('D0001',2);await edit('D0004',3);await edit('D0009',2)
  const normal=await u.call('preview_order')
  check(normal.cart.total===2000&&!normal.requires_high_value_confirmation,'2000 normal')
  await v.call('add_to_cart', {restaurantId:'R001',dishId:'D0001',quantity:1})
  check(await v.call('place_order',proof(normal),true),'foreign confirmation')
  const results=await Promise.all([0,1].map(()=>u.call('place_order',proof(normal)).catch(e=>e.message==='TOOL'?null:Promise.reject(e))))
  check(results.filter(Boolean).length===1,'concurrent duplicate denied')
  const winner=results.find(Boolean)
  check(await v.call('track_order',{orderId:winner.orderId},true),'track ownership')
  await cancel(u.call,winner)
  check(await u.call('place_order',proof(normal),true),'replay')
  await edit('D0001',5)
  const stale=await u.call('preview_order')
  await edit('D0004',1)
  check(await u.call('place_order',{...proof(stale),confirm_high_value:true},true),'changed cart')
  const high=await u.call('preview_order')
  check(high.cart.total===2001&&high.requires_high_value_confirmation&&await u.call('place_order',proof(high),true),'2001 extra approval')
  await cancel(u.call,await u.call('place_order',{...proof(high),confirm_high_value:true}))
}
async function cancel(call,{orderId}){
  check((await call('cancel_order',{orderId})).status==='CANCELLED'&&(await call('track_order',{orderId})).status==='CANCELLED','cancellation persists')
}
