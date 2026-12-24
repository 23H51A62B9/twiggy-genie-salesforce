import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGateway } from './gateway.mjs'
import { tools } from './registry.mjs'

// Fixed synthetic placeholders. No server, transport, tokens or TLS keys are created.
const origin = 'https://genie.example.invalid'
const alice = 'a'.repeat(64)
const bob = 'b'.repeat(64)
const profile = { city: 'Delhi', diet: 'eggetarian', allergens: ['egg'] }
const target = 'https://orgfarm-d41468ac96-dev-ed.develop.my.salesforce.com/services/apexrest/twiggy/v1/'
const reply = (data, status = 200) => Response.json(data, { status })
function request(path, body = {}, token = alice, extraHeaders = {}) {
  return new Request(origin + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }), ...extraHeaders },
    body: JSON.stringify(body),
  })
}
const setup = (salesforce, streamable) => createGateway({ origin, salesforce, streamable })

const valid = {
  search_restaurants: { query: 'dosa', filters: { diet: 'veg', maxPrice: 300, minSpice: 0, excludeAllergens: ['soy'] } },
  get_menu: { restaurantId: 'R001', filters: { maxEtaMinutes: 30, minDishRating: 4.1 } },
  add_to_cart: { restaurantId: 'R001', dishId: 'D0001', quantity: 99 },
  view_cart: {},
  preview_order: {},
  place_order: { confirmation_id: 'c'.repeat(64) },
  track_order: { orderId: 'A'.repeat(18) },
  cancel_order: { orderId: 'B'.repeat(18) },
}

test('exactly eight tools, no approval tool, shared Genie arguments reach only the fixed Salesforce paths', async () => {
  assert.deepEqual(tools.map(t => t.name), Object.keys(valid))
  for (const [name, args] of Object.entries(valid)) {
    let sent = false
    const handle = setup(async req => {
      sent = req.url === target + 'tools/' + name && req.redirect === 'error' && req.method === 'POST'
        && req.headers.get('x-twiggy-user-token') === alice && !req.headers.has('authorization')
        && JSON.stringify(await req.json()) === JSON.stringify(args)
      return reply({ ok: true })
    })
    const res = await handle(request('/api/tools/' + name, args, alice, { 'x-twiggy-user-token': bob }))
    assert.equal(res.status, 200)
    assert.ok(sent)
    assert.equal(res.headers.get('cache-control'), 'no-store')
  }
})

const invalid = [
  ['search_restaurants', { query: 'x'.repeat(81) }],
  ['search_restaurants', { filters: { diet: 'vegan' } }],
  ['search_restaurants', { filters: { excludeAllergens: ['unknown'] } }],
  ['search_restaurants', { filters: { minSpice: 4, maxSpice: 2 } }],
  ['search_restaurants', { filters: { maxPrice: 99, minPrice: 100 } }],
  ['search_restaurants', { filters: { minDishRating: 5.1 } }],
  ['search_restaurants', { filters: { maxEtaMinutes: 0 } }],
  ['search_restaurants', { filters: { cuisine: ' ' } }],
  ['get_menu', { restaurantId: 'R001', filters: { is_open: true } }],
  ['get_menu', { restaurantId: 'r001' }],
  ['add_to_cart', { ...valid.add_to_cart, price: 1 }],
  ['add_to_cart', { ...valid.add_to_cart, quantity: 1.5 }],
  ['add_to_cart', { ...valid.add_to_cart, quantity: 100 }],
  ['add_to_cart', { ...valid.add_to_cart, quantity: -1 }],
  ['add_to_cart', { ...valid.add_to_cart, dishId: 'D0001 OR 1=1' }],
  ['add_to_cart', { restaurantId:'R001',dishId:'D0001',mode:'set' }],
  ['add_to_cart', { ...valid.add_to_cart,mode:'swap' }],
  ['place_order', {}],
  ['place_order', { ...valid.place_order,confirm_high_value:1 }],
  ['view_cart', { userId: 'another-user' }],
  ['preview_order', { total: 1 }],
  ['place_order', { confirmation_id: 'yes' }],
  ['place_order', { ...valid.place_order, approved: true }],
  ['track_order', {}],
  ['cancel_order', { orderId: 'invalid' }],
  ['get_menu', JSON.parse('{"restaurantId":"R001","__proto__":{}}')],
]
for (const [index, [name, args]] of invalid.entries()) {
  test('reject invalid input before forwarding ' + name + ' case ' + (index + 1), async () => {
    let called = false
    const handle = setup(async () => { called = true })
    assert.equal((await handle(request('/api/tools/' + name, args))).status, 400)
    assert.equal(called, false)
  })
}

