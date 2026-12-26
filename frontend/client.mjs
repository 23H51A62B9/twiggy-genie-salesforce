// Never fall back to reference rows on a live request failure.
export const client = {
  connected:false,
  // Separate capability. A temporary commerce session cannot establish Genie access.
  genieAvailable:false,
  async reference(){
    const response=await fetch('/reference.json')
    if(!response.ok) throw Error()
    return response.json()
  },
  async call(operation,input){
    throw Error('Service unavailable')
  }
}
export function matches(rows,city,query,cuisine){
  const normalize=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replaceAll('biriyani','biryani').replaceAll('groundnut','peanut').replaceAll('chikki','chiki')
  const term=normalize(query)
  return rows.filter(r=>r.city===city && (!cuisine || r.cuisine===cuisine) &&
    [r.name,r.cuisine,...r.dishes.map(d=>d.name)].some(s=>normalize(s).includes(term)))
}
export function put(element,value){
  element.textContent=String(value)
  return element
}
export function validChoices(values){
  return values.length>0 && (!values.includes('none') || values.length===1)
}
export function countdown(deadline,now=Date.now()){
  const remaining=Math.min(300,Math.ceil((Date.parse(deadline)-now)/1000))
  if(!Number.isFinite(remaining)) return '—'
  if(remaining<=0) return 'Expired'
  return Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0')
}
export const stages=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED']
export function currentStage(status){
  return stages.indexOf(status)
}
export function stageLabel(code){ return code }
const tools=new Set(['search_restaurants','get_menu','add_to_cart','view_cart',
  'preview_order','place_order','track_order','cancel_order'])
// Names come solely from authenticated server-emitted MCP execution events, never model text.
export function toolNames(events){
  return Array.isArray(events)?events.filter(name=>tools.has(name)):[]
}
export function ready(p,version,now=Date.now()){
  const c=p?.cart
  const safety=p?.safety
  return !!(typeof p?.confirmation_id==='string' && /^[a-f0-9]{64}$/.test(p.confirmation_id) &&
    version!=null && c?.version===version && c.items?.length && Number.isSafeInteger(c.total) &&
    c.total>=0 && Date.parse(p.expiresAt)>now && safety?.diet_ok===true &&
    safety.allergens_ok===true && safety.restaurant_open===true &&
    safety.high_value_confirmation_required===(c.total>2000) &&
    p.requires_high_value_confirmation===(c.total>2000))
}
const pending=new WeakMap()
// Each invocation represents a separate explicit click.
export async function approve(api,p,version,second){
  if(!ready(p,version)) throw Error()
  if(p.requires_high_value_confirmation && !second){
    const next={...p}
    pending.set(next,{api,id:p.confirmation_id,total:p.cart.total})
    return {next}
  }
  if(second){
    const first=pending.get(p)
    pending.delete(p)
    if(first?.api!==api || first?.id!==p.confirmation_id || first?.total!==p.cart.total) throw Error()
  }
  return {order:await api.call('place_order',{confirmation_id:p.confirmation_id,
    ...(second?{confirm_high_value:true}:{})})}
}

