// Run: node --test src/lib/*.test.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkReceipt, detectShop, parseReceipt, parseSize, printedTotal, rankCandidates, shopTotals, shoppingPlan, candidateCost, parseDeal } from './receipt.js'

test('parses an AH-style receipt with quantity, bonus and totals', () => {
  const items = parseReceipt(`
ALBERT HEIJN
AH HALFV MELK        1,19
2 X 0,89
AH BANANEN           1,79
BONUS AH MELK       -0,30
CAMPINA VLA 1L       2,49 B
SUBTOTAAL            6,25
TOTAAL               6,25
PINNEN               6,25
BTW 9%  0,52
`)
  assert.deepEqual(items.map(({ name, qty, paid }) => ({ name, qty, paid })), [
    { name: 'AH HALFV MELK', qty: 2, paid: 1.48 },
    { name: 'AH BANANEN', qty: 1, paid: 1.79 },
    { name: 'CAMPINA VLA 1L', qty: 1, paid: 2.49 },
  ])
})

test('inline quantity and weighed products', () => {
  const items = parseReceipt(`Komkommer 2 x 0,79 1,58
Tomaten 1,23
0,512 kg x 2,40 /kg
Kipfilet 6,99 A`)
  assert.deepEqual(items.map(({ name, qty, paid }) => ({ name, qty, paid })), [
    { name: 'Komkommer', qty: 2, paid: 1.58 },
    { name: 'Tomaten', qty: 1, paid: 1.23 },
    { name: 'Kipfilet', qty: 1, paid: 6.99 },
  ])
})

test('ranking prefers a matching title near the paid price', () => {
  const item = { qty: 1, paid: 1.19 }
  const ranked = rankCandidates(item, 'halfvolle melk', [
    { retailer: 'jm_nl', title: 'Halfvolle melk 4 x 2.4 L', lowest_price: 10.11 },
    { retailer: 'lidl_nl', title: 'Halfvolle melk 1 L', lowest_price: 1.05 },
    { retailer: 'dirk_nl', title: 'Volle melk 1 L', lowest_price: 0.99 },
  ])
  assert.equal(ranked[0].retailer, 'lidl_nl')
  assert.equal(ranked.find((r) => r.retailer === 'jm_nl').plausible, false)
  const totals = shopTotals([{ item: { qty: 1, paid: 1.19 }, candidates: ranked }])
  assert.equal(totals.find((t) => t.shop === 'lidl_nl').cost, 1.05)
})

test('pack sizes', () => {
  assert.equal(parseSize('AH KIPFILET 500G'), 500)
  assert.equal(parseSize('4 x 2.4 liter'), 9600)
  assert.equal(parseSize('6x33cl'), 1980)
  assert.equal(parseSize('1,5 L'), 1500)
  assert.equal(parseSize('Bananen'), null)
})

test('ranking: whole words, size and fewer extra words beat a lower price', () => {
  const melk = rankCandidates({ name: 'AH HALFV MELK', qty: 1, paid: 0.89 }, 'halfvolle melk', [
    { retailer: 'spar_nl', title: 'Melkan koffiemelk halfvolle', lowest_price: 0.49 },
    { retailer: 'dirk_nl', title: 'Campina halfvolle melk', unit_size: '1 L', lowest_price: 1.29 },
    { retailer: 'lidl_nl', title: 'Halfvolle melk', unit_size: '1 L', lowest_price: 0.99 },
  ])
  assert.deepEqual(melk.map((c) => c.retailer), ['lidl_nl', 'dirk_nl', 'spar_nl'])

  const kip = rankCandidates({ name: 'AH KIPFILET 500G', qty: 1, paid: 6.99 }, 'kipfilet', [
    { retailer: 'jm_nl', title: 'Scharrel Kipfilet 110 g', lowest_price: 2.59 },
    { retailer: 'lidl_nl', title: 'Kipfilet', unit_size: '500 g', lowest_price: 5.49 },
  ])
  assert.equal(kip[0].retailer, 'lidl_nl')
  assert.equal(kip[1].plausible, false)
})

