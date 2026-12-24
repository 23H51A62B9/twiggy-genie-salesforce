// Only for synthetic Playwright tests. No external calls.
import {application} from '../frontend/live.mjs'
import {createServer} from 'node:https'
import {readFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {catalog} from '../frontend/server.mjs'
const r=(await catalog()).find(r=>r.id==='R023')
const accounts=new Map(),sessions=new Map(),nonce=()=>randomBytes(32).toString('hex')
async function fixture(req){
 const a=await req.json(),path=req.url.split('/v1/')[1],json=v=>Response.json(v)
 const fail=()=>Response.json({error:'UNAUTHORIZED'},{status:401})
 if(['signup','login'].includes(path)){
  const {email,passwordKey,...profile}=a
  if(path==='signup')accounts.set(email,{profile,passwordKey,items:[],version:0})
  const user=accounts.get(email)
  if(!user||user.passwordKey!==passwordKey)return fail()
  const token=nonce()
  sessions.set(token,user)
  return json({token,expiresAt:new Date(Date.now()+3600000).toISOString()})
 }
 const id=req.headers.get('X-Twiggy-User-Token'),u=sessions.get(id)
 if(!u)return fail()
 const cart=()=>({items:u.items,restaurantId:u.items.length?r.id:null,total:u.items[0]?.subtotal??0,version:u.version,defaultBudget:u.profile.budget,
 safety:{diet_ok:true,allergens_ok:true,restaurant_open:true,high_value_confirmation_required:false}})
 switch(path){
 case 'logout':sessions.delete(id);return json({signedOut:true})
 case 'profile':return json(u.profile)
 case 'profile/update':u.profile=a;return json({saved:true})
 case 'history':return json({orders:u.order?[u.order]:[]})
 case 'tools/search_restaurants':return json({restaurants:[{...r,matchingDishes:r.dishes.filter(d=>d.name.includes(a.query))}]})
 case 'tools/view_cart':return json(cart())
 case 'tools/add_to_cart':{
  const d=r.dishes.find(d=>d.id===a.dishId),subtotal=d.price*a.quantity
  if(subtotal>u.profile.budget&&(!u.budget||u.budget!==a.budget_approval_id)){
   u.budget=nonce()
   return json({code:'BUDGET_APPROVAL_REQUIRED',proposed_total:subtotal,budget:u.profile.budget,amount_exceeded:subtotal-u.profile.budget,budget_approval_id:u.budget})
  }
  u.items=[{dishId:d.id,name:d.name,quantity:a.quantity,subtotal}]
  u.version++;u.budget=null
  return json(cart())
 }
 case 'tools/preview_order':
  u.proof=nonce()
  return json({cart:cart(),safety:cart().safety,requires_high_value_confirmation:false,confirmation_id:u.proof,expiresAt:new Date(Date.now()+300000).toISOString()})
 case 'tools/place_order':
  if(!u.proof||u.proof!==a.confirmation_id)return fail()
  u.order={orderId:'A'.repeat(18),status:'PLACED',cart:cart(),createdAt:new Date().toISOString()}
  u.proof=null;u.items=[]
  return json(u.order)
 case 'tools/cancel_order':u.order.status='CANCELLED';return json(u.order)
 case 'tools/track_order':return json(u.order)
 default:return fail()
 }
}
createServer({key:readFileSync('.local-twiggy.key'),cert:readFileSync('.local-twiggy.pem')},
 application('https://127.0.0.1:4444',fixture)).listen(4444,'127.0.0.1')
