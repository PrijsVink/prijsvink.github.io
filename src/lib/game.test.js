// Run: node --test src/lib/*.test.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { currentStreak, evaluate, gameState, localDate, parseEuro, previousDate, shareText, updateStats } from './game.js'

test('parseEuro', () => {
  assert.equal(parseEuro('2,49'), 2.49)
  assert.equal(parseEuro('€ 2.49'), 2.49)
  assert.equal(parseEuro('3'), 3)
  assert.equal(parseEuro('3,'), 3)
  assert.equal(parseEuro(''), null)
  assert.equal(parseEuro('0'), null)
  assert.equal(parseEuro('abc'), null)
  assert.equal(parseEuro('1,234'), null)
  assert.equal(parseEuro('1000'), null)
})

test('evaluate: win within 5%, direction and heat', () => {
  assert.equal(evaluate(2.49, 2.49).direction, 'win')
  assert.equal(evaluate(2.37, 2.49).direction, 'win') // 0.12 <= 0.1245 -> 12 cents <= 12 cents
  assert.equal(evaluate(2.36, 2.49).direction, 'higher')
  assert.equal(evaluate(2.36, 2.49).heat, 'hot')
  assert.equal(evaluate(3.2, 2.49).direction, 'lower')
  assert.equal(evaluate(3.2, 2.49).heat, 'warm')
  assert.equal(evaluate(9, 2.49).heat, 'cold')
  assert.equal(evaluate(0.5, 0.52).direction, 'win')
})

test('gameState', () => {
  assert.deepEqual(
    [gameState([1, 2], 3).done, gameState([1, 2], 3).left],
    [false, 4],
  )
  assert.equal(gameState([1, 3], 3).won, true)
  assert.equal(gameState([1, 1, 1, 1, 1, 1], 3).done, true)
  assert.equal(gameState([1, 1, 1, 1, 1, 1], 3).won, false)
})

test('dates', () => {
  assert.equal(localDate(new Date(2026, 0, 5)), '2026-01-05')
  assert.equal(previousDate('2026-03-01'), '2026-02-28')
  assert.equal(previousDate('2027-01-01'), '2026-12-31')
})

test('stats and streaks', () => {
  let s = updateStats(undefined, '2026-12-24', true, 3)
  assert.deepEqual([s.played, s.wins, s.streak, s.dist[2]], [1, 1, 1, 1])
  assert.deepEqual(updateStats(s, '2026-12-24', true, 3), s) // same day again
  s = updateStats(s, '2026-12-25', true, 1)
  assert.equal(s.streak, 2)
  assert.equal(currentStreak(s, '2026-12-26'), 2)
  assert.equal(currentStreak(s, '2026-12-27'), 0)
  s = updateStats(s, '2026-12-27', true, 2)
  assert.equal(s.streak, 1) // missed a day
  s = updateStats(s, '2026-12-28', false, 6)
  assert.deepEqual([s.streak, s.maxStreak, s.played, s.wins], [0, 2, 4, 3])
})

test('share text has no price', () => {
  const { results, won } = gameState([1.5, 3, 2.5], 2.49)
  const text = shareText(7, results, won)
  assert.match(text, /^PrijsVink Raad de prijs #7 3\/6\n/)
  assert.ok(!text.includes('2,49') && !text.includes('2.49'))
  assert.match(shareText(0, results, false), /Raad de prijs X\/6/)
})

test('share text in English', () => {
  const { results, won } = gameState([1.5, 3, 2.5], 2.49)
  assert.match(shareText(7, results, won, 'en'), /^PrijsVink Guess the price #7 3\/6\n/)
  assert.match(shareText(0, results, false, 'en'), /^PrijsVink Guess the price X\/6\n/)
  assert.match(shareText(7, results, won, 'nl'), /^PrijsVink Raad de prijs #7 /)
  assert.match(shareText(7, results, won, 'xx'), /^PrijsVink Raad de prijs #7 /) // unknown: Dutch
})