test('product words that contain skip or discount words are kept', () => {
  const names = parseReceipt(`AH MAALTIJDSALADE 3,49
HEMA WENSKAART 2,99
AH VOORDEELPAK KIPFILET 6,99
TOTAAL 13,47`).map((i) => i.name)
  assert.deepEqual(names, ['AH MAALTIJDSALADE', 'HEMA WENSKAART', 'AH VOORDEELPAK KIPFILET'])
})

test('discounts go to the matching product', () => {
  const items = parseReceipt(`AH HALFV MELK 1,19
COLA 1,5L 2,19
SUBTOTAAL 3,38
BONUS AH MELK -0,30
KORTING 0,10 B-`)
  assert.deepEqual(items.map((i) => i.paid), [0.89, 2.09])
})

test('pack sizes are not quantities, pack counts stay in the name', () => {
  const items = parseReceipt(`PILS 24X0,33L 12,99
SPA ROOD 6X1,50L 3,49
10 EIEREN 2,49
2 AH BANANEN 0,89 1,78
2 x Yoghurt 1,10 2,20
1 AH HALFV MELK 1,19`)
  assert.deepEqual(items.map(({ name, qty, paid }) => [name, qty, paid]), [
    ['PILS 24X0,33L', 1, 12.99],
    ['SPA ROOD 6X1,50L', 1, 3.49],
    ['10 EIEREN', 1, 2.49],
    ['AH BANANEN', 2, 1.78],
    ['Yoghurt', 2, 2.2],
    ['AH HALFV MELK', 1, 1.19],
  ])
})

test('weighed product with the amount on the weight line, OCR and currency variants', () => {
  const items = parseReceipt(`Bananen
0,512 kg x 2,49 EUR/kg 1,27 A
BROOD 2,15 €
MELK 1,O9 B`)
  assert.deepEqual(items.map(({ name, paid }) => [name, paid]), [
    ['Bananen', 1.27], ['BROOD', 2.15], ['MELK', 1.09],
  ])
})

test('singular and plural count as the same word', () => {
  const ranked = rankCandidates({ name: 'BANANEN', qty: 1, paid: 0.99 }, 'bananen', [
    { retailer: 'dirk_nl', title: 'Biofruit 4+ maanden banaan appel', lowest_price: 0.66 },
    { retailer: 'spar_nl', title: 'Fyffes banaan', lowest_price: 0.47 },
  ])
  assert.equal(ranked[0].retailer, 'spar_nl')
  assert.equal(ranked[0].score, 1)
})

test('detects the shop from the header or a distinctive footer', () => {
  assert.equal(detectShop('ALBERT HEIJN\nAmsterdam\nAH HALFV MELK 1,19'), 'ah_nl')
  assert.equal(detectShop('Bananen 1,19\nPLUS PAPRIKA 1,49\nTOTAAL 2,68\nBedankt bij Jumbo'), 'jm_nl')
  assert.equal(detectShop('Lidl Nederland GmbH\nBananen 1,19'), 'lidl_nl')
  assert.equal(detectShop('Dirk van den Broek\nMELK 0,99'), 'dirk_nl')
  assert.equal(detectShop('BANANEN 1,19\nMELK 0,99\nAPPELS 2,00\nKAAS 4,00\nBROOD 2,00\nEIEREN 2,00\nPLUS SNOEP 1,00'), null)
  assert.equal(detectShop('melk 0,99'), null)
})

