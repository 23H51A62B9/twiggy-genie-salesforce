// Structural checks against local sources and fixtures. No Salesforce or model execution.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {tools, profile, valid} from '../mcp/registry.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url),'utf8')
const data = name => JSON.parse(read('data/twiggy_genie_v1/' + name + '.json'))
const apex = name => read('salesforce/force-app/main/default/classes/' + name + '.cls')

test('Salesforce allowlist, gateway registry and UI contract name exactly the same tools', () => {
  const names = tools.map(t => t.name)
  const allowlist = apex('TwiggyApi').match(/TOOLS = new Set<String>\{([^}]+)\}/)[1]
  const doc = read('docs/api.md')
  assert.equal(new Set(names).size, 8)
  assert.deepEqual([...allowlist.matchAll(/'([a-z_]+)'/g)].map(m => m[1]), names)
  for (const name of names) {
    assert(doc.includes('| ' + name + ' |'))
    assert(apex('TwiggyCommerce').includes("'" + name + "'"))
  }
})

test('all 40 supplied profiles fit registration and reject caller-provided identity', () => {
  const intents = data('intents')
  assert.equal(intents.length, 40)
  for (const i of intents) {
    assert(valid(profile, i.profile), 'profile ' + i.id)
    assert(!valid(profile, {...i.profile, userId:'other'}))
  }
})

test('R023 threshold and timing examples use real amounts and coordinates', () => {
  const r = data('restaurants').find(x => x.id === 'R023')
  const dish = data('dishes').find(x => x.id === 'D0558')
  assert.deepEqual([r.city,r.is_open,r.lat,r.lng],['Pune',true,18.52841,73.93006])
  assert.deepEqual([dish.restaurant_id,dish.veg_type,dish.prep_minutes],['R023','veg',18])
  assert(dish.allergens.includes('peanut'))
  assert.equal(20*dish.price,2000)
  assert.equal(21*dish.price,2100)
})