// Opt in only on a same-origin HTTPS gateway. The catalogue demo stays offline.
export function createSession(send=fetch){
  if(send===fetch && globalThis.location?.protocol!=='https:') throw Error('HTTPS required')
  const browser=send===fetch
  let token
  return {...client,connected:true,genieAvailable:true,async call(operation,input,onEvent){
    const issue=['signup','login','demo','eval/token'].includes(operation)
    const publicRead=operation==='weather'
    if(!issue && !publicRead && ((!browser&&!token) || (!['profile','profile/update','logout','history'].includes(operation) && operation!=='genie' && !tools.has(operation)))) throw Error('Unauthorized')
    const path=tools.has(operation)?'tools/'+operation:operation
    const response=await send('/api/'+path,{method:'POST',redirect:'error',cache:'no-store',credentials:browser?'same-origin':'omit',
      headers:{'content-type':'application/json',...(browser?{'x-twiggy-browser':'1'}:(!issue&&!publicRead&&{authorization:'Bearer '+token}))},
      body:JSON.stringify(input)})
    if(response.status===401) token=undefined
    if(!response.ok){
      const code=(await response.json().catch(()=>({})))?.error
      const expired=response.status===401&&!issue
      const messages={UNAVAILABLE:'That dish or restaurant is unavailable for your profile.',
        DISH_UNAVAILABLE:'That dish is unavailable. Check your diet and listed allergens.',
        MIXED_RESTAURANTS:'Choose food from one restaurant or clear your cart first.',
        CANNOT_CANCEL:'This order can no longer be cancelled.',CART_CHANGED:'Your cart changed. Preview again.',
        INVALID_INPUT:'Check the required fields and try again.',
        EMAIL_ALREADY_EXISTS:'An account with this email already exists. Try signing in.',
        BUSY:'Server is busy processing another sign-in. Wait a moment and try again.',
        UPSTREAM_UNAVAILABLE:'Backend service is temporarily unavailable. Please try again in a few seconds.',
        FORBIDDEN:'Request origin was blocked. Reload the page on this exact site URL.'}
      const detail=expired?'Your session expired. Sign in again.':
        response.status===429?'Too many attempts right now. Please wait a minute and try again.':
        response.status===503&&code==='BUSY'?messages.BUSY:
        response.status>=500?'Service temporarily unavailable (HTTP '+response.status+'). Try again shortly.':
        operation==='login'?(response.status===401?'Incorrect email or password.':'Login failed ('+(code||'check your email and password')+').'):
        operation==='signup'?(code==='EMAIL_ALREADY_EXISTS'?messages.EMAIL_ALREADY_EXISTS:code==='INVALID_INPUT'?'Could not create account. Use a valid email, a 12–128 char password, address, city, diet, and allergens.':'Could not create this account ('+(code||'check your details')+').'):
        Object.hasOwn(messages,code)?messages[code]:'Could not complete this request. Refresh your cart and try again.'
      throw Object.assign(Error(detail),{safe:true,expired})
    }
    if(operation==='genie'){
      let buffer='',reply
      for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
        buffer+=chunk
        const lines=buffer.split('\n')
        buffer=lines.pop()
        for(const line of lines){
          const event=JSON.parse(line)
          if(event.error==='SESSION_EXPIRED') throw Object.assign(Error('Sign in again.'),{expired:true})
          if(event.error) throw Error('Chat failed')
          if(event.reply) reply=event.reply
          else onEvent?.(event)
        }
      }
      if(!reply) throw Error('Missing reply')
      return reply
    }
    const data=await response.json()
    if(!issue || browser) return data
    if(typeof data.token!=='string' || !/^[a-f0-9]{64}$/.test(data.token) ||
       !(Date.parse(data.expiresAt)>Date.now())) throw Error('Invalid session')
    token=data.token
    return {expiresAt:data.expiresAt}
  },async issueMcpToken(input){
    const response=await send('/api/eval/token',{method:'POST',redirect:'error',cache:'no-store',credentials:'omit',
      headers:{'content-type':'application/json'},body:JSON.stringify(input)})
    if(!response.ok) throw Object.assign(Error('Could not generate MCP bearer token (HTTP '+response.status+').'),{safe:true})
    const data=await response.json()
    if(typeof data?.token!=='string' || !/^[a-f0-9]{64}$/.test(data.token)) throw Object.assign(Error('Invalid token response.'),{safe:true})
    return data.token
  }}
}

export function budgetMessage(w){
  return 'Proposed total ₹'+w.proposed_total+'. Budget: '+(w.exclusive?'under ':'up to ')+
    '₹'+w.budget+'. Reduce by ₹'+w.amount_exceeded+' or choose a cheaper item.'
}

// Pure browser-native multilingual voice helpers (zero cost, zero external APIs).
export const VOICE_LABELS={'en-IN':'English (en-IN)','te-IN':'Telugu (te-IN)','hi-IN':'Hindi (hi-IN)'}

export function detectSpeechLang(text){
  const s=String(text??'')
  const te=(s.match(/[\u0C00-\u0C7F]/g)??[]).length
  const hi=(s.match(/[\u0900-\u097F]/g)??[]).length
  if(te>0 && te>=hi) return 'te-IN'
  if(hi>0) return 'hi-IN'
  return 'en-IN'
}

