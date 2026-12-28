// Shopping route (beta): which shops to buy a list at, which branch of
// each near an address, and in which order to visit them. Distances are
// straight lines times a detour factor: an estimate, not road routing.
import { costOf } from './receipt.js'

/**
 * Per shop the best match for a list item: the first in ranked order
 * (most query words, then fewest extra words, then price). Without a
 * price paid to compare with, the cheapest loose match is often another
 * product ("koffiemelk" for "melk"), so cheapest is not used here.
 */
export function bestPerShop(row) {
  const options = {}
  for (const c of row.candidates) {
    if (c.score < 0.75 || c.plausible === false) continue
    options[c.retailer] ??= c
  }
  return options
}

// Speed, detour factor (road vs straight line), how far a branch may be
// from home, and money cost per km.
export const MODES = {
  walk: { kmh: 4.5, detour: 1.3, maxKm: 2.5, perKm: 0, google: 'walking' },
  bike: { kmh: 15, detour: 1.3, maxKm: 7, perKm: 0, google: 'bicycling' },
  car: { kmh: 30, detour: 1.4, maxKm: 15, perKm: 0.23, google: 'driving' },
}
// Travel time counts as money: euro per hour.
export const TIME_VALUE = 9
// Minutes in each shop beyond the first (finding things, queue, parking).
export const STOP_MINUTES = 5
// Branches per shop tried for the route.
const BRANCHES_PER_SHOP = 3
export const MAX_SHOPS = 4

// Dutch postcode: 4 digits (not starting with 0) and 2 letters; SA, SD and
// SS are not used.
const POSTCODE = /\b([1-9]\d{3}) ?(?!SA|SD|SS)([A-Z]{2})\b/

/**
 * The shop's address printed on a receipt, as one line for an address
 * search: "Niels Bohrplaats 25, 3068 JK Rotterdam". Null when there is no
 * postcode. `texts` is one OCR reading or several (the header can be cut
 * off in one of them).
 */
