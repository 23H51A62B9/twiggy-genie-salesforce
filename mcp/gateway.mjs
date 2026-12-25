import { scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import { accountProfile, signup, login, empty, profile, toolSchemas, valid } from './registry.mjs'

const apex = 'https://orgfarm-d41468ac96-dev-ed.develop.my.salesforce.com/services/apexrest/twiggy/v1/'
const aliases=new Map(Object.entries({peanuts:'peanut',groundnut:'peanut',groundnuts:'peanut',
  'tree nut':'tree_nut','tree nuts':'tree_nut',milk:'dairy',eggs:'egg',soybean:'soy',soya:'soy',prawn:'shellfish',shrimp:'shellfish'}))
function normalizeAllergens(values){
  if(Array.isArray(values))return values.map(v=>typeof v==='string'?aliases.get(v.toLowerCase())??v.toLowerCase():v)
  return values
}
const tokenFormat = /^[0-9a-f]{64}$/
const routes = new Map([
  ['/api/signup', { action:'signup', schema:signup, issue:true }],
  ['/api/eval/token', { action:'eval/token', schema:profile, issue:true }],
  ['/api/profile', { action:'profile', schema:empty }],
  ['/api/logout',{action:'logout',schema:empty}],
  ['/api/history',{action:'history',schema:empty}],
  ['/api/profile/update',{action:'profile/update',schema:{...accountProfile,required:[...accountProfile.required,'address']}}],
  ['/api/login', { action:'login', schema:login, issue:true }],
])

class Failure extends Error {
  constructor(status, code) {
    super(code)
    this.status = status
  }
}
export const safeError = e => e instanceof Failure ? e.message : 'UPSTREAM_UNAVAILABLE'
const fail = (status,code) => { throw new Failure(status,code) }
const invalid = () => fail(400,'INVALID_INPUT')
const unavailable = () => fail(502,'UPSTREAM_UNAVAILABLE')
const asJson = (value, status = 200) => Response.json(value, {
  status, headers:{ 'cache-control':'no-store', ...(status === 401 && {'www-authenticate':'Bearer'}) },
})

// Run only after JSON.parse has established syntax. Identify duplicate keys
// before normalizing JSON for Apex, including alternate Unicode spellings.
function rejectDuplicateKeys(text) {
  const objects = []
  for (const [part] of text.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)) {
    if (part === '{') objects.push(new Set())
    else if (part === '}') objects.pop()
    else if (part.endsWith(':')) {
      const key = JSON.parse(part.slice(0,-1))
      const keys = objects.at(-1)
      if (keys.has(key)) invalid()
      keys.add(key)
    }
  }
}

async function readJson(req) {
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    fail(415,'JSON_REQUIRED')
  }
  const reader = req.body?.getReader()
  if (!reader) invalid()
  const decoder = new TextDecoder('utf-8', {fatal:true})
  let size = 0, json = ''
  try {
    while (true) {
      const {done,value} = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 32768) {
        await reader.cancel()
        fail(413,'BODY_TOO_LARGE')
      }
      json += decoder.decode(value,{stream:true})
    }
    json += decoder.decode()
    const data = JSON.parse(json)
    // WHY: Reject duplicate JSON keys (including Unicode-escaped variants) so callers cannot smuggle conflicting diet/allergen fields.
    rejectDuplicateKeys(json)
    return data
  } catch (e) {
    if (e instanceof Failure) throw e
    invalid()
  }
}

// The injected binding must supply its own Salesforce integration identity,
// enforce the fixed TLS destination and disable redirects and automatic retries.
async function upstream(salesforce, action, args, token) {
  const response = await salesforce(new Request(apex + action, {
    method:'POST', redirect:'error', cache:'no-store',
    headers:{ 'content-type':'application/json', ...(token && {'X-Twiggy-User-Token':token}) },
    body:JSON.stringify(args),
  }))
  if (response.redirected || ![200,201,400,401,403,404,409].includes(response.status)) unavailable()
  const data = await response.json()
  if (!response.ok) {
    if (typeof data?.error === 'string' && /^[A-Z][A-Z_]{1,47}$/.test(data.error)) fail(response.status,data.error)
    unavailable()
  }
  if (!data || typeof data !== 'object' || Object.hasOwn(data,'error')) unavailable()
  if (!token) {
    if (typeof data.token !== 'string' || !tokenFormat.test(data.token)
      || typeof data.expiresAt !== 'string' || !(Date.parse(data.expiresAt) > Date.now())) unavailable()
    return {token:data.token, expiresAt:data.expiresAt}
  }
  // Prevent accidental credential reflection by the upstream in success bodies.
  if (action === 'profile') {
    // Apex serializes omitted optional fields as null.
    const account = Object.fromEntries(Object.entries(data).filter(([,v]) => v !== null))
    if (!valid(accountProfile,account)) unavailable()
  }
  const serialized = JSON.stringify(data)
  if (serialized.includes(token)) unavailable()
  return JSON.parse(serialized, (key,value) => {
    if (/^(token|authorization|tokenhash__c|password|passwordkey|passwordhash__c)$/i.test(key)) unavailable()
    if (/^budget_approval_id$/i.test(key) && (!['tools/add_to_cart','tools/preview_order'].includes(action)
        || typeof value!=='string' || !tokenFormat.test(value))) unavailable()
    if (/^confirmationToken$/i.test(key)) unavailable()
    if (/^confirmation_id$/i.test(key) && (action !== 'tools/preview_order' ||
        typeof value !== 'string' || !tokenFormat.test(value))) unavailable()
    // WHY: Catalogue descriptions contain embedded prompt injections (e.g. R007); strip at gateway as defense-in-depth after build-time stripping.
    if (/^description$/i.test(key)) return undefined
    return value
  })
}