export function resolveMicLang(choice,navLang='',draftText=''){
  if(choice==='te') return 'te-IN'
  if(choice==='hi') return 'hi-IN'
  if(choice==='en') return 'en-IN'
  const draft=String(draftText??'').trim()
  if(draft){
    const detected=detectSpeechLang(draft)
    if(detected!=='en-IN') return detected
  }
  const nav=String(navLang??'').toLowerCase()
  if(nav.startsWith('te')) return 'te-IN'
  if(nav.startsWith('hi')) return 'hi-IN'
  return 'en-IN'
}

export function micErrorMessage(errorCode,lang='en-IN'){
  const label=VOICE_LABELS[lang]??lang
  const teHint=lang==='te-IN'?' You can type Telugu (తెలుగు) or Romanized Telugu (e.g., "Naaku 300 lopu veg food kavali").':''
  switch(String(errorCode??'')){
    case 'no-speech':
      return 'No speech detected in '+label+'. Speak clearly near the microphone and try again.'+teHint
    case 'network':
      return 'Speech recognition network error for '+label+'. Check your internet connection and try again.'+teHint
    case 'audio-capture':
      return 'No microphone detected or audio capture failed. Check your device microphone settings.'+teHint
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission denied. Allow microphone access in Chrome site settings to use voice input.'+teHint
    case 'language-not-supported':
      return 'This browser does not support speech recognition for '+label+'. Type your message instead'+
        (lang==='te-IN'?' — Telugu (తెలుగు) or Romanized Telugu (e.g., "Naaku biryani kavali") both work.':'.')
    case 'aborted':
      return 'Voice listening stopped.'
    default:
      return 'Voice input failed ('+(errorCode||'unknown')+') for '+label+'.'+teHint
  }
}

export function pickVoice(voices,lang){
  if(!Array.isArray(voices)||!voices.length) return null
  const want=String(lang??'en-IN').toLowerCase().replace('_','-')
  const primary=want.split('-')[0]
  const norm=v=>String(v?.lang??'').toLowerCase().replace('_','-')
  const validVoices=voices.filter(v=>v && typeof v.lang==='string')
  const byNative=(a,b)=>Number(Boolean(b.localService))-Number(Boolean(a.localService))
  const exact=validVoices.filter(v=>norm(v)===want).sort(byNative)
  if(exact.length) return exact[0]
  const sameBase=validVoices.filter(v=>norm(v).split('-')[0]===primary).sort(byNative)
  if(sameBase.length) return sameBase[0]
  return null
}

function cleanSpeechText(text){
  return String(text??'')
    .replace(/[*_`#]/g,'')
    .replace(/★/g,' stars ')
    .replace(/[ \t]+/g,' ')
    .trim()
}

export function splitSpeechChunks(text,maxLen=180){
  const cleaned=cleanSpeechText(text)
  if(!cleaned) return []
  // Split on sentence boundaries (English . ! ?, Hindi danda ।, and newlines) so sentences are never cut midway.
  const sentences=cleaned
    .split(/(?<=[.!?।])\s+|\n+/)
    .map(s=>s.trim())
    .filter(Boolean)
  const chunks=[]
  for(const sentence of sentences){
    if(sentence.length<=maxLen){
      chunks.push(sentence)
      continue
    }
    const parts=sentence.split(/(?<=[,;:])\s+/)
    let buf=''
    for(const part of parts){
      if(!part) continue
      if(part.length>maxLen){
        if(buf){chunks.push(buf);buf=''}
        const words=part.split(/\s+/)
        for(const w of words){
          if((buf?buf+' ':'').length+w.length>maxLen){
            if(buf) chunks.push(buf)
            buf=w
          } else buf=buf?buf+' '+w:w
        }
        continue
      }
      if((buf?buf+' ':'').length+part.length>maxLen){
        if(buf) chunks.push(buf)
        buf=part
      } else buf=buf?buf+' '+part:part
    }
    if(buf) chunks.push(buf)
  }
  return chunks
}

export function buildSpeechQueue(text,maxLen=180){
  const rawChunks=splitSpeechChunks(text,maxLen)
  const queue=[]
  for(const chunk of rawChunks){
    const lang=detectSpeechLang(chunk)
    const prev=queue.at(-1)
    if(prev && prev.lang===lang && prev.text.length+1+chunk.length<=maxLen){
      prev.text+=' '+chunk
    } else {
      queue.push({text:chunk,lang})
    }
  }
  return queue
}
