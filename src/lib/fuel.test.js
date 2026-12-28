import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatChecked, formatDay, formatDistance, formatFuelPrice, stationMapsLink, stationsQuery } from './fuel.js'

test('fuel prices keep three decimals', () => {
  assert.equal(formatFuelPrice(2.039), '€ 2,039')
  assert.equal(formatFuelPrice(1.9), '€ 1,900')
})

test('distances in km, metres when close', () => {
  assert.equal(formatDistance(12.34), '12,3 km')
  assert.equal(formatDistance(0.42), '400 m')
  assert.equal(formatDistance(null), '')
})

test('query rounds the position to about 1 km', () => {
  const query = new URLSearchParams(stationsQuery({ fuel: 'diesel', place: { lat: 52.37403, lon: 4.88969 }, radius: 10 }))
  assert.deepEqual(Object.fromEntries(query), { fuel: 'diesel', limit: '30', lat: '52.37', lon: '4.89', radius_km: '10' })
  assert.equal(stationsQuery({ fuel: 'euro95' }), 'fuel=euro95&limit=30')
})

test('maps link and checked time', () => {
  assert.equal(stationMapsLink({ lat: 52.1, lon: 4.5 }),
    'https://www.google.com/maps/dir/?api=1&destination=52.1%2C4.5&travelmode=driving')
  assert.equal(stationMapsLink({ lat: 52.1, lon: 4.5 }, { lat: 52.37, lon: 4.89 }),
    'https://www.google.com/maps/dir/?api=1&destination=52.1%2C4.5&travelmode=driving&origin=52.37%2C4.89')
  const now = new Date('2026-12-28T15:00:00')
  assert.match(formatChecked(new Date('2026-12-28T14:05:00').toISOString(), now), /^14:05$/)
  assert.match(formatChecked(new Date('2026-12-27T09:30:00').toISOString(), now), /^27-12 09:30$/)
  assert.equal(formatChecked('nonsense', now), '')
})

test('formatDay shows the CBS day short', () => {
  assert.match(formatDay('2026-12-21', 'nl'), /^21 dec/)
  assert.match(formatDay('2026-12-21', 'en'), /^21 Dec/)
  assert.equal(formatDay('soon'), 'soon')
})
