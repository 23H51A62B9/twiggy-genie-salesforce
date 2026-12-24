// Free, no-key Open-Meteo weather lookup with 5-minute cache and silent fallback.
const CITY_COORDS = new Map([
  ['Bengaluru', { lat: 12.9716, lng: 77.5946 }],
  ['Mumbai', { lat: 19.0760, lng: 72.8777 }],
  ['Delhi', { lat: 28.6139, lng: 77.2090 }],
  ['Hyderabad', { lat: 17.3850, lng: 78.4867 }],
  ['Chennai', { lat: 13.0827, lng: 80.2707 }],
  ['Pune', { lat: 18.5204, lng: 73.8567 }],
])

const CACHE_TTL_MS = 5 * 60 * 1000
const cache = new Map()

function classifyWeather(tempC, precipitation, code) {
  const rainyCodes = code >= 51 && code <= 99
  if (precipitation > 0 || rainyCodes) {
    return {
      condition: 'rainy',
      label: 'Rainy',
      idea: 'Warm comfort food for rainy weather',
    }
  }
  if (tempC >= 32) {
    return {
      condition: 'hot',
      label: 'Warm',
      idea: 'Cool dessert or light meal for hot weather',
    }
  }
  if (tempC <= 21) {
    return {
      condition: 'cool',
      label: 'Cool',
      idea: 'Warm spicy biryani or curry for cool weather',
    }
  }
  return {
    condition: 'pleasant',
    label: 'Pleasant',
    idea: 'Something fresh and flavourful right now',
  }
}

export async function getCityWeather(city, send = fetch, now = Date.now()) {
  const coords = CITY_COORDS.get(city)
  if (!coords) return null
  const cached = cache.get(city)
  if (cached && cached.until > now) return cached.value
  try {
    const url =
      'https://api.open-meteo.com/v1/forecast?latitude=' +
      coords.lat +
      '&longitude=' +
      coords.lng +
      '&current=temperature_2m,precipitation,weather_code&timezone=Asia/Kolkata'
    const res = await send(url, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(2500),
    })
    if (!res.ok) return null
    const data = await res.json()
    const current = data?.current
    const tempC = current?.temperature_2m
    const precipitation = current?.precipitation ?? 0
    const code = current?.weather_code ?? 0
    if (!Number.isFinite(tempC)) return null
    const { condition, label, idea } = classifyWeather(tempC, Number(precipitation) || 0, Number(code) || 0)
    const value = { city, tempC: Math.round(tempC), condition, label, idea }
    cache.set(city, { value, until: now + CACHE_TTL_MS })
    return value
  } catch {
    return null
  }
}

export function clearWeatherCache() {
  cache.clear()
}
