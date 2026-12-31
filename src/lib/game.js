// Daily price game ("Raad de prijs"): pure logic, no DOM. Tested in game.test.js.

export const MAX_GUESSES = 6
// A guess within 5% of the price wins.
export const WIN_SHARE = 0.05

/** Local date of the player as YYYY-MM-DD: the game changes at their midnight. */
export function localDate(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** The day before a YYYY-MM-DD date. */
export function previousDate(date) {
  const [y, m, d] = date.split('-').map(Number)
  return localDate(new Date(y, m - 1, d - 1))
}

/** "2,49", "€ 2.49", "2" -> number; null when it is not a price. */
export function parseEuro(text) {
  const cleaned = String(text ?? '').replace(/€|eur/gi, '').trim().replace(',', '.')
  if (!/^\d{1,3}(\.\d{0,2})?$/.test(cleaned)) return null
  const value = Number(cleaned)
  return value > 0 ? value : null
}

/**
 * How a guess compares to the price.
 * direction: 'win', 'higher' (the price is higher) or 'lower'.
 * heat: 'win', 'hot' (within 15%), 'warm' (within 35%) or 'cold'.
 */
export function evaluate(guess, price) {
  const off = Math.abs(guess - price) / price
  // Round to cents first: 2,37 for a price of 2,49 is 4.8% off, not 4.80001%.
  if (Math.round(Math.abs(guess - price) * 100) <= Math.round(price * WIN_SHARE * 100)) {
    return { direction: 'win', heat: 'win', off }
  }
  return {
    direction: guess < price ? 'higher' : 'lower',
    heat: off <= 0.15 ? 'hot' : off <= 0.35 ? 'warm' : 'cold',
    off,
  }
}

/** State of one day's game from its guesses. */
export function gameState(guesses, price) {
  const results = guesses.map((g) => ({ guess: g, ...evaluate(g, price) }))
  const won = results.some((r) => r.direction === 'win')
  const done = won || guesses.length >= MAX_GUESSES
  return { results, won, done, left: MAX_GUESSES - guesses.length }
}

const SQUARES = { win: '🟩', hot: '🟨', warm: '🟧', cold: '🟥' }
const ARROWS = { win: '✅', higher: '⬆️', lower: '⬇️' }

const SHARE_TITLE = {
  nl: 'PrijsVink Raad de prijs',
  en: 'PrijsVink Guess the price',
  'zh-Hans': 'PrijsVink 猜价格',
  'zh-Hant': 'PrijsVink 猜價格',
}

/** Spoiler-free text to share, in Dutch ('nl'), English ('en'), 'zh-Hans' or 'zh-Hant'; Dutch for an unknown language. */
export function shareText(number, results, won, lang = 'nl') {
  const score = won ? `${results.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`
  const lines = results.map((r) => `${SQUARES[r.heat]}${ARROWS[r.direction]}`)
  const name = SHARE_TITLE[lang] ?? SHARE_TITLE.nl
  const title = number > 0 ? `${name} #${number}` : name
  return `${title} ${score}\n${lines.join('\n')}\nhttps://www.prijsvink.xyz/raad/`
}

export const EMPTY_STATS = { played: 0, wins: 0, streak: 0, maxStreak: 0, lastDate: null, lastWonDate: null, dist: [0, 0, 0, 0, 0, 0] }

/** Stats after finishing the game of `date`; finishing the same day twice changes nothing. */
export function updateStats(stats, date, won, guessCount) {
  const s = { ...EMPTY_STATS, ...stats, dist: [...(stats?.dist ?? EMPTY_STATS.dist)] }
  if (s.lastDate === date) return s
  s.played += 1
  s.lastDate = date
  if (won) {
    s.wins += 1
    s.streak = s.lastWonDate === previousDate(date) ? s.streak + 1 : 1
    s.maxStreak = Math.max(s.maxStreak, s.streak)
    s.lastWonDate = date
    s.dist[guessCount - 1] += 1
  } else {
    s.streak = 0
  }
  return s
}

/** Streak as shown today: it ends when yesterday's game was not won. */
export function currentStreak(stats, today) {
  if (!stats?.lastWonDate) return 0
  return stats.lastWonDate === today || stats.lastWonDate === previousDate(today) ? stats.streak : 0
}
