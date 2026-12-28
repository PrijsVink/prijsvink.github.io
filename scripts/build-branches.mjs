// Builds public/data/branches.json: branches in the Netherlands for the
// shops on the site. Supermarkets from OpenStreetMap (ODbL); DA from its own
// store pages (www.da.nl/sitemap/stores.xml, ~280 pages, 2 s apart, honest
// bot user agent; robots.txt allows them).
// Run now and then: node scripts/build-branches.mjs   (SKIP_DA=1: OSM only)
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

const UA = 'prijsvink-bot/1.0 (+https://prijsvink.xyz)'
const response = await fetch(OVERPASS, {
  method: 'POST',
  headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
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
// DA (drugstore): the shop's own store pages carry name, address and
// coordinates in __NEXT_DATA__ (props.pageProps.retailStore).
if (!process.env.SKIP_DA) {
  const headers = { 'User-Agent': UA }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const sitemap = await (await fetch('https://www.da.nl/sitemap/stores.xml', { headers })).text()
  const urls = [...sitemap.matchAll(/<loc>(https:\/\/www\.da\.nl\/winkel\/[^<]+)<\/loc>/g)].map((m) => m[1])
  let found = 0
  for (const url of urls) {
    await sleep(2000)
    const res = await fetch(url, { headers })
    if (res.status === 403 || res.status === 429) {
      console.warn(`DA answered ${res.status}: stopping, keeping ${found} stores`)
      break
    }
    if (!res.ok) continue
    const html = await res.text()
    const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
    const store = json && JSON.parse(json[1])?.props?.pageProps?.retailStore
    if (!store || typeof store.latitude !== 'number' || typeof store.longitude !== 'number') continue
    // DA also has stores in Suriname and the Caribbean: keep the Netherlands.
    if (store.latitude < 50.7 || store.latitude > 53.7 || store.longitude < 3.2 || store.longitude > 7.3) continue
    const street = String(store.street ?? '').replace(/\s*\n\s*/g, ' ').trim()
    const place = [store.postcode, store.city].filter(Boolean).join(' ')
    rows.push(['da_nl', +store.latitude.toFixed(5), +store.longitude.toFixed(5), [street, place].filter(Boolean).join(', ')])
    found += 1
  }
  console.log(`DA: ${found} of ${urls.length} store pages`)
}

rows.sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1])

mkdirSync('public/data', { recursive: true })
const out = {
  source: 'OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright); DA: www.da.nl store pages',
  updated: new Date().toISOString().slice(0, 10),
  branches: rows,
}
writeFileSync('public/data/branches.json', JSON.stringify(out))
const counts = {}
for (const [shop] of rows) counts[shop] = (counts[shop] ?? 0) + 1
console.log(rows.length, 'branches', counts)
