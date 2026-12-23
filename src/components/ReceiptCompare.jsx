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

// Scale the photo to ~1800 px wide and make it grey: Tesseract reads small
// receipt print better when it is larger, and colour only adds noise.
async function prepareImage(file) {
  const bitmap = await createImageBitmap(file)
  const widthScale = Math.min(2.5, Math.max(1, 1800 / bitmap.width))
  const scale = Math.min(widthScale, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.filter = 'grayscale(1) contrast(1.4)'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  return canvas
}

async function readReceipt(file, onProgress) {
  // Loaded only when someone reads a receipt: tesseract.js and its Dutch
  // language data are several MB.
  const { createWorker, PSM } = await import('tesseract.js')
  const worker = await createWorker('nld', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress(`Bon lezen… ${Math.round(m.progress * 100)}%`)
      else if (m.status) onProgress('Tekstherkenning laden…')
    },
  })
  try {
    // Single column of text with lines of different sizes: fits receipts.
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_COLUMN,
      preserve_interword_spaces: '1',
    })
    const image = await prepareImage(file)
    const { data } = await worker.recognize(image)
    return data.text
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
  if (response.status === 429) throw new Error('Even te veel verzoeken')
  if (!response.ok) throw new Error(`Zoeken mislukt (${response.status})`)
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
const producten = (n) => `${n} ${n === 1 ? 'product' : 'producten'}`

