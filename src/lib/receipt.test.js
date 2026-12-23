// Run: node --test src/lib/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectShop, parseReceipt, parseSize, rankCandidates, shopTotals } from './receipt.js'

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