test('shopping plan: cheapest split over at most N shops', () => {
  const c = (retailer, price) => ({ retailer, title: retailer, lowest_price: price, plausible: true, score: 1 })
  const rows = [
    { item: { name: 'melk', qty: 2, paid: 2.0 }, candidates: [c('lidl_nl', 0.8), c('dirk_nl', 0.9)] },
    { item: { name: 'kaas', qty: 1, paid: 5.0 }, candidates: [c('dirk_nl', 3.0), c('lidl_nl', 4.5)] },
    { item: { name: 'thee', qty: 1, paid: 1.0 }, candidates: [c('spar_nl', 0.5)] },
    { item: { name: 'brood', qty: 1, paid: 1.5 }, candidates: [c('lidl_nl', 2.0)] }, // dearer: keep
    { item: { name: 'handmatig', qty: 1, paid: 0 }, candidates: [c('lidl_nl', 1.0)] }, // no price paid
  ]
  const all = shoppingPlan(rows)
  assert.equal(all.paid, 9.5)
  assert.deepEqual(all.stores.map((s) => s.shop), ['dirk_nl', 'lidl_nl', 'spar_nl'])
  assert.equal(Math.round(all.total * 100), 160 + 300 + 50 + 150)
  assert.deepEqual(all.kept.map((i) => i.name), ['brood'])

  const one = shoppingPlan(rows, 1)
  assert.deepEqual(one.stores.map((s) => s.shop), ['dirk_nl']) // 1.80 + 3.00 beats Lidl 1.60 + 4.50
  assert.equal(Math.round(one.total * 100), 180 + 300 + 100 + 150)

  const two = shoppingPlan(rows, 2)
  // Dirk + SPAR (1.80 + 3.00 + 0.50 + 1.50) beats Lidl + Dirk (1.60 + 3.00 + 1.00 + 1.50)
  assert.deepEqual(two.stores.map((s) => s.shop).sort(), ['dirk_nl', 'spar_nl'])
  assert.equal(Math.round(two.total * 100), 180 + 300 + 50 + 150)
})

test('OCR from photos: junk at line starts, digit misreads, nothing after the total', () => {
  const items = parseReceipt(`ee 1 BROCCOLI LOS 2,50 1,34 1
\\ B BLOEMKOOL 1,89 1,89 1
4 1 HOOGVLIET KIP SUPREM 9:99 9,99 1
E Bananen 1,48
B 1,284 kg x 1,15 EUR
& Te betalen 5art. 14,70
pen 12,03`)
  assert.deepEqual(items.map(({ name, qty, paid }) => [name, qty, paid]), [
    ['BROCCOLI LOS', 1, 1.34],
    ['BLOEMKOOL', 1, 1.89],
    ['HOOGVLIET KIP SUPREM', 1, 9.99],
    ['Bananen', 1, 1.48],
  ])
})

test('amount column a line off (creased photo) is put back with quantity x unit price', () => {
  // OCR joined each product with the amount of the product below it.
  const items = parseReceipt(`Aant Omschrijving Prijs Bedrag 1,34
1 BROCCOLI LOS 2,50 1,89
1 BLOEMKOOL 1,89 1,44
3 HOOGVLIET CROISSANT 0,48 -0,44
KORTING BAKE-OFF BROODJES 0,97
1 HOOGVLIET FRIKANDELB 0,97 0,59
1 HOOGVLIET KANEELSUIS 0,59 9,99
1 HOOGVLIET KIP SUPREM 9,99 18,20
4 GEROOKTE ZALM 4,55 -9,10
1+1 GRATIS GEROOKTE ZALMFILET
20 Totaal 48,50`)
  assert.deepEqual(items.map(({ name, qty, paid }) => [name, qty, paid]), [
    ['BROCCOLI LOS', 1, 1.34],
    ['BLOEMKOOL', 1, 1.89],
    ['HOOGVLIET CROISSANT', 3, 1],
    ['HOOGVLIET FRIKANDELB', 1, 0.97],
    ['HOOGVLIET KANEELSUIS', 1, 0.59],
    ['HOOGVLIET KIP SUPREM', 1, 9.99],
    ['GEROOKTE ZALM', 4, 9.1],
  ])
})

