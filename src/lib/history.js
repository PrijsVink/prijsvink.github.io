// Price history chart helpers (components/PriceHistory.jsx). Pure, no
// dependencies, tested in history.test.js.
//
// The API (/api/v1/products/history) sends change points, oldest first:
// [{ day: 'YYYY-MM-DD', price, bonus_price|null }]. A price holds until the
// next point; the last one holds until today.

const DAY_MS = 24 * 60 * 60 * 1000

/** Days since 1970-01-01 for 'YYYY-MM-DD' (UTC, so no DST gaps). NaN when invalid. */
export function dayNumber(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day ?? ''))
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS : NaN
}

/** 'YYYY-MM-DD' for a day number. */
export const dayString = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10)

/** Today's date in the Netherlands, 'YYYY-MM-DD'. */
export function todayNl(now = new Date()) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(now)
}

/** The price paid on a point: the promotion price when there is one. */
export const paid = (point) => (point.bonus_price != null && point.bonus_price > 0 ? point.bonus_price : point.price)

/** Valid points only, sorted oldest first. */
export function cleanPoints(points) {
  return (Array.isArray(points) ? points : [])
    .filter((p) => p && Number.isFinite(dayNumber(p.day)) && Number.isFinite(p.price) && p.price > 0)
    .map((p) => ({ day: p.day.slice(0, 10), price: p.price, bonus_price: Number.isFinite(p.bonus_price) && p.bonus_price > 0 ? p.bonus_price : null }))
    .sort((a, b) => dayNumber(a.day) - dayNumber(b.day))
}

/**
 * Steps of the chart in day numbers: one per point, from its day to the next
 * point's day (the last one to `endDay`, or one day when the history ends
 * later than that).
 */
export function steps(points, endDay) {
  const list = cleanPoints(points)
  const end = dayNumber(endDay)
  return list.map((p, i) => {
    const from = dayNumber(p.day)
    const next = i + 1 < list.length ? dayNumber(list[i + 1].day) : Number.isFinite(end) ? Math.max(end, from) : from
    return { from, to: Math.max(next, from), price: p.price, bonus: p.bonus_price }
  })
}

/** A linear scale from [d0, d1] onto [r0, r1]; the middle of the range when the domain is one value. */
export function scale([d0, d1], [r0, r1]) {
  if (d1 === d0) return () => (r0 + r1) / 2
  return (value) => r0 + ((value - d0) / (d1 - d0)) * (r1 - r0)
}

/** Lowest, highest and current price; null without points. */
export function summarize(points) {
  const list = cleanPoints(points)
  if (list.length === 0) return null
  let lowest = list[0]
  let highest = list[0]
  for (const p of list) {
    if (paid(p) < paid(lowest)) lowest = p
    if (p.price > highest.price) highest = p
  }
  const now = list[list.length - 1]
  return {
    lowest: { price: paid(lowest), day: lowest.day },
    highest: { price: highest.price, day: highest.day },
    now: { price: paid(now), regular: now.price, promo: now.bonus_price != null, since: now.day },
    first: list[0].day,
  }
}

/**
 * For a running promotion (the last point has a promotion price): its first
 * day and the lowest price paid in the `days` days before it. That is the
 * honest comparison (EU rule for announced discounts): a "discount" that is
 * not below it is no real discount. null when no promotion runs or the
 * history does not reach back before it.
 */
export function promoCheck(points, days = 30) {
  const list = cleanPoints(points)
  let i = list.length - 1
  if (i < 0 || list[i].bonus_price == null) return null
  while (i > 0 && list[i - 1].bonus_price != null) i -= 1
  if (i === 0) return null
  const start = dayNumber(list[i].day)
  const windowStart = start - days
  // Fewer days of history than the window: "lowest of the 30 days
  // before" would rest on a few days only.
  if (dayNumber(list[0].day) > windowStart) return null
  let lowest = null
  for (let j = 0; j < i; j += 1) {
    const nextDay = dayNumber(list[j + 1].day)
    if (nextDay <= windowStart) continue // ended before the window
    const price = paid(list[j])
    if (lowest === null || price < lowest) lowest = price
  }
  if (lowest === null) return null
  const promo = list[list.length - 1].bonus_price
  return { start: list[i].day, lowestBefore: lowest, promo, real: promo < lowest }
}

/**
 * Everything the SVG needs, in pixels: the regular price as one step path,
 * promotion prices as separate pieces, y ticks for the lowest and highest
 * price, and the first and last day.
 */
export function chartModel(points, { width = 320, height = 120, pad = { top: 10, right: 12, bottom: 20, left: 44 }, endDay } = {}) {
  const list = steps(points, endDay)
  if (list.length === 0) return null
  let x0 = list[0].from
  const x1 = list[list.length - 1].to
  if (x1 === x0) x0 = x1 - 1 // one day: draw a short flat line
  const prices = list.flatMap((s) => (s.bonus != null ? [s.price, s.bonus] : [s.price]))
  const lo = Math.min(...prices)
  const hi = Math.max(...prices)
  const margin = hi > lo ? (hi - lo) * 0.12 : Math.max(lo * 0.1, 0.1)
  const x = scale([x0, x1], [pad.left, width - pad.right])
  const y = scale([lo - margin, hi + margin], [height - pad.bottom, pad.top])
  const r = (v) => Math.round(v * 10) / 10

  // The first step starts at x0 (earlier than its day for a one-day history).
  const from = (s, i) => r(x(i === 0 ? x0 : s.from))
  let regular = ''
  list.forEach((s, i) => {
    const yy = r(y(s.price))
    regular += (i === 0 ? `M${from(s, i)} ${yy}` : `V${yy}`) + `H${r(x(s.to))}`
  })
  const promo = list.flatMap((s, i) => (s.bonus != null ? [`M${from(s, i)} ${r(y(s.bonus))}H${r(x(s.to))}`] : []))
  const last = list[list.length - 1]
  const now = last.bonus ?? last.price
  return {
    width,
    height,
    regular,
    promo,
    ticks: hi > lo ? [{ price: hi, y: r(y(hi)) }, { price: lo, y: r(y(lo)) }] : [{ price: lo, y: r(y(lo)) }],
    firstDay: dayString(x0),
    lastDay: dayString(x1),
    left: pad.left,
    right: width - pad.right,
    bottom: height - pad.bottom,
    now: { price: now, x: r(x(x1)), y: r(y(now)), promo: last.bonus != null },
  }
}

/** '€1,29' (two decimals, Dutch comma, as elsewhere on the site). */
export const formatPrice = (price) => (Number.isFinite(price) ? `€${price.toFixed(2).replace('.', ',')}` : '')

/** A day as '3 dec' (with the year when `withYear`) in `locale`. */
export function formatDay(day, locale = 'nl-NL', withYear = false) {
  const n = dayNumber(day)
  if (!Number.isFinite(n)) return ''
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(
    new Date(n * DAY_MS),
  )
}
