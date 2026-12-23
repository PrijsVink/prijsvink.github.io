// Turn receipt text (from OCR or pasted) into items and rank the matches
// the API returns for them. The API builds the search words
// (api/src/receipt.rs). Pure functions, no DOM: see receipt.test.js.

// A price at the end of a line, with an optional minus, VAT code and
// currency: "1,19", "1.19 B", "-0,50", "0,30 B-", "2,15 €", "2,98 21%".
// The VAT code needs a space before it, so "1,50L" is not a price.
const TRAILING_PRICE =
  /(-)?\s*(?:€|eur)?\s*(\d{1,4})[.,](\d{2})(?:\s*(-))?(?:\s+(?:[A-D]|\d{1,2}%?))?\s*(-)?\s*(?:€|eur)?\s*$/i
// "2 x 0,99" or "2X 0.99", but not a pack size such as "24X0,33L".
const QTY_TIMES_PRICE = /(\d{1,3})\s*[xX×]\s*(\d{1,4})[.,](\d{2})(?!\d|\s*(?:l|cl|ml|g|gr|kg|ltr|liter)\b)/i
// "0,512 kg x 2,49 /kg" (weighed products).
const WEIGHT_LINE = /^\s*\d+[.,]\d{1,3}\s*kg\b/i
// Any amount with two decimals.
const AMOUNT = /(\d{1,4})[.,](\d{2})(?!\d)/g

// Whole words that mark a line that is not a product.
const SKIP = new RegExp(
  `\\b(${[
    'sub-?totaal', 'totaal', 'te betalen', 'betaald', 'betaling', 'bedrag',
    'pin', 'pinnen', 'contant', 'wisselgeld', 'terug', 'btw', 'b\\.t\\.w',
    'maestro', 'v pay', 'vpay', 'visa', 'mastercard', 'debit', 'kaart', 'bankpas',
    'terminal', 'transactie', 'autorisatie', 'merchant', 'kassa', 'bon\\s*nr',
    'koopzegels?', 'zegels', 'spaarzegels?', 'airmiles', 'air miles', 'punten',
    'statiegeld', 'emballage', 'retour', 'artikelen', 'aantal', 'uw voordeel',
    'waarvan', 'excl', 'incl', 'filiaal', 'datum', 'tijd', 'totaal korting',
  ].join('|')})\\b`,
  'i',
)
// A positive line that starts like this is a discount, not a product.
const DISCOUNT_START = /^(bonus|korting|actie|prijsvoordeel|\d+e\s+gratis|\d+e\s+halve)\b/i
// Words in a discount line that say nothing about the product.
const DISCOUNT_WORDS = new Set(['bonus', 'korting', 'actie', 'prijsvoordeel', 'gratis', 'halve', 'prijs', 'voordeel', 'box'])

const toCents = (euros, cents) => Number(euros) * 100 + Number(cents)
const wordsOf = (text) => text.toLowerCase().match(/[a-zà-ÿ]{3,}/g) ?? []

// OCR often reads 0 as O: "1,O9" -> "1,09", "O,89" -> "0,89".
const fixDigits = (line) =>
  line.replace(/(?<=\d[.,]?)[Oo]|[Oo](?=[.,]\d)/g, '0')

/**
 * The product a discount line belongs to: the latest item sharing a word
 * with it ("BONUS AH MELK" -> "AH HALFV MELK"), else the item above.
 */
function discountTarget(items, name) {
  const words = wordsOf(name).filter((w) => !DISCOUNT_WORDS.has(w) && w !== 'jumbo')
  for (let i = items.length - 1; i >= 0 && words.length > 0; i--) {
    const itemWords = new Set(wordsOf(items[i].name))
    if (words.some((w) => itemWords.has(w))) return items[i]
  }
  return items[items.length - 1]
}

/**
 * Parse receipt text into items: { id, name, qty, paid } with paid in euros
 * for the whole line (quantity included, discounts subtracted).
 */