test('Lidl logo as OCR reads it', () => {
  assert.equal(detectShop('LoDL\nRotterdam WC Binnenhof\nBananen 1,83'), 'lidl_nl')
  assert.equal(detectShop('LeDL\nRotterdam\nKersen 1,99'), 'lidl_nl')
  assert.equal(detectShop('Synagoge-passage 5\nMini pitabroodjes 0,99\nKopie\nDownload de Lid] Plus app!'), 'lidl_nl')
})

test('a discount does not go to another product of the same house brand', () => {
  const items = parseReceipt(`1 HOOGVLIET KANEELSUIS 0,59 0,59 1
1 TEDS BAMI 5,99 5,99 1
KORTING HOOGVLIET BAMI -1,01 1
1 HOOGVLIET FRIKANDELB 0,97 0971
Totaal 6,54`)
  assert.deepEqual(items.map(({ name, paid }) => [name, paid]), [
    ['HOOGVLIET KANEELSUIS', 0.59],
    ['TEDS BAMI', 4.98],
    ['HOOGVLIET FRIKANDELB', 0.97],
  ])
})

test('OCR misreads around amounts: quote as minus, bar as VAT code, unit price leftovers', () => {
  const items = parseReceipt(`2 HOOGVLIET ZALMROL 3,19 6,38 1
KORTING BORRELGEMAK „2,47 |
4 GEROOKTE ZALM 4,5 18,20 1
1+1 GRATIS GEROOKTE ZALMFILET -9,10 1
1 TEDS RIJSTTAFEL 5,99 5,99 1
KORTING TED'S MAALTIJDEN “1,02 1
20 Totaal 48,50`)
  assert.deepEqual(items.map(({ name, qty, paid }) => [name, qty, paid]), [
    ['HOOGVLIET ZALMROL', 2, 3.91],
    ['4 GEROOKTE ZALM', 1, 9.1],
    ['TEDS RIJSTTAFEL', 1, 4.97],
  ])
})

test('Lidl VAT letter glued to the amount and read as 8', () => {
  const items = parseReceipt(`Bananen 1,83 B
Schouderkarbonade XXL 5,49 B
Oranje Bapao | 0,798
Kersen 1,99 B
Te betalen 11,59`)
  assert.deepEqual(items.map(({ name, paid }) => [name, paid]), [
    ['Bananen', 1.83], ['Schouderkarbonade XXL', 5.49], ['Oranje Bapao', 0.79], ['Kersen', 1.99],
  ])
})

test('weighed products: unit price per kg (Hoogvliet) and a weight line below (Lidl)', () => {
  const hv = parseReceipt(`1 BROCCOLI LOS 2,50 1,34 1
1 BLOEMKOOL 1,89 1,89 1
20 Totaal 3,23`)
  assert.deepEqual(hv.map(({ name, qty, paid, weightKg, perKg }) => [name, qty, paid, weightKg, perKg]), [
    ['BROCCOLI LOS', 1, 1.34, 0.536, 2.5],
    ['BLOEMKOOL', 1, 1.89, undefined, undefined],
  ])
  const lidl = parseReceipt(`Bananen 1,83 B
2,318 kg x 0,79 EUR
Kersen 1,99 B
Te betalen 3,82`)
  assert.equal(lidl[0].weightKg, 2.318)
  assert.equal(lidl[0].perKg, 0.79)
  assert.equal(lidl[1].weightKg, undefined)
})

test('multi-buy offers', () => {
  assert.deepEqual(parseDeal('1 + 1 Gratis'), { group: 2, payUnits: 1 })
  assert.deepEqual(parseDeal('2+3 gratis'), { group: 5, payUnits: 2 })
  assert.deepEqual(parseDeal('2e halve prijs'), { group: 2, payUnits: 1.5 })
  assert.deepEqual(parseDeal('3 voor 5.00'), { group: 3, groupPrice: 5 })
  assert.deepEqual(parseDeal('2 zakken 3.00'), { group: 2, groupPrice: 3 })
  assert.equal(parseDeal('1 stuk 3.00'), null)
  assert.equal(parseDeal('per stuk 1,99'), null)
  assert.equal(parseDeal('25% korting: 3.14'), null)
})