export function extractAddress(texts) {
  for (const text of [].concat(texts)) {
    const lines = String(text ?? '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim())
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(POSTCODE)
      if (!m) continue
      const city = lines[i].slice(m.index + m[0].length).replace(/[^\p{L}\s'-]/gu, '').trim()
      const before = lines[i].slice(0, m.index).replace(/[,\s]+$/, '')
      // The street is on the same line before the postcode, or the line above.
      const streetLike = (s) => /\p{L}{3,}.*\s\d{1,4}\s?[a-zA-Z]?$/u.test(s)
      const street = (streetLike(before) ? before : (i > 0 && streetLike(lines[i - 1]) ? lines[i - 1] : ''))
        .replace(/^[^\p{L}\d]+/u, '')
      const pc = `${m[1]} ${m[2]}`
      return [street, [pc, city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    }
  }
  return null
}

/**
 * A typed shopping list, one product per line. "2 x melk", "2x melk" and
 * "melk 2x" give a quantity. A bare number stays in the name: "6 eieren"
 * is a box of six, not six boxes.
 */
export function parseShoppingList(text) {
  const items = []
  for (const raw of String(text).split('\n')) {
    let line = raw.replace(/^[\s\-*•·]+/, '').replace(/\s+/g, ' ').trim()
    if (!line) continue
    let qty = 1
    let m = line.match(/^(\d{1,2})\s*[xX×]\s+(.+)$/) || line.match(/^(\d{1,2})[xX×](\p{L}.*)$/u)
    if (m) {
      qty = Number(m[1])
      line = m[2]
    } else if ((m = line.match(/^(.+?)\s+[xX×]?\s*(\d{1,2})\s*[xX×]$/))) {
      qty = Number(m[2])
      line = m[1]
    }
    if (line.length > 100) line = line.slice(0, 100)
    if (/\p{L}/u.test(line)) items.push({ name: line, qty: Math.max(1, Math.min(qty, 99)), paid: 0 })
  }
  return items
}

/** Choices for the longest trip (home, shops, home) in road km; 0 = automatic (MODES[mode].maxKm). */
export const ROUTE_LIMITS = [0, 3, 5, 10, 15, 20, 30, 50]
/** Euros an extra shop must save (after travel) before it is suggested. */
export const MIN_SAVINGS = [0, 1, 2, 3, 5, 10]

/**
 * How far from home to look for branches. Automatic: the mode's maxKm.
 * With a route limit: a branch is only useful if home -> branch -> home
 * fits, so half the limit, in straight-line km (road km / detour).
 */
export function searchRadius(mode, maxRouteKm = 0) {
  if (!maxRouteKm) return MODES[mode].maxKm
  return maxRouteKm / (2 * MODES[mode].detour)
}

/** Great-circle distance in km between { lat, lon } points. */
export function distanceKm(a, b) {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLon = (b.lon - a.lon) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

/**
 * The nearest branches of each shop within `maxKm` of home.
 * branches: [[shop, lat, lon, address]] as in public/data/branches.json.
 * Returns { shop: [{ shop, lat, lon, address, km }] }, nearest first.
 */
export function nearestBranches(branches, home, maxKm, perShop = BRANCHES_PER_SHOP) {
  const near = {}
  for (const [shop, lat, lon, address] of branches) {
    const km = distanceKm(home, { lat, lon })
    if (km <= maxKm) (near[shop] ??= []).push({ shop, lat, lon, address, km })
  }
  for (const shop of Object.keys(near)) near[shop] = near[shop].sort((a, b) => a.km - b.km).slice(0, perShop)
  return near
}

function permutations(list) {
  if (list.length <= 1) return [list]
  return list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((p) => [x, ...p]))
}

/**
 * Shortest round trip from home past one branch of each shop.
 * choices: [[branch, ...] per shop]. Returns { stops, km } (road km
 * estimate, with the mode's detour factor).
 */
export function bestTour(home, choices, mode) {
  let best = { stops: [], km: 0 }
  if (choices.length === 0) return best
  best.km = Infinity
  const pick = (i, chosen) => {
    if (i === choices.length) {
      for (const order of permutations(chosen)) {
        let km = 0
        let at = home
        for (const b of order) {
          km += distanceKm(at, b)
          at = b
        }
        km += distanceKm(at, home)
        if (km < best.km) best = { stops: order, km }
      }
      return
    }
    for (const b of choices[i]) pick(i + 1, [...chosen, b])
  }
  pick(0, [])
  return { stops: best.stops, km: best.km * MODES[mode].detour }
}

/** Minutes and money a trip of `km` costs in `mode`, with `stops` shops. */
export function travelCost(km, stops, mode) {
  const m = MODES[mode]
  const minutes = (km / m.kmh) * 60 + Math.max(0, stops - 1) * STOP_MINUTES
  return { minutes, cost: (minutes / 60) * TIME_VALUE + km * m.perKm }
}

/** Every set of 1..max shops from the list. */
function shopSets(shops, max) {
  const sets = []
  const walk = (start, set) => {
    if (set.length > 0) sets.push(set)
    if (set.length === max) return
    for (let i = start; i < shops.length; i++) walk(i + 1, [...set, shops[i]])
  }
  walk(0, [])
  return sets
}

/**
 * Route plans for a shopping list near home: for 1..MAX_SHOPS shops the
 * plan with the lowest products + travel cost, and which is best overall.
 * rows: ranked rows as on the receipt page ({ item, candidates, ... }).
 * near: nearestBranches(...); home: { lat, lon }. A product a plan's shops do not have counts
 * at its highest price seen, so plans that miss products lose.
 *
 * maxRouteKm (optional): leave out plans whose trip is longer (road km).
 *
 * Returns { plans: [{ shops, stores: [{ shop, branch, lines, subtotal }],
 *   missing: [item], products, km, minutes, travel, total }], best } or
 * { plans: [], best: null } when no shop near has any product.
 */
export function routePlans(rows, near, home, mode, maxRouteKm = 0, minSaving = 0) {
  const entries = rows
    .filter((row) => row.candidates)
    .map((row) => ({ item: row.item, options: bestPerShop(row) }))
    .filter((e) => Object.keys(e.options).length > 0)
  const shops = [...new Set(entries.flatMap((e) => Object.keys(e.options)))].filter((s) => near[s]?.length).sort()
  const worst = (e) => Math.max(...Object.values(e.options).map((c) => costOf(c, e.item)))

  const bySize = {}
  for (const set of shopSets(shops, MAX_SHOPS)) {
    const lines = []
    const missing = []
    let products = 0
    let penalty = 0
    for (const e of entries) {
      let best = null
      for (const shop of set) {
        const c = e.options[shop]
        if (c && (!best || costOf(c, e.item) < costOf(best, e.item))) best = c
      }
      if (best) {
        const cost = costOf(best, e.item)
        lines.push({ item: e.item, candidate: best, cost })
        products += cost
      } else {
        missing.push(e.item)
        penalty += worst(e)
      }
    }
    const used = [...new Set(lines.map((l) => l.candidate.retailer))]
    // A shop in the set that sells nothing cheaper is left out of the trip.
    if (used.length !== set.length) continue
    const tour = bestTour(home, used.map((s) => near[s]), mode)
    if (maxRouteKm && tour.km > maxRouteKm) continue
    const { minutes, cost: travel } = travelCost(tour.km, used.length, mode)
    const score = products + penalty + travel
    const k = used.length
    if (!bySize[k] || score < bySize[k].score) {
      const stores = tour.stops.map((branch) => {
        const own = lines.filter((l) => l.candidate.retailer === branch.shop)
        return { shop: branch.shop, branch, lines: own, subtotal: own.reduce((s, l) => s + l.cost, 0) }
      })
      bySize[k] = { shops: k, stores, missing, products, km: tour.km, minutes, travel, total: products + travel, score }
    }
  }
  const plans = Object.values(bySize).sort((a, b) => a.shops - b.shops)
  if (plans.length === 0) return { plans, best: null }
  // Best: fewest missing products first, then lowest cost with travel. A
  // plan with more shops must beat the smaller one by at least minSaving.
  const best = plans.reduce((a, b) => {
    if (b.missing.length !== a.missing.length) return b.missing.length < a.missing.length ? b : a
    const margin = b.shops > a.shops ? minSaving : 0
    return b.score < a.score - margin ? b : a
  })
  return { plans, best }
}

/** Google Maps directions from home past the stops and back home. */
export function mapsLink(home, stops, mode) {
  const at = (p) => `${p.lat},${p.lon}`
  const params = new URLSearchParams({
    api: '1',
    origin: at(home),
    destination: at(home),
    travelmode: MODES[mode].google,
  })
  if (stops.length) params.set('waypoints', stops.map(at).join('|'))
  return `https://www.google.com/maps/dir/?${params}`
}

/**
 * Look an address up at PDOK Locatieserver (Kadaster, free, no key).
 * Returns { label, lat, lon } or null.
 */
export async function geocode(query, signal) {
  const url = new URL('https://api.pdok.nl/bzk/locatieserver/search/v3_1/free')
  url.search = new URLSearchParams({ q: query, rows: '1', fl: 'weergavenaam,centroide_ll,type' })
  const response = await fetch(url, { signal })
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
  const doc = (await response.json())?.response?.docs?.[0]
  const m = doc?.centroide_ll?.match(/POINT\(([-\d.]+) ([-\d.]+)\)/)
  return m ? { label: doc.weergavenaam, lat: Number(m[2]), lon: Number(m[1]) } : null
}