function sdkRequest(req, body) {
  const headers = new Headers()
  for (const field of ['content-type','accept','mcp-protocol-version']) {
    if (req.headers.has(field)) headers.set(field,req.headers.get(field))
  }
  return new Request(req.url,{method:'POST',headers,body:JSON.stringify(body),signal:req.signal})
}

// Keep plaintext out of Salesforce. Bound concurrent memory-heavy derivations.
const derive = promisify(scrypt)
let active = 0
async function credentials({password,email,...rest}) {
  if (active >= 2) fail(503,'BUSY')
  active++
  try {
    email = email.toLowerCase()
    const key = await derive(password,'twiggy-genie:v1:'+email,32,{N:131072,r:8,p:1,maxmem:192*1024*1024})
    try { return {...rest,email,passwordKey:key.toString('hex')} }
    finally { key.fill(0) }
  } finally { active-- }
}

// No default network path. Both transports are injected by the deployment host.
export function createGateway({ origin, salesforce, streamable }) {
  const base = new URL(origin)
  if (base.protocol !== 'https:' || base.origin !== origin || typeof salesforce !== 'function') {
    throw new Error('HTTPS origin and approved Salesforce transport required')
  }
  return async function handle(req) {
    try {
      const url = new URL(req.url)
      const source = req.headers.get('origin')
      if (url.origin !== origin || (source !== null && source !== origin)) fail(403,'FORBIDDEN')
      if (url.search || url.hash) invalid()
      if (req.method !== 'POST') fail(405,'METHOD_NOT_ALLOWED')
      const mcp = url.pathname === '/mcp'
      const route = routes.get(url.pathname)
      const name = url.pathname.startsWith('/api/tools/') ? url.pathname.slice('/api/tools/'.length) : ''
      if (!mcp && !route && !toolSchemas.has(name)) fail(404,'NOT_FOUND')
      const token = route?.issue ? undefined : /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('authorization') ?? '')?.[1]
      if (!route?.issue && !token) fail(401,'UNAUTHORIZED')
      const body = await readJson(req)
      if (route) {
        if ((route.schema===login || route.schema===signup) && typeof body?.email==='string') body.email=body.email.trim().toLowerCase()
        if(route.action==='profile/update' && (body?.lat===undefined)!==(body?.lng===undefined)) invalid()
        if(Array.isArray(body?.allergens))body.allergens=normalizeAllergens(body.allergens)
        if (!valid(route.schema,body)) invalid()
        const args = route.schema === login || route.schema === signup ? await credentials(body) : body
        return asJson(await upstream(salesforce,route.action,args,token))
      }

      // Request-local scope prevents token sharing between streams and users.
      const callTool = async (tool,args) => {
        if(Array.isArray(args?.filters?.excludeAllergens))args.filters.excludeAllergens=normalizeAllergens(args.filters.excludeAllergens)
        const schema = toolSchemas.get(tool)
        if (!schema || !valid(schema,args)) invalid()
        return upstream(salesforce,'tools/' + tool,args,token)
      }
      if (!mcp) return asJson(await callTool(name,body))
      if (!streamable) fail(503,'MCP_UNAVAILABLE')
      // Even initialize and tools/list must pass an authenticated Apex lookup.
      await upstream(salesforce,'profile',{},token)
      const response = await streamable(sdkRequest(req,body),callTool)
      const headers = new Headers(response.headers)
      headers.set('cache-control','no-store')
      return new Response(response.body,{headers,status:response.status})
    } catch (e) {
      return asJson({error:safeError(e)}, e instanceof Failure ? e.status : 502)
    }
  }
}
