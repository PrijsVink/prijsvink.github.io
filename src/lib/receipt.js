// Turn receipt text (from OCR or pasted) into items and rank the matches
// the API returns for them. The API builds the search words
// (api/src/receipt.rs). Pure functions, no DOM: see receipt.test.js.

// A price at the end of a line, with an optional minus, VAT code and
// currency: "1,19", "1.19 B", "-0,50", "0,30 B-", "2,15 €", "2,98 21%".
// The VAT code needs a space before it, so "1,50L" is not a price.
const TRAILING_PRICE =
  /(-)?\s*(?:€|eur)?\s*(\d{1,4})[.,](\d{2})(?:\s*(-))?(?:\s+(?:[A-D]|\d{1,2}%?|[|!\]])[\])|!]?)?\s*(-)?\s*(?:€|eur)?\s*$/i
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
    'voordeel', 'eft', 'kassabon', 'klantticket',
  ].join('|')})\\b`,
  'i',
)
// A positive line that starts like this is a discount, not a product.
// "KIES&MIX KOEK -1,07": Jumbo's mix-and-match discount.
const DISCOUNT_START = /^(bonus|korting|actie|prijsvoordeel|kies\s*&\s*mix|\d+e\s+gratis|\d+e\s+halve)\b/i
// Words in a discount line that say nothing about the product.
const DISCOUNT_WORDS = new Set(['bonus', 'korting', 'actie', 'prijsvoordeel', 'gratis', 'halve', 'prijs', 'voordeel', 'box', 'kies', 'mix'])

// Shop names on house-brand products: "HOOGVLIET GARNALEN" and "HOOGVLIET
// KANEELSUIS" share no product word.
const HOUSE_BRANDS = new Set(['jumbo', 'hoogvliet', 'lidl', 'aldi', 'dirk', 'plus', 'spar', 'vomar', 'poiesz', 'deka', 'dekamarkt', 'g\'woon'])

const toCents = (euros, cents) => Number(euros) * 100 + Number(cents)
const wordsOf = (text) => text.toLowerCase().match(/[a-zà-ÿ]{3,}/g) ?? []

// OCR often reads 0 as O ("1,O9" -> "1,09", "O,89" -> "0,89") and the
// decimal comma as a colon, slash or quote ("0:59", "5/99", "-0'80").
const fixDigits = (line) =>
  line
    .replace(/(?<=\d[.,]?)[Oo]|[Oo](?=[.,]\d)/g, '0')
    .replace(/(?<=(?:^|[\s-])\d{1,3})[:;/'’`](?=\d{2}(?!\d))/g, ',')
    // A quote right before an amount is a minus OCR misread: "„2,47",
    // "“1,02" -> "-2,47", "-1,02".
    .replace(/(?<=\s)[„‚“”"](?=\d{1,3}[.,]\d{2})/g, '-')

// Junk OCR reads at the start of a line: punctuation from the paper edge,
// and a lone letter or misread "1" ("| HOOGVLIET", "E Bananen", "B 1,284 kg").
// Background texture left of the receipt gives short junk tokens too:
// "ee 1 BROCCOLI", "4 1 HOOGVLIET", "e, d 2 ZALMROL". A token of one or
// two characters is dropped unless it is a quantity before a word or AH.
const cleanStart = (line) => {
  const tokens = line.replace(/^[^\p{L}\p{N}-]+/u, '').split(' ')
  while (tokens.length > 1) {
    const [first, next] = tokens
    const quantity = /^\d{1,2}$/.test(first) && /\p{L}{2,}/u.test(next)
    const times = /^\d{1,3}$/.test(first) && /^[xX×]/.test(next)
    if (quantity || times || first.length > 2 || /^AH$/i.test(first)) break
    if (/^-?\d/.test(first) && /^-?\d/.test(next) && tokens.length === 2) break
    tokens.shift()
  }
  return tokens.join(' ').replace(/^[^\p{L}\p{N}-]+/u, '')
}

// The line with the amount to pay: no product follows it. "Totaal
// korting" and "totaal voordeel" are discounts, not the end.
const END_LINE = /^(?:\d{1,3}\s+)?(?:tota+[l1|\]]|te betalen)(?![\p{L}])(?!\s*(?:korting|voordeel|prijsvoordeel|besparing))/iu
// Column headers ("Aant Omschrijving Prijs Bedrag"): not a product.
const HEADER = /\b(omschrijving|prijs\s+bedrag)\b/i

// Amounts at the end of a line, last first, with the text before them:
// "3 CROISSANT 0,48 1,44 1" -> { head: "3 CROISSANT", amounts: [144, 48] }.
function tailAmounts(line) {
  const amounts = []
  let head = line
  for (let i = 0; i < 2; i++) {
    const m = head.match(TRAILING_PRICE)
    if (!m) break
    amounts.push((m[1] || m[4] || m[5] ? -1 : 1) * toCents(m[2], m[3]))
    head = head.slice(0, m.index).trimEnd()
  }
  return { head, amounts }
}

// Digits OCR mixes up on thermal print.
const LOOKALIKE = ['56', '59', '69', '68', '38', '08', '17', '35', '89']
/** Same amount, or one digit off by a typical OCR confusion. */
function closeAmount(a, b) {
  if (a === b) return true
  const x = String(Math.abs(a))
  const y = String(Math.abs(b))
  if (x.length !== y.length || Math.sign(a) !== Math.sign(b)) return false
  let diff = 0
  for (let i = 0; i < x.length; i++) {
    if (x[i] === y[i]) continue
    diff++
    if (!LOOKALIKE.includes(x[i] + y[i]) && !LOOKALIKE.includes(y[i] + x[i])) return false
  }
  return diff === 1
}

/**
 * A photo of a bent or creased receipt can put the amount column a line
 * above or below its product, so OCR joins "KIP SUPREM 9,99" with the
 * amount of the next product, often only for part of the receipt.
 * Receipts with a unit price and an amount column show the true offset:
 * amount = quantity x unit price. Per line we pick the offset (-1, 0, +1)
 * that explains most lines, changing it as rarely as possible (dynamic
 * programming), and move the amounts. A product line whose amount still
 * does not fit gets quantity x unit price: its amount was lost where the
 * offset changes.
 */
function realignAmounts(lines) {
  const rows = lines.map((line) => {
    const { head, amounts } = tailAmounts(line)
    const lead = head.match(/^(\d{1,2})\s+\D/)
    return { head, amounts, qty: lead ? Number(lead[1]) || 1 : 1, hasQty: Boolean(lead) }
  })
  // The unit price sits next to the name, so it stays on the right line.
  const unit = (row) => (row?.amounts.length === 2 && row.amounts[1] > 0 ? row.amounts[1] : null)
  const last = (row) => (row?.amounts.length > 0 ? row.amounts[0] : null)
  const fits = (row, amount) => {
    const price = unit(row)
    if (!price || amount == null || amount <= 0) return false
    if (closeAmount(amount, price * row.qty)) return true
    const n = amount / price
    return Math.abs(n - Math.round(n)) < 0.01 && Math.round(n) >= 1 && Math.round(n) <= 30
  }
  const shifts = [-1, 0, 1]
  const at = (i, s) => (fits(rows[i], last(rows[i - s])) ? 1 : 0)
  // Without two-column lines there is nothing to go on.
  if (rows.filter((row) => unit(row)).length < 3) return lines
  // best[i][k]: best score up to line i with shift k; from[i][k]: previous k.
  const best = []
  const from = []
  rows.forEach((_, i) => {
    best[i] = []
    from[i] = []
    shifts.forEach((s, k) => {
      if (i === 0) {
        best[i][k] = at(i, s) - (s === 0 ? 0 : 0.6)
        return
      }
      let top = -Infinity
      let arg = 0
      shifts.forEach((_, j) => {
        const v = best[i - 1][j] - (j === k ? 0 : 0.5)
        if (v > top) {
          top = v
          arg = j
        }
      })
      best[i][k] = top + at(i, s)
      from[i][k] = arg
    })
  })
  let k = best[rows.length - 1].indexOf(Math.max(...best[rows.length - 1]))
  const chosen = []
  for (let i = rows.length - 1; i >= 0; i--) {
    chosen[i] = shifts[k]
    if (i > 0) k = from[i][k]
  }
  // Lines that fit no offset (headers, discounts) take the offset of the
  // nearest line below that does, so they do not count as a change.
  const informative = rows.map((_, i) => shifts.some((s) => at(i, s)))
  for (let i = rows.length - 1; i >= 0; i--) {
    if (!informative[i]) {
      const below = chosen.findIndex((_, j) => j > i && informative[j])
      if (below !== -1) chosen[i] = chosen[below]
    }
  }
  const fitsNow = rows.reduce((n, row) => n + (fits(row, last(row)) ? 1 : 0), 0)
  const fitsMoved = rows.reduce((n, _, i) => n + at(i, chosen[i]), 0)
  if (fitsMoved < fitsNow + 2) return lines
  return rows.map((row, i) => {
    let amount = last(rows[i - chosen[i]])
    const price = unit(row)
    // A weighed product (2,50/kg, 1,34) never fits; only fill in where
    // the amount is missing or belongs to a discount, or the offset changes.
    const edge = chosen[i - 1] !== undefined && chosen[i - 1] !== chosen[i]
      || chosen[i + 1] !== undefined && chosen[i + 1] !== chosen[i]
    if (price != null && !fits(row, amount) && (amount == null || amount < 0 || edge)) amount = price * row.qty
    const keep = price != null ? ` ${euros(price)}` : ''
    return amount == null ? `${row.head}${keep}` : `${row.head}${keep} ${euros(amount)}`
  })
}

const euros = (cents) => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)},${String(Math.abs(cents) % 100).padStart(2, '0')}`

/**
 * The product a discount line belongs to: the latest item sharing a word
 * with it ("BONUS AH MELK" -> "AH HALFV MELK"), else the item above.
 */
function discountTarget(items, name) {
  const words = wordsOf(name).filter((w) => !DISCOUNT_WORDS.has(w) && !HOUSE_BRANDS.has(w))
  for (let i = items.length - 1; i >= 0 && words.length > 0; i--) {
    const itemWords = new Set(wordsOf(items[i].name))
    if (words.some((w) => itemWords.has(w))) return items[i]
  }
  return items[items.length - 1]
}

// Junk OCR reads after an amount: accented letters or symbols from the
// paper edge ("1,89 àá"). A VAT code (letter or digit) stays.
const TRAILING_JUNK = /(\d[.,]\d{2})\s+[^\p{ASCII}\s]{1,3}$/u
const receiptLines = (text) =>
  text.split(/\r?\n/).map((l) => fixDigits(l.replace(/\s+/g, ' ').trim()).replace(TRAILING_JUNK, '$1'))

/**
 * Parse receipt text into items: { id, name, qty, paid } with paid in euros
 * for the whole line (quantity included, discounts subtracted). An item
 * whose quantity x unit price does not match its amount has `check: true`
 * (OCR misread one of them).
 */
export function parseReceipt(text) {
  return parseItems(text).map(({ paidCents, unitCents: _unit, ...item }) => ({ ...item, paid: paidCents / 100 }))
}

// parseReceipt with amounts in cents and the unit price (unitCents) of
// lines that print one.
function parseItems(text) {
  const items = []
  let nextId = 1
  // A line with a name but no price: weighed products print the amount on
  // the next line.
  let pendingName = null
  const push = (name, qty, paidCents, extra = {}) => {
    items.push({ id: nextId++, name, qty, paidCents, ...extra })
    pendingName = null
  }

  const cleaned = []
  const rawLines = receiptLines(text)
  // Receipts that end each line with a VAT code ("0,97 1"): OCR sometimes
  // drops the comma and the space, "0971". Put them back.
  const vatCoded = rawLines.filter((l) => /\d[.,]\d{2} [1-3]$/.test(l)).length >= 3
  // Receipts with a quantity column ("Aant"): most lines start with "1 ".
  // There a leading number is always the quantity, also when the unit
  // price is unreadable ("4 GEROOKTE ZALM 4,5 18,20").
  const qtyColumn = rawLines.filter((l) => /^1\s+\p{L}{3,}/u.test(l)).length >= 4
  const letterCoded = rawLines.filter((l) => /\d[.,]\d{2} [AB]$/.test(l)).length >= 2
  // AH prints a column header "AANTAL OMSCHRIJVING PRIJS BEDRAG".
  const qtyHeader = rawLines.some((l) => /\baantal\b.*\bomschrijving\b/i.test(l))
  for (const raw of rawLines) {
    let plain = vatCoded ? raw.replace(/(\s-?\d{1,2})(\d{2})([1-3])$/, '$1,$2 $3') : raw
    // Letter VAT codes (Lidl: A, B): a "B" glued to the amount is read as
    // 8 or B: "0,798" -> "0,79 B".
    if (letterCoded) plain = plain.replace(/(\d[.,]\d{2})[8B]$/, '$1 B')
    const line = cleanStart(plain)
    // Below the total are payment lines: "Bankpas 12,03" read as "pen".
    // Checked before and after junk removal ("& Te betalen" loses "Te").
    if (END_LINE.test(line) || END_LINE.test(plain.replace(/^[^\p{L}\p{N}]+/u, ''))) break
    if (line.length < 3) continue
    cleaned.push(line)
  }

  for (const line of realignAmounts(cleaned)) {
    if (HEADER.test(line)) {
      pendingName = null
      continue
    }
    const last = items[items.length - 1]

    if (WEIGHT_LINE.test(line)) {
      // "0,512 kg x 2,49 EUR/kg 1,27 A": the last amount is the total when
      // there are two.
      const amounts = [...line.matchAll(AMOUNT)]
      const w = line.match(/(\d+)[.,](\d{1,3})\s*kg\s*[xX×]\s*(\d{1,3})[.,](\d{2})/i)
      const weight = w ? { weightKg: Number(`${w[1]}.${w[2]}`), perKg: toCents(w[3], w[4]) / 100 } : {}
      if (pendingName && amounts.length >= 2) {
        const total = amounts[amounts.length - 1]
        push(pendingName, 1, toCents(total[1], total[2]), weight)
      } else if (last && w && !last.weightKg) {
        // "Bananen 1,83 B" then "2,318 kg x 0,79 EUR": the weight of the
        // product above.
        Object.assign(last, weight)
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
    // "1 KIP SUPREM 9,99 9,99", "4 ZALM 4,55 18,20": with a unit price and
    // an amount, the quantity is their ratio (OCR misreads the printed 1 as 4).
    const before = name.match(TRAILING_PRICE)
    const unitCents = before ? toCents(before[2], before[3]) : 0
    const ratio = unitCents > 0 ? cents / unitCents : 0
    const inline = name.match(QTY_TIMES_PRICE)
    const sameAsUnit = before && closeAmount(cents, unitCents)
    let weight = {}
    // The quantity printed in a quantity column ("2 STROOPWAFELS 3,99 7,98").
    const leadQty = Number(name.match(/^(\d{1,2})\s+(?=\D)/)?.[1] ?? 0)
    if (!inline && before && (sameAsUnit || (ratio >= 1 && Math.abs(ratio - Math.round(ratio)) < 0.01 && Math.round(ratio) <= 30))) {
      qty = sameAsUnit ? 1 : Math.round(ratio)
      name = name.slice(0, before.index).replace(/^\d{1,2}\s*[xX×]?\s+(?=\D)/, '')
      weight = { unitCents }
    } else if (!inline && before && (qtyColumn || qtyHeader) && leadQty >= 2) {
      // "2 STROOPWAFELS 1,94 7,99": the quantity column says 2, so this is
      // not a weighed product. 2 x 1,94 is not 7,99: OCR misread the unit
      // price or the amount. Keep the amount and mark the line.
      qty = leadQty
      name = name.slice(0, before.index).replace(/^\d{1,2}\s+(?=\D)/, '')
      weight = { unitCents, check: true }
    } else if (!inline && before && ratio > 0.05 && ratio < 5) {
      // "1 BROCCOLI LOS 2,50 1,34": not a whole number of units, so a
      // weighed product: 2,50 per kg, 0,536 kg.
      weight = { weightKg: Math.round(ratio * 1000) / 1000, perKg: unitCents / 100 }
      name = name.slice(0, before.index).replace(/^\d{1,2}\s*[xX×]?\s+(?=\D)/, '')
    } else if (inline) {
      qty = Number(inline[1])
      name = name.replace(QTY_TIMES_PRICE, ' ')
    } else {
      // "2 HALFV MELK 0,99 1,98", "2 x Yoghurt 1,10 2,20", "1 AH BANANEN".
      // A bare number before a name with no unit price ("10 EIEREN") is a
      // pack count and stays in the name.
      const lead = name.match(/^(\d{1,2})\s*([xX×])?\s+(.*?)(?:\s+(\d{1,4})[.,](\d{2}))?$/)
      if (lead && /[a-z]{2,}/i.test(lead[3])) {
        const count = Number(lead[1])
        if (lead[4] !== undefined || lead[2] || count === 1 || (qtyColumn && count >= 1)) {
          qty = count || 1
          name = lead[3]
        }
      }
    }
    // Article numbers before the name (Action: "3222904 philips batterijen").
    name = name.replace(/^\d{5,8}\s+(?=\p{L})/u, '')
    // OCR leftovers of a unit price after the name: "GEROOKTE ZALM 4,5".
    name = name.replace(/\s+\d{1,3}[.,]\d?$/, '')
    name = name.replace(/[*#|_=]+/g, ' ').replace(/\s+/g, ' ').trim()
    if (!/[a-z]{2,}/i.test(name)) continue

    push(name, qty || 1, cents, weight)
  }
  return items
}

/**
 * The amount to pay printed on the receipt ("TOTAAL 17,14", "Totaal
 * 16,80"), in cents, or null when no total line with an amount is found.
 */
export function printedTotal(text) {
  for (const raw of text.split(/\r?\n/)) {
    const line = fixDigits(raw.replace(/\s+/g, ' ').trim())
    const start = cleanStart(line)
    if (!END_LINE.test(start) && !END_LINE.test(line.replace(/^[^\p{L}\p{N}]+/u, ''))) continue
    const m = line.match(TRAILING_PRICE)
    if (m && !(m[1] || m[4] || m[5])) return toCents(m[2], m[3])
  }
  return null
}

/**
 * A bent receipt can put its amount column a line off from the names,
 * and OCR can lose an amount or its minus sign. Without unit prices the
 * signs are the evidence: a line that names a discount ("ACTIE GEROOKTE
 * ZALM") must have a negative amount, a product a positive one. The
 * amounts, in reading order, are matched to the name lines again
 * (dynamic programming; each amount moves at most one line, the order
 * stays). A lost minus on a discount line is put back. When exactly one
 * name line is then left without an amount and the rest is consistent,
 * the difference to the printed total is that amount. That line gets
 * `guessed: true`: the total then matches by construction, so it proves
 * nothing about that line (a misread digit elsewhere ends up there).
 * The result is used only when it adds up to the total; otherwise null.
 */
function realignBySign(text, totalCents) {
  const lines = []
  for (const raw of receiptLines(text)) {
    const line = cleanStart(raw)
    if (END_LINE.test(line) || END_LINE.test(raw.replace(/^[^\p{L}\p{N}]+/u, ''))) break
    if (line.length >= 3) lines.push(line)
  }
  // Item lines: names (with or without an amount) and amount-only lines.
  const rows = []
  for (const line of lines) {
    if (WEIGHT_LINE.test(line)) return null
    if (HEADER.test(line)) {
      rows.length = 0 // products start below the column header
      continue
    }
    const m = line.match(TRAILING_PRICE)
    const head = (m ? line.slice(0, m.index) : line).trim()
    const amount = m ? (m[1] || m[4] || m[5] ? -1 : 1) * toCents(m[2], m[3]) : null
    const qtyLine = QTY_TIMES_PRICE.test(head) && !/[a-z]{3,}/i.test(head.replace(QTY_TIMES_PRICE, ''))
    const isName = !qtyLine && /[a-z]{3,}/i.test(head) && !SKIP.test(head)
    // A line with two amounts has a unit price: the other realignment covers it.
    if (m && TRAILING_PRICE.test(head) && !qtyLine) return null
    rows.push({ head, amount, qtyLine, isName, discount: isName && DISCOUNT_START.test(head) })
  }
  const names = rows.map((r, i) => (r.isName ? i : -1)).filter((i) => i >= 0)
  const amounts = rows.map((r, i) => (r.amount != null ? i : -1)).filter((i) => i >= 0)
  if (names.length < 3 || amounts.length < 3) return null
  // Score of giving amount (from row a) to name row n.
  const score = (n, a) => {
    if (Math.abs(n - a) > 1) return -Infinity
    const neg = rows[a].amount < 0
    const sign = rows[n].discount ? (neg ? 2 : 0.5) : neg ? -3 : 1
    return sign - (n === a ? 0 : 0.2)
  }
  // The sign evidence must show a problem first: as read, some line
  // breaks the rule (discount positive, product negative).
  const broken = rows.some((r) => r.isName && r.amount != null && (r.discount ? r.amount > 0 : r.amount < 0))
  if (!broken) return null
  // best[i][j]: best score using the first i names and first j amounts.
  const I = names.length
  const J = amounts.length
  const best = Array.from({ length: I + 1 }, () => new Array(J + 1).fill(-Infinity))
  const step = Array.from({ length: I + 1 }, () => new Array(J + 1).fill(null))
  best[0][0] = 0
  for (let i = 0; i <= I; i++) {
    for (let j = 0; j <= J; j++) {
      const here = best[i][j]
      if (here === -Infinity) continue
      // Name without an amount.
      if (i < I && here - 1 > best[i + 1][j]) { best[i + 1][j] = here - 1; step[i + 1][j] = 'name' }
      // Amount without a name (an amount-only line such as "2 x4,59 9,18" belongs to the name above via the parser).
      if (j < J && here - 2 > best[i][j + 1]) { best[i][j + 1] = here - 2; step[i][j + 1] = 'amount' }
      if (i < I && j < J) {
        const v = here + score(names[i], amounts[j])
        if (v > best[i + 1][j + 1]) { best[i + 1][j + 1] = v; step[i + 1][j + 1] = 'pair' }
      }
    }
  }
  const given = new Map()
  for (let i = I, j = J; i > 0 || j > 0; ) {
    const s = step[i][j]
    if (s === 'pair') { given.set(names[i - 1], amounts[j - 1]); i--; j-- }
    else if (s === 'name') i--
    else j--
  }
  // Every amount must be placed: a lost name line is not something to guess.
  if (given.size !== J) return null
  const out = []
  const missing = []
  for (const [i, r] of rows.entries()) {
    if (r.qtyLine) { out.push(r.head); continue }
    if (!r.isName) continue
    if (!given.has(i)) { missing.push(out.length); out.push(r.head); continue }
    let amount = rows[given.get(i)].amount
    if (r.discount && amount > 0) amount = -amount // the minus was lost
    if (!r.discount && amount < 0) return null
    out.push(`${r.head} ${euros(amount)}`)
  }
  let items = parseItems(out.join('\n'))
  let sum = items.reduce((t, it) => t + it.paidCents, 0)
  if (sum !== totalCents && missing.length === 1) {
    const rest = totalCents - sum
    // The filled-in amount must fit its line: negative for a discount line,
    // positive for a product.
    const line = out[missing[0]]
    if (DISCOUNT_START.test(line) !== rest < 0) return null
    out[missing[0]] = `${out[missing[0]]} ${euros(rest)}`
    const before = items
    items = parseItems(out.join('\n'))
    sum = items.reduce((t, it) => t + it.paidCents, 0)
    // The item the amount went to: a new product line, or the product a
    // discount line comes off.
    const filled = items.find((it, i) => !before[i] || before[i].name !== it.name || before[i].paidCents !== it.paidCents)
    if (!filled) return null
    filled.guessed = true
  }
  return sum === totalCents ? items : null
}

// Lines that are in the printed total but are not products: deposit
// (bottle return is negative) and stamps.
const NON_PRODUCT_PAID = /\b(statiegeld|emballage|koopzegels?|spaarzegels?)\b/i

/** Cents of deposit and stamp lines above the total (in the total, not products). */
function nonProductCents(text) {
  let cents = 0
  for (const raw of receiptLines(text)) {
    const line = cleanStart(raw)
    if (END_LINE.test(line) || END_LINE.test(raw.replace(/^[^\p{L}\p{N}]+/u, ''))) break
    if (!NON_PRODUCT_PAID.test(line)) continue
    const m = line.match(TRAILING_PRICE)
    if (m) cents += (m[1] || m[4] || m[5] ? -1 : 1) * toCents(m[2], m[3])
  }
  return cents
}

/**
 * Items of a receipt, checked against its printed total.
 * { items, total, sum, ok }: total and sum in euros, ok true when the
 * items add up to the total, false when not, null without a total.
 * A line marked `guessed` got its amount from the total (see
 * realignBySign): `ok` is then true by construction, not proof.
 * Lines marked `check` (quantity x unit price is not the amount) are set
 * to quantity x unit price when exactly one such choice makes the total
 * match; those get `fixed: true`. Other OCR misreads are only reported:
 * many digit fixes add up to the same total, so guessing is not safe.
 */
export function checkReceipt(text) {
  const parsed = parseItems(text)
  const printed = printedTotal(text)
  const extraCents = printed == null ? 0 : nonProductCents(text)
  // The products are compared with the total minus deposit and stamps.
  const totalCents = printed == null ? null : printed - extraCents
  const sumOf = (list) => list.reduce((s, it) => s + it.paidCents, 0)
  const done = (list) => {
    const sum = sumOf(list)
    return {
      items: list.map(({ paidCents, unitCents: _unit, ...item }) => ({ ...item, paid: paidCents / 100 })),
      total: printed == null ? null : printed / 100,
      // Deposit and stamps: in the printed total, not in the items.
      extra: extraCents / 100,
      sum: (sum + extraCents) / 100,
      ok: totalCents == null ? null : sum === totalCents,
    }
  }
  if (totalCents == null || sumOf(parsed) === totalCents) return done(parsed)
  // Receipts without unit prices (Jumbo): amounts on the wrong lines.
  const realigned = realignBySign(text, totalCents)
  if (realigned) return done(realigned)
  const suspects = parsed.map((it, i) => (it.check && it.unitCents ? i : -1)).filter((i) => i >= 0).slice(0, 12)
  const matches = []
  for (let mask = 1; mask < 1 << suspects.length; mask++) {
    let sum = sumOf(parsed)
    suspects.forEach((i, bit) => {
      if (mask & (1 << bit)) sum += parsed[i].qty * parsed[i].unitCents - parsed[i].paidCents
    })
    if (sum === totalCents) matches.push(mask)
  }
  if (matches.length !== 1) return done(parsed)
  const fixed = parsed.map((it) => ({ ...it }))
  suspects.forEach((i, bit) => {
    if (matches[0] & (1 << bit)) {
      fixed[i].paidCents = fixed[i].qty * fixed[i].unitCents
      fixed[i].fixed = true
      delete fixed[i].check
    }
  })
  return done(fixed)
}

// Shop names as receipts print them. Header lines are checked first:
// product lines can contain "plus" or "dirk" too.
const SHOP_PATTERNS = [
  ['ah_nl', /albert\s*heijn|\bah\.nl\b|\bah to go\b/i],
  ['jm_nl', /\bjumbo\b/i],
  // The Lidl logo reads as "LoDL", "LeDL", "L1DL"; the footer has "Lidl Plus".
  ['lidl_nl', /\blidl\b|^\W*l[iíìoe1!|]d[l1|\]]\b|\blid[l1|\]] plus\b/i],
  ['aldi_nl', /\baldi\b/i],
  ['dekamarkt_nl', /\bdeka\s*markt\b|\bdekamarkt\b/i],
  ['dirk_nl', /dirk van den broek|\bdirk\b/i],
  ['hoogvliet_nl', /\bhoogvliet\b/i],
  ['spar_nl', /\bspar\b/i],
  ['vomar_nl', /\bvomar\b/i],
  ['poiesz_nl', /\bpoiesz\b/i],
  ['plus_nl', /\bplus\b/i],
  ['oriental_nl', /amazing\s*oriental|orientalwebshop/i],
  ['da_nl', /drogisterij\s*da\b|\bda\.nl\b/i],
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

const SIZE_UNITS = new Set(['g', 'gr', 'gram', 'kg', 'kilo', 'l', 'lt', 'ltr', 'liter', 'ml', 'cl', 'x', 'stuks', 'st'])
const UNIT_FACTOR = { g: 1, gr: 1, gram: 1, kg: 1000, kilo: 1000, ml: 1, cl: 10, l: 1000, lt: 1000, ltr: 1000, liter: 1000 }

/**
 * Pack size in grams or millilitres from text such as "500G", "1L",
 * "4 x 2.4 L", "6x33cl". Null when there is none.
 */
export function parseSize(text) {
  if (!text) return null
  const m = text.toLowerCase().match(/(?:(\d+)\s*x\s*)?(\d+(?:[.,]\d+)?)\s*(kilo|kg|gram|gr|g|liter|ltr|lt|ml|cl|l)\b/)
  if (!m) return null
  const count = m[1] ? Number(m[1]) : 1
  return count * Number(m[2].replace(',', '.')) * UNIT_FACTOR[m[3]]
}

// Multi-buy offers as shops write them (value_note): "1 + 1 Gratis",
// "2+3 gratis", "2e halve prijs", "2e gratis", "3 voor 5.00",
// "3 stuks 5.00", "2 zakken 3.00". A percentage or "per stuk" price is
// already in the price and is not a multi-buy.
const PACK_WORDS = 'voor|stuks|zakken|pakken|flessen|flacons|blisters|bakjes|potten|blikken|dozen|netten|bossen'

/**
 * The multi-buy in an offer text: { group, payUnits } (pay that many
 * units for each group) or { group, groupPrice }. Null when there is none.
 */
export function parseDeal(note) {
  const text = String(note ?? '').toLowerCase()
  let m = text.match(/(\d+)\s*\+\s*(\d+)\s*gratis/)
  if (m) return { group: Number(m[1]) + Number(m[2]), payUnits: Number(m[1]) }
  if ((m = text.match(/(\d+)e\s+halve\s+prijs/))) return { group: Number(m[1]), payUnits: Number(m[1]) - 0.5 }
  if ((m = text.match(/(\d+)e\s+gratis/))) return { group: Number(m[1]), payUnits: Number(m[1]) - 1 }
  m = text.match(new RegExp(`^\\s*(\\d+)\\s*(?:${PACK_WORDS})\\s*(?:voor\\s*)?€?\\s*(\\d+)[.,](\\d{2})\\b`))
  if (m && Number(m[1]) >= 2) return { group: Number(m[1]), groupPrice: Number(`${m[2]}.${m[3]}`) }
  return null
}

/**
 * What `item` costs at a candidate: for a weighed product the price per kg
 * (from the pack size) times the weight; otherwise quantity times price,
 * with the shop's multi-buy offer when the quantity reaches it.
 * Returns { cost, perKg, deal } with cost null when it cannot be told
 * (a weighed product and a candidate without a size).
 */
export function candidateCost(item, c) {
  if (item.weightKg > 0) {
    const grams = parseSize(c.unit_size) ?? parseSize(c.title)
    if (!grams) return { cost: null, perKg: null, deal: null }
    const perKg = c.lowest_price / (grams / 1000)
    return { cost: perKg * item.weightKg, perKg, deal: null }
  }
  const qty = item.qty || 1
  const deal = c.is_bonus ? parseDeal(c.value_note) : null
  if (!deal || qty < deal.group) return { cost: c.lowest_price * qty, perKg: null, deal }
  const groups = Math.floor(qty / deal.group)
  const rest = qty - groups * deal.group
  const groupCost = deal.groupPrice ?? deal.payUnits * c.lowest_price
  return { cost: groups * groupCost + rest * c.lowest_price, perKg: null, deal, dealUsed: true }
}

/** A ranked candidate's cost for the item (rankCandidates sets it). */
export const costOf = (c, item) => c.cost ?? c.lowest_price * (item?.qty || 1)

/**
 * Rank search results for one item. Best match first:
 *   1. query words found in the title,
 *   2. plausible: same pack size when the receipt shows one (a candidate
 *      whose size cannot be read is not plausible then: "1 banaan" is not
 *      "1 kg bananen"), and a price near what was paid for one unit (a
 *      4-pack is not one bottle). Not plausible = not in the savings unless
 *      the user picks it,
 *   3. fewest extra words in the title ("halfvolle melk" before
 *      "koffiemelk halfvolle"),
 *   4. lowest price.
 */
export function rankCandidates(item, query, results) {
  const weighed = item.weightKg > 0
  const unitPaid = item.paid > 0 ? item.paid / (weighed ? 1 : item.qty || 1) : null
  const wantSize = weighed ? null : parseSize(item.name)
  return results
    .map((r) => {
      const score = matchScore(query, r.title)
      const priced = candidateCost(item, r)
      // Weighed: the cost of the same weight against what was paid. Else
      // the price of one unit against what one unit cost (no offer, so a
      // 4-pack is not taken for one bottle).
      const ratio = weighed
        ? (priced.cost != null && item.paid > 0 ? priced.cost / item.paid : priced.cost != null ? 1 : 0)
        : unitPaid ? r.lowest_price / unitPaid : 1
      const haveSize = wantSize ? parseSize(r.unit_size) ?? parseSize(r.title) : null
      // Receipt shows a size: the candidate must show a comparable one.
      const sizeOk = wantSize ? Boolean(haveSize) && haveSize / wantSize >= 0.8 && haveSize / wantSize <= 1.25 : null
      const plausible = ratio >= 0.35 && ratio <= 1.6 && sizeOk !== false
      const cost = priced.cost ?? r.lowest_price * (item.qty || 1)
      return { ...r, score, plausible, sizeOk, cover: coverage(query, r.title), cost, perKg: priced.perKg, deal: priced.deal, dealUsed: Boolean(priced.dealUsed) }
    })
    .sort((a, b) =>
      Math.round(b.score * 4) - Math.round(a.score * 4)
      || Number(b.plausible) - Number(a.plausible)
      // Weighed: a candidate whose price per kg is known first.
      || (weighed ? Number(b.perKg != null) - Number(a.perKg != null) : 0)
      || Number(b.sizeOk === true) - Number(a.sizeOk === true)
      || Math.round(b.cover * 3) - Math.round(a.cover * 3)
      || a.cost - b.cost)
}

/**
 * Per shop: how many items it has a plausible match for, what those cost
 * there, and what was paid for the same items.
 */
export function shopTotals(rows) {
  const totals = {}
  for (const row of rows) {
    if (!row.candidates) continue
    const perShop = {}
    for (const c of row.candidates) {
      if (!c.plausible || c.score < 0.5) continue
      if (perShop[c.retailer] === undefined || costOf(c, row.item) < perShop[c.retailer]) perShop[c.retailer] = costOf(c, row.item)
    }
    for (const [shop, cost] of Object.entries(perShop)) {
      const t = (totals[shop] ??= { shop, items: 0, cost: 0, paid: 0 })
      t.items += 1
      t.cost += cost
      t.paid += row.item.paid
    }
  }
  return Object.values(totals).sort((a, b) => b.items - a.items || (a.cost - a.paid) - (b.cost - b.paid))
}

/**
 * Best believable candidate per shop for one row: a plausible match with
 * most query words, or the product the user picked (always kept).
 */
export function optionsPerShop(row) {
  const options = {}
  for (const c of row.candidates) {
    if (!c.plausible || c.score < 0.5) continue
    if (!options[c.retailer] || costOf(c, row.item) < costOf(options[c.retailer], row.item)) options[c.retailer] = c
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
        if (c && (!best || costOf(c, item) < costOf(best, item))) best = c
      }
      // A product is moved only when it is cheaper there.
      const cost = best ? costOf(best, item) : Infinity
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
