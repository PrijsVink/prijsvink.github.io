// Builds public/data/branches.json: supermarket branches in the
// Netherlands for the shops on the site, from OpenStreetMap (ODbL).
// Run now and then: node scripts/build-branches.mjs
import { writeFileSync, mkdirSync } from 'node:fs'

const OVERPASS = 'https://overpass-api.de/api/interpreter'
const QUERY = `[out:json][timeout:180];
area["ISO3166-1"="NL"][admin_level=2]->.nl;
nwr["shop"="supermarket"](area.nl);
out center tags;`

// Shop id -> test on the OSM brand / name. Order matters: first match wins.
const BRANDS = [
  ['jm_nl', /^jumbo\b/i],
  ['lidl_nl', /^lidl\b/i],
  ['aldi_nl', /^aldi\b/i],
  ['dekamarkt_nl', /^deka\s?markt\b/i],
  ['hoogvliet_nl', /^hoogvliet\b/i],
  ['dirk_nl', /^dirk\b/i],
  ['spar_nl', /^spar\b/i],
  ['vomar_nl', /^vomar\b/i],
  ['poiesz_nl', /^poiesz\b/i],
]

const shopOf = (tags) => {
  for (const text of [tags.brand, tags.name, tags.operator]) {
    if (!text) continue
    const hit = BRANDS.find(([, re]) => re.test(text.trim()))
    if (hit) return hit[0]
  }
  return null
}

const response = await fetch(OVERPASS, {
  method: 'POST',
  headers: { 'User-Agent': 'prijsvink-bot/1.0 (+https://prijsvink.xyz)', 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ data: QUERY }),
})
if (!response.ok) throw new Error(`Overpass ${response.status}`)
const { elements } = await response.json()

const rows = []
for (const el of elements) {
  const tags = el.tags ?? {}
  const shop = shopOf(tags)
  const lat = el.lat ?? el.center?.lat
  const lon = el.lon ?? el.center?.lon
  if (!shop || lat == null || lon == null) continue
  const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ')
  const place = [tags['addr:postcode'], tags['addr:city']].filter(Boolean).join(' ')
  // [shop, lat, lon, address]; 5 decimals is ~1 m.
  rows.push([shop, +lat.toFixed(5), +lon.toFixed(5), [street, place].filter(Boolean).join(', ')])
}
rows.sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1])

mkdirSync('public/data', { recursive: true })
const out = {
  source: 'OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright)',
  updated: new Date().toISOString().slice(0, 10),
  branches: rows,
}
writeFileSync('public/data/branches.json', JSON.stringify(out))
const counts = {}
for (const [shop] of rows) counts[shop] = (counts[shop] ?? 0) + 1
console.log(rows.length, 'branches', counts)
