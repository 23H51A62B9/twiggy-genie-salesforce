import {VOICE_LABELS,budgetMessage,buildSpeechQueue,countdown,currentStage,detectSpeechLang,micErrorMessage,pickVoice,resolveMicLang,stages,stageLabel,toolNames,client as offline,createSession, matches, put, ready, approve, validChoices} from './client.mjs'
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
let live=false,registering=false,activeFilters={}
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
function timeOfDayIdeas(hour=new Date().getHours()){
  if(hour>=5&&hour<11) return {label:'Morning picks',ideas:['A light South Indian breakfast under ₹200','Sweet dessert under ₹150','Kuch mild Veg breakfast dikhao']}
  if(hour>=11&&hour<16) return {label:'Lunch picks',ideas:['A light Jain lunch','North Indian lunch under ₹250','Kuch Veg lunch dikhao under ₹200']}
  if(hour>=16&&hour<19) return {label:'Evening snack picks',ideas:['Street Food snacks under ₹150','Something sweet under ₹200','Chaat ya dessert dikhao']}
  return {label:'Dinner picks',ideas:['A mild dinner under ₹300','Something under ₹300','Biryani ya Chinese dinner dikhao']}
}
const {label:mealLabel,ideas:mealIdeas}=timeOfDayIdeas()
const ideaHeader=node('small',mealLabel+' · ')
$('#ideas').append(ideaHeader)
for(const idea of mealIdeas){
  $('#ideas').append(action(idea,()=>{
    $('textarea').value=idea
    autoGrowTextarea()
    syncSendButton()
    $('textarea').focus()
  }))
}
let second=false, rows=[], cuisine='', busy=false, cart, preview, order, thread, timer
let lastSpokenText='', cachedVoices=[], speakGen=0, speechPaused=false
function loadVoices(){
  const synth=globalThis.speechSynthesis
  if(!synth?.getVoices) return []
  const list=synth.getVoices()
  if(Array.isArray(list)&&list.length) cachedVoices=list
  return cachedVoices
}
function updateTtsButtons(speaking=false){
  const showReplay=Boolean(globalThis.speechSynthesis && lastSpokenText)
  if($('#ttsReplay')) $('#ttsReplay').hidden=!showReplay
  if($('#ttsPause')){
    $('#ttsPause').hidden=!speaking
    put($('#ttsPause'),speechPaused?'▶ Resume':'⏸ Pause')
  }
  if($('#ttsStop')) $('#ttsStop').hidden=!speaking
  if($('#ttsBar')) $('#ttsBar').hidden=!(showReplay||speaking)
}
function stopSpeech(){
  speakGen++
  speechPaused=false
  globalThis.speechSynthesis?.cancel?.()
  updateTtsButtons(false)
}
function speakText(rawText,opts={}){
  const synth=globalThis.speechSynthesis
  if(!synth) return false
  const text=String(rawText??'').trim()
  if(!text) return false
  lastSpokenText=text
  if(opts.force!==true && !checked('#tts')){
    updateTtsButtons(false)
    return false
  }
  const voices=loadVoices()
  const queue=buildSpeechQueue(text)
  if(!queue.length) return false
  const missingLangs=[...new Set(queue.map(q=>q.lang).filter(l=>l!=='en-IN'&&!pickVoice(voices,l)))]
  const playable=queue.filter(q=>q.lang==='en-IN'||pickVoice(voices,q.lang))
  if(missingLangs.length){
    const labels=missingLangs.map(l=>VOICE_LABELS[l]??l).join(', ')
    if(!playable.length){
      stopSpeech()
      message('No native '+labels+' voice is available on this device. Install the language voice in your OS/browser settings or read the reply above.')
      return false
    }
    message('No '+labels+' voice installed on this device; speaking available language parts only.')
  }
  stopSpeech()
  const gen=speakGen
  let idx=0
  const next=()=>{
    if(gen!==speakGen || idx>=playable.length){
      if(gen===speakGen) updateTtsButtons(false)
      return
    }
    const item=playable[idx++]
    const voice=pickVoice(voices,item.lang)
    const spoken=new SpeechSynthesisUtterance(item.text)
    spoken.lang=voice?.lang??item.lang
    if(voice) spoken.voice=voice
    spoken.onend=next
    spoken.onerror=()=>{
      if(gen!==speakGen) return
      updateTtsButtons(false)
      message('Audio playback failed for '+(VOICE_LABELS[item.lang]??item.lang)+'. Please read the reply above.')
    }
    updateTtsButtons(true)
    synth.speak(spoken)
  }
  next()
  return true
}
const message=s=>{
  const el=$('#notice')
  put(el,s)
  if(s && s!=='Working…') el.scrollIntoView?.({block:'nearest'})
}
const money=n=>'₹'+n.toLocaleString('en-IN')
const checked=id=>$(id).checked
function syncSendButton(){
  const submit=$('#chat button[type=submit]')
  if(!submit) return
  const hasText=Boolean($('textarea')?.value?.trim())
  submit.disabled=!live || !client.genieAvailable || busy || !hasText
}
function autoGrowTextarea(){
  const box=$('textarea')
  if(!box || !box.style) return
  box.style.height='auto'
  const next=Math.min(150,Math.max(36,box.scrollHeight||36))
  box.style.height=next+'px'
}
function controls(){
  for(const b of all('#search button,#filters button,nav [data-page]')) b.disabled=busy
  for(const b of all('.remote')) b.disabled=!live || busy
  syncSendButton()
  $('#preferences .primary').disabled=$('#preferences button').disabled=!client.connected || busy
  $('#login .primary').disabled=$('#login button').disabled=!client.connected || busy || live
  $('#logout').hidden=!live
  $('#signin').setAttribute('aria-pressed',String(!registering))
  $('#register').setAttribute('aria-pressed',String(registering))
  $('#restart').hidden=!live
  $('#tabs').hidden=!client.connected || live
  if($('#demoCard')) $('#demoCard').hidden=!client.connected || live
  if($('#mcpConnect')) $('#mcpConnect').hidden=!client.connected
  $('#preferences').hidden=client.connected && !live && !registering
  $('#addressLabel').hidden=!client.connected
  put($('#preferences .primary'),live?'Save preferences':'Create account')
  $('#login').hidden=!client.connected || live || registering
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
  if(live && !busy && b.dataset.page==='Orders') loadOrders()
  if(live && !busy && b.dataset.page==='Discover') search()
  if(live && !busy && b.dataset.page==='Cart'){
    showCart(null)
    request('view_cart',{},showCart)
  }
}
async function request(op,input,done,onEvent){
  if((!live && !['signup','login','profile','demo'].includes(op)) || !client.connected || busy) return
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
  } catch (error) {
    if(error.expired){
      if(live) location.reload()
      else message('Sign in to continue.')
      return
    }
    if(error.safe)return message(error.message)
    message(['checkout','cancel_order','add_to_cart'].includes(op)?
      'Result unknown. Check your cart or order status before trying again.':
      'Service temporarily unavailable. Please try again.')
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
  if(live) request('get_menu',{restaurantId:r.id,filters:activeFilters},result=>display(result.dishes))
  else display(r.dishes)
}
$('#clearFilters').onclick=()=>{
  $('#search').reset()
  for(const el of all('#refine input,#refine select')){
    if(el.type==='checkbox')el.checked=false
    else if(el.tagName==='SELECT')el.selectedIndex=0
    else el.value=''
  }
  $('#filters button').click()
}
function draw(items){
  const grid=$('#grid')
  grid.replaceChildren()
  put($('#results'),items.length+' found')
  if(!items.length) grid.append(node('p','No matches. Try another dish or clear your filters.'),action('Reset search',()=>{
    $('#search input').value=''
    for(const el of all('#refine input,#refine select')){
      if(el.type==='checkbox')el.checked=false
      else if(el.tagName==='SELECT')el.selectedIndex=0
      else el.value=''
    }
    $('#filters button').click()
  }))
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
    if(!live){grid.append(card);continue}
    const group=document.createElement('div')
    group.append(card)
    if(live)for(const d of r.matchingDishes??[]) group.append(dishCard(d,r))
    grid.append(group)
  }
}
function search(){
  const query=$('#search input').value
  if(live){
    const filters=cuisine?{cuisine}:{}
    for(const k of ['minPrice','maxPrice','minRestaurantRating','maxSpice','maxEtaMinutes','diet']){
      const el=$('#'+k)
      if(!el.reportValidity()) return
      if(el.value) filters[k]=k==='diet'?el.value:Number(el.value)
    }
    filters.excludeAllergens=Array.from(all('#exclude input:checked'),e=>e.value)
    return request('search_restaurants',{query:query.trim(),filters},result=>{
      activeFilters=filters
      const rank=d=>({Price:d.price,Fastest:d.etaMinutes??Infinity,Rating:-d.rating}[$('#sort').value]??-d.rating)
      for(const r of result.restaurants)r.matchingDishes?.sort((a,b)=>rank(a)-rank(b))
      const score=r=>r.matchingDishes?.length?rank(r.matchingDishes[0]):-r.rating
      draw(result.restaurants.sort((a,b)=>score(a)-score(b)))
    })
  }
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
async function loadWeatherIdea(city){
  if(!client.connected||!city) return
  try{
    const w=await client.call('weather',{city})
    if(!w?.available||!w.idea) return
    const existing=document.querySelector('#weatherIdea')
    if(existing) existing.remove()
    const chip=action(w.label+' '+w.tempC+'°C · '+w.idea,()=>{
      $('textarea').value=w.idea+' in '+city
      autoGrowTextarea()
      syncSendButton()
      $('textarea').focus()
    })
    chip.id='weatherIdea'
    $('#ideas').append(chip)
  }catch{}
}
async function start(){
  put($('#results'),'Loading…')
  if(live){
    put($('#connection'),'Signed in')
    put($('#availability'),client.genieAvailable?'Review your cart before confirming.':'Draft only. Genie is unavailable.')
    $('dialog').close()
    $('#menu').replaceChildren()
    $('#refine').hidden=false
    $('#city').parentElement.hidden=$('#warning').hidden=true
    $('#grid').replaceChildren()
    return request('profile',{},p=>{
      const fields=$('#preferences').elements
      put($('#draft'),p.address?'Delivery to '+p.address:'No delivery address')
      fields.address.value=p.address??''
      fields.lat.value=p.lat??''
      fields.lng.value=p.lng??''
      put($('#connection'),p.city+' · Signed in')
      fields.city.value=p.city
      fields.diet.value=p.diet
      fields.budget.value=p.budget??''
      for(const box of all('#allergies input')) box.checked=p.allergens.length?p.allergens.includes(box.value):box.value==='none'
      put($('#results'),'Search to browse '+p.city)
      loadWeatherIdea(p.city)
      setTimeout(()=>request('view_cart',{},showCart),0)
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
  page('Genie')
  $('#turns').replaceChildren()
  cuisine=''
  for(const chip of all('#filters button'))chip.setAttribute('aria-pressed',String(chip.textContent==='All cuisines'))
  activeFilters={}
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
  if(!data.get('address')?.trim()) return message('Enter your delivery address.')
  request(live?'profile/update':'signup',{...(!live&&{email:data.get('email'),password:data.get('password')}),address:data.get('address').trim(),...(lat?{lat:Number(lat),lng:Number(lng)}:{}),city:data.get('city'),diet:data.get('diet'),allergens:choices.includes('none')?[]:choices,
    ...(data.get('budget')?{budget:Number(data.get('budget'))}:{})},signedIn)
}
const activityLabels={
  view_cart:'Checking your cart',search_restaurants:'Finding matching dishes',
  get_menu:'Checking menu and preferences',add_to_cart:'Updating your cart',
  preview_order:'Preparing your order summary',place_order:'Submitting your confirmed order',
  track_order:'Checking delivery progress',cancel_order:'Requesting cancellation'
}
const statuses={PLACED:'Order received',ACCEPTED:'Restaurant confirmed',PREPARING:'Being prepared',
  OUT_FOR_DELIVERY:'On the way',DELIVERED:'Delivered',CANCELLED:'Cancelled'}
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
  for(const old of all('#turns article button'))old.disabled=true
  const progress=document.createElement('div')
  progress.className='thinking'
  const progressText=node('span','Checking your cart...')
  const dots=document.createElement('span')
  dots.className='dots'
  for(let i=0;i<3;i++) dots.append(document.createElement('i'))
  progress.append(dots,progressText)
  $('#turns').append(progress)
  request('genie',{thread,text},reply=>{
    thread=reply.thread
    const steps=toolNames(reply.executedTools)
    const activity=document.createElement('details')
    activity.append(node('summary','Activity · '+steps.length+' steps'))
    activity.append(node('small',steps.map(step=>activityLabels[step]+' · '+step).join(' → ')))
    $('#turns').append(activity,
      node('p','Genie · '+reply.text))
    for(const d of reply.choices??[]) $('#turns').append(dishCard(d,d.restaurant,reply.portions))
    $('#turns').scrollTop=$('#turns').scrollHeight
    if(box.value.trim()===text){box.value='';autoGrowTextarea();syncSendButton()}
    if(!reply.preview)box.focus()
    // Only structured adapter results can populate checkout.
    if(reply.cart) showCart(reply.cart)
    if(reply.budgetChallenge){
      resetPreview()
      const w=reply.budgetChallenge
      message(budgetMessage(w))
      if(w.code==='BUDGET_APPROVAL_REQUIRED' && w.budget_approval_id){
        const btn=action('Approve ₹'+w.proposed_total+' for this cart only',()=>{
          if(busy) return
          btn.disabled=true
          request('genie',{thread,text:'approve budget'},approved=>{
            thread=approved.thread
            $('#turns').append(node('p','Genie · '+approved.text))
            if(approved.cart) showCart(approved.cart)
            if(approved.preview && approved.cart) review(approved.preview)
          })
        })
        btn.className='budget-approve'
        $('#notice').append(btn)
      }
    } else if(reply.preview && reply.cart) review(reply.preview)
    if(reply.order) showOrder(reply.order)
    if(reply.text) speakText(reply.text)
  },event=>put(progressText,event.tool?(activityLabels[event.tool]??'Working…'):event.status)).finally(()=>progress.remove?.())
}
function lines(target,data,withTotal=true){
  target.replaceChildren()
  for(const line of data.items) target.append(node('p',line.quantity+' × '+line.name+' · '+money(line.subtotal)))
  if(withTotal) target.append(node('strong','Total '+money(data.total)))
}
function overview(data){
  for(const key of ['diet_ok','allergens_ok','restaurant_open']){
    const flag=data?.items?.length?data.safety?.[key]:undefined
    const el=$('#'+key)
    put(el,flag===true?'Checked':flag===false?'Blocked':'Unknown')
    el.setAttribute?.('data-state',flag===true?'ok':flag===false?'bad':'unknown')
  }
  $('#quote').hidden=false
  const cap=data?.spendingLimit!=null?data.spendingLimit-Number(Boolean(data.exclusive)):data?.defaultBudget
  $('#budgetMeter').hidden=cap==null
  if(cap!=null){
    $('#spent').max=Math.max(1,cap)
    $('#spent').value=data.total
    put($('#available'),money(data.total)+' of '+money(cap)+' · '+money(Math.abs(cap-data.total))+(data.total>cap?' over budget':' remaining'))
  }
  put($('#itemTitle'),'Your cart')
  if(data?.items.length) lines($('#overview'),data,false)
  else put($('#overview'),data?'Your cart is empty.':'No verified items')
  put($('#total'),data?money(data.total):'—')
}
function popEl(el){
  if(!el?.classList) return
  el.classList.remove('cart-pop')
  void el.offsetWidth
  el.classList.add('cart-pop')
}
function showCart(data){
  const prevTotal=cart?.total
  resetPreview()
  cart=data
  if(data?.items?.length){
    if(data.spendingLimit!=null && data.total>data.spendingLimit-Number(data.exclusive))
      message('Above your hard spending limit. Reduce the cart before checkout.')
    else if(data.defaultBudget!=null && data.total>data.defaultBudget)
      message('Cart total '+money(data.total)+' exceeds your profile budget of '+money(data.defaultBudget)+'.')
  }
  overview(data)
  put($('#count'),data?.items.reduce((n,i)=>n+i.quantity,0)||'')
  if(data && prevTotal!==undefined && prevTotal!==data.total){
    popEl($('#total'))
    popEl($('#count'))
  }
  if(!data) put($('#basket'),'Open Cart to refresh.')
  else if(!data.items.length) put($('#basket'),'Your cart is empty.')
  else {
    lines($('#basket'),data)
    if(data.defaultBudget!=null)$('#basket').append(node('p','Budget remaining '+money(data.defaultBudget-data.total)))
    $('#basket').append(action('Clear cart',()=>request('add_to_cart',{mode:'clear',version:data.version},showCart)))
    for(const line of data.items){
      const change=quantity=>{
        if(busy || cart!==data) return
        resetPreview()
        request('add_to_cart',{restaurantId:data.restaurantId,dishId:line.dishId,quantity,mode:'set'},showCart)
      }
      const row=node('p',line.name+' ')
      row.append(action('Find a replacement',()=>{
        page('Genie')
        $('textarea').value='Replace '+line.name+' with something cheaper'
        $('textarea').focus()
      }))
      row.append(action('Decrease',()=>change(line.quantity-1)),action('Remove',()=>change(0)))
      if(line.quantity<99) row.append(action('Increase',()=>change(line.quantity+1)))
      $('#basket').append(row)
    }
  }
}
function resetPreview(){
  clearInterval(timer)
  $('#review').hidden=true
  $('#review').classList?.remove('high-value')
  $('#confirmationWindow').hidden=true
  preview=null
  second=false
  put($('#place'),'Yes, place order')
  put($('#approval'),'Orders above ₹2,000 require a second approval.')
  put($('#summary'),'No verified preview yet.')
  put($('#expiry'),'—')
  put($('#remaining'),'')
  const bar=$('#expiryBar')
  if(bar?.style) bar.style.width='100%'
  controls()
}
function review(p,reconfirm=false){
  if(!ready(p,cart?.version)) return message('Preview denied or expired. Refresh your cart.')
  $('#review').hidden=false
  $('#review').classList?.toggle('high-value',Boolean(reconfirm||p.requires_high_value_confirmation))
  if(p.cart.defaultBudget!=null&&p.cart.total>p.cart.defaultBudget)message('Above your default budget. This preview still needs your order confirmation.')
  $('#confirmationWindow').hidden=false
  preview=p
  second=reconfirm
  overview(p.cart)
  lines($('#summary'),p.cart)
  $('#summary').append(node('p',$('#draft').textContent))
  $('#summary').append(node('p','ETA '+(p.cart.etaMinutes==null?'unknown':p.cart.etaMinutes+' min')))
  put($('#place'),second?'Approve again and place order':p.requires_high_value_confirmation?'Confirm order':'Yes, place order')
  put($('#approval'),second?'Please approve '+money(p.cart.total)+' again to place this order.':p.requires_high_value_confirmation?'A second approval will be required.':'Confirm only if these details are correct.')
  function tick(){
    const left=countdown(p.expiresAt)
    if(left==='Expired'){
      resetPreview()
      message('Preview expired. Request a new preview.')
    } else {
      put($('#expiry'),left)
      put($('#remaining'),left)
      const bar=$('#expiryBar')
      if(bar?.style){
        const pct=Math.max(0,Math.min(100,Math.round(((Date.parse(p.expiresAt)-Date.now())/300000)*100)))
        bar.style.width=pct+'%'
      }
    }
  }
  timer=setInterval(tick,1000)
  tick()
  $('#review h2').focus()
  $('#review').scrollIntoView({block:'center'})
}
$('#change').onclick=()=>{
  resetPreview()
  request('genie',{thread,text:'cancel preview'},reply=>{thread=reply.thread;showCart(reply.cart)})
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
    if(order?.cart){
      put($('#itemTitle'),'Order #'+order.orderId.slice(-6))
      $('#quote').hidden=true
      $('#budgetMeter').hidden=true
      $('#confirmationWindow').hidden=true
    }
  }
  $('#cancelCheck').checked=false
  put($('#status'),order?['#'+order.orderId.slice(-6),statuses[order.status]??order.status,order.cart?.etaMinutes!=null?order.cart.etaMinutes+' min':null].filter(Boolean).join(' · '):'No order loaded')
  if(order){
    const details=node('details','')
    details.append(node('summary','Order details'),node('small',order.status+' · '+order.orderId))
    $('#status').append(details)
  }
  put($('#tracking'),order?'Last reported · '+$('#status').firstChild.textContent:'No verified order')
  if(order){
    const detail=node('details','')
    detail.append(node('summary','Status code'),node('small',order.status))
    $('#tracking').append(detail)
  }
  const index=currentStage(order?.status)
  const progress=$('#progress')
  progress.hidden=index<0
  progress.replaceChildren()
  if(index>=0) stages.forEach((code,i)=>{
    const step=node('li',statuses[code]??stageLabel(code,order.status))
    if(i<index) step.setAttribute('data-done','true')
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
  request('cancel_order',{orderId:id},result=>{
    showOrder(result)
    setTimeout(loadOrders,0)
  })
}
function dietBadge(vegType,jain){
  const wrap=document.createElement('span')
  wrap.className='diet-mark'
  const label=vegType==='nonveg'?'Non-veg':vegType==='egg'?'Egg':'Veg'
  const color=vegType==='nonveg'?'#991b1b':vegType==='egg'?'#b45309':'#1e6b4f'
  if(typeof document.createElementNS==='function'){
    const NS='http://www.w3.org/2000/svg'
    const svg=document.createElementNS(NS,'svg')
    svg.setAttribute('viewBox','0 0 16 16')
    svg.setAttribute('class','diet-svg')
    svg.setAttribute('aria-hidden','true')
    const box=document.createElementNS(NS,'rect')
    box.setAttribute('x','1');box.setAttribute('y','1');box.setAttribute('width','14');box.setAttribute('height','14');box.setAttribute('rx','3')
    box.setAttribute('fill','none');box.setAttribute('stroke',color);box.setAttribute('stroke-width','1.8')
    svg.append(box)
    if(vegType==='nonveg'){
      const tri=document.createElementNS(NS,'polygon')
      tri.setAttribute('points','8,4 12,12 4,12');tri.setAttribute('fill',color)
      svg.append(tri)
    } else {
      const dot=document.createElementNS(NS,'circle')
      dot.setAttribute('cx','8');dot.setAttribute('cy','8');dot.setAttribute('r','3.4');dot.setAttribute('fill',color)
      svg.append(dot)
    }
    wrap.append(svg)
  }
  wrap.append(node('span',label))
  if(jain){
    const jp=node('span','Jain')
    jp.className='jain-pill'
    wrap.append(jp)
  }
  return wrap
}
function spiceMeter(level){
  const wrap=document.createElement('span')
  wrap.className='spice-meter'
  const n=Math.max(0,Math.min(5,Number(level)||0))
  for(let i=0;i<5;i++){
    const dot=document.createElement('i')
    dot.className=i<n?'spice-dot hot':'spice-dot'
    wrap.append(dot)
  }
  wrap.append(node('span','Spice '+n+'/5'))
  return wrap
}
function dishCard(d,r,quantity=1){
  const row=node('article','')
  const head=document.createElement('div')
  head.className='dish-head'
  const priceEl=node('strong',d.name+' · '+money(d.price))
  priceEl.className='price-num'
  head.append(priceEl,dietBadge(d.veg_type,d.jain_friendly))
  const ratings=[d.rating!=null?'Dish ★ '+d.rating:null,r?.rating!=null?'Place ★ '+r.rating:null].filter(Boolean).join(' · ')
  const meta=node('p',[r?.name,r?.cuisine,ratings,d.etaMinutes!=null?'~'+d.etaMinutes+' min':null].filter(Boolean).join(' · '))
  const pills=document.createElement('div')
  pills.className='pill-row'
  if(d.spice_level!=null) pills.append(spiceMeter(d.spice_level))
  if(d.allergens?.length){
    for(const a of d.allergens){
      const p=node('span',String(a).replaceAll('_',' '))
      p.className='allergen-pill'
      pills.append(p)
    }
  } else {
    const none=node('span','No allergens listed')
    none.className='allergen-pill none'
    pills.append(none)
  }
  row.append(head,meta,pills)
  if(quantity>1)row.append(node('strong',quantity+' portions · '+money(quantity*d.price)))
  const actions=node('div','')
  actions.className='dish-actions'
  actions.append(action('Add '+(quantity>1?quantity+' × ':'')+d.name,
    ()=>request('add_to_cart',{dishId:d.id,restaurantId:r.id,quantity},showCart)))
  if(r?.id && r.is_open)actions.append(action('View menu',()=>menu(r)))
  row.append(actions)
  return row
}
function loadOrders(){
  request('history',{},({orders})=>{
    const list=$('#history')
    list.replaceChildren()
    if(!orders.length)put(list,'No recent orders.')
    for(const o of orders)list.append(action((statuses[o.status]??o.status)+' · '+money(o.cart.total)+' · '+new Date(o.createdAt).toLocaleDateString(),()=>showOrder(o)))
    const recent=orders.find(o=>o.status==='DELIVERED')
    if(recent) list.append(action('Reorder last delivered meal',()=>request('add_to_cart',{mode:'reorder',orderId:recent.orderId},result=>{showCart(result);page('Cart')})))
    showOrder(orders[0])
  })
}
page(client.connected?'Profile':'Genie')
resetPreview()
if(client.connected){
  $('#restart').onclick=()=>request('genie',{thread,text:'new conversation'},reply=>{
    thread=undefined
    $('#turns').replaceChildren()
    $('#welcome img').hidden=$('#welcome p').hidden=false
    put($('#Genie h1'),'What are you craving?')
    $('#ideas').hidden=false
    showCart(reply.cart)
  })
  $('#signin').onclick=()=>{registering=false;controls()}
  $('#register').onclick=()=>{registering=true;controls()}
  $('#logout').onclick=()=>request('logout',{},()=>location.reload())
  const mcpUrl=globalThis.location.origin+'/mcp'
  if($('#mcpUrl')) $('#mcpUrl').value=mcpUrl
  let mcpToken=''
  const renderMcpSnippet=()=>{
    if(!$('#mcpSnippet')) return
    $('#mcpSnippet').value=JSON.stringify({
      mcpServers:{
        'twiggy-genie':{
          url:mcpUrl,
          headers:{Authorization:'Bearer '+(mcpToken||'<GENERATE_OR_PASTE_TOKEN>')}
        }
      }
    },null,2)
  }
  renderMcpSnippet()
  const copyText=async(val,label)=>{
    try{
      if(!navigator.clipboard?.writeText) throw Error()
      await navigator.clipboard.writeText(val)
      message(label+' copied.')
    }catch{message('Copy unavailable in this browser. Select the text manually.')}
  }
  if($('#demoBtn')) $('#demoBtn').onclick=()=>request('demo',{},()=>{
    signedIn()
    message('Instant Demo started — isolated Bengaluru · Veg session (₹500 budget).')
  })
  if($('#mcpCopyUrl')) $('#mcpCopyUrl').onclick=()=>copyText(mcpUrl,'MCP endpoint URL')
  if($('#mcpCopyJson')) $('#mcpCopyJson').onclick=()=>copyText($('#mcpSnippet').value,'MCP JSON snippet')
  if($('#mcpCopyTok')) $('#mcpCopyTok').onclick=()=>mcpToken&&copyText(mcpToken,'MCP bearer token')
  if($('#mcpToggleTok')) $('#mcpToggleTok').onclick=()=>{
    const field=$('#mcpTokenOut')
    field.type=field.type==='password'?'text':'password'
    put($('#mcpToggleTok'),field.type==='password'?'Show token':'Hide token')
  }
  if($('#mcpClearTok')) $('#mcpClearTok').onclick=()=>{
    mcpToken=''
    $('#mcpTokenOut').value=''
    $('#mcpTokenOut').type='password'
    put($('#mcpToggleTok'),'Show token')
    $('#mcpTokenBox').hidden=true
    renderMcpSnippet()
    message('MCP bearer token cleared from memory.')
  }
  if($('#mcpGenBtn')) $('#mcpGenBtn').onclick=async()=>{
    if(busy) return
    busy=true;controls()
    try{
      const p={city:'Bengaluru',diet:'veg',allergens:[],budget:500}
      mcpToken=await client.issueMcpToken(p)
      $('#mcpTokenOut').value=mcpToken
      $('#mcpTokenOut').type='password'
      put($('#mcpToggleTok'),'Show token')
      $('#mcpTokenBox').hidden=false
      renderMcpSnippet()
      message('Fresh isolated MCP bearer token generated (in memory only, 1h expiry).')
    }catch(e){
      message(e?.safe?e.message:'Could not generate MCP bearer token.')
    }finally{busy=false;controls()}
  }
  $('#locate').onclick=()=>{
    if(!navigator.geolocation)return message('Location is unavailable on this device.')
    navigator.geolocation.getCurrentPosition(({coords})=>{
      $('#preferences').elements.lat.value=coords.latitude
      $('#preferences').elements.lng.value=coords.longitude
      message('Location added. Save to use it for delivery estimates.')
    },()=>message('Location unavailable. You can still order without an ETA.'))
  }
  for(const field of all('input[type=password]')){
    const toggle=action('Show password',()=>{
      field.type=field.type==='password'?'text':'password'
      put(toggle,field.type==='password'?'Show password':'Hide password')
    })
    field.parentElement.after(toggle,node('small',' 12–128 characters'))
  }
  for(const box of all('#allergies input')){
    if(box.value!=='none')$('#exclude').append(box.parentElement.cloneNode(true))
    box.onchange=()=>{if(box.checked)for(const other of all('#allergies input'))if(other!==box&&(box.value==='none'||other.value==='none'))other.checked=false}
  }
  $('textarea').oninput=()=>{autoGrowTextarea();syncSendButton()}
  $('textarea').onfocus=()=>{
    if(globalThis.matchMedia?.('(max-width:640px)')?.matches){
      setTimeout(()=>$('textarea').scrollIntoView?.({block:'center',behavior:'smooth'}),250)
    }
  }
  $('textarea').onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){
      e.preventDefault()
      if(!$('textarea').value.trim()||busy) return
      $('#chat').requestSubmit()
    }
  }
  const setMicLabel=text=>{
    const mic=$('#mic')
    const lbl=$('#mic .mic-label')??mic
    if(lbl) put(lbl,text)
  }
  const SpeechRec=globalThis.SpeechRecognition??globalThis.webkitSpeechRecognition
  if(SpeechRec){
    const mic=$('#mic')
    const micLang=$('#micLang')
    const badge=$('#micLangBadge')
    mic.hidden=false
    if(micLang) micLang.hidden=false
    const showActiveMicLang=()=>{
      const choice=micLang?.value??'auto'
      const resolved=resolveMicLang(choice,globalThis.navigator?.language,$('textarea').value)
      if(badge){
        badge.hidden=false
        put(badge,choice==='auto'?'Auto · '+resolved:resolved)
      }
      return resolved
    }
    showActiveMicLang()
    if(micLang) micLang.onchange=showActiveMicLang
    let activeRec=null, starting=false
    mic.onclick=()=>{
      if(activeRec){
        try{activeRec.stop()}catch{}
        return
      }
      if(starting) return
      starting=true
      // Explicit choice (en/te/hi) ALWAYS wins; Auto never overrides an explicit selection.
      const choice=micLang?.value??'auto'
      const lang=resolveMicLang(choice,globalThis.navigator?.language,$('textarea').value)
      if(badge){
        badge.hidden=false
        put(badge,choice==='auto'?'Auto · '+lang:lang)
      }
      const rec=new SpeechRec()
      activeRec=rec
      rec.continuous=false
      rec.interimResults=true
      rec.maxAlternatives=1
      let finalText='', hadError=false
      const resetMic=()=>{
        activeRec=null
        starting=false
        mic.setAttribute('aria-pressed','false')
        setMicLabel('Speak')
      }
      rec.onstart=()=>{
        starting=false
        mic.setAttribute('aria-pressed','true')
        setMicLabel('Stop')
        message('Listening in '+(VOICE_LABELS[lang]??lang)+'… speak now (fills message only, never auto-places orders).')
      }
      rec.onresult=e=>{
        let interim=''
        for(let i=e.resultIndex??0;i<(e.results?.length??0);i++){
          const item=e.results[i]
          const part=item?.[0]?.transcript??''
          if(item?.isFinal) finalText+=part
          else interim+=part
        }
        const liveInterim=interim.trim()
        if(liveInterim){
          message('Listening ('+lang+'): "'+liveInterim+'"')
        }
        const cleanedFinal=finalText.trim()
        if(cleanedFinal){
          $('textarea').value=cleanedFinal
          autoGrowTextarea()
          syncSendButton()
          $('textarea').focus()
          const detected=detectSpeechLang(cleanedFinal)
          message('Voice captured ('+(VOICE_LABELS[detected]??lang)+'): review your message and click Send.')
        }
      }
      rec.onerror=e=>{
        hadError=true
        message(micErrorMessage(e?.error,lang))
      }
      rec.onend=()=>{
        const gotText=Boolean(finalText.trim())
        resetMic()
        if(!gotText && !hadError && lang==='te-IN'){
          message('No Telugu transcript captured. If Chrome did not recognize Telugu, you can type Telugu (తెలుగు) or Romanized Telugu (e.g., "Naaku 300 lopu veg food kavali").')
        }
      }
      // Explicitly assign recognition.lang immediately before recognition.start().
      rec.lang=lang
      try{
        rec.start()
      }catch(err){
        resetMic()
        message(micErrorMessage(err?.name==='InvalidStateError'?'aborted':err?.name,lang))
      }
    }
  }
  if(globalThis.speechSynthesis){
    const synth=globalThis.speechSynthesis
    loadVoices()
    if(synth.addEventListener) synth.addEventListener('voiceschanged',loadVoices)
    else synth.onvoiceschanged=loadVoices
    $('#ttsWrap').hidden=false
    $('#tts').onchange=()=>{if(!checked('#tts')) stopSpeech()}
    if($('#ttsReplay')) $('#ttsReplay').onclick=()=>lastSpokenText&&speakText(lastSpokenText,{force:true})
    if($('#ttsPause')) $('#ttsPause').onclick=()=>{
      if(!synth.speaking&&!synth.paused) return
      if(speechPaused){synth.resume();speechPaused=false}
      else{synth.pause();speechPaused=true}
      updateTtsButtons(true)
    }
    if($('#ttsStop')) $('#ttsStop').onclick=stopSpeech
  }
  request('profile',{},signedIn)
  const pushedStatuses=new Map()
  function pushOrderUpdateToChat(result){
    if(!result?.orderId||!result.status) return
    const prev=pushedStatuses.get(result.orderId)
    pushedStatuses.set(result.orderId,result.status)
    if(!prev||prev===result.status) return
    const eta=result.cart?.etaMinutes!=null?' · ETA ~'+result.cart.etaMinutes+' min':''
    const update=node('p','Live order update · '+'#'+result.orderId.slice(-6)+' · '+(statuses[result.status]??result.status)+eta)
    update.className='status-update'
    $('#turns').append(update)
    $('#turns').scrollTop=$('#turns').scrollHeight
    if(checked('#tts')&&globalThis.speechSynthesis){
      speakText('Order update: your order is now '+result.status.replaceAll('_',' '))
    }
  }
  function refreshTrackedOrder(){
    if(!live||busy||document.hidden||!order||checked('#cancelCheck'))return
    if(['DELIVERED','CANCELLED'].includes(order.status))return
    const selected=order.orderId
    if(!pushedStatuses.has(selected)) pushedStatuses.set(selected,order.status)
    request('track_order',{orderId:selected},result=>{
      if(order?.orderId!==selected)return
      pushOrderUpdateToChat(result)
      showOrder(result)
      if(result.status==='DELIVERED')setTimeout(loadOrders,0)
    })
  }
  document.addEventListener('visibilitychange',refreshTrackedOrder)
  setInterval(refreshTrackedOrder,20000)
}else start()
