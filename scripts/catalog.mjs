import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const out = root + 'salesforce/force-app/main/default/staticresources/'
const read = name => JSON.parse(readFileSync(root + 'data/twiggy_genie_v1/' + name + '.json', 'utf8'))
const cities = ['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune']
const allergens = new Set(['peanut','tree_nut','dairy','egg','soy','gluten','shellfish'])
const restaurants = read('restaurants')
const dishes = read('dishes')
const bounded = (n, min, max) => Number.isFinite(n) && n >= min && n <= max

function validate(rows, fields, pattern) {
  const ids = new Set()
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), fields.split(' ').sort(), row.id)
    assert(typeof row.id === 'string' && pattern.test(row.id) && !ids.has(row.id), row.id)
    ids.add(row.id)
    assert(typeof row.name === 'string' && row.name.trim() && bounded(row.rating,0,5), row.id)
  }
  return ids
}

function build(rs, ds) {
  const ids = validate(rs,'id name city cuisine description lat lng rating open_hours is_open price_band',/^R\d{3}$/)
  validate(ds,'id restaurant_id name veg_type jain_friendly spice_level allergens price prep_minutes rating',/^D\d{4}$/)
  const groups = new Map(cities.map(city => [city, {restaurants:[], dishes:[]}]))
  const byId = new Map()
  for (const {description, ...r} of rs) {
    assert(cities.includes(r.city) && typeof r.is_open === 'boolean', r.id)
    assert([description,r.cuisine,r.open_hours].every(x => typeof x === 'string' && x.trim()), r.id)
    assert(bounded(r.lat,-90,90) && bounded(r.lng,-180,180) && [1,2,3,4].includes(r.price_band), r.id)
    groups.get(r.city).restaurants.push(r)
    byId.set(r.id,r)
  }
  for (const d of ds) {
    assert(ids.has(d.restaurant_id), d.id)
    assert(['veg','egg','nonveg'].includes(d.veg_type) && typeof d.jain_friendly === 'boolean', d.id)
    assert(!d.jain_friendly || d.veg_type === 'veg', d.id)
    assert(Array.isArray(d.allergens) && d.allergens.every(a => allergens.has(a)), d.id)
    assert(d.veg_type !== 'egg' || d.allergens.includes('egg'), d.id)
    assert(d.veg_type !== 'veg' || !d.allergens.includes('egg'), d.id)
    assert(d.veg_type === 'nonveg' || !d.allergens.includes('shellfish'), d.id)
    assert(Number.isInteger(d.spice_level) && bounded(d.spice_level,0,5), d.id)
    assert([d.price,d.prep_minutes].every(n => Number.isInteger(n) && bounded(n,1,2147483647)), d.id)
    groups.get(byId.get(d.restaurant_id).city).dishes.push(d)
  }
  assert.equal(ids.size,120)
  for (const group of groups.values()) {
    assert.equal(group.restaurants.length,20)
    for (const r of group.restaurants) assert.equal(group.dishes.filter(d => d.restaurant_id === r.id).length,25)
  }
  return groups
}

const files = new Map()
for (const [city, group] of build(restaurants,dishes)) {
  const name = 'Twiggy_' + city
  files.set(name + '.resource', JSON.stringify(group) + '\n')
  files.set(name + '.resource-meta.xml', [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<StaticResource xmlns="http://soap.sforce.com/2006/04/metadata">',
    '    <cacheControl>Private</cacheControl>',
    '    <contentType>application/json</contentType>',
    '</StaticResource>', ''
  ].join('\n'))
}
const mode = process.argv[2]
assert(['--build','--check'].includes(mode),'Use --build or --check')
if (mode === '--build') mkdirSync(out,{recursive:true})
for (const [name, data] of files) {
  if (mode === '--build') writeFileSync(out + name,data)
  else assert(readFileSync(out + name,'utf8').replaceAll('\r\n','\n') === data,'Stale ' + name)
}
assert.deepEqual(readdirSync(out).filter(x => x.startsWith('Twiggy_')).sort(), [...files.keys()].sort())
// Read the output independently and verify the fixtures used by the Apex tests.
const generated = cities.map(city => JSON.parse(readFileSync(out + 'Twiggy_' + city + '.resource','utf8')))
const byId = (a,b) => a.id.localeCompare(b.id)
assert.deepEqual(generated.flatMap(g => g.dishes).sort(byId), [...dishes].sort(byId))
assert.deepEqual(generated.flatMap(g => g.restaurants).sort(byId),
  restaurants.map(({description,...rest}) => rest).sort(byId))
const blr = generated[0]
assert.equal(blr.restaurants.find(r => r.id === 'R013').is_open,false)
const veg = blr.dishes.filter(d => d.veg_type === 'veg')
assert.equal(blr.restaurants.filter(r => r.is_open && veg.some(d => d.restaurant_id === r.id)).length,18)
const menu = veg.filter(d => d.restaurant_id === 'R001')
assert.equal(menu.length,22)
assert.equal(menu.find(d => d.id === 'D0001').price,343)
assert.equal(menu.filter(d => d.jain_friendly && !d.allergens.some(a => ['tree_nut','peanut'].includes(a))).length,8)
const invalidDishes = [
  {allergens:null}, {allergens:['unknown']}, {veg_type:'unknown'},
  {price:0}, {restaurant_id:'R999'}, {id:dishes[1].id}, {jain_friendly:null},
  {veg_type:'egg',allergens:[]}, {veg_type:'egg',allergens:['egg','shellfish']},
  {veg_type:'egg',allergens:['egg'],jain_friendly:true}, {veg_type:'veg',allergens:['egg']},
  {prep_minutes:null}, {rating:null}, {spice_level:null}
]
const invalidRestaurants = [{is_open:null}, {lat:null}, {lng:181}, {rating:5.1}, {price_band:0}]
for (const patch of invalidDishes) {
  assert.throws(() => build(restaurants,[{...dishes[0],...patch},...dishes.slice(1)]),assert.AssertionError)
}
for (const patch of invalidRestaurants) {
  assert.throws(() => build([{...restaurants[0],...patch},...restaurants.slice(1)],dishes),assert.AssertionError)
}
console.log(mode,'OK, 6 cities, 120 restaurants, 3000 dishes,',
  invalidDishes.length + invalidRestaurants.length,'invalid fixtures rejected')
