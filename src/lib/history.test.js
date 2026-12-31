import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  chartModel,
  cleanPoints,
  dayNumber,
  dayString,
  formatDay,
  formatPrice,
  promoCheck,
  scale,
  steps,
  summarize,
  todayNl,
} from './history.js'

const points = [
  { day: '2026-12-01', price: 1.0, bonus_price: null },
  { day: '2026-12-03', price: 1.0, bonus_price: 0.8 },
  { day: '2026-12-10', price: 1.0, bonus_price: null },
  { day: '2026-12-20', price: 1.1, bonus_price: null },
]

test('days are counted in UTC', () => {
  assert.equal(dayNumber('1970-01-02'), 1)
  assert.equal(dayString(dayNumber('2026-03-29')), '2026-03-29') // DST change in NL
  assert.ok(Number.isNaN(dayNumber('soon')))
  assert.equal(todayNl(new Date('2026-12-31T23:30:00Z')), '2027-01-01')
})

test('bad points are dropped and the rest sorted', () => {
  const list = cleanPoints([{ day: '2026-12-02', price: 2, bonus_price: 0 }, { day: 'x', price: 1 }, { day: '2026-12-01', price: 0 }, { day: '2026-12-01', price: 3 }])
  assert.deepEqual(list, [
    { day: '2026-12-01', price: 3, bonus_price: null },
    { day: '2026-12-02', price: 2, bonus_price: null },
  ])
  assert.deepEqual(cleanPoints(null), [])
})

test('each price holds until the next point, the last one until today', () => {
  const s = steps(points, '2026-12-31')
  assert.deepEqual(
    s.map((x) => [dayString(x.from), dayString(x.to), x.price, x.bonus]),
    [
      ['2026-12-01', '2026-12-03', 1.0, null],
      ['2026-12-03', '2026-12-10', 1.0, 0.8],
      ['2026-12-10', '2026-12-20', 1.0, null],
      ['2026-12-20', '2026-12-31', 1.1, null],
    ],
  )
  // A last point after "today" (time zones) does not run backwards.
  assert.equal(steps([{ day: '2027-01-02', price: 1 }], '2027-01-01')[0].to, dayNumber('2027-01-02'))
})

test('scale maps the domain onto the range', () => {
  const y = scale([0, 10], [100, 0])
  assert.equal(y(0), 100)
  assert.equal(y(5), 50)
  assert.equal(scale([3, 3], [0, 10])(3), 5)
})

test('summary: lowest paid, highest regular, now', () => {
  assert.deepEqual(summarize(points), {
    lowest: { price: 0.8, day: '2026-12-03' },
    highest: { price: 1.1, day: '2026-12-20' },
    now: { price: 1.1, regular: 1.1, promo: false, since: '2026-12-20' },
    first: '2026-12-01',
  })
  assert.equal(summarize([]), null)
})

test('a promotion is compared with the lowest price of the 30 days before', () => {
  const real = [
    { day: '2026-10-01', price: 0.7, bonus_price: null }, // before the window
    { day: '2026-11-15', price: 1.0, bonus_price: null },
    { day: '2026-12-20', price: 1.0, bonus_price: 0.85 },
  ]
  // The 30 days before 2026-12-20 start on 2026-11-20; the 0.70 price ended on 2026-11-15.
  assert.deepEqual(promoCheck(real), { start: '2026-12-20', lowestBefore: 1.0, promo: 0.85, real: true })

  const fake = [
    { day: '2026-11-01', price: 0.89, bonus_price: null },
    { day: '2026-12-05', price: 1.29, bonus_price: null }, // raised just before
    { day: '2026-12-20', price: 1.29, bonus_price: 0.99 },
    { day: '2026-12-22', price: 1.29, bonus_price: 0.95 },
  ]
  assert.deepEqual(promoCheck(fake), { start: '2026-12-20', lowestBefore: 0.89, promo: 0.95, real: false })

  assert.equal(promoCheck(points), null) // no promotion now
  assert.equal(promoCheck([{ day: '2026-12-20', price: 1, bonus_price: 0.5 }]), null) // nothing before it
  // First seen 3 days before the promotion: not 30 days of history.
  assert.equal(promoCheck([
    { day: '2026-12-17', price: 1.29, bonus_price: null },
    { day: '2026-12-20', price: 1.29, bonus_price: 0.99 },
  ]), null)
  // Exactly 30 days of history is enough.
  assert.equal(promoCheck([
    { day: '2026-11-20', price: 1.29, bonus_price: null },
    { day: '2026-12-20', price: 1.29, bonus_price: 0.99 },
  ]).real, true)
})

test('chart model: step path, promotion pieces, ticks and days', () => {
  const m = chartModel(points, { width: 200, height: 100, pad: { top: 0, right: 0, bottom: 0, left: 0 }, endDay: '2026-12-31' })
  // 30 days over 200 px; prices 0.8..1.1 with 12% margin over 100 px.
  assert.equal(m.firstDay, '2026-12-01')
  assert.equal(m.lastDay, '2026-12-31')
  assert.match(m.regular, /^M0 \d+(\.\d)?H13\.3V\d+(\.\d)?H60V\d+(\.\d)?H126\.7V\d+(\.\d)?H200$/)
  assert.equal(m.promo.length, 1)
  assert.match(m.promo[0], /^M13\.3 \d+(\.\d)?H60$/)
  assert.deepEqual(m.ticks.map((t) => t.price), [1.1, 0.8])
  assert.ok(m.ticks[0].y < m.ticks[1].y) // higher price higher up
  assert.deepEqual({ price: m.now.price, x: m.now.x, promo: m.now.promo }, { price: 1.1, x: 200, promo: false })
})

test('chart model: one day of history still draws a line', () => {
  const m = chartModel([{ day: '2026-12-31', price: 2, bonus_price: 1.5 }], { width: 100, height: 50, pad: { top: 0, right: 0, bottom: 0, left: 0 }, endDay: '2026-12-31' })
  assert.match(m.regular, /^M0 [\d.]+H100$/)
  assert.match(m.promo[0], /^M0 [\d.]+H100$/)
  assert.equal(m.firstDay, '2026-12-30')
  assert.equal(m.now.promo, true)
  assert.equal(chartModel([], {}), null)
})

test('formats', () => {
  assert.equal(formatPrice(1.2), '€1,20')
  assert.equal(formatPrice(null), '')
  assert.equal(formatDay('2026-12-03', 'nl-NL'), '3 dec')
  assert.equal(formatDay('2026-12-03', 'en-GB', true), '3 Dec 2026')
  assert.equal(formatDay('nope'), '')
})
