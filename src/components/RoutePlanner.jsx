import { useRef, useState } from 'react'
import styles from './ReceiptCompare.module.css'
import own from './RoutePlanner.module.css'
import logos from './ProductSearch.module.css'
import { supermarketMap } from '../supermarkets'
import { formatEuro, parseReceipt, rankCandidates } from '../lib/receipt'
import { BATCH_SIZE, matchNames, readReceipt } from '../lib/receiptOcr'
import {
  MIN_SAVINGS, MODES, ROUTE_LIMITS, TIME_VALUE, extractAddress, geocode, mapsLink, nearestBranches, parseShoppingList, routePlans,
  searchRadius,
} from '../lib/route'
import { useLang } from '../lib/i18n'
import LanguageSwitch from './LanguageSwitch'
import SiteMenu from './SiteMenu'

const LIST_KEY = 'prijsvink.route.list.v1'
const ADDRESS_KEY = 'prijsvink.route.address.v1'
const MODE_KEY = 'prijsvink.route.mode.v1'
const LIMIT_KEY = 'prijsvink.route.maxkm.v1' // 0 = automatic
const SAVING_KEY = 'prijsvink.route.minsaving.v1' // euros an extra shop must save

const shopName = (id) => supermarketMap[id] ?? id
const km = (value) => `${value.toFixed(1).replace('.', ',')} km`

const load = (key, fallback) => {
  try {
    return localStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}
const save = (key, value) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private mode: works for this visit.
  }
}

// Branch list from OpenStreetMap, loaded once when it is needed.
let branchesPromise = null
const loadBranches = () => {
  branchesPromise ??= fetch('/data/branches.json').then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.json()
  })
  return branchesPromise
}

