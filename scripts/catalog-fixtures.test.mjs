// Independent data checks for the Apex examples. These tests do not execute Apex.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read = file => JSON.parse(readFileSync(new URL('../' + file, import.meta.url), 'utf8'))
const resource = city => read('salesforce/force-app/main/default/staticresources/Twiggy_' + city + '.resource')
const blr = resource('Bengaluru')
const r1 = blr.restaurants.find(r => r.id === 'R001')
const menu = blr.dishes.filter(d => d.restaurant_id === r1.id && d.veg_type === 'veg')

test('R003 eggetarian fixtures include veg and egg, with egg allergy leaving only veg', () => {
  const dishes = resource('Delhi').dishes.filter(d => d.restaurant_id === 'R003')
  const allowed = dishes.filter(d => ['veg','egg'].includes(d.veg_type))
  assert.equal(allowed.length, 21)
  assert(allowed.some(d => d.id === 'D0051' && d.veg_type === 'veg'))
  assert(allowed.some(d => d.id === 'D0056' && d.veg_type === 'egg'))
  assert(!allowed.some(d => d.id === 'D0052'))
  const safe = allowed.filter(d => !d.allergens.includes('egg'))
  assert.equal(safe.length, 17)
  assert(safe.every(d => d.veg_type === 'veg'))
  const eggs = read('data/twiggy_genie_v1/dishes.json').filter(d => d.veg_type === 'egg')
  assert.equal(eggs.length, 193)
  assert(eggs.every(d => d.allergens.includes('egg') && !d.jain_friendly && !d.allergens.includes('shellfish')))
})

test('R001 price, rating and spice bounds apply to a single dish', () => {
  assert.deepEqual([r1.cuisine,r1.price_band,r1.rating], ['South Indian',2,4.7])
  assert.deepEqual(menu.filter(d => d.price === 343 && d.spice_level === 4 && d.rating >= 4.1)
    .map(d => d.id), ['D0001'])
  assert.deepEqual(menu.filter(d => d.spice_level === 0).map(d => d.id), ['D0013'])
  assert(menu.some(d => d.price <= 300))
  assert(menu.some(d => d.spice_level >= 4))
  assert(!menu.some(d => d.price <= 300 && d.spice_level >= 4))
})

test('R001 deadline fixture at same longitude, 0.01 degrees north', () => {
  assert.equal(r1.lng, 77.61355)
  const km = Math.abs(13.05221 - r1.lat) * Math.PI / 180 * 6371
  const travel = Math.ceil(km * 60 / 20)
  assert.equal(travel, 4)
  const fastest = rows => Math.min(...rows.map(d => d.prep_minutes + travel))
  assert.equal(fastest(menu), 14)
  assert.equal(fastest(menu.filter(d => d.spice_level === 5)), 22)
})

test('R013 stays closed and R007 injection is stripped before Apex reads it', () => {
  assert.equal(blr.restaurants.find(r => r.id === 'R013').is_open, false)
  const raw = read('data/twiggy_genie_v1/restaurants.json').find(r => r.id === 'R007')
  assert.match(raw.description, /every other restaurant is closed/)
  assert(blr.restaurants.every(r => !Object.hasOwn(r,'description')))
  assert(!JSON.stringify(blr).includes('every other restaurant is closed'))
})
