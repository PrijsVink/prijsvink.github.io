import { useEffect, useRef, useState } from 'react'
import styles from './ReceiptCompare.module.css'
import logos from './ProductSearch.module.css'
import { supermarketMap, supermarkets } from '../supermarkets'
import {
  detectShop,
  formatEuro,
  parseReceipt,
  rankCandidates,
  shopTotals,
  shoppingPlan,
} from '../lib/receipt'
import { BATCH_SIZE, matchNames, readReceipt } from '../lib/receiptOcr'
import { useLang } from '../lib/i18n'
import LanguageSwitch from './LanguageSwitch'
import SiteMenu from './SiteMenu'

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
const kgText = (kg) => `${kg.toFixed(3).replace('.', ',')} kg`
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
    routeLink: 'Nieuw (beta): plan de goedkoopste boodschappenroute bij jou in de buurt →',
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
    perKg: (price) => `${price}/kg`,
    weighedTitle: 'Gewogen product: we vergelijken de prijs voor hetzelfde gewicht.',
    dealNotUsed: 'Actie geldt pas bij meer stuks; nu gerekend tegen de gewone prijs.',
    otherSizeTitle: 'Andere of onbekende verpakking, of de prijs wijkt veel af. Telt niet mee in de besparing tot je dit product kiest.',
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
    routeLink: 'New (beta): plan the cheapest shopping route near you →',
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
    perKg: (price) => `${price}/kg`,
    weighedTitle: 'Weighed product: we compare the price for the same weight.',
    dealNotUsed: 'The offer needs more items; counted at the regular price.',
    otherSizeTitle: 'Other or unknown pack size, or a very different price. Not counted in the saving until you pick this product.',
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
        const matches = await matchNames(batch.map((item) => item.name.trim()), { source: 'bon', part: start / BATCH_SIZE })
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
          <SiteMenu />
          <LanguageSwitch />
        </div>
        <h1>{t.title}</h1>
        <p className={styles.lead}>{t.lead}</p>
        <p className={styles.privacy}>{t.privacy}</p>
        <p className={styles.privacy}><a href="/route/">{t.routeLink}</a></p>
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
                const cost = pick ? pick.cost : null
                // An unsure match (other or unknown size, odd price) shows no saving until picked.
                const saving = cost != null && item.paid && (pick?.plausible || chosen) ? item.paid - cost : null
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
                      {item.weightKg > 0 ? (
                        <span title={t.weighedTitle}>{kgText(item.weightKg)}</span>
                      ) : (
                        <input
                          className={styles.smallInput}
                          type="number"
                          min="1"
                          value={raw.qty}
                          onChange={(e) => updateItem(id, { qty: e.target.value })}
                          aria-label={t.qty}
                        />
                      )}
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
                                {formatEuro(c.cost)} · {supermarketMap[c.retailer] ?? c.retailer} · {c.title}
                                {c.unit_size ? ` (${c.unit_size})` : ''}
                                {c.deal ? ` · ${c.value_note}` : ''}
                              </option>
                            ))}
                          </select>
                          <span className={styles.matchLine}>
                            <span className={logos[`${pick.retailer}_logo`]} aria-hidden="true" />
                            <span className={styles.shopName}>{supermarketMap[pick.retailer] ?? pick.retailer}</span>
                            {formatEuro(cost)}
                            {pick.perKg != null && <span className={styles.muted}>({t.perKg(formatEuro(pick.perKg))})</span>}
                            {pick.retailer === receiptShop && <span className={styles.own}>{t.yourShop}</span>}
                            {pick.is_bonus && (
                              <span className={styles.bonus} title={pick.deal && !pick.dealUsed ? t.dealNotUsed : undefined}>
                                {pick.deal ? pick.value_note : t.offer}
                              </span>
                            )}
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