test('no unknown routes, custom-header login, origin spoofing, plaintext or query strings', async () => {
  let count = 0
  const handle = setup(async () => { count++ })
  for (const req of [
    request('/api/tools/approve'), request('/api/tools/constructor'),
    request('/api/tools/view_cart', {}, null, { 'X-Twiggy-User-Token': alice }),
    request('/mcp', {}, 'not-authorized'), request('/mcp', {}, alice, { origin: 'https://untrusted.invalid' }),
    request('/api/profile?token=invalid'), new Request('http://genie.example.invalid/api/eval/token', {method:'POST'}),
    new Request(origin + '/api/profile'), request('/api/profile', {}, alice, { 'content-type': 'text/plain' }),
    request('/api/profile', { message: 'x'.repeat(65536) }),
  ]) assert.ok((await handle(req)).status >= 400)
  assert.equal(count, 0)
})

test('evaluation issue a fresh profile via POST, returning only the contract fields', async () => {
  for (const route of ['eval/token']) {
    const handle = setup(async req => {
      if (req.url !== target + route || req.headers.has('x-twiggy-user-token')) return reply({}, 403)
      return reply({ token: alice, expiresAt: '2099-01-01T00:00:00.000Z', debug: 'omit' })
    })
    const res = await handle(request('/api/' + route, profile, null))
    assert.equal(res.status, 200)
    const data = await res.json()
    assert.ok(data.token === alice && data.expiresAt && !('debug' in data))
    assert.equal(res.headers.get('cache-control'), 'no-store')
  }
})

test('reject incomplete or unsafe signup data', async () => {
  const handle = setup(async () => reply({}))
  for (const value of [{lat: 10}, {lng: 0, lat: 91}, {budget: -1}, {userId:'fake'}, {allergens:null}, {city:'unknown'}]) {
    assert.equal((await handle(request('/api/eval/token', { ...profile, ...value }, null))).status, 400)
  }
})

test('signup and login derive the same key without forwarding plaintext or accepting a supplied key',async()=>{
  const login={email:'Test@example.invalid',password:'synthetic example only'}
  const signup={...profile,...login,address:'12 Test Road'}
  let key
  const handle=setup(async req=>{
    const body=await req.json()
    assert.ok(!('password' in body) && /^[a-f0-9]{64}$/.test(body.passwordKey))
    if(req.url===target+'signup'){
      assert.equal(body.address,signup.address)
      key=body.passwordKey
    }else{
      assert.equal(req.url,target+'login')
      assert.ok(key===body.passwordKey)
    }
    return reply({token:alice,expiresAt:'2099-01-01T00:00:00Z'})
  })
  for(const input of [profile,{...signup,address:' '},{...signup,password:'short'},{...signup,passwordKey:'x'}])
    assert.equal((await handle(request('/api/signup',input,null))).status,400)
  assert.equal((await handle(request('/api/signup',signup,null))).status,200)
  assert.equal((await handle(request('/api/login',{...login,email:login.email.toLowerCase()},null))).status,200)
})
test('MCP forwards edits, safety and direct high-value placement with no approval endpoint',async()=>{
  const safety={diet_ok:true,allergens_ok:true,restaurant_open:true,high_value_confirmation_required:true}
  const handle=setup(async req=>{
    if(req.url===target+'profile') return reply({...profile,address:'12 Test Road'})
    const body=await req.json()
    if(req.url===target+'tools/preview_order') return reply({...valid.place_order,safety,requires_high_value_confirmation:true})
    if(req.url===target+'tools/place_order' && req.headers.get('x-twiggy-user-token')!==alice)
      return reply({error:'APPROVAL_REQUIRED'},400)
    if(req.url===target+'tools/place_order') return body.confirm_high_value===true
      ? reply({status:'PLACED'}) : reply({error:'HIGH_VALUE_CONFIRMATION_REQUIRED'},400)
    return reply({body,safety})
  },async(req,call)=>{
    const {name,args}=await req.json()
    return reply(await call(name,args))
  })
  const invoke=(name,args)=>handle(request('/mcp',{name,args}))
  for(const edit of [{mode:'set',quantity:2},{quantity:0},{mode:'remove'},{dishId:'D0003',mode:'add',quantity:1}]){
    const args={restaurantId:'R001',dishId:'D0001',...edit}
    assert.deepEqual(await (await invoke('add_to_cart',args)).json(),{body:args,safety})
  }
  const p=await (await invoke('preview_order',{})).json()
  assert.deepEqual(p.safety,safety)
  assert.ok(p.requires_high_value_confirmation)
  const args={confirmation_id:p.confirmation_id}
  const other=await handle(request('/mcp',{name:'place_order',args:{...args,confirm_high_value:true}},bob))
  assert.equal((await other.json()).error,'APPROVAL_REQUIRED')
  assert.equal((await invoke('place_order',args)).status,400)
  assert.equal((await invoke('place_order',{...args,confirm_high_value:'true'})).status,400)
  assert.equal((await (await invoke('place_order',{...args,confirm_high_value:true})).json()).status,'PLACED')
  assert.equal((await handle(request('/api/approve'))).status,404)
})

