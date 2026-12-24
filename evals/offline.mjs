// Read-only catalogue simulator for exercising the agent and SDK without Salesforce.
import {catalog} from '../frontend/server.mjs'
import {createTwiggyHandler} from '../mcp/streamable.mts'
import {genie} from '../mcp/genie.mjs'
import {readFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
const rows=await catalog(),origin='https://localhost'
for(const {id,text,profile} of JSON.parse(readFileSync('data/twiggy_genie_v1/intents.json'))){
 const start=performance.now()
 const handle=createTwiggyHandler(origin,async req=>{
  const {query='',filters:f={}}=await req.json()
  if(req.url.endsWith('/profile'))return Response.json(profile)
  if(req.url.endsWith('/view_cart'))return Response.json({items:[],version:0,total:0,defaultBudget:profile.budget})
  if(!req.url.endsWith('/search_restaurants'))throw Error('unexpected mutation')
  const matches=s=>s.toLowerCase().includes(query.toLowerCase())
  const safe=(d,diet)=>!diet||diet==='nonveg'||(diet==='eggetarian'&&d.veg_type!=='nonveg')||
    (d.veg_type==='veg'&&(diet==='veg'||diet==='jain'&&d.jain_friendly))
  const restaurants=[]
  for(const {dishes,...r} of rows){
   if(r.city!==profile.city||!r.is_open||f.cuisine&&r.cuisine!==f.cuisine)continue
   const matchingDishes=dishes.filter(d=>(matches(r.name)||matches(r.cuisine)||matches(d.name))&&
    safe(d,profile.diet)&&safe(d,f.diet)&&!d.allergens.some(a=>profile.allergens.includes(a)||f.excludeAllergens?.includes(a))&&
    !(d.price>f.maxPrice||d.spice_level<f.minSpice||d.spice_level>f.maxSpice||f.maxEtaMinutes))
   if(matchingDishes.length)restaurants.push({...r,matchingDishes})
  }
  return Response.json({restaurants})
 })
 const reply=await genie(handle,origin)('Bearer '+randomBytes(32).toString('hex'),text,()=>{})
 console.log(JSON.stringify({id,reply,ms:Math.round(performance.now()-start)}))
}
