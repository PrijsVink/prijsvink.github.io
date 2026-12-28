import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MODES, bestPerShop, bestTour, distanceKm, extractAddress, mapsLink, nearestBranches, parseShoppingList, routePlans,
  searchRadius,
} from './route.js'

test('address from receipt text, street on the line above or the same line', () => {
  assert.equal(
    extractAddress('LIDL\nRotterdam WC Binnenhof\nNiels Bohrplaats 25\n3068 JK Rotterdam\nOMSCHRIJVING EUR'),
    'Niels Bohrplaats 25, 3068 JK Rotterdam',
  )
  assert.equal(extractAddress('Hoofdstraat 1a, 1234AB Utrecht'), 'Hoofdstraat 1a, 1234 AB Utrecht')
  assert.equal(extractAddress(['no address here', 'Kerkweg 3\n2611 BB Delft']), 'Kerkweg 3, 2611 BB Delft')
  assert.equal(extractAddress(': Niels Bohrplaats 25\n3068 JK Rotterdam'), 'Niels Bohrplaats 25, 3068 JK Rotterdam')
  assert.equal(extractAddress('Totaal 48,50\nBTW 9% 39,01'), null)
  // SS is not a postcode letter pair.
  assert.equal(extractAddress('1234 SS'), null)
})

test('shopping list lines with quantities', () => {
  assert.deepEqual(parseShoppingList('2 x halfvolle melk\n- bananen\n6 eieren\nkaas 2x\n3x cola\n\n12'), [
    { name: 'halfvolle melk', qty: 2, paid: 0 },
    { name: 'bananen', qty: 1, paid: 0 },
    { name: '6 eieren', qty: 1, paid: 0 },
    { name: 'kaas', qty: 2, paid: 0 },
    { name: 'cola', qty: 3, paid: 0 },
  ])
})

test('distance and nearest branches', () => {
  const rotterdam = { lat: 51.9244, lon: 4.4777 }
  const delft = { lat: 52.0116, lon: 4.3571 }
  assert.ok(Math.abs(distanceKm(rotterdam, delft) - 12.9) < 0.5)
  const branches = [
    ['lidl_nl', 51.925, 4.478, 'a'],
    ['lidl_nl', 51.93, 4.48, 'b'],
    ['jm_nl', 52.0116, 4.3571, 'far'],
  ]
  const near = nearestBranches(branches, rotterdam, 5)
  assert.deepEqual(Object.keys(near), ['lidl_nl'])
  assert.equal(near.lidl_nl[0].address, 'a')
})

test('tour visits each shop once, picks the closer branch, and comes home', () => {
  const home = { lat: 52, lon: 4 }
  const a1 = { shop: 'a', lat: 52.01, lon: 4 }
  const a2 = { shop: 'a', lat: 52.1, lon: 4 }
  const b = { shop: 'b', lat: 52.01, lon: 4.01 }
  const tour = bestTour(home, [[a2, a1], [b]], 'walk')
  assert.deepEqual(tour.stops.map((s) => s.shop).sort(), ['a', 'b'])
  assert.ok(tour.stops.includes(a1))
  assert.ok(tour.km > 0 && tour.km < 5)
})

const cand = (retailer, title, price) => ({ retailer, title, lowest_price: price, plausible: true, score: 1 })

test('route plans: a second shop is worth it only when it saves more than the trip', () => {
  const home = { lat: 52, lon: 4 }
  const near = {
    lidl_nl: [{ shop: 'lidl_nl', lat: 52.005, lon: 4, address: 'near' }],
    jm_nl: [{ shop: 'jm_nl', lat: 52.006, lon: 4.001, address: 'near too' }],
  }
  const rows = [
    { item: { name: 'melk', qty: 1, paid: 0 }, candidates: [cand('lidl_nl', 'melk', 1.0), cand('jm_nl', 'melk', 3.5)] },
    { item: { name: 'kaas', qty: 1, paid: 0 }, candidates: [cand('lidl_nl', 'kaas', 9.0), cand('jm_nl', 'kaas', 4.0)] },
  ]
  const { plans, best } = routePlans(rows, near, home, 'walk')
  assert.deepEqual(plans.map((p) => p.shops), [1, 2])
  assert.equal(best.shops, 2)
  assert.equal(best.missing.length, 0)
  // The second shop saves about €2.50 after the walk: not with a €5 minimum.
  assert.equal(routePlans(rows, near, home, 'walk', 0, 5).best.shops, 1)
  assert.equal(routePlans(rows, near, home, 'walk', 0, 1).best.shops, 2)

  // Same saving, but the other shop is far away by foot: stay with one.
  const far = { ...near, jm_nl: [{ shop: 'jm_nl', lat: 52.02, lon: 4.02, address: 'far' }] }
  const rows2 = [rows[0], { ...rows[1], candidates: [cand('lidl_nl', 'kaas', 4.3), cand('jm_nl', 'kaas', 4.0)] }]
  assert.equal(routePlans(rows2, far, home, 'walk').best.shops, 1)
})

