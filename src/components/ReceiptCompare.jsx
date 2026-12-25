import { useEffect, useRef, useState } from 'react'
import styles from './ReceiptCompare.module.css'
import logos from './ProductSearch.module.css'
import { API_BASE, supermarketMap, supermarkets } from '../supermarkets'
import {
  detectShop,
  formatEuro,
  parseReceipt,
  rankCandidates,
  shopTotals,
  shoppingPlan,
} from '../lib/receipt'
import { binarize, dewarp, estimateSkew, inkMask, linePitch, paperMask, textBox, toGray } from '../lib/receiptImage'
import { useLang } from '../lib/i18n'
import LanguageSwitch from './LanguageSwitch'

const STORAGE_KEY = 'prijsvink.receipt.v1'
const SHOP_KEY = 'prijsvink.receipt.shop.v1'

// Shops a receipt can be from: the shops we compare, plus shops whose
// prices we do not have (AH blocks crawling, PLUS uses bot protection).
const RECEIPT_SHOPS = [
  { id: 'ah_nl', name: 'Albert Heijn' },
  ...supermarkets,
  { id: 'plus_nl', name: 'PLUS' },
]
const shopName = (id) => RECEIPT_SHOPS.find((s) => s.id === id)?.name ?? id
// Most names the API accepts in one request.
const BATCH_SIZE = 60

// Most pixels on the canvas. iOS Safari draws nothing on a canvas over
// ~16.7 M pixels, and a long receipt photo gets there quickly.
const MAX_PIXELS = 12_000_000
// Width the receipt is read at: receipt print is small, Tesseract reads
// it better larger.
const READ_WIDTH = 2000

