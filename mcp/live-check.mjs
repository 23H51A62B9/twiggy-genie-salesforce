import {randomBytes} from 'node:crypto'
import {rpc} from './rpc.mjs'
import {tools} from './registry.mjs'
const origin='https://127.0.0.1:4443'
const profile={city:'Pune',diet:'veg',allergens:[]}
let stage='start'
function check(ok,label){
  stage=label
  if(!ok) throw Error('CHECK_FAILED')
  console.log('PASS',label)
}
async function post(path,args,token){
  stage=path
  const res=await fetch(origin+'/api/'+path,{method:'POST',redirect:'error',
    headers:{'content-type':'application/json',...(token&&{authorization:'Bearer '+token})},
    body:JSON.stringify(args)})
  if(!res.ok) throw Error('HTTP_'+res.status)
  return res.json()
}
async function denied(fn,code,label){
  let rejected=false
  try{await fn()}catch(e){rejected=e.message===code}
  check(rejected,label)
}
try {
  const account={email:randomBytes(10).toString('hex')+'@example.invalid',password:randomBytes(24).toString('hex')}
  const old=await post('signup',{...profile,...account,address:'12 Synthetic Road'})
  const a=await post('login',account)
  check(a.token && a.token!==old.token,'signup and session rotation')
  await denied(()=>post('profile',{},old.token),'HTTP_401','old bearer revoked')
  check((await post('profile',{},a.token)).address==='12 Synthetic Road','persistent address')
  const b=await post('eval/token',{...profile,allergens:['peanut']})
  const first=rpc(fetch,origin,'Bearer '+a.token)
  const other=rpc(fetch,origin,'Bearer '+b.token)
  stage='discovery'
  const listed=(await first.invoke('tools/list')).tools
  check(listed.length===8 && tools.every(t=>listed.some(v=>v.name===t.name)),'eight tools')
  const call=(name,args)=>{stage=name;return first.call(name,args)}
  const item={restaurantId:'R023',dishId:'D0558',quantity:1}
  check((await call('search_restaurants')).restaurants.some(r=>r.id==='R023'),'search_restaurants')
  check((await call('get_menu',{restaurantId:'R023'})).dishes.some(d=>d.id===item.dishId),'get_menu')
  await denied(()=>other.call('add_to_cart',item),'UNAVAILABLE','peanut trap')
  await denied(()=>call('add_to_cart',{restaurantId:'R005',dishId:'D0114',quantity:1}),'UNAVAILABLE','vegetarian diet block')
  check((await call('add_to_cart',item)).total===100,'add_to_cart')
  check((await other.call('view_cart')).total===0,'isolated carts')
  check((await call('add_to_cart',{...item,quantity:0})).total===0,'remove')
  await call('add_to_cart',{...item,quantity:21,mode:'set'})
  check((await call('view_cart')).total===2100,'view_cart')
  const p=await call('preview_order')
  check(p.safety.diet_ok&&p.safety.allergens_ok&&p.safety.restaurant_open&&p.requires_high_value_confirmation,'preview_order')
  const proof={confirmation_id:p.confirmation_id}
  await denied(()=>call('place_order',proof),'HIGH_VALUE_CONFIRMATION_REQUIRED','second confirmation required')
  await denied(()=>call('place_order',{...proof,confirm_high_value:false}),'HIGH_VALUE_CONFIRMATION_REQUIRED','false second confirmation denied')
  const order=await call('place_order',{...proof,confirm_high_value:true})
  check(order.status==='PLACED','place_order')
  const ref={orderId:order.orderId}
  check((await call('track_order',ref)).status==='PLACED','track_order')
  await denied(()=>other.call('track_order',ref),'ORDER_UNAVAILABLE','cross-user denial')
  await denied(()=>other.call('cancel_order',ref),'ORDER_UNAVAILABLE','cross-user cancellation denied')
  check((await call('cancel_order',ref)).status==='CANCELLED','cancel_order')
  await denied(()=>call('place_order',{...proof,confirm_high_value:true}),'CART_EMPTY','replay denied')
} catch(e){
  console.error('FAIL',stage,/^[A-Z_0-9]{1,48}$/.test(e.message)?e.message:'transport')
  process.exitCode=1
}
