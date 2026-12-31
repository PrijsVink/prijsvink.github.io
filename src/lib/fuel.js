// Fuel prices page (/tanken/): labels, formatting and the API query.
// Fuel codes match the API (api/src/fuel.rs) and the scraper (base.FUEL_CODES).
import { LOCALES } from './i18n.js'

export const FUELS = [
  { code: 'euro95', nl: 'Euro95 (E10)', en: 'Euro95 (E10)', 'zh-Hans': 'Euro95 (E10)', 'zh-Hant': 'Euro95 (E10)' },
  { code: 'diesel', nl: 'Diesel', en: 'Diesel', 'zh-Hans': '柴油', 'zh-Hant': '柴油' },
  { code: 'superplus98', nl: 'Superplus 98 (E5)', en: 'Superplus 98 (E5)', 'zh-Hans': 'Superplus 98 (E5)', 'zh-Hant': 'Superplus 98 (E5)' },
  { code: 'lpg', nl: 'LPG', en: 'LPG', 'zh-Hans': 'LPG', 'zh-Hant': 'LPG' },
  { code: 'hvo100', nl: 'HVO100', en: 'HVO100', 'zh-Hans': 'HVO100', 'zh-Hant': 'HVO100' },
]

export const FUEL_CHAINS = { tinq_nl: 'TinQ', tango_nl: 'Tango', supertank_nl: 'SuperTank' }

export const RADII = [5, 10, 25, 50]

/** Pump prices have three decimals: 2.039 -> "€ 2,039". */
export const formatFuelPrice = (value) => `€ ${Number(value).toFixed(3).replace('.', ',')}`

/** 12.34 km -> "12,3 km"; under 1 km in metres. */
export function formatDistance(km) {
  if (km == null) return ''
  if (km < 1) return `${Math.round(km * 1000 / 50) * 50} m`
  return `${km.toFixed(1).replace('.', ',')} km`
}

/**
 * Query string for GET /fuel/stations. The position is rounded to two
 * decimals (about 1 km): enough to find stations, less precise than the
 * visitor's address.
 */
export function stationsQuery({ fuel, place, radius, limit = 30 }) {
  const params = new URLSearchParams({ fuel, limit: String(limit) })
  if (place) {
    params.set('lat', place.lat.toFixed(2))
    params.set('lon', place.lon.toFixed(2))
    params.set('radius_km', String(radius))
  }
  return params.toString()
}

/**
 * Google Maps driving directions to a station. From the searched place when
 * there is one; otherwise Google starts from the visitor's own location.
 */
export function stationMapsLink(station, from = null) {
  const params = new URLSearchParams({ api: '1', destination: `${station.lat},${station.lon}`, travelmode: 'driving' })
  if (from) params.set('origin', `${from.lat},${from.lon}`)
  return `https://www.google.com/maps/dir/?${params}`
}

/** "2026-12-28T13:58:06+00:00" -> local "14:58" today, else "28-12 14:58". */
export function formatChecked(iso, now = new Date()) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const time = date.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
  const sameDay = date.toDateString() === now.toDateString()
  return sameDay ? time : `${date.toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit' })} ${time}`
}

/** "2026-12-21" -> "21 dec." (nl) / "21 Dec" (en) / "12月21日" (zh); unchanged when it is not a date. */
export function formatDay(day, lang = 'nl') {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '')
  if (!match) return day ?? ''
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return date.toLocaleDateString(LOCALES[lang] ?? LOCALES.nl, { day: 'numeric', month: 'short' })
}