export default function ReceiptCompare() {
  const [items, setItems] = useState(loadSaved)
  const [text, setText] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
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

  const addParsed = (raw) => {
    const parsed = parseReceipt(raw).map((item) => ({ ...item, id: nextLocalId++ }))
    if (parsed.length === 0) {
      setError('Geen producten met een prijs gevonden. Controleer de tekst of voeg producten zelf toe.')
      return
    }
    setError('')
    setItems(parsed)
    setResults({})
    setReceiptShop(detectShop(raw) ?? '')
  }

  const onFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const raw = await readReceipt(file, setStatus)
      setText(raw)
      addParsed(raw)
      setStatus('')
    } catch (e) {
      setStatus('')
      setError(`De foto kon niet gelezen worden (${e.message}). Probeer een scherpere foto, of plak de tekst.`)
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
    setError('')
    const todo = items.filter((item) => item.name.trim() && results[item.id]?.name !== item.name.trim())
    try {
      for (let start = 0; start < todo.length; start += BATCH_SIZE) {
        const batch = todo.slice(start, start + BATCH_SIZE)
        setStatus(`Prijzen zoeken voor ${todo.length} producten…`)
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
      setError(`${e.message}. Probeer het zo nog eens; gevonden prijzen blijven staan.`)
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
        <a href="/" className={styles.back}>← PrijsVink</a>
        <h1>Check je kassabon</h1>
        <p className={styles.lead}>
          Maak een foto van je bon of plak de tekst. We zoeken per product de
          laagste prijs en laten zien waar je boodschappen het goedkoopst zijn.
        </p>
        <p className={styles.privacy}>
          De foto blijft op je apparaat: de tekst wordt in je browser gelezen.
          Alleen de productnamen worden verstuurd om prijzen te zoeken; die bewaren we niet.
        </p>
      </header>

      <section className={styles.input}>
        <div className={styles.inputButtons}>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => fileRef.current?.click()}>
            Foto van bon kiezen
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
          <summary>Of plak de tekst van je bon</summary>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={'AH HALFV MELK        1,19\n2 X 0,89\nBANANEN              1,79\nBONUS MELK          -0,30'}
            aria-label="Tekst van de kassabon"
          />
          <button type="button" disabled={busy || !text.trim()} onClick={() => addParsed(text)}>
            Tekst gebruiken
          </button>
        </details>
      </section>

      {status && <p className={styles.status} role="status">{status}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}

      {items.length > 0 && (
        <section>
          <h2>Jouw producten</h2>
          <label className={styles.shopPicker}>
            Bon van{' '}
            <select value={receiptShop} onChange={(e) => setReceiptShop(e.target.value)}>
              <option value="">onbekende winkel</option>
              {RECEIPT_SHOPS.map((shop) => (
                <option key={shop.id} value={shop.id}>{shop.name}</option>
              ))}
            </select>
          </label>
          <p className={styles.hint}>
            Controleer de namen: schrijf afkortingen voluit (&quot;halfvolle melk&quot;
            in plaats van &quot;HALFV MLK&quot;) voor betere resultaten.
          </p>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Product</th>
                <th className={styles.num}>Aantal</th>
                <th className={styles.num}>Betaald</th>
                <th>Goedkoopst gevonden</th>
                <th aria-label="Verwijderen" />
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
                        aria-label="Productnaam"
                      />
                    </td>
                    <td className={styles.num}>
                      <input
                        className={styles.smallInput}
                        type="number"
                        min="1"
                        value={raw.qty}
                        onChange={(e) => updateItem(id, { qty: e.target.value })}
                        aria-label="Aantal"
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
                        aria-label="Betaald in euro"
                      />
                    </td>
                    <td className={styles.match}>
                      {!candidates && <span className={styles.muted}>—</span>}
                      {candidates?.length === 0 && (
                        <span className={styles.muted}>Niet gevonden. Pas de naam aan.</span>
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
                            aria-label={`Kies product voor ${item.name}`}
                            title={`Gezocht op "${query}"`}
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
                            {pick.retailer === receiptShop && <span className={styles.own}>jouw winkel</span>}
                            {pick.is_bonus && <span className={styles.bonus}>actie</span>}
                            {saving != null && saving > 0.005 && (
                              <span className={styles.saving}>−{formatEuro(saving)}</span>
                            )}
                            {!pick.plausible && !chosen && (
                              <span className={styles.warn} title="De prijs wijkt veel af van wat je betaalde: mogelijk een andere verpakking.">
                                andere maat?
                              </span>
                            )}
                          </span>
                        </>
                      )}
                    </td>
                    <td>
                      <button type="button" className={styles.remove} onClick={() => removeItem(id)} aria-label={`Verwijder ${item.name}`}>
                        ×
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className={styles.actions}>
            <button type="button" onClick={addItem} disabled={busy}>Product toevoegen</button>
            <button type="button" className={styles.primary} onClick={compare} disabled={busy || items.length === 0}>
              Vergelijk prijzen
            </button>
            <button type="button" onClick={() => { setItems([]); setResults({}); setText(''); setReceiptShop('') }} disabled={busy}>
              Wissen
            </button>
          </div>
        </section>
      )}

      {compared.length > 0 && (
        <section className={styles.summary}>
          <h2>Resultaat</h2>
          <p>
            Betaald: <strong>{formatEuro(totalPaid)}</strong>.
          </p>

          <h3>Winkelplan</h3>
          <div className={styles.planChoice} role="group" aria-label="Aantal winkels">
            {[1, 2, 3, Infinity].map((n) => (
              <button
                key={n}
                type="button"
                className={maxShops === n ? styles.planActive : undefined}
                aria-pressed={maxShops === n}
                onClick={() => setMaxShops(n)}
              >
                {n === Infinity ? 'Alle winkels' : n === 1 ? '1 winkel' : `max. ${n} winkels`}
              </button>
            ))}
          </div>
          {plan.stores.length === 0 ? (
            <p className={styles.muted}>
              Geen goedkopere producten gevonden voor de producten met een prijs
              op je bon.
            </p>
          ) : (
            <>
              <p className={styles.planTotal}>
                Totaal <strong>{formatEuro(plan.total)}</strong> in plaats van{' '}
                {formatEuro(plan.paid)}:{' '}
                <span className={styles.saving}>
                  je bespaart {formatEuro(plan.saving)} ({Math.round((plan.saving / plan.paid) * 100)}%)
                </span>
              </p>
              <ul className={styles.planStores}>
                {plan.stores.map((store) => (
                  <li key={store.shop}>
                    <div className={styles.planStoreHead}>
                      <span className={logos[`${store.shop}_logo`]} aria-hidden="true" />
                      <strong>{supermarketMap[store.shop] ?? store.shop}</strong>
                      {store.shop === receiptShop && <span className={styles.own}>jouw winkel</span>}
                      <span className={styles.planSubtotal}>{formatEuro(store.subtotal)}</span>
                    </div>
                    <ul className={styles.planLines}>
                      {store.lines.map(({ item, candidate, cost }) => (
                        <li key={`${item.id}-${candidate.title}`}>
                          <span>
                            {item.qty > 1 ? `${item.qty}× ` : ''}{candidate.title}
                            {candidate.unit_size ? ` (${candidate.unit_size})` : ''}
                            {candidate.is_bonus && <span className={styles.bonus}>actie</span>}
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
                  Zelfde prijs als op je bon (geen goedkoper alternatief
                  {maxShops !== Infinity ? ' in deze winkels' : ''}):{' '}
                  {plan.kept.map((item) => item.name).join(', ')}.
                </p>
              )}
              {plan.stores.some((store) => store.lines.some((l) => l.candidate.is_bonus)) && (
                <p className={styles.muted}>
                  Producten met &quot;actie&quot; zijn alleen zo goedkoop zolang de actie loopt.
                </p>
              )}
            </>
          )}
          {compared.some((row) => row.item.paid <= 0) && (
            <p className={styles.muted}>
              Producten zonder betaalde prijs tellen niet mee in het winkelplan.
            </p>
          )}

          {receiptShop && !supermarketMap[receiptShop] && (
            <p className={styles.muted}>
              Van {shopName(receiptShop)} hebben we geen actuele prijzen, dus we
              vergelijken met wat je op de bon betaalde.
            </p>
          )}

          {totals.length > 0 && (
            <>
              <h3>Per supermarkt</h3>
              <ul className={styles.shops}>
                {totals.map((t) => (
                  <li key={t.shop} className={t.shop === receiptShop ? styles.ownShop : undefined}>
                    <span className={logos[`${t.shop}_logo`]} aria-hidden="true" />
                    <strong>
                      {supermarketMap[t.shop] ?? t.shop}
                      {t.shop === receiptShop && <span className={styles.own}>jouw winkel</span>}
                    </strong>
                    <span>{formatEuro(t.cost)}</span>
                    <span className={styles.muted}>
                      {t.items} van {producten(compared.length)} · jij betaalde {formatEuro(t.paid)} hiervoor
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className={styles.muted}>
            Prijzen komen van de websites van de supermarkten en kunnen afwijken in
            de winkel. Een product op je bon is niet altijd precies hetzelfde als
            het gevonden product: controleer merk en verpakking.
          </p>
        </section>
      )}
    </div>
  )
}