const TEXT = {
  nl: {
    title: 'Boodschappenroute',
    beta: 'beta',
    lead: 'Typ je boodschappenlijst of upload een kassabon. We zoeken waar elk product het goedkoopst is en welke winkels bij jou in de buurt je het best kunt combineren.',
    listLabel: 'Boodschappenlijst, één product per regel',
    listPlaceholder: '2 x halfvolle melk\nbananen\njong belegen kaas\n6 eieren',
    uploadReceipt: 'Kassabon uploaden',
    reading: (pct) => `Bon lezen… ${pct}%`,
    loadingOcr: 'Tekstherkenning laden…',
    photoStays: 'De foto blijft op je apparaat; alleen de gelezen tekst wordt gebruikt.',
    addressLabel: 'Adres of postcode',
    addressPlaceholder: 'Bijvoorbeeld 3068 JK 25 of Coolsingel 40, Rotterdam',
    addressFromReceipt: 'Adres van de winkel op de bon ingevuld. Pas het aan naar je eigen adres als je wilt.',
    modeLabel: 'Hoe ga je?',
    limitLabel: 'Langste route (heen en terug)',
    limitAuto: (dist) => `Automatisch (winkels tot ${dist})`,
    limitShort: (dist) => `max. ${dist}`,
    savingLabel: 'Extra winkel alleen als die minstens',
    savingAny: 'elk bedrag',
    savingAfter: 'scheelt (na reiskosten)',
    modes: { walk: 'Lopen', bike: 'Fiets', car: 'Auto' },
    next: 'Controleren',
    findingAddress: 'Adres zoeken…',
    confirmTitle: 'Klopt dit?',
    confirmAddress: 'Adres',
    confirmProducts: (n) => `${n} ${n === 1 ? 'product' : 'producten'}`,
    confirmMode: 'Vervoer',
    confirmSent: 'Als je bevestigt, sturen we alleen de productnamen naar de PrijsVink-API. Je adres is alleen opgezocht bij PDOK (Kadaster) en wordt niet opgeslagen of gelogd. De route rekenen we uit in je browser.',
    confirm: 'Bevestigen en route zoeken',
    back: 'Aanpassen',
    searching: 'Prijzen en winkels zoeken…',
    resultTitle: 'Beste route',
    planOption: (n) => (n === 1 ? '1 winkel' : `${n} winkels`),
    best: 'beste',
    summary: (products, travel, total) => <>Producten <strong>{products}</strong> + reis ≈ {travel} = <strong>{total}</strong></>,
    trip: (dist, minutes) => `ongeveer ${dist}, ${minutes} min heen en terug`,
    openMaps: 'Route openen in Google Maps',
    mapsNote: 'Google Maps krijgt dan je adres en de winkels.',
    missing: (names) => `Niet gevonden in deze winkels: ${names}`,
    noneNear: (dist) => `Geen winkel binnen ${dist} met deze producten. Kies fiets of auto, een langere route, of controleer de productnamen.`,
    noItems: 'Typ minstens één product.',
    noAddress: 'Typ een adres of postcode.',
    addressNotFound: 'Adres niet gevonden. Probeer straat + huisnummer + plaats, of je postcode.',
    failed: (msg) => `Er ging iets mis: ${msg}. Probeer het zo opnieuw.`,
    readFailed: (msg) => `De foto kon niet gelezen worden: ${msg}`,
    unit: (qty, price) => (qty > 1 ? `${qty} × ${price}` : price),
    notes: `Beta. Afstanden zijn hemelsbreed maal een omrijfactor, geen echte routeplanner. Reistijd telt mee als € ${TIME_VALUE} per uur, met de auto plus € 0,23 per km. Prijzen zijn de online prijzen; in een filiaal kan het anders zijn.`,
    osm: 'Winkellocaties: © OpenStreetMap-bijdragers (ODbL)',
    newSearch: 'Nieuwe lijst',
    dealHint: 'Actie bij meer stuks: pas het aantal aan om hem te gebruiken.',
  },
  en: {
    title: 'Shopping route',
    beta: 'beta',
    lead: 'Type your shopping list or upload a receipt. We find where each product is cheapest and which shops near you are best to combine.',
    listLabel: 'Shopping list, one product per line',
    listPlaceholder: '2 x halfvolle melk\nbananen\njong belegen kaas\n6 eieren',
    uploadReceipt: 'Upload receipt',
    reading: (pct) => `Reading receipt… ${pct}%`,
    loadingOcr: 'Loading text recognition…',
    photoStays: 'The photo stays on your device; only the text read from it is used.',
    addressLabel: 'Address or postcode',
    addressPlaceholder: 'For example 3068 JK 25 or Coolsingel 40, Rotterdam',
    addressFromReceipt: 'Filled in the shop address from the receipt. Change it to your own address if you like.',
    modeLabel: 'How do you travel?',
    limitLabel: 'Longest route (there and back)',
    limitAuto: (dist) => `Automatic (shops up to ${dist})`,
    limitShort: (dist) => `max. ${dist}`,
    savingLabel: 'Another shop only if it saves at least',
    savingAny: 'any amount',
    savingAfter: '(after travel costs)',
    modes: { walk: 'Walk', bike: 'Bike', car: 'Car' },
    next: 'Check',
    findingAddress: 'Looking up address…',
    confirmTitle: 'Is this right?',
    confirmAddress: 'Address',
    confirmProducts: (n) => `${n} ${n === 1 ? 'product' : 'products'}`,
    confirmMode: 'Travel',
    confirmSent: 'When you confirm, we send only the product names to the PrijsVink API. Your address was only looked up at PDOK (the Dutch land registry) and is not stored or logged. The route is worked out in your browser.',
    confirm: 'Confirm and find route',
    back: 'Edit',
    searching: 'Finding prices and shops…',
    resultTitle: 'Best route',
    planOption: (n) => (n === 1 ? '1 shop' : `${n} shops`),
    best: 'best',
    summary: (products, travel, total) => <>Products <strong>{products}</strong> + travel ≈ {travel} = <strong>{total}</strong></>,
    trip: (dist, minutes) => `about ${dist}, ${minutes} min there and back`,
    openMaps: 'Open route in Google Maps',
    mapsNote: 'Google Maps then gets your address and the shops.',
    missing: (names) => `Not found in these shops: ${names}`,
    noneNear: (dist) => `No shop within ${dist} has these products. Choose bike or car, a longer route, or check the product names.`,
    noItems: 'Type at least one product.',
    noAddress: 'Type an address or postcode.',
    addressNotFound: 'Address not found. Try street + number + town, or your postcode.',
    failed: (msg) => `Something went wrong: ${msg}. Please try again soon.`,
    readFailed: (msg) => `The photo could not be read: ${msg}`,
    unit: (qty, price) => (qty > 1 ? `${qty} × ${price}` : price),
    notes: `Beta. Distances are straight lines times a detour factor, not a real route planner. Travel time counts as € ${TIME_VALUE} per hour, by car plus € 0.23 per km. Prices are online prices; a branch can differ.`,
    osm: 'Shop locations: © OpenStreetMap contributors (ODbL)',
    newSearch: 'New list',
    dealHint: 'Offer for more items: change the quantity to use it.',
  },
}