const grayOf = (canvas) => {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  return toGray(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
}

const scaledCopy = (source, maxSide) => {
  const s = Math.min(1, maxSide / Math.max(source.width, source.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(source.width * s))
  canvas.height = Math.max(1, Math.round(source.height * s))
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

const putGray = (canvas, gray) => {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const image = ctx.createImageData(canvas.width, canvas.height)
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    image.data[j] = image.data[j + 1] = image.data[j + 2] = gray[i]
    image.data[j + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
}

// Straighten the photo and make the text black on white (see
// lib/receiptImage.js). Returns the clean image and the plain grey photo.
async function prepareImage(file) {
  // createImageBitmap applies the EXIF rotation of phone photos.
  const bitmap = await createImageBitmap(file)
  const small = scaledCopy(bitmap, 1200)
  const skew = estimateSkew(grayOf(small), small.width, small.height)

  const t = (skew * Math.PI) / 180
  const rotW = bitmap.width * Math.abs(Math.cos(t)) + bitmap.height * Math.abs(Math.sin(t))
  const rotH = bitmap.width * Math.abs(Math.sin(t)) + bitmap.height * Math.abs(Math.cos(t))
  const scale = Math.min(2.5, READ_WIDTH / rotW, Math.sqrt(MAX_PIXELS / (rotW * rotH)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(rotW * scale)
  canvas.height = Math.round(rotH * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate(-t)
  ctx.scale(scale, scale)
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2)
  ctx.setTransform(1, 0, 0, 1, 0, 0)

  const { width, height } = canvas

  const gray = grayOf(canvas)
  const plain = plainImage(bitmap)
  bitmap.close?.()
  // What is not paper (table, cable, hand) is made white. On a crumpled,
  // shaded receipt that can wipe out print too, so a version without it is
  // made when the first readings find little.
  const paper = paperMask(gray, width, height)
  return {
    clean: cleanImage(gray, width, height, paper),
    plain,
    unmasked: () => cleanImage(gray, width, height, null),
  }
}

// Text black on white, lines pulled straight, cropped to the text and
// scaled so lines are ~50 px apart: Tesseract reads small receipt print
// much better larger.
function cleanImage(gray, width, height, paper) {
  const ink = paper ? inkMask(gray, width, height, paper) : inkMask(gray, width, height, new Uint8Array(width * height).fill(1))
  const clean = binarize(gray, width, height)
  if (paper) for (let i = 0; i < clean.length; i++) if (!paper[i]) clean[i] = 255
  const full = document.createElement('canvas')
  full.width = width
  full.height = height
  putGray(full, dewarp(clean, ink, width, height))

  const box = paper ? textBox(ink, width, height) : { x0: 0, y0: 0, x1: width, y1: height }
  const pitch = linePitch(ink, width, height)
  const boxW = box.x1 - box.x0
  const boxH = box.y1 - box.y0
  const zoom = Math.min(2.5, Math.max(1, 50 / pitch), Math.sqrt(MAX_PIXELS / (boxW * boxH)))
  const out = document.createElement('canvas')
  out.width = Math.round(boxW * zoom)
  out.height = Math.round(boxH * zoom)
  const ctx = out.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(full, box.x0, box.y0, boxW, boxH, 0, 0, out.width, out.height)
  return out
}

// The photo as it is, larger and grey: reads some clear photos better
// than the cleaned image.
function plainImage(bitmap) {
  const widthScale = Math.min(2.5, Math.max(1, 1800 / bitmap.width))
  const scale = Math.min(widthScale, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.filter = 'grayscale(1) contrast(1.4)'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas
}

// The reading with the most products with a price wins.
const readingScore = (text) => {
  const items = parseReceipt(text)
  return items.filter((item) => item.paid > 0).length
}

// messages: { reading(percent), loading } in the language of the page.
async function readReceipt(file, onProgress, messages) {
  // Loaded only when someone reads a receipt: tesseract.js and its Dutch
  // language data are several MB.
  const { createWorker, PSM } = await import('tesseract.js')
  const worker = await createWorker('nld', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress(messages.reading(Math.round(m.progress * 100)))
      else if (m.status) onProgress(messages.loading)
    },
  })
  try {
    const { clean, plain, unmasked } = await prepareImage(file)
    // Single column of text with lines of different sizes fits receipts.
    // The clean and the plain image are both read: neither is better for
    // every photo. When both find almost nothing, try the clean image
    // without the paper mask, then automatic layout.
    const tries = [
      () => [clean, PSM.SINGLE_COLUMN],
      () => [plain, PSM.SINGLE_COLUMN],
      () => [unmasked(), PSM.SINGLE_COLUMN],
      () => [clean, PSM.AUTO],
    ]
    let best = { text: '', score: -1 }
    const texts = []
    for (const [i, next] of tries.entries()) {
      if (i >= 2 && best.score >= 3) break
      const [image, mode] = next()
      await worker.setParameters({ tessedit_pageseg_mode: mode, preserve_interword_spaces: '1' })
      const { data } = await worker.recognize(image)
      const score = readingScore(data.text)
      if (score > best.score) best = { text: data.text, score }
      texts.push(data.text)
    }
    // The shop name can be in a reading that lost the products (the logo
    // is often cut off in the cropped image).
    return { text: best.text, shop: detectShop(best.text) ?? texts.map(detectShop).find(Boolean) ?? null }
  } finally {
    await worker.terminate()
  }
}

// One request for many receipt lines. Only the names are sent: amounts
// paid stay in the browser.
async function matchNames(names) {
  const response = await fetch(`${API_BASE}/receipt/match`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: names.map((name) => ({ name })) }),
  })
  // The page shows the message for the status in its own language.
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
  return (await response.json()).data ?? []
}

function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

let nextLocalId = Date.now()

// Quantity and price inputs keep what is typed (also "" while editing);
// these turn them into numbers where they are used.
const qtyOf = (item) => Math.max(1, Math.round(Number(item.qty)) || 1)
const paidOf = (item) => Math.max(0, Number(String(item.paid).replace(',', '.')) || 0)
const numeric = (item) => ({ ...item, qty: qtyOf(item), paid: paidOf(item) })
const candidateKey = (c) => `${c.retailer}|${c.title}|${c.unit_size ?? ''}`

const TEXT = {
  nl: {
    reading: (pct) => `Bon lezen… ${pct}%`,
    loadingOcr: 'Tekstherkenning laden…',
    products: (n) => `${n} ${n === 1 ? 'product' : 'producten'}`,
    noItems: () => 'Geen producten met een prijs gevonden. Controleer de tekst of voeg producten zelf toe.',
    photoFailed: (message) => `De foto kon niet gelezen worden (${message}). Probeer een scherpere foto, of plak de tekst.`,
    compareFailed: (status, message) =>
      `${status === 429 ? 'Even te veel verzoeken' : status ? `Zoeken mislukt (${status})` : message}. Probeer het zo nog eens; gevonden prijzen blijven staan.`,
    searchingPrices: (n) => `Prijzen zoeken voor ${n} producten…`,
    title: 'Check je kassabon',
    lead: 'Maak een foto van je bon of plak de tekst. We zoeken per product de laagste prijs en laten zien waar je boodschappen het goedkoopst zijn.',
    privacy: 'De foto blijft op je apparaat: de tekst wordt in je browser gelezen. Alleen de productnamen worden verstuurd om prijzen te zoeken; die bewaren we niet.',
    choosePhoto: 'Foto van bon kiezen',
    pasteSummary: 'Of plak de tekst van je bon',
    pasteLabel: 'Tekst van de kassabon',
    useText: 'Tekst gebruiken',
    yourProducts: 'Jouw producten',
    receiptFrom: 'Bon van',
    unknownShop: 'onbekende winkel',
    hint: 'Controleer de namen: schrijf afkortingen voluit ("halfvolle melk" in plaats van "HALFV MLK") voor betere resultaten.',
    product: 'Product',
    qty: 'Aantal',
    paid: 'Betaald',
    cheapest: 'Goedkoopst gevonden',
    remove: 'Verwijderen',
    productName: 'Productnaam',
    paidEuro: 'Betaald in euro',
    notFound: 'Niet gevonden. Pas de naam aan.',
    chooseFor: (name) => `Kies product voor ${name}`,
    searchedFor: (query) => `Gezocht op "${query}"`,
    yourShop: 'jouw winkel',
    offer: 'actie',
    otherSizeTitle: 'De prijs wijkt veel af van wat je betaalde: mogelijk een andere verpakking.',
    otherSize: 'andere maat?',
    removeItem: (name) => `Verwijder ${name}`,
    addProduct: 'Product toevoegen',
    compare: 'Vergelijk prijzen',
    clear: 'Wissen',
    result: 'Resultaat',
    paidTotal: 'Betaald: ',
    plan: 'Winkelplan',
    shopCount: 'Aantal winkels',
    planOption: (n) => (n === Infinity ? 'Alle winkels' : n === 1 ? '1 winkel' : `max. ${n} winkels`),
    noCheaper: 'Geen goedkopere producten gevonden voor de producten met een prijs op je bon.',
    planTotal: (total, paid) => <>Totaal <strong>{total}</strong> in plaats van {paid}:{' '}</>,
    planSaving: (saving, pct) => `je bespaart ${saving} (${pct}%)`,
    kept: (limited, names) =>
      `Zelfde prijs als op je bon (geen goedkoper alternatief${limited ? ' in deze winkels' : ''}): ${names}.`,
    offerNote: 'Producten met "actie" zijn alleen zo goedkoop zolang de actie loopt.',
    noPaidNote: 'Producten zonder betaalde prijs tellen niet mee in het winkelplan.',
    noPrices: (shop) =>
      `Van ${shop} hebben we geen actuele prijzen, dus we vergelijken met wat je op de bon betaalde.`,
    perShop: 'Per supermarkt',
    shopLine: (found, products, paid) => `${found} van ${products} · jij betaalde ${paid} hiervoor`,
    disclaimer:
      'Prijzen komen van de websites van de supermarkten en kunnen afwijken in de winkel. Een product op je bon is niet altijd precies hetzelfde als het gevonden product: controleer merk en verpakking.',
  },
  en: {
    reading: (pct) => `Reading receipt… ${pct}%`,
    loadingOcr: 'Loading text recognition…',
    products: (n) => `${n} ${n === 1 ? 'product' : 'products'}`,
    noItems: () => 'No products with a price found. Check the text or add products yourself.',
    photoFailed: (message) => `The photo could not be read (${message}). Try a sharper photo, or paste the text.`,
    compareFailed: (status, message) =>
      `${status === 429 ? 'Too many requests right now' : status ? `Search failed (${status})` : message}. Please try again soon; prices found so far stay.`,
    searchingPrices: (n) => `Searching prices for ${n} products…`,
    title: 'Check your receipt',
    lead: 'Take a photo of your receipt or paste the text. We find the lowest price for each product and show where your groceries are cheapest.',
    privacy: 'The photo stays on your device: the text is read in your browser. Only the product names are sent to find prices; we do not store them.',
    choosePhoto: 'Choose receipt photo',
    pasteSummary: 'Or paste the text of your receipt',
    pasteLabel: 'Receipt text',
    useText: 'Use text',
    yourProducts: 'Your products',
    receiptFrom: 'Receipt from',
    unknownShop: 'unknown shop',
    hint: 'Check the names: write abbreviations in full ("halfvolle melk" instead of "HALFV MLK") for better results.',
    product: 'Product',
    qty: 'Qty',
    paid: 'Paid',
    cheapest: 'Cheapest found',
    remove: 'Remove',
    productName: 'Product name',
    paidEuro: 'Paid in euros',
    notFound: 'Not found. Change the name.',
    chooseFor: (name) => `Choose product for ${name}`,
    searchedFor: (query) => `Searched for "${query}"`,
    yourShop: 'your shop',
    offer: 'offer',
    otherSizeTitle: 'The price is very different from what you paid: maybe a different pack size.',
    otherSize: 'other size?',
    removeItem: (name) => `Remove ${name}`,
    addProduct: 'Add product',
    compare: 'Compare prices',
    clear: 'Clear',
    result: 'Result',
    paidTotal: 'Paid: ',
    plan: 'Shopping plan',
    shopCount: 'Number of shops',
    planOption: (n) => (n === Infinity ? 'All shops' : n === 1 ? '1 shop' : `max. ${n} shops`),
    noCheaper: 'No cheaper products found for the products with a price on your receipt.',
    planTotal: (total, paid) => <>Total <strong>{total}</strong> instead of {paid}:{' '}</>,
    planSaving: (saving, pct) => `you save ${saving} (${pct}%)`,
    kept: (limited, names) =>
      `Same price as on your receipt (no cheaper option${limited ? ' in these shops' : ''}): ${names}.`,
    offerNote: 'Products marked "offer" are only this cheap while the offer lasts.',
    noPaidNote: 'Products without a price paid do not count in the shopping plan.',
    noPrices: (shop) =>
      `We have no current prices for ${shop}, so we compare with what you paid on the receipt.`,
    perShop: 'Per supermarket',
    shopLine: (found, products, paid) => `${found} of ${products} · you paid ${paid} for these`,
    disclaimer:
      'Prices come from the supermarket websites and can differ in the shop. A product on your receipt is not always exactly the same as the product found: check the brand and pack size.',
  },
}

export default function ReceiptCompare() {
  const [lang] = useLang()
  const t = TEXT[lang]
  const [items, setItems] = useState(loadSaved)
  const [text, setText] = useState('')
  const [status, setStatus] = useState('')
  // null or { key, args }: shown as t[key](...args), so it follows the language.
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  // id -> { name, query, candidates (as the API sent them), choiceKey }
  const [results, setResults] = useState({})
  // Where the receipt is from: detected from its text, the user can change it.
  const [receiptShop, setReceiptShop] = useState(() => localStorage.getItem(SHOP_KEY) ?? '')
  // Shopping plan: at most this many shops (Infinity: no limit).
  const [maxShops, setMaxShops] = useState(Infinity)
  const fileRef = useRef(null)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  }, [items])
  useEffect(() => {
    localStorage.setItem(SHOP_KEY, receiptShop)
  }, [receiptShop])

  const addParsed = (raw, shop = detectShop(raw)) => {
    const parsed = parseReceipt(raw).map((item) => ({ ...item, id: nextLocalId++ }))
    if (parsed.length === 0) {
      setError({ key: 'noItems', args: [] })
      return
    }
    setError(null)
    setItems(parsed)
    setResults({})
    setReceiptShop(shop ?? '')
  }

  const onFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const { text: raw, shop } = await readReceipt(file, setStatus, { reading: t.reading, loading: t.loadingOcr })
      setText(raw)
      addParsed(raw, shop)
      setStatus('')
    } catch (e) {
      setStatus('')
      setError({ key: 'photoFailed', args: [e.message] })
    } finally {
      setBusy(false)
    }
  }

  const updateItem = (id, patch) =>
    setItems((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  const removeItem = (id) => setItems((list) => list.filter((item) => item.id !== id))
  const addItem = () =>
    setItems((list) => [...list, { id: nextLocalId++, name: '', qty: 1, paid: '' }])

  const compare = async () => {
    setBusy(true)
    setError(null)
    const todo = items.filter((item) => item.name.trim() && results[item.id]?.name !== item.name.trim())
    try {
      for (let start = 0; start < todo.length; start += BATCH_SIZE) {
        const batch = todo.slice(start, start + BATCH_SIZE)
        setStatus(t.searchingPrices(todo.length))
        const matches = await matchNames(batch.map((item) => item.name.trim()))
        setResults((r) => {
          const next = { ...r }
          batch.forEach((item, i) => {
            const { query = '', candidates = [] } = matches[i] ?? {}
            next[item.id] = { name: item.name.trim(), query, candidates, choiceKey: null }
          })
          return next
        })
      }
      setStatus('')
    } catch (e) {
      setStatus('')
      setError({ key: 'compareFailed', args: [e.status ?? null, e.message] })
    } finally {
      setBusy(false)
    }
  }

  // Rank at render time, so a changed quantity or price paid counts at
  // once. Results for a name that was edited since are not shown.
  const rows = items.map((raw) => {
    const item = numeric(raw)
    const result = results[raw.id]
    if (!result || result.name !== raw.name.trim()) return { item, id: raw.id, raw }
    const candidates = rankCandidates(item, result.query, result.candidates)
    const picked = result.choiceKey ? candidates.findIndex((c) => candidateKey(c) === result.choiceKey) : -1
    return { item, id: raw.id, raw, query: result.query, candidates, choice: Math.max(0, picked), chosen: picked >= 0 }
  })
  const compared = rows.filter((row) => row.candidates)
  const totals = shopTotals(compared)
  const totalPaid = rows.reduce((sum, row) => sum + row.item.paid, 0)
  // Where to buy for the lowest total. Only rows with a price paid and a
  // believable match (same size and price range, or picked by the user).
  const plan = shoppingPlan(compared, maxShops)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.topBar}>
          <a href="/" className={styles.back}>← PrijsVink</a>
          <LanguageSwitch />
        </div>
        <h1>{t.title}</h1>
        <p className={styles.lead}>{t.lead}</p>
        <p className={styles.privacy}>{t.privacy}</p>
      </header>

      <section className={styles.input}>
        <div className={styles.inputButtons}>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => fileRef.current?.click()}>
            {t.choosePhoto}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className={styles.hidden}
            onChange={onFile}
          />
        </div>
        <details className={styles.paste}>
          <summary>{t.pasteSummary}</summary>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={'AH HALFV MELK        1,19\n2 X 0,89\nBANANEN              1,79\nBONUS MELK          -0,30'}
            aria-label={t.pasteLabel}
          />
          <button type="button" disabled={busy || !text.trim()} onClick={() => addParsed(text)}>
            {t.useText}
          </button>
        </details>
      </section>

      {status && <p className={styles.status} role="status">{status}</p>}
      {error && <p className={styles.error} role="alert">{t[error.key](...error.args)}</p>}

      {items.length > 0 && (
        <section>
          <h2>{t.yourProducts}</h2>
          <label className={styles.shopPicker}>
            {t.receiptFrom}{' '}
            <select value={receiptShop} onChange={(e) => setReceiptShop(e.target.value)}>
              <option value="">{t.unknownShop}</option>
              {RECEIPT_SHOPS.map((shop) => (
                <option key={shop.id} value={shop.id}>{shop.name}</option>
              ))}
            </select>
          </label>
          <p className={styles.hint}>{t.hint}</p>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t.product}</th>
                <th className={styles.num}>{t.qty}</th>
                <th className={styles.num}>{t.paid}</th>
                <th>{t.cheapest}</th>
                <th aria-label={t.remove} />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ item, id, raw, candidates, choice = 0, chosen, query }) => {
                const pick = candidates?.[choice]
                const cost = pick ? pick.lowest_price * item.qty : null
                const saving = cost != null && item.paid ? item.paid - cost : null
                return (
                  <tr key={id}>
                    <td>
                      <input
                        className={styles.nameInput}
                        value={raw.name}
                        disabled={busy}
                        onChange={(e) => updateItem(id, { name: e.target.value })}
                        aria-label={t.productName}
                      />
                    </td>
                    <td className={styles.num}>
                      <input
                        className={styles.smallInput}
                        type="number"
                        min="1"
                        value={raw.qty}
                        onChange={(e) => updateItem(id, { qty: e.target.value })}
                        aria-label={t.qty}
                      />
                    </td>
                    <td className={styles.num}>
                      <input
                        className={styles.smallInput}
                        type="number"
                        min="0"
                        step="0.01"
                        value={raw.paid}
                        onChange={(e) => updateItem(id, { paid: e.target.value })}
                        aria-label={t.paidEuro}
                      />
                    </td>
                    <td className={styles.match}>
                      {!candidates && <span className={styles.muted}>—</span>}
                      {candidates?.length === 0 && (
                        <span className={styles.muted}>{t.notFound}</span>
                      )}
                      {pick && (
                        <>
                          <select
                            value={choice}
                            onChange={(e) =>
                              setResults((r) => ({
                                ...r,
                                [id]: { ...r[id], choiceKey: candidateKey(candidates[Number(e.target.value)]) },
                              }))}
                            aria-label={t.chooseFor(item.name)}
                            title={t.searchedFor(query)}
                          >
                            {candidates.slice(0, 12).map((c, i) => (
                              <option key={`${c.retailer}-${c.title}-${i}`} value={i}>
                                {formatEuro(c.lowest_price)} · {supermarketMap[c.retailer] ?? c.retailer} · {c.title}
                                {c.unit_size ? ` (${c.unit_size})` : ''}
                              </option>
                            ))}
                          </select>
                          <span className={styles.matchLine}>
                            <span className={logos[`${pick.retailer}_logo`]} aria-hidden="true" />
                            <span className={styles.shopName}>{supermarketMap[pick.retailer] ?? pick.retailer}</span>
                            {formatEuro(cost)}
                            {pick.retailer === receiptShop && <span className={styles.own}>{t.yourShop}</span>}
                            {pick.is_bonus && <span className={styles.bonus}>{t.offer}</span>}
                            {saving != null && saving > 0.005 && (
                              <span className={styles.saving}>−{formatEuro(saving)}</span>
                            )}
                            {!pick.plausible && !chosen && (
                              <span className={styles.warn} title={t.otherSizeTitle}>
                                {t.otherSize}
                              </span>
                            )}
                          </span>
                        </>
                      )}
                    </td>
                    <td>
                      <button type="button" className={styles.remove} onClick={() => removeItem(id)} aria-label={t.removeItem(item.name)}>
                        ×
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className={styles.actions}>
            <button type="button" onClick={addItem} disabled={busy}>{t.addProduct}</button>
            <button type="button" className={styles.primary} onClick={compare} disabled={busy || items.length === 0}>
              {t.compare}
            </button>
            <button type="button" onClick={() => { setItems([]); setResults({}); setText(''); setReceiptShop('') }} disabled={busy}>
              {t.clear}
            </button>
          </div>
        </section>
      )}

      {compared.length > 0 && (
        <section className={styles.summary}>
          <h2>{t.result}</h2>
          <p>
            {t.paidTotal}<strong>{formatEuro(totalPaid)}</strong>.
          </p>

          <h3>{t.plan}</h3>
          <div className={styles.planChoice} role="group" aria-label={t.shopCount}>
            {[1, 2, 3, Infinity].map((n) => (
              <button
                key={n}
                type="button"
                className={maxShops === n ? styles.planActive : undefined}
                aria-pressed={maxShops === n}
                onClick={() => setMaxShops(n)}
              >
                {t.planOption(n)}
              </button>
            ))}
          </div>
          {plan.stores.length === 0 ? (
            <p className={styles.muted}>{t.noCheaper}</p>
          ) : (
            <>
              <p className={styles.planTotal}>
                {t.planTotal(formatEuro(plan.total), formatEuro(plan.paid))}
                <span className={styles.saving}>
                  {t.planSaving(formatEuro(plan.saving), Math.round((plan.saving / plan.paid) * 100))}
                </span>
              </p>
              <ul className={styles.planStores}>
                {plan.stores.map((store) => (
                  <li key={store.shop}>
                    <div className={styles.planStoreHead}>
                      <span className={logos[`${store.shop}_logo`]} aria-hidden="true" />
                      <strong>{supermarketMap[store.shop] ?? store.shop}</strong>
                      {store.shop === receiptShop && <span className={styles.own}>{t.yourShop}</span>}
                      <span className={styles.planSubtotal}>{formatEuro(store.subtotal)}</span>
                    </div>
                    <ul className={styles.planLines}>
                      {store.lines.map(({ item, candidate, cost }) => (
                        <li key={`${item.id}-${candidate.title}`}>
                          <span>
                            {item.qty > 1 ? `${item.qty}× ` : ''}{candidate.title}
                            {candidate.unit_size ? ` (${candidate.unit_size})` : ''}
                            {candidate.is_bonus && <span className={styles.bonus}>{t.offer}</span>}
                          </span>
                          <span className={styles.num}>
                            {formatEuro(cost)} <s className={styles.muted}>{formatEuro(item.paid)}</s>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
              {plan.kept.length > 0 && (
                <p className={styles.muted}>
                  {t.kept(maxShops !== Infinity, plan.kept.map((item) => item.name).join(', '))}
                </p>
              )}
              {plan.stores.some((store) => store.lines.some((l) => l.candidate.is_bonus)) && (
                <p className={styles.muted}>{t.offerNote}</p>
              )}
            </>
          )}
          {compared.some((row) => row.item.paid <= 0) && (
            <p className={styles.muted}>{t.noPaidNote}</p>
          )}

          {receiptShop && !supermarketMap[receiptShop] && (
            <p className={styles.muted}>{t.noPrices(shopName(receiptShop))}</p>
          )}

          {totals.length > 0 && (
            <>
              <h3>{t.perShop}</h3>
              <ul className={styles.shops}>
                {totals.map((total) => (
                  <li key={total.shop} className={total.shop === receiptShop ? styles.ownShop : undefined}>
                    <span className={logos[`${total.shop}_logo`]} aria-hidden="true" />
                    <strong>
                      {supermarketMap[total.shop] ?? total.shop}
                      {total.shop === receiptShop && <span className={styles.own}>{t.yourShop}</span>}
                    </strong>
                    <span>{formatEuro(total.cost)}</span>
                    <span className={styles.muted}>
                      {t.shopLine(total.items, t.products(compared.length), formatEuro(total.paid))}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className={styles.muted}>{t.disclaimer}</p>
        </section>
      )}
    </div>
  )
}
