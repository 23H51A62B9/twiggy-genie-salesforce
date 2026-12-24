import test from 'node:test'
import assert from 'node:assert/strict'
import {getCityWeather,clearWeatherCache} from './weather.mjs'

test('getCityWeather classifies weather, caches per city, and fails silently',async()=>{
  clearWeatherCache()
  let calls=0
  const rain=await getCityWeather('Mumbai',async()=>{
    calls++
    return Response.json({current:{temperature_2m:27.4,precipitation:2.1,weather_code:61}})
  })
  assert.equal(rain.condition,'rainy')
  assert.equal(rain.tempC,27)
  assert.equal(calls,1)
  // Cached within TTL
  const cached=await getCityWeather('Mumbai',async()=>{calls++;throw Error('should not fetch')})
  assert.equal(cached.condition,'rainy')
  assert.equal(calls,1)

  const hot=await getCityWeather('Delhi',async()=>Response.json({current:{temperature_2m:38.2,precipitation:0,weather_code:0}}))
  assert.equal(hot.condition,'hot')

  const cool=await getCityWeather('Bengaluru',async()=>Response.json({current:{temperature_2m:18.0,precipitation:0,weather_code:2}}))
  assert.equal(cool.condition,'cool')

  // Unknown city & network failure fall back silently to null
  assert.equal(await getCityWeather('Atlantis',async()=>{throw Error('boom')}),null)
  assert.equal(await getCityWeather('Pune',async()=>{throw Error('timeout')}),null)
})