test('candidate cost: multi-buy when the quantity reaches it, per kg for weighed products', () => {
  const tomatoes = { lowest_price: 1.79, is_bonus: true, value_note: '3 voor 5,00' }
  assert.equal(candidateCost({ qty: 1 }, tomatoes).cost, 1.79)
  assert.ok(Math.abs(candidateCost({ qty: 4 }, tomatoes).cost - 6.79) < 1e-9)
  const salmon = { lowest_price: 4.55, is_bonus: true, value_note: '1 + 1 Gratis' }
  assert.ok(Math.abs(candidateCost({ qty: 4 }, salmon).cost - 9.1) < 1e-9)
  // Not an offer when is_bonus is off.
  assert.equal(candidateCost({ qty: 4 }, { ...salmon, is_bonus: false }).cost, 18.2)
  const broccoli = { lowest_price: 1.25, unit_size: '500 g' }
  const weighed = { qty: 1, weightKg: 0.536, paid: 1.34 }
  assert.ok(Math.abs(candidateCost(weighed, broccoli).cost - 1.34) < 1e-9)
  assert.equal(candidateCost(weighed, { lowest_price: 1.29, unit_size: null, title: 'bananen' }).cost, null)
  const ranked = rankCandidates(weighed, 'broccoli', [
    { retailer: 'vomar_nl', title: 'Broccoli Los', unit_size: '500 g', lowest_price: 1.25 },
    { retailer: 'spar_nl', title: 'Broccoli', unit_size: null, lowest_price: 0.99 },
  ])
  assert.equal(ranked[0].retailer, 'vomar_nl')
  assert.equal(ranked[0].plausible, true)
  assert.equal(ranked[1].plausible, false)
})

test('quantity column: a leading number is the quantity even when the unit price is garbled', () => {
  const items = parseReceipt(`1 BROCCOLI LOS 2,50 1,34 1
1 BLOEMKOOL 1,89 1,89 1
1 HOOGVLIET FRIKANDELB 0,97 0,97 1
1 HOOGVLIET KANEELSUIS 0,59 0,59 1
4 GEROOKTE ZALM 4,5 18,20 1
1+1 GRATIS GEROOKTE ZALMFILET -9,10 1
20 Totaal 30,00`)
  const salmon = items.find((i) => /ZALM/.test(i.name))
  assert.deepEqual([salmon.name, salmon.qty, salmon.paid], ['GEROOKTE ZALM', 4, 9.1])
})

test('a candidate without a comparable size is not plausible when the receipt shows one', () => {
  const item = parseReceipt('BANANEN 1 KG 1,79')[0]
  const ranked = rankCandidates(item, 'bananen', [
    { retailer: 'lidl_nl', title: 'Bananen', unit_size: '1 kg', lowest_price: 1.29 },
    { retailer: 'spar_nl', title: 'Banaan', unit_size: '1 stuk', lowest_price: 1.0 },
  ])
  const byShop = Object.fromEntries(ranked.map((c) => [c.retailer, c]))
  assert.equal(byShop.lidl_nl.plausible, true)
  assert.equal(byShop.spar_nl.plausible, false)
  const plan = shoppingPlan([{ item, candidates: ranked }])
  assert.equal(plan.stores[0].shop, 'lidl_nl')
  assert.ok(Math.abs(plan.saving - 0.5) < 0.001) // 28%, not 44%
})

// OCR text of three real receipts (2026-12), product lines and total only.
const AH_OCR = `Albert Heijn
AANTAL OMSCHRIJVING PRIJS BEDRAG
BONUSKAART          «7679
1       AH BANANEN            1,29
2       STROOPWAREL 5    1,94 7,99
2       STROOPWAFE, 5   2,99 6,86
1       CHAMPIGNONS           1,09
6       SUBTOTAAL            17,14
JOUW VOORDEEL O,00
TOTAAL                 17,14`

