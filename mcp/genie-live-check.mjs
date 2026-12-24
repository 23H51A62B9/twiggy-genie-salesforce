// Run against the loopback HTTPS gateway. Never print raw responses or proofs.
import {tools} from './registry.mjs'
const model=process.argv.includes('--model')
const base='https://127.0.0.1:4443/api/'
let stage='session',token
async function post(path,body){
  const res=await fetch(base+path,{method:'POST',redirect:'error',
    headers:{'content-type':'application/json',...(token&&{authorization:'Bearer '+token})},
    body:JSON.stringify(body)})
  if(!res.ok) throw Error()
  return res
}
function check(value,label){
  stage=label
  if(!value) throw Error()
  console.log('PASS',label)
}
async function ask(label,text,planned=false){
  stage=label
  const response=await post('genie',{text})
  const events=(await response.text()).trim().split('\n').map(line=>JSON.parse(line))
  const reply=events.at(-1)?.reply
  const trace=events.filter(e=>e.tool).map(e=>e.tool)
  if(!reply || trace.some(n=>!tools.some(t=>t.name===n)) ||
     JSON.stringify(trace)!==JSON.stringify(reply.executedTools) ||
     (planned&&!events.some(e=>e.status))) throw Error()
  console.log(label,trace.join(' -> '))
  return reply
}
try{
  token=(await (await post('eval/token',{city:'Pune',diet:'veg',allergens:[]})).json()).token
  if(!token) throw Error()
  const premature=await ask('premature yes','yes')
  check(!premature.order&&!premature.executedTools.includes('place_order'),'preview required')
  const question=await ask('ambiguous',model?'Please add one of those to my cart.':'make it two',model)
  check(question.text.split('?').length===2 && !question.executedTools.includes('add_to_cart'),'one clarification')
  const menu=await ask('menu',model?'Please show the menu for restaurant R023.':'menu R023',model)
  check(menu.text.includes('D0558'),'safe menu')
  const add=await ask('add',model?'I would like one large Peanut Chikki, item D0558 from R023. Add it to my cart.':'add D0558',model)
  check(add.cart?.total===100,'initial quantity')
  const edit=await ask('edit',model?'Actually, change that to two portions in total.':'make it two',model)
  check(edit.cart?.total===200,'multi-turn quantity edit')
  const p=await ask('checkout','preview')
  check(p.preview?.cart.total===200&&!p.order,'preview without placement')
  const placed=await ask('explicit yes','yes')
  check(placed.order?.status==='PLACED','placement after approval')
  try{
    const memory=await ask('G2','what did I order last time?')
    check(memory.text.includes('Peanut Chikki')&&memory.text.includes('2 x'),'session preference recall')
    const track=await ask('G3','where is my order?')
    check(track.order?.orderId===placed.order.orderId && track.order.status==='PLACED','live tracking')
  }finally{
    const before=stage
    const cancelled=await ask('cleanup','cancel order '+placed.order.orderId)
    check(cancelled.order?.status==='CANCELLED','test order cancelled')
    stage=before
  }
  console.log('PASS G1 streamed trace sequence;',model?'model planning':'command mode')
}catch{
  console.error('FAIL',stage)
  process.exitCode=1
}
