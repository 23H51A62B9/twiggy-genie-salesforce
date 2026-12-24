import {budgetMessage,countdown,currentStage,stages,stageLabel,toolNames,client as offline,createSession, matches, put, ready, approve, validChoices} from './client.mjs'
const client=globalThis.document?.documentElement?.dataset.connected==='true'?createSession():offline
const $=selector=>document.querySelector(selector)
const all=selector=>document.querySelectorAll(selector)
const node=(tag,value)=>put(document.createElement(tag),value)
function action(label,run){
  const b=node('button',label)
  b.type='button'
  b.onclick=run
  return b
}
let live=false
const cities=['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune']
for(const city of cities){
  $('#city').add(new Option(city))
  $('#preferences select').add(new Option(city))
}
for(const a of ['peanut','tree_nut','egg','gluten','dairy','shellfish','soy','none']){
  const label=document.createElement('label'), box=document.createElement('input')
  box.type='checkbox'
  box.name='allergens'
  box.value=a
  label.append(box,' '+a.replace('_',' '))
  $('#allergies').append(label)
}
for(const idea of ['A light Jain lunch','Something under ₹300','A mild dinner']){
  $('#ideas').append(action(idea,()=>{
    $('textarea').value=idea
    $('textarea').focus()
  }))
}
let second=false, rows=[], cuisine='', busy=false, cart, preview, order, thread, timer
const message=s=>put($('#notice'),s)
const money=n=>'₹'+n.toLocaleString('en-IN')
const checked=id=>$(id).checked
function controls(){
  for(const b of all('.remote')) b.disabled=!live || busy
  $('#chat button').disabled=!live || !client.genieAvailable || busy
  $('#preferences button').disabled=$('#login button').disabled=!client.connected || busy || live
  $('#login').hidden=!client.connected || live
  $('#registration').hidden=$('#registration').disabled=!client.connected || live
  $('#quote').disabled=!live || busy || !cart?.items.length
  $('#change').disabled=!live || busy || !preview
  $('#place').disabled=!live || busy || !ready(preview,cart?.version)
  $('#cancelCheck').disabled=!live || busy || order?.status!=='PLACED'
  $('#cancel').disabled=$('#cancelCheck').disabled || !checked('#cancelCheck')
}
function page(name){
  $('dialog').close()
  for(const section of all('section')) section.hidden=section.id!==name
  for(const b of all('nav button')) b.setAttribute('aria-current',b.dataset.page===name?'page':'false')
  const heading=$('#'+name+' h1')
  heading.tabIndex=-1
  heading.focus() // Move the keyboard starting point to the selected view.
  window.scrollTo(0,0)
}
for(const b of all('[data-page]')) b.onclick=()=>{
  page(b.dataset.page)
  if(live && !busy && b.dataset.page==='Cart'){
    showCart(null)
    request('view_cart',{},showCart)
  }
}
async function request(op,input,done,onEvent){
  if((!live && !['signup','login'].includes(op)) || !client.connected || busy) return
  busy=true
  controls()
  message('Working…')
  try{
    const result=op==='checkout'?await approve(client,input.p,input.version,input.second):await client.call(op,input,onEvent)
    const warning=result?.order?.code?result.order:result
    if(['BUDGET_APPROVAL_REQUIRED','BUDGET_LIMIT_EXCEEDED'].includes(warning?.code)){
      resetPreview()
      message(budgetMessage(warning))
      if(warning.code==='BUDGET_APPROVAL_REQUIRED' && warning.budget_approval_id &&
          ['add_to_cart','preview_order'].includes(op) && !input.budget_approval_id){
        const button=action('Approve ₹'+warning.proposed_total+' for this cart only',()=>{
          if(busy)return
          button.disabled=true
          request(op,{...input,budget_approval_id:warning.budget_approval_id},done)
        })
        $('#notice').append(button)
      }
      return
    }
    message('')
    done(result)
  } catch {
    message(['checkout','cancel_order','add_to_cart'].includes(op)?
      'Result unknown. Check your cart or order status before trying again.':
      'Request unavailable. Check your details and try again.')
  } finally {
    busy=false
    controls()
  }
}
function menu(r){
  function display(dishes){
    put($('#title'),r.name)
    put($('#hint'),live?'Check dish details before adding.':$('#warning').textContent)
    const list=$('#menu')
    list.replaceChildren()
    if(!dishes.length) put(list,'No dishes available.')
    for(const d of dishes){
      const row=document.createElement('article')
      const add=action('Add',()=>{
        $('dialog').close()
        resetPreview()
        request('add_to_cart',{restaurantId:r.id,dishId:d.id,quantity:1},result=>{
          showCart(result)
          page('Cart')
        })
      })
      add.disabled=!live || !r.is_open
      add.setAttribute('aria-label','Add '+d.name)
      row.append(node('strong',d.name+' · '+money(d.price)),add,
        node('p',d.veg_type+' · Listed allergens: '+(d.allergens?.join(', ') || 'none listed')))
      list.append(row)
    }
    $('dialog').showModal()
  }
  if(live) request('get_menu',{restaurantId:r.id},result=>display(result.dishes))
  else display(r.dishes)
}
function draw(items){
  const grid=$('#grid')
  grid.replaceChildren()
  put($('#results'),items.length+' found')
  if(!items.length) grid.append(node('p','No matches. Try another dish or clear your filters.'))
  for(const r of items){
    const card=action('',()=>{if(!busy) menu(r)})
    card.className='card'
    card.disabled=!r.is_open
    const art=node('span',({'South Indian':'🥘',Desserts:'🍨','Street Food':'🥙',Chinese:'🍜','North Indian':'🍛'})[r.cuisine]||'🍽️')
    art.setAttribute('aria-hidden','true')
    const info=document.createElement('span')
    info.append(node('strong',r.name),node('small',r.cuisine+' · '+'₹'.repeat(r.price_band)),
      node('small','★ '+r.rating+'   ·   '+(r.is_open?'View menu →':'Closed')))
    card.append(art,info)
    grid.append(card)
  }
}
function search(){
  const query=$('#search input').value
  if(live) return request('search_restaurants',{query,...(cuisine&&{filters:{cuisine}})},result=>draw(result.restaurants))
  draw(matches(rows,$('#city').value,query,cuisine))
}
for(const type of ['','South Indian','North Indian','Chinese','Street Food','Desserts','Healthy','Biryani','Seafood']){
  const b=action(type||'All cuisines',()=>{
    cuisine=type
    for(const chip of all('#filters button')) chip.setAttribute('aria-pressed',String(chip===b))
    search()
  })
  b.setAttribute('aria-pressed',String(!type))
  $('#filters').append(b)
}
$('#city').onchange=search
$('#search').onsubmit=e=>{e.preventDefault();search()}
$('#search input').oninput=()=>{if(!live) search()}
async function start(){
  put($('#results'),'Loading…')
  if(live){
    put($('#connection'),'Signed in')
    put($('#availability'),client.genieAvailable?'Review your cart before confirming.':'Draft only. Genie is unavailable.')
    $('dialog').close()
    $('#menu').replaceChildren()
    $('#filters').hidden=$('#city').parentElement.hidden=$('#warning').hidden=true
    $('#grid').replaceChildren()
    return request('profile',{},p=>{
      const fields=$('#preferences').elements
      put($('#draft'),p.address?'Delivery to '+p.address:'No delivery address')
      fields.city.value=p.city
      fields.diet.value=p.diet
      fields.budget.value=p.budget??''
      for(const box of all('#allergies input')) box.checked=p.allergens.length?p.allergens.includes(box.value):box.value==='none'
      put($('#results'),'Search to browse '+p.city)
    })
  }
  try{
    const reference=await client.reference()
    if(live) return
    rows=reference
    search()
  } catch {
    put($('#results'),'Catalogue unavailable')
    $('#grid').replaceChildren(action('Retry',start))
  }
}
if(client.connected){
  put($('#connection'),'Sign in to start')
  put($('#availability'),'Sign in, then try find dosa or preview.')
}
if(client.connected) put($('#draft'),'Enter a delivery address and your preferences. Cross-contact safety cannot be guaranteed.')
function signedIn(){
  live=true
  rows=[]
  for(const input of all('#preferences input,#preferences select')) input.disabled=true
  setTimeout(start,0)
}
$('#login').onsubmit=e=>{
  e.preventDefault()
  const data=new FormData(e.target)
  e.target.elements.password.value=''
  request('login',{email:data.get('email'),password:data.get('password')},signedIn)
}
$('#preferences').onsubmit=e=>{
  e.preventDefault()
  const data=new FormData(e.target), choices=data.getAll('allergens')
  if(!validChoices(choices)) return message('Choose allergens or select none on its own.')
  const lat=data.get('lat'),lng=data.get('lng')
  if(Boolean(lat)!==Boolean(lng)) return message('Enter both coordinates or leave both blank.')
  e.target.elements.password.value=''
  request('signup',{email:data.get('email'),password:data.get('password'),address:data.get('address'),...(lat?{lat:Number(lat),lng:Number(lng)}:{}),city:data.get('city'),diet:data.get('diet'),allergens:choices.includes('none')?[]:choices,
    ...(data.get('budget')?{budget:Number(data.get('budget'))}:{})},signedIn)
}
$('#chat').onsubmit=e=>{
  e.preventDefault()
  if(!live || !client.genieAvailable || busy) return
  const box=$('textarea'), text=box.value.trim()
  if(!text) return message('Enter a message.')
  showCart(null)
  $('#welcome img').hidden=true
  put($('#Genie h1'),'Chat with Genie')
  $('#welcome p').hidden=true
  $('#ideas').hidden=true
  const prompt=node('p','You · '+text)
  prompt.className='request'
  $('#turns').append(prompt)
  const progress=node('small','Checking your cart...')
  $('#turns').append(progress)
  request('genie',{thread,text},reply=>{
    thread=reply.thread
    const steps=toolNames(reply.executedTools)
    $('#turns').append(node('small',steps.length?'Tool steps · '+steps.join(' → '):'Tool steps unavailable'),
      node('p','Genie · '+reply.text))
    if(box.value.trim()===text) box.value=''
    box.focus()
    // Only structured adapter results can populate checkout.
    if(reply.cart) showCart(reply.cart)
    if(reply.preview && reply.cart) review(reply.preview)
    if(reply.order) showOrder(reply.order)
  },event=>put(progress,event.tool?'Calling '+event.tool:event.status)).finally(()=>progress.remove())
}
function lines(target,data,withTotal=true){
  target.replaceChildren()
  for(const line of data.items) target.append(node('p',line.quantity+' × '+line.name+' · '+money(line.subtotal)))
  if(withTotal) target.append(node('strong','Total '+money(data.total)))
}
function overview(data){
  for(const key of ['diet_ok','allergens_ok','restaurant_open']){
    const flag=data?.items?.length?data.safety?.[key]:undefined
    put($('#'+key),flag===true?'Checked':flag===false?'Blocked':'Unknown')
  }
  put($('#itemTitle'),'Your cart')
  if(data?.items.length) lines($('#overview'),data,false)
  else put($('#overview'),data?'Your cart is empty.':'No verified items')
  put($('#total'),data?money(data.total):'—')
}
function showCart(data){
  resetPreview()
  cart=data
  if(data?.items?.length){
    if(data.spendingLimit!=null && data.total>data.spendingLimit-Number(data.exclusive))
      message('Above your hard spending limit. Reduce the cart before checkout.')
    else if(data.defaultBudget!=null && data.total>data.defaultBudget)
      message('Cart total '+money(data.total)+' exceeds your profile budget of '+money(data.defaultBudget)+'.')
  }
  overview(data)
  put($('#count'),data?.items.length??'')
  if(!data) put($('#basket'),'Open Cart to refresh.')
  else if(!data.items.length) put($('#basket'),'Your cart is empty.')
  else {
    lines($('#basket'),data)
    for(const line of data.items){
      const change=quantity=>{
        if(busy || cart!==data) return
        resetPreview()
        request('add_to_cart',{restaurantId:data.restaurantId,dishId:line.dishId,quantity,mode:'set'},showCart)
      }
      const row=node('p',line.name+' ')
      row.append(action('Decrease',()=>change(line.quantity-1)),action('Remove',()=>change(0)))
      if(line.quantity<99) row.append(action('Increase',()=>change(line.quantity+1)))
      $('#basket').append(row)
    }
  }
}
function resetPreview(){
  clearInterval(timer)
  preview=null
  second=false
  put($('#place'),'Yes, place order')
  put($('#approval'),'Orders above ₹2,000 require a second approval.')
  put($('#summary'),'No verified preview yet.')
  put($('#expiry'),'—')
  controls()
}
function review(p,reconfirm=false){
  if(!ready(p,cart?.version)) return message('Preview denied or expired. Refresh your cart.')
  preview=p
  second=reconfirm
  overview(p.cart)
  lines($('#summary'),p.cart)
  $('#summary').append(node('p','ETA '+(p.cart.etaMinutes==null?'unknown':p.cart.etaMinutes+' min')))
  put($('#place'),second?'Approve again and place order':p.requires_high_value_confirmation?'Confirm order':'Yes, place order')
  put($('#approval'),second?'Please approve '+money(p.cart.total)+' again to place this order.':p.requires_high_value_confirmation?'A second approval will be required.':'Confirm only if these details are correct.')
  function tick(){
    const left=countdown(p.expiresAt)
    if(left==='Expired'){
      resetPreview()
      message('Preview expired. Request a new preview.')
    } else put($('#expiry'),left)
  }
  timer=setInterval(tick,1000)
  tick()
  $('#review h2').focus()
}
$('#change').onclick=()=>{
  resetPreview()
  $('textarea').focus()
}
$('#quote').onclick=()=>{
  resetPreview()
  request('preview_order',{},review)
}
$('#cancelCheck').onchange=controls
$('#place').onclick=()=>{
  if(!live || busy || !ready(preview,cart?.version)) return
  const payload={p:preview,version:cart.version,second}
  resetPreview()
  request('checkout',payload,result=>{
    if(result.next) return review(result.next,true)
    showCart(null)
    showOrder(result.order)
    $('#tracking').tabIndex=-1
    $('#tracking').focus()
  })
}
function showOrder(result){
  order=result
  if(!cart?.items.length){
    overview(order?.cart ?? cart)
    if(order?.cart) put($('#itemTitle'),'Order items')
  }
  $('#cancelCheck').checked=false
  put($('#status'),order?[order.orderId,order.status,order.cart?.etaMinutes!=null?order.cart.etaMinutes+' min':null].filter(Boolean).join(' · '):'No order loaded')
  put($('#tracking'),order?'Last reported · '+$('#status').textContent:'No verified order')
  const index=currentStage(order?.status)
  const progress=$('#progress')
  progress.hidden=index<0
  progress.replaceChildren()
  if(index>=0) stages.forEach((code,i)=>{
    const step=node('li',stageLabel(code,order.status))
    if(i===index) step.setAttribute('aria-current','step')
    progress.append(step)
  })
  if(order) $('#track input').value=order.orderId
  controls()
}
$('#track input').oninput=()=>showOrder(null)
$('#track').onsubmit=e=>{
  e.preventDefault()
  const id=$('#track input').value.trim()
  if(!id) return message('Enter an order ID.')
  showOrder(null)
  request('track_order',{orderId:id},showOrder)
}
$('#cancel').onclick=()=>{
  if($('#cancel').disabled) return
  const id=order.orderId
  showOrder(null)
  request('cancel_order',{orderId:id},showOrder)
}
page(client.connected?'Profile':'Genie')
resetPreview()
start()