export default function RoutePlanner() {
  const [lang] = useLang()
  const t = TEXT[lang]
  const [list, setList] = useState(() => load(LIST_KEY, ''))
  const [address, setAddress] = useState(() => load(ADDRESS_KEY, ''))
  const [mode, setMode] = useState(() => (MODES[load(MODE_KEY, 'bike')] ? load(MODE_KEY, 'bike') : 'bike'))
  const [maxRouteKm, setMaxRouteKm] = useState(() => {
    const saved = Number(load(LIMIT_KEY, 0))
    return ROUTE_LIMITS.includes(saved) ? saved : 0
  })
  const [minSaving, setMinSaving] = useState(() => {
    const saved = Number(load(SAVING_KEY, 0))
    return MIN_SAVINGS.includes(saved) ? saved : 0
  })
  const [fromReceipt, setFromReceipt] = useState(false)
  // 'input' -> 'confirm' ({ items, place }) -> 'result' ({ rows, near, place })
  const [step, setStep] = useState('input')
  const [pending, setPending] = useState(null)
  const [result, setResult] = useState(null)
  const [choice, setChoice] = useState(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Reading a receipt photo: progress shows next to the upload button.
  const [reading, setReading] = useState(false)
  // Messages show by what the user did last: upload or the check button.
  const [msgAt, setMsgAt] = useState('form')
  const fileRef = useRef(null)

  const setListSaved = (value) => {
    setList(value)
    save(LIST_KEY, value)
  }
  const setAddressSaved = (value) => {
    setAddress(value)
    save(ADDRESS_KEY, value)
  }
  const setModeSaved = (value) => {
    setMode(value)
    save(MODE_KEY, value)
  }
  const setMaxRouteKmSaved = (value) => {
    setMaxRouteKm(value)
    save(LIMIT_KEY, value)
  }
  const setMinSavingSaved = (value) => {
    setMinSaving(value)
    save(SAVING_KEY, value)
    setChoice(null) // show the new best plan
  }

  const onFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setReading(true)
    setMsgAt('upload')
    setError('')
    setStatus(t.loadingOcr)
    try {
      const { text, texts } = await readReceipt(file, setStatus, { reading: t.reading, loading: t.loadingOcr })
      const items = parseReceipt(text)
      if (items.length) setListSaved(items.map((i) => (i.qty > 1 ? `${i.qty} x ${i.name}` : i.name)).join('\n'))
      const found = extractAddress(texts)
      if (found && !address.trim()) {
        setAddressSaved(found)
        setFromReceipt(true)
      }
    } catch (e) {
      setError(t.readFailed(e.message))
    } finally {
      setStatus('')
      setReading(false)
      setBusy(false)
    }
  }

  const check = async (event) => {
    event.preventDefault()
    setMsgAt('form')
    const items = parseShoppingList(list)
    if (!items.length) return setError(t.noItems)
    if (!address.trim()) return setError(t.noAddress)
    setBusy(true)
    setError('')
    setStatus(t.findingAddress)
    try {
      const place = await geocode(address.trim())
      if (!place) return setError(t.addressNotFound)
      setPending({ items, place })
      setStep('confirm')
    } catch (e) {
      setError(t.failed(e.message))
    } finally {
      setStatus('')
      setBusy(false)
    }
  }

  const run = async () => {
    const { items, place } = pending
    setBusy(true)
    setError('')
    setStatus(t.searching)
    try {
      const branchesReady = loadBranches()
      const rows = []
      for (let start = 0; start < items.length; start += BATCH_SIZE) {
        const batch = items.slice(start, start + BATCH_SIZE)
        const matches = await matchNames(batch.map((i) => i.name), { source: 'route', part: start / BATCH_SIZE })
        batch.forEach((item, i) => {
          const { query = '', candidates = [] } = matches[i] ?? {}
          rows.push({ item, candidates: rankCandidates(item, query, candidates) })
        })
      }
      const { branches } = await branchesReady
      const near = nearestBranches(branches, place, searchRadius(mode, maxRouteKm))
      setResult({ rows, near, place, mode, maxRouteKm, items })
      setChoice(null)
      setStep('result')
    } catch (e) {
      setError(t.failed(e.message))
    } finally {
      setStatus('')
      setBusy(false)
    }
  }

  const header = (
    <header className={styles.header}>
      <div className={styles.topBar}>
        <SiteMenu />
        <LanguageSwitch />
      </div>
      <h1>{t.title} <span className={own.beta}>{t.beta}</span></h1>
      <p className={styles.lead}>{t.lead}</p>
    </header>
  )

  const messages = (
    <>
      {status && <p className={styles.status} role="status">{status}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </>
  )

  if (step === 'confirm' && pending) {
    return (
      <div className={styles.page}>
        {header}
        <section className={own.card} aria-labelledby="confirm-title">
          <h2 id="confirm-title">{t.confirmTitle}</h2>
          <dl className={own.facts}>
            <dt>{t.confirmAddress}</dt>
            <dd>{pending.place.label}</dd>
            <dt>{t.confirmMode}</dt>
            <dd>{t.modes[mode]}{maxRouteKm ? ` · ${t.limitShort(`${maxRouteKm} km`)}` : ''}</dd>
            <dt>{t.confirmProducts(pending.items.length)}</dt>
            <dd>
              <ul className={own.items}>
                {pending.items.map((item, i) => (
                  <li key={i}>{item.qty > 1 ? `${item.qty} × ` : ''}{item.name}</li>
                ))}
              </ul>
            </dd>
          </dl>
          <p className={styles.privacy}>{t.confirmSent}</p>
          <div className={styles.inputButtons}>
            <button type="button" className={styles.primary} disabled={busy} onClick={run}>{t.confirm}</button>
            <button type="button" disabled={busy} onClick={() => setStep('input')}>{t.back}</button>
          </div>
          {messages}
        </section>
      </div>
    )
  }

  if (step === 'result' && result) {
    const { plans, best } = routePlans(result.rows, result.near, result.place, result.mode, result.maxRouteKm, minSaving)
    const shown = plans.find((p) => p.shops === choice) ?? best
    return (
      <div className={styles.page}>
        {header}
        <section className={own.result} aria-labelledby="result-title">
          <h2 id="result-title">{t.resultTitle}</h2>
          <p className={styles.muted}>
            {result.place.label} · {t.modes[result.mode]}
            {result.maxRouteKm ? ` · ${t.limitShort(`${result.maxRouteKm} km`)}` : ''}
          </p>
          {!shown ? (
            <p className={styles.warn}>{t.noneNear(km(searchRadius(result.mode, result.maxRouteKm)))}</p>
          ) : (
            <>
              {plans.length > 1 && (
                <label className={own.limit}>
                  <span>{t.savingLabel}</span>
                  <select value={minSaving} onChange={(e) => setMinSavingSaved(Number(e.target.value))}>
                    {MIN_SAVINGS.map((value) => (
                      <option key={value} value={value}>{value ? formatEuro(value) : t.savingAny}</option>
                    ))}
                  </select>
                  <span className={styles.muted}>{t.savingAfter}</span>
                </label>
              )}
              <div className={styles.planChoice} role="group">
                {plans.map((p) => (
                  <button
                    key={p.shops}
                    type="button"
                    className={p === shown ? styles.planActive : undefined}
                    aria-pressed={p === shown}
                    onClick={() => setChoice(p.shops)}
                  >
                    {t.planOption(p.shops)}{p === best ? ` · ${t.best}` : ''}
                  </button>
                ))}
              </div>
              <p className={styles.planTotal}>
                <span className={own.nowrapParts}>{t.summary(formatEuro(shown.products), formatEuro(shown.travel), formatEuro(shown.total))}</span>
                <br />
                <span className={styles.muted}>{t.trip(km(shown.km), Math.round(shown.minutes))}</span>
              </p>
              <ol className={own.stops}>
                {shown.stores.map((store) => (
                  <li key={store.shop} className={own.stop}>
                    <div className={styles.planStoreHead}>
                      <span className={`${own.logo} ${logos[`${store.shop}_logo`] ?? ''}`} aria-hidden="true" />
                      <strong>{shopName(store.shop)}</strong>
                      <span className={styles.planSubtotal}>{formatEuro(store.subtotal)}</span>
                    </div>
                    <p className={styles.muted}>{store.branch.address || `${store.branch.lat}, ${store.branch.lon}`} · {km(store.branch.km)}</p>
                    <ul className={styles.planLines}>
                      {store.lines.map((line, i) => (
                        <li key={i}>
                          <span>{line.item.name} → {line.candidate.title}{line.candidate.unit_size ? ` (${line.candidate.unit_size})` : ''}</span>
                          <span className={own.price}>
                            {line.candidate.dealUsed
                              ? <>{formatEuro(line.cost)} <span className={styles.bonus}>{line.candidate.value_note}</span></>
                              : t.unit(line.item.qty, formatEuro(line.candidate.lowest_price))}
                            {!line.candidate.dealUsed && line.candidate.deal && <> <span className={styles.bonus} title={t.dealHint}>{line.candidate.value_note}</span></>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
              {shown.missing.length > 0 && (
                <p className={styles.warn}>{t.missing(shown.missing.map((i) => i.name).join(', '))}</p>
              )}
              <p>
                <a
                  className={own.maps}
                  href={mapsLink(result.place, shown.stores.map((s) => s.branch), result.mode)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t.openMaps} ↗
                </a>
                <br />
                <span className={styles.muted}>{t.mapsNote}</span>
              </p>
            </>
          )}
          <p className={styles.muted}>{t.notes}</p>
          <p className={styles.muted}>{t.osm}</p>
          <button type="button" onClick={() => setStep('input')}>{t.newSearch}</button>
        </section>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      {header}
      <form className={styles.input} onSubmit={check}>
        <label htmlFor="route-list">{t.listLabel}</label>
        <textarea
          id="route-list"
          rows={8}
          value={list}
          placeholder={t.listPlaceholder}
          disabled={reading}
          onChange={(e) => setListSaved(e.target.value)}
        />
        <div className={styles.inputButtons}>
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>{t.uploadReceipt}</button>
          <input ref={fileRef} type="file" accept="image/*" className={styles.hidden} onChange={onFile} />
        </div>
        {msgAt === 'upload' && messages}
        <p className={styles.privacy}>{t.photoStays}</p>

        <label htmlFor="route-address">{t.addressLabel}</label>
        <input
          id="route-address"
          className={own.address}
          value={address}
          autoComplete="street-address"
          placeholder={t.addressPlaceholder}
          onChange={(e) => {
            setAddressSaved(e.target.value)
            setFromReceipt(false)
          }}
        />
        {fromReceipt && <p className={styles.muted}>{t.addressFromReceipt}</p>}

        <fieldset className={own.modes}>
          <legend>{t.modeLabel}</legend>
          {Object.keys(MODES).map((m) => (
            <label key={m}>
              <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setModeSaved(m)} />
              {' '}{t.modes[m]}
            </label>
          ))}
        </fieldset>

        <label className={own.limit}>
          <span>{t.limitLabel}</span>
          <select value={maxRouteKm} onChange={(e) => setMaxRouteKmSaved(Number(e.target.value))}>
            {ROUTE_LIMITS.map((value) => (
              <option key={value} value={value}>
                {value ? `${value} km` : t.limitAuto(km(MODES[mode].maxKm))}
              </option>
            ))}
          </select>
        </label>

        <div className={styles.inputButtons}>
          <button type="submit" className={styles.primary} disabled={busy}>{t.next}</button>
        </div>
        {msgAt === 'form' && messages}
      </form>
    </div>
  )
}