export function parseReceipt(text) {
  const items = []
  let nextId = 1
  // A line with a name but no price: weighed products print the amount on
  // the next line.
  let pendingName = null
  const push = (name, qty, paidCents) => {
    items.push({ id: nextId++, name, qty, paidCents })
    pendingName = null
  }

  for (const raw of text.split(/\r?\n/)) {
    const line = fixDigits(raw.replace(/\s+/g, ' ').trim())
    if (line.length < 3) continue
    const last = items[items.length - 1]

    if (WEIGHT_LINE.test(line)) {
      // "0,512 kg x 2,49 EUR/kg 1,27 A": the last amount is the total when
      // there are two.
      const amounts = [...line.matchAll(AMOUNT)]
      if (pendingName && amounts.length >= 2) {
        const total = amounts[amounts.length - 1]
        push(pendingName, 1, toCents(total[1], total[2]))
      }
      continue
    }

    // "2 x 0,99   1,98" with no name: the quantity of the product above.
    const qtyOnly = line.match(QTY_TIMES_PRICE)
    if (qtyOnly && !/[a-z]{3,}/i.test(line.replace(QTY_TIMES_PRICE, '').replace(TRAILING_PRICE, ''))) {
      if (last) {
        last.qty = Number(qtyOnly[1])
        const total = line.match(TRAILING_PRICE)
        last.paidCents = total && total.index >= qtyOnly.index + qtyOnly[0].length
          ? toCents(total[2], total[3])
          : last.qty * toCents(qtyOnly[2], qtyOnly[3])
      }
      continue
    }

    const price = line.match(TRAILING_PRICE)
    let name = (price ? line.slice(0, price.index) : line).trim()
    if (SKIP.test(name)) {
      pendingName = null
      continue
    }
    if (!price) {
      pendingName = /[a-z]{3,}/i.test(name) ? name : null
      continue
    }
    const cents = toCents(price[2], price[3])
    const negative = Boolean(price[1] || price[4] || price[5])

    if (negative || DISCOUNT_START.test(name)) {
      const target = discountTarget(items, name)
      if (target) target.paidCents = Math.max(0, target.paidCents - cents)
      pendingName = null
      continue
    }

    let qty = 1
    const inline = name.match(QTY_TIMES_PRICE)
    if (inline) {
      qty = Number(inline[1])
      name = name.replace(QTY_TIMES_PRICE, ' ')
    } else {
      // "2 HALFV MELK 0,99 1,98", "2 x Yoghurt 1,10 2,20", "1 AH BANANEN".
      // A bare number before a name with no unit price ("10 EIEREN") is a
      // pack count and stays in the name.
      const lead = name.match(/^(\d{1,2})\s*([xX×])?\s+(.*?)(?:\s+(\d{1,4})[.,](\d{2}))?$/)
      if (lead && /[a-z]{2,}/i.test(lead[3])) {
        const count = Number(lead[1])
        if (lead[4] !== undefined || lead[2] || count === 1) {
          qty = count || 1
          name = lead[3]
        }
      }
    }
    name = name.replace(/[*#|_=]+/g, ' ').replace(/\s+/g, ' ').trim()
    if (!/[a-z]{2,}/i.test(name)) continue

    push(name, qty || 1, cents)
  }
  return items.map(({ paidCents, ...item }) => ({ ...item, paid: paidCents / 100 }))
}

// Shop names as receipts print them. Header lines are checked first:
// product lines can contain "plus" or "dirk" too.
const SHOP_PATTERNS = [
  ['ah_nl', /albert\s*heijn|\bah\.nl\b|\bah to go\b/i],
  ['jm_nl', /\bjumbo\b/i],
  ['lidl_nl', /\blidl\b/i],
  ['aldi_nl', /\baldi\b/i],
  ['dekamarkt_nl', /\bdeka\s*markt\b|\bdekamarkt\b/i],
  ['dirk_nl', /dirk van den broek|\bdirk\b/i],
  ['hoogvliet_nl', /\bhoogvliet\b/i],
  ['spar_nl', /\bspar\b/i],
  ['vomar_nl', /\bvomar\b/i],
  ['poiesz_nl', /\bpoiesz\b/i],
  ['plus_nl', /\bplus\b/i],
  ['oriental_nl', /amazing\s*oriental|orientalwebshop/i],
]
// Names that are unique enough to trust anywhere on the receipt (the
// footer often has "www.ah.nl" or "Bedankt voor uw bezoek aan Jumbo").
const SHOP_ANYWHERE = new Set(['ah_nl', 'jm_nl', 'lidl_nl', 'aldi_nl', 'dekamarkt_nl', 'hoogvliet_nl', 'vomar_nl', 'poiesz_nl', 'oriental_nl'])

/** The shop a receipt is from (retailer id), or null when unclear. */
export function detectShop(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const find = (part, allowed) => {
    for (const [id, re] of SHOP_PATTERNS) {
      if (allowed(id) && part.some((l) => re.test(l))) return id
    }
    return null
  }
  return find(lines.slice(0, 6), () => true)
    ?? find(lines, (id) => SHOP_ANYWHERE.has(id))
}

const titleWords = (title) => title.toLowerCase().split(/[^a-z0-9à-ÿ]+/).filter(Boolean)
// Rough Dutch stem: no plural/inflection ending, no doubled vowel, so
// banaan/bananen, tomaat/tomaten, peer/peren and halfvol/halfvolle meet.
const stem = (w) => w.replace(/(en|s|e)$/, '').replace(/([aeou])\1/g, '$1').replace(/(.)\1$/, '$1')
const sameWord = (t, w) => t === w || stem(t) === stem(w)

/**
 * How well a title matches the query words: 1 per word found as a word,
 * 0.5 per word that only starts a longer word ("melk" in "melkan").
 */
export function matchScore(query, title) {
  const words = query.split(' ').filter(Boolean)
  if (words.length === 0) return 0
  const tw = titleWords(title)
  const points = words.map((w) =>
    tw.some((t) => sameWord(t, w)) ? 1 : tw.some((t) => t.startsWith(w) || t.endsWith(w)) ? 0.5 : 0)
  return points.reduce((sum, p) => sum + p, 0) / words.length
}

/** Share of the title's words (sizes left out) that are query words. */
function coverage(query, title) {
  const words = query.split(' ').filter(Boolean)
  const tw = titleWords(title).filter((t) => !/^\d/.test(t) && !SIZE_UNITS.has(t))
  if (tw.length === 0) return 0
  return tw.filter((t) => words.some((w) => sameWord(t, w) || t.startsWith(w))).length / tw.length
}

const SIZE_UNITS = new Set(['g', 'gr', 'gram', 'kg', 'l', 'lt', 'ltr', 'liter', 'ml', 'cl', 'x', 'stuks', 'st'])
const UNIT_FACTOR = { g: 1, gr: 1, gram: 1, kg: 1000, ml: 1, cl: 10, l: 1000, lt: 1000, ltr: 1000, liter: 1000 }

/**
 * Pack size in grams or millilitres from text such as "500G", "1L",
 * "4 x 2.4 L", "6x33cl". Null when there is none.
 */
export function parseSize(text) {
  if (!text) return null
  const m = text.toLowerCase().match(/(?:(\d+)\s*x\s*)?(\d+(?:[.,]\d+)?)\s*(kg|gram|gr|g|liter|ltr|lt|ml|cl|l)\b/)
  if (!m) return null
  const count = m[1] ? Number(m[1]) : 1
  return count * Number(m[2].replace(',', '.')) * UNIT_FACTOR[m[3]]
}

/**
 * Rank search results for one item. Best match first:
 *   1. query words found in the title,
 *   2. plausible: same pack size when the receipt shows one, and a price
 *      near what was paid for one unit (a 4-pack is not one bottle),
 *   3. fewest extra words in the title ("halfvolle melk" before
 *      "koffiemelk halfvolle"),
 *   4. lowest price.
 */
export function rankCandidates(item, query, results) {
  const unitPaid = item.paid > 0 ? item.paid / (item.qty || 1) : null
  const wantSize = parseSize(item.name)
  return results
    .map((r) => {
      const score = matchScore(query, r.title)
      const ratio = unitPaid ? r.lowest_price / unitPaid : 1
      const haveSize = wantSize ? parseSize(r.unit_size) ?? parseSize(r.title) : null
      const sizeOk = wantSize && haveSize ? haveSize / wantSize >= 0.8 && haveSize / wantSize <= 1.25 : null
      const plausible = ratio >= 0.35 && ratio <= 1.6 && sizeOk !== false
      return { ...r, score, plausible, sizeOk, cover: coverage(query, r.title) }
    })
    .sort((a, b) =>
      Math.round(b.score * 4) - Math.round(a.score * 4)
      || Number(b.plausible) - Number(a.plausible)
      || Number(b.sizeOk === true) - Number(a.sizeOk === true)
      || Math.round(b.cover * 3) - Math.round(a.cover * 3)
      || a.lowest_price - b.lowest_price)
}

/**
 * Per shop: how many items it has a plausible match for, what those cost
 * there, and what was paid for the same items.
 */
export function shopTotals(rows) {
  const totals = {}
  for (const row of rows) {
    if (!row.candidates) continue
    const qty = row.item.qty || 1
    const perShop = {}
    for (const c of row.candidates) {
      if (!c.plausible || c.score < 0.5) continue
      if (!perShop[c.retailer] || c.lowest_price < perShop[c.retailer]) {
        perShop[c.retailer] = c.lowest_price
      }
    }
    for (const [shop, price] of Object.entries(perShop)) {
      const t = (totals[shop] ??= { shop, items: 0, cost: 0, paid: 0 })
      t.items += 1
      t.cost += price * qty
      t.paid += row.item.paid
    }
  }
  return Object.values(totals).sort((a, b) => b.items - a.items || (a.cost - a.paid) - (b.cost - b.paid))
}

/**
 * Best believable candidate per shop for one row: a plausible match with
 * most query words, or the product the user picked (always kept).
 */
function optionsPerShop(row) {
  const options = {}
  for (const c of row.candidates) {
    if (!c.plausible || c.score < 0.5) continue
    if (!options[c.retailer] || c.lowest_price < options[c.retailer].lowest_price) options[c.retailer] = c
  }
  if (row.chosen) {
    const pick = row.candidates[row.choice ?? 0]
    if (pick) options[pick.retailer] = pick
  }
  return options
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
 * Where to buy the receipt's products for the lowest total, using at most
 * `maxShops` shops (Infinity: any number). Only rows with a price paid
 * count, so the saving compares like with like. A product no chosen shop
 * has a believable match for stays at the price paid ("kept").
 *
 * Returns { stores: [{ shop, lines: [{ item, candidate, cost }], subtotal }],
 *           kept: [item], total, paid, saving }.
 */
export function shoppingPlan(rows, maxShops = Infinity) {
  const entries = rows
    .filter((row) => row.candidates && row.item.paid > 0)
    .map((row) => ({ item: row.item, options: optionsPerShop(row) }))
  const paid = entries.reduce((sum, e) => sum + e.item.paid, 0)
  const shops = [...new Set(entries.flatMap((e) => Object.keys(e.options)))].sort()

  const evaluate = (set) => {
    const lines = []
    const kept = []
    let total = 0
    for (const { item, options } of entries) {
      let best = null
      for (const shop of set) {
        const c = options[shop]
        if (c && (!best || c.lowest_price < best.lowest_price)) best = c
      }
      // A product is moved only when it is cheaper there.
      const cost = best ? best.lowest_price * (item.qty || 1) : Infinity
      if (best && cost < item.paid) {
        lines.push({ item, candidate: best, cost })
        total += cost
      } else {
        kept.push(item)
        total += item.paid
      }
    }
    return { lines, kept, total, used: new Set(lines.map((l) => l.candidate.retailer)).size }
  }

  let best = evaluate([])
  if (shops.length > 0) {
    // Any number of shops: the cheapest shop per product is optimal.
    const sets = maxShops >= shops.length ? [shops] : shopSets(shops, maxShops)
    for (const set of sets) {
      const plan = evaluate(set)
      if (plan.total < best.total - 0.0001 || (Math.abs(plan.total - best.total) < 0.0001 && plan.used < best.used)) {
        best = plan
      }
    }
  }

  const stores = {}
  for (const line of best.lines) {
    const store = (stores[line.candidate.retailer] ??= { shop: line.candidate.retailer, lines: [], subtotal: 0 })
    store.lines.push(line)
    store.subtotal += line.cost
  }
  return {
    stores: Object.values(stores).sort((a, b) => b.subtotal - a.subtotal),
    kept: best.kept,
    total: best.total,
    paid,
    saving: paid - best.total,
  }
}

export const formatEuro = (value) =>
  `€ ${(Math.round(value * 100) / 100).toFixed(2).replace('.', ',')}`