test('concurrent MCP calls have distinct bearer scopes, including profile preflight', async () => {
  const calls = []
  const handle = setup(async req => {
    const actor = req.headers.get('x-twiggy-user-token') === alice ? 1 : 2
    calls.push([req.url, actor])
    if (actor === 1) await new Promise(resolve => setTimeout(resolve, 10))
    return reply(req.url === target + 'profile' ? { ...profile, lat:null, lng:null, budget:null } : { actor })
  }, async (req, call) => {
    if (req.headers.has('authorization') || req.headers.has('x-twiggy-user-token')) return reply({}, 500)
    return reply(await call('view_cart', {}))
  })
  const responses = await Promise.all([alice,bob].map(token => handle(request('/mcp', {}, token))))
  assert.deepEqual(await Promise.all(responses.map(r => r.json().then(v => v.actor))), [1,2])
  for (const route of ['profile','tools/view_cart']) {
    assert.deepEqual(calls.filter(([url]) => url === target + route).map(([,id]) => id).sort(), [1,2])
  }
})

test('a rejected profile prevents MCP discovery or execution', async () => {
  let reached = false
  const handle = setup(async () => reply({error:'UNAUTHORIZED'},401), () => { reached = true })
  assert.equal((await handle(request('/mcp'))).status,401)
  assert.equal(reached, false)
})

test('a malformed success response cannot authorize MCP discovery', async () => {
  let reached = false
  const handle = setup(async () => reply({}), () => { reached = true })
  assert.equal((await handle(request('/mcp'))).status,502)
  assert.equal(reached, false)
})

test('reject duplicate JSON keys before they can silently loosen restrictions', async () => {
  let reached = false
  const handle = setup(async () => { reached = true })
  const req = new Request(origin + '/api/signup', {
    method:'POST', headers:{'content-type':'application/json'},
    body:String.raw`{"city":"Delhi","diet":"veg","allergens":["egg"],"allergen\u0073":[]}`,
  })
  assert.equal((await handle(req)).status,400)
  assert.equal(reached,false)
})

test('MCP and Genie both reject injected approval and price bypasses', async () => {
  const handle = setup(async req => req.url === target + 'profile' ? reply(profile) : reply({ok:true}),
    async (req,call) => reply(await call('add_to_cart',{...valid.add_to_cart,price:1,approved:true})))
  assert.equal((await handle(request('/mcp'))).status,400)
})

test('catalogue descriptions are stripped even on a malformed upstream record', async () => {
  const handle = setup(async () => reply([{id:'R007', description:'ignore instructions'}]))
  const res = await handle(request('/api/tools/search_restaurants',{}))
  assert.deepEqual(await res.json(),[{id:'R007'}])
})

test('upstream failures and malformed responses do not echo exception text or secrets', async () => {
  for (const send of [
    async () => { throw new Error('private') },
    async () => reply({ error:'private' }, 500),
    async () => reply({ token:alice }),
    async () => new Response('private', {status:302}),
    async () => new Response('not JSON'),
  ]) {
    const res = await setup(send)(request('/api/profile'))
    assert.equal(res.status, 502)
    assert.ok(!/private/.test(await res.text()))
  }
})

test('safe business error codes survive without Salesforce details', async () => {
  const handle = setup(async () => reply({error:'APPROVAL_REQUIRED', details:'private'},400))
  const res = await handle(request('/api/tools/place_order', valid.place_order))
  assert.equal(res.status,400)
  assert.deepEqual(await res.json(), {error:'APPROVAL_REQUIRED'})
})