test('route limit: search radius and plans longer than the limit', () => {
  assert.equal(searchRadius('bike'), MODES.bike.maxKm)
  assert.equal(searchRadius('car', 28), 10) // 28 road km = 2 x 10 km x detour 1.4
  const home = { lat: 52, lon: 4 }
  const near = {
    lidl_nl: [{ shop: 'lidl_nl', lat: 52.005, lon: 4, address: 'near' }],
    jm_nl: [{ shop: 'jm_nl', lat: 52.05, lon: 4.05, address: 'farther' }],
  }
  const rows = [
    { item: { name: 'melk', qty: 1, paid: 0 }, candidates: [cand('lidl_nl', 'melk', 1.0), cand('jm_nl', 'melk', 3.5)] },
    { item: { name: 'kaas', qty: 1, paid: 0 }, candidates: [cand('lidl_nl', 'kaas', 29.0), cand('jm_nl', 'kaas', 4.0)] },
  ]
  const free = routePlans(rows, near, home, 'car')
  assert.equal(free.best.shops, 2)
  assert.ok(free.best.km > 5)
  // With a 5 km limit the two-shop trip is too long: Lidl only.
  const limited = routePlans(rows, near, home, 'car', 5)
  assert.deepEqual(limited.plans.map((p) => p.shops), [1])
  assert.ok(limited.plans.every((p) => p.km <= 5))
})

test('route plans: products no near shop sells count as missing, shops without branches are skipped', () => {
  const home = { lat: 52, lon: 4 }
  const near = { lidl_nl: [{ shop: 'lidl_nl', lat: 52.005, lon: 4, address: 'x' }] }
  const rows = [
    { item: { name: 'melk', qty: 2, paid: 0 }, candidates: [cand('lidl_nl', 'melk', 1.0)] },
    { item: { name: 'saus', qty: 1, paid: 0 }, candidates: [cand('oriental_nl', 'saus', 3.0)] },
  ]
  const { best } = routePlans(rows, near, home, 'car')
  assert.equal(best.stores.length, 1)
  assert.equal(best.products, 2)
  assert.deepEqual(best.missing.map((i) => i.name), ['saus'])
  assert.deepEqual(routePlans(rows, {}, home, 'car'), { plans: [], best: null })
})

test('best match per shop is the top ranked one, not the cheapest loose match', () => {
  const row = { candidates: [
    { retailer: 'a', title: 'Campina halfvolle melk', lowest_price: 1.29, score: 1 },
    { retailer: 'a', title: 'Melkan koffiemelk halfvolle', lowest_price: 0.49, score: 1 },
    { retailer: 'b', title: 'melkchocolade', lowest_price: 0.99, score: 0.5 },
  ] }
  assert.deepEqual(Object.fromEntries(Object.entries(bestPerShop(row)).map(([k, c]) => [k, c.title])), { a: 'Campina halfvolle melk' })
})

test('maps link goes from home past the stops back home', () => {
  const url = new URL(mapsLink({ lat: 52, lon: 4 }, [{ lat: 52.1, lon: 4.1 }], 'bike'))
  assert.equal(url.searchParams.get('origin'), '52,4')
  assert.equal(url.searchParams.get('destination'), '52,4')
  assert.equal(url.searchParams.get('waypoints'), '52.1,4.1')
  assert.equal(url.searchParams.get('travelmode'), 'bicycling')
})