const JUMBO_OCR = `JUMBO supermarkten
OMSCHRIJVING                  BEDRAG IN €
JUMBO LEMON CH CAKE                  2,19 4
JUMBO SPIJSBROODJES                   1,89 àá
JUMBO ADVOCAATSPRITS     '        1.99
KIES&MIX KOEK           í            2.49
CHEETOS CHIPITO 125G
JUMBO GER NOORS ZALM                 9,18
2 x4,59        -4,59
ACTIE GEROOKTE ZALM                  6,29
OVENSCHOTEL PIRI PIR                 1,57
ACTIE KIP OVENSCHOT.                   }
Totaal                            16,80`

const ACTION_OCR = `ARTIKELEN
298851   Jumil
pedaalemnerzakken         0.86
49st 251 »
3003529 Junil     »              0,84
pedaalenmerzakken
3O0st 20-251
3222904 philips batterijen        0,94
alkaline aaa dst           *
TOTAAL [3]                2.64`

test('printedTotal reads the amount to pay, not the subtotal or a discount total', () => {
  assert.equal(printedTotal(AH_OCR), 1714)
  assert.equal(printedTotal(JUMBO_OCR), 1680)
  assert.equal(printedTotal(ACTION_OCR), 264)
  assert.equal(printedTotal('MELK 1,19\nTotaal korting: -0,30\nTOTAAL 0,89'), 89)
  assert.equal(printedTotal('MELK 1,19'), null)
})

test('a receipt whose prices add up to the total passes the check', () => {
  const r = checkReceipt(ACTION_OCR)
  assert.equal(r.ok, true)
  assert.equal(r.total, 2.64)
  assert.deepEqual(r.items.map((i) => i.paid), [0.86, 0.84, 0.94])
  // Article numbers are not part of the name.
  assert.equal(r.items[2].name, 'philips batterijen')
})

test('AH: misread digits are reported, lines where qty x unit price fails are marked', () => {
  const r = checkReceipt(AH_OCR)
  assert.equal(r.ok, false)
  assert.equal(r.total, 17.14)
  assert.equal(r.sum, 17.23)
  // Quantity 2 from the quantity column, not a weighed product.
  assert.deepEqual(r.items.map((i) => [i.qty, i.paid, Boolean(i.check), i.weightKg]), [
    [1, 1.29, false, undefined],
    [2, 7.99, true, undefined],
    [2, 6.86, true, undefined],
    [1, 1.09, false, undefined],
  ])
})

test('AH: one misread amount is fixed from quantity x unit price when the total confirms it', () => {
  const text = AH_OCR.replace('1,94 7,99', '3,99 7,98').replace('1,09', '1,89')
  const r = checkReceipt(text)
  assert.equal(r.ok, true)
  assert.deepEqual(r.items.map((i) => [i.paid, Boolean(i.fixed), Boolean(i.check)]), [
    [1.29, false, false],
    [7.98, false, false],
    [5.98, true, false],
    [1.89, false, false],
  ])
})

test('a marked line is fixed only when exactly one choice adds up to the total', () => {
  // 2 x 1,50 is not 3,10 and 2 x 2,00 is not 4,50: both lines are marked.
  const text = `AANTAL OMSCHRIJVING PRIJS BEDRAG
1 MELK 1,00
2 KAAS 1,50 3,10
2 BROOD 2,00 4,50
1 EIEREN 1,00
TOTAAL 9,50`
  const one = checkReceipt(text)
  assert.equal(one.ok, true)
  assert.deepEqual(one.items.map((i) => [i.paid, Boolean(i.fixed), Boolean(i.check)]), [
    [1, false, false],
    [3, true, false],
    [4.5, false, true],
    [1, false, false],
  ])
  // Both lines 0,10 too high: KAAS or BROOD could be the misread one.
  const two = checkReceipt(text.replace('2,00 4,50', '2,00 4,10').replace('9,50', '9,10'))
  assert.equal(two.ok, false)
  assert.ok(two.items.every((i) => !i.fixed))
})

