const aliases={
  peanut:/\b(?:groundnuts?|peanuts?)\b/i,tree_nut:/\btree[ _-]?nuts?\b/i,
  dairy:/\b(?:milk|dairy)\b/i,egg:/\beggs?\b/i,soy:/\b(?:soy|soya|soybeans?)\b/i,
  shellfish:/\b(?:prawns?|shrimps?|shellfish)\b/i,gluten:/\bgluten\b/i
}
export function discovery(input,prior={},limit){
  const filters={...prior.filters}
  const exclusions=new Set(filters.excludeAllergens)
  const restriction=/\b(?:without|avoid|no|allerg\w*|free|exclude)\b/i.test(input)
  if(restriction){
    const found=Object.keys(aliases).filter(k=>aliases[k].test(input))
    const unsupported=input.replace(/(?:tree[ _-]?nuts?|groundnuts?|peanuts?|milk|dairy|eggs?|soybeans?|soya?|prawns?|shrimps?|shellfish|gluten)/gi,' ').match(/(?:without|avoid|allergic to|exclude|\bno)\s+(?!(?:under|within|up to|please|and\s*$)\b)[a-z]+/i)
    if(unsupported||/\b(?:sesame|mustard|fish|cashews?|almonds?|lactose|wheat)\b/i.test(input)||!found.length || /\bnuts?\b/i.test(input)&&!found.includes('tree_nut'))
      return {question:'Which ingredients should I exclude? Please specify the allergen.'}
    for(const key of found)exclusions.add(key)
    filters.excludeAllergens=[...exclusions]
  }
  const diet=/\bjain\b/i.test(input)?'jain':/\beggetarian\b/i.test(input)?'eggetarian':/\bveg(?:etarian)?\b/i.test(input)?'veg':null
  const diets=['jain','veg','eggetarian']
  if(diet&&(!filters.diet||diets.indexOf(diet)<diets.indexOf(filters.diet)))filters.diet=diet
  if(/\bmild\b|less spicy/i.test(input)){filters.maxSpice=1;delete filters.minSpice}
  else if(/\bspicy\b/i.test(input)){filters.minSpice=3;delete filters.maxSpice}
  if(limit)filters.maxPrice=limit.amount-Number(limit.exclusive)
  const eta=input.match(/\b(\d+) *min(?:ute)?s?\b/i)
  if(eta)filters.maxEtaMinutes=Number(eta[1])
  const cuisine=['Desserts','Chinese','North Indian','South Indian','Seafood','Street Food','Healthy'].find(c=>input.toLowerCase().includes(c.toLowerCase().replace(/s$/,'')))
  if(cuisine)filters.cuisine=cuisine
  const query=input.match(/\b(?:paneer biryanis?|chicken biryani|prawn curry|egg fried rice|peanut chikki(?: \(large\))?|fruit custard|dosa|biryani)\b/i)?.[0]?.replace(/biryanis$/i,'biryani')
    ??input.match(/\bfrom (.+?)(?:,|$)/i)?.[1]??input.match(/^(?:find|search(?: for)?) (.+)$/i)?.[1]
  const sort=/cheapest|cheaper/i.test(input)?'price':/fastest/i.test(input)?'etaMinutes':/light/i.test(input)?'spice_level':'rating'
  const wordQty={one:1,two:2,three:3,four:4,five:5,do:2,teen:3,rendu:2,moodu:3,okati:1}
  const forMatch=input.match(/\bfor\s+(two|three|four|five|2|3|4|5)(?:\s+people|\s+persons?)?\b/i)
  const plateMatch=input.match(/\b(do|teen|rendu|moodu|two|three|2|3)\s+plates?\b/i)
  const parsedQty=forMatch?(wordQty[forMatch[1].toLowerCase()]??Number(forMatch[1])):plateMatch?(wordQty[plateMatch[1].toLowerCase()]??Number(plateMatch[1])):Number(input.match(/^(?:order|get|add)\s+(\d+)\b/i)?.[1]??1)
  const quantity=parsedQty>=1&&parsedQty<=99?parsedQty:1
  return {query:query??(restriction?prior.query:'')??'',filters,sort,quantity:restriction&&prior.quantity?prior.quantity:quantity}
}
function normalizeMatch(s){
  return String(s??'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
}
export function dishMatchScore(dishName,query){
  const q=normalizeMatch(query)
  if(!q) return 0
  const name=normalizeMatch(dishName)
  if(name===q) return 3
  if(name.includes(q)) return 2
  const tokens=q.split(' ').filter(Boolean)
  if(tokens.length>1 && tokens.every(t=>name.includes(t))) return 1
  return 0
}
export function rank(restaurants,sort,cart,offset=0,query=''){
  const options=[]
  for(const r of restaurants){
    if(!r.is_open || (cart.restaurantId && cart.restaurantId!==r.id))continue
    for(const d of r.matchingDishes??[]){
      if(d.restaurant_id!==r.id||!Number.isSafeInteger(d.price)||!Array.isArray(d.allergens))continue
      options.push({...d,restaurantId:r.id,restaurant:{id:r.id,is_open:r.is_open,name:r.name,cuisine:r.cuisine,rating:r.rating}})
    }
  }
  const score=d=>sort==='rating'?-(d.rating??0):d[sort]??Infinity
  const q=normalizeMatch(query)
  const seen=new Set()
  return options.sort((a,b)=>{
    if(q){
      const ma=dishMatchScore(a.name,q), mb=dishMatchScore(b.name,q)
      if(ma!==mb) return mb-ma
    }
    return score(a)-score(b)||b.rating-a.rating||a.price-b.price||a.id.localeCompare(b.id)
  }).filter(d=>{
    const key=JSON.stringify([d.restaurantId,normalizeMatch(d.name),d.price,d.veg_type,
      d.jain_friendly,d.spice_level,[...d.allergens].sort(),d.etaMinutes])
    if(seen.has(key))return false
    seen.add(key)
    return true
  }).slice(offset,offset+5)
}