test('Jumbo: amounts a line off are matched to their names again by sign and total', () => {
  const r = checkReceipt(JUMBO_OCR)
  assert.equal(r.total, 16.8)
  assert.equal(r.ok, true)
  // KIES&MIX -1,07 (lost by OCR) comes off the biscuits above it; the
  // salmon is 2 x 4,59 with 1 free; the oven dish 6,29 - 1,57.
  assert.deepEqual(r.items.map((i) => [i.name.replace(/\W+$/, ''), i.qty, i.paid]), [
    ['JUMBO LEMON CH CAKE', 1, 2.19],
    ['JUMBO SPIJSBROODJES', 1, 1.89],
    ['JUMBO ADVOCAATSPRITS', 1, 0.92],
    ['CHEETOS CHIPITO 125G', 1, 2.49],
    ['JUMBO GER NOORS ZALM', 2, 4.59],
    ['OVENSCHOTEL PIRI PIR', 1, 4.72],
  ])
  // KIES&MIX had no amount: it was worked out from the total, so the
  // line it comes off is marked, and only that one.
  assert.deepEqual(r.items.map((i) => Boolean(i.guessed)), [false, false, true, false, false, false])
})

test('Jumbo: a misread digit ends up in the guessed line, which is marked', () => {
  // 1,89 read as 1,39: the total still matches, because the guessed
  // amount takes the difference. The guessed line must say so.
  const r = checkReceipt(JUMBO_OCR.replace('1,89', '1,39'))
  assert.equal(r.ok, true)
  const advocaat = r.items.find((i) => i.name.startsWith('JUMBO ADVOCAATSPRITS'))
  assert.equal(advocaat.paid, 1.42)
  assert.equal(advocaat.guessed, true)
})

test('deposit and stamps are in the printed total, not products', () => {
  const r = checkReceipt('COLA 2,19\nSTATIEGELD 0,15\nMELK 1,19\nKOOPZEGELS 1,00\nTOTAAL 4,53')
  assert.equal(r.ok, true)
  assert.equal(r.total, 4.53)
  assert.equal(r.extra, 1.15)
  assert.equal(r.sum, 4.53)
  assert.deepEqual(r.items.map((i) => i.paid), [2.19, 1.19])
  // Bottle return lowers the total.
  const back = checkReceipt('COLA 2,19\nSTATIEGELD RETOUR -0,25\nTOTAAL 1,94')
  assert.equal(back.ok, true)
  assert.equal(back.extra, -0.25)
})

test('no realignment when the signs give no reason, even if the total is off', () => {
  // A misread amount, but every discount is negative: nothing to move.
  const r = checkReceipt(`OMSCHRIJVING BEDRAG
JUMBO MELK 1,19
JUMBO KAAS 3,49
ACTIE KAAS -0,50
JUMBO BROOD 2,19
Totaal 6,47`)
  assert.equal(r.ok, false)
  assert.deepEqual(r.items.map((i) => i.paid), [1.19, 2.99, 2.19])
})

test('a filled-in amount must fit its line: no negative amount on a product line', () => {
  // As JUMBO_OCR, but the line that lost its amount is a product, and the
  // remainder is negative: rejected instead of hiding it in a product.
  const text = JUMBO_OCR.replace('KIES&MIX KOEK', 'JUMBO KOEKJES')
  const r = checkReceipt(text)
  assert.equal(r.ok, false)
})

test('a receipt without a total line has no check', () => {
  const r = checkReceipt('MELK 1,19\nBROOD 2,49')
  assert.equal(r.ok, null)
  assert.equal(r.total, null)
  assert.equal(r.sum, 3.68)
})
