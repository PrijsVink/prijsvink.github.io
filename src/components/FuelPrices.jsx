import { useEffect, useState } from 'react'
import styles from './FuelPrices.module.css'
import { API_BASE } from '../supermarkets'
import { geocode } from '../lib/route'
import { useLang } from '../lib/i18n'
import LanguageSwitch from './LanguageSwitch'
import SiteMenu from './SiteMenu'
import {
  FUELS, FUEL_CHAINS, RADII, formatChecked, formatDay, formatDistance, formatFuelPrice, stationMapsLink,
  stationsQuery,
} from '../lib/fuel'

const TEXT = {
  nl: {
    title: 'Tankprijzen',
    lead: 'Pompprijzen per tankstation, goedkoopste eerst. Alleen TinQ, Tango en SuperTank zetten hun prijzen per station online; die tonen we. Andere merken (Shell, BP, Esso …) doen dat niet.',
    fuel: 'Brandstof',
    place: 'Adres, postcode of plaats',
    placeHint: 'Leeg = heel Nederland',
    radius: 'Straal',
    search: 'Zoeken',
    myLocation: 'Gebruik mijn locatie',
    locating: 'Locatie zoeken…',
    noLocation: 'Je locatie is niet beschikbaar. Typ een adres of postcode.',
    notFound: 'Adres niet gevonden. Probeer je postcode of plaats.',
    loading: 'Prijzen laden…',
    error: 'De prijzen konden niet worden geladen. Probeer het later opnieuw.',
    none: 'Geen TinQ-, Tango- of SuperTank-station met deze brandstof in de buurt. Kies een grotere straal.',
    near: (label) => `Bij ${label}`,
    cheapestNl: 'Goedkoopste stations in Nederland',
    myPosition: 'je locatie',
    average: (n, price) => `Gemiddeld bij ${n} stations: ${price}`,
    national: (price, day) => `Landelijk gemiddelde aan de pomp: ${price} (bron: CBS, ${day})`,
    advised: 'adviesprijs',
    checked: (time) => `gecontroleerd ${time}`,
    route: 'Route',
    pumpNote: 'Alleen de prijs aan de pomp geldt. Prijzen kunnen in de loop van de dag veranderen.',
    privacy: 'Je adres zoeken we op bij PDOK (Kadaster). Naar de PrijsVink-API gaat alleen een afgeronde positie (ongeveer 1 km); die bewaren we niet.',
  },
  en: {
    title: 'Fuel prices',
    lead: 'Pump prices per station, cheapest first. Only TinQ, Tango and SuperTank publish their prices per station online; those are shown here. Other brands (Shell, BP, Esso …) do not.',
    fuel: 'Fuel',
    place: 'Address, postcode or town',
    placeHint: 'Empty = whole country',
    radius: 'Radius',
    search: 'Search',
    myLocation: 'Use my location',
    locating: 'Finding your location…',
    noLocation: 'Your location is not available. Type an address or postcode.',
    notFound: 'Address not found. Try your postcode or town.',
    loading: 'Loading prices…',
    error: 'The prices could not be loaded. Please try again later.',
    none: 'No TinQ, Tango or SuperTank station with this fuel nearby. Choose a larger radius.',
    near: (label) => `Near ${label}`,
    cheapestNl: 'Cheapest stations in the Netherlands',
    myPosition: 'your location',
    average: (n, price) => `Average at ${n} stations: ${price}`,
    national: (price, day) => `National average at the pump: ${price} (source: CBS, ${day})`,
    advised: 'advised price',
    checked: (time) => `checked ${time}`,
    route: 'Directions',
    pumpNote: 'Only the price at the pump counts. Prices can change during the day.',
    privacy: 'We look up your address at PDOK (the Dutch land registry). The PrijsVink API only gets a rounded position (about 1 km), which we do not store.',
  },
  'zh-Hans': {
    title: '油价',
    lead: '各加油站的油枪价格，最便宜的排在前面。只有 TinQ、Tango 和 SuperTank 在网上公布每个加油站的价格，这里显示的就是它们。其他品牌（Shell、BP、Esso …）不公布。',
    fuel: '燃油',
    place: '地址、邮政编码或城镇',
    placeHint: '留空 = 全荷兰',
    radius: '半径',
    search: '搜索',
    myLocation: '使用我的位置',
    locating: '正在查找你的位置…',
    noLocation: '无法获取你的位置。请输入地址或邮政编码。',
    notFound: '找不到该地址。请试试你的邮政编码或城镇。',
    loading: '正在加载价格…',
    error: '无法加载价格。请稍后再试。',
    none: '附近没有供应这种燃油的 TinQ、Tango 或 SuperTank 加油站。请选择更大的半径。',
    near: (label) => `${label}附近`,
    cheapestNl: '荷兰最便宜的加油站',
    myPosition: '你的位置',
    average: (n, price) => `${n} 个加油站的平均价：${price}`,
    national: (price, day) => `油枪全国平均价：${price}（来源：CBS，${day}）`,
    advised: '建议价',
    checked: (time) => `核查于 ${time}`,
    route: '导航',
    pumpNote: '以油枪上的价格为准。价格可能在一天内变化。',
    privacy: '我们通过 PDOK（荷兰土地登记局）查找你的地址。PrijsVink API 只收到一个取整后的位置（约 1 公里），我们不会保存。',
  },
  'zh-Hant': {
    title: '油價',
    lead: '各加油站的油槍價格，最便宜的排在前面。只有 TinQ、Tango 和 SuperTank 在網路上公布每個加油站的價格，這裡顯示的就是它們。其他品牌（Shell、BP、Esso …）不公布。',
    fuel: '燃油',
    place: '地址、郵遞區號或城鎮',
    placeHint: '留空 = 全荷蘭',
    radius: '半徑',
    search: '搜尋',
    myLocation: '使用我的位置',
    locating: '正在尋找你的位置…',
    noLocation: '無法取得你的位置。請輸入地址或郵遞區號。',
    notFound: '找不到該地址。請試試你的郵遞區號或城鎮。',
    loading: '正在載入價格…',
    error: '無法載入價格。請稍後再試。',
    none: '附近沒有供應這種燃油的 TinQ、Tango 或 SuperTank 加油站。請選擇更大的半徑。',
    near: (label) => `${label}附近`,
    cheapestNl: '荷蘭最便宜的加油站',
    myPosition: '你的位置',
    average: (n, price) => `${n} 個加油站的平均價：${price}`,
    national: (price, day) => `油槍全國平均價：${price}（來源：CBS，${day}）`,
    advised: '建議價',
    checked: (time) => `查核於 ${time}`,
    route: '導航',
    pumpNote: '以油槍上的價格為準。價格可能在一天內變動。',
    privacy: '我們透過 PDOK（荷蘭土地登記局）查詢你的地址。PrijsVink API 只會收到一個四捨五入後的位置（約 1 公里），我們不會儲存。',
  },
}

export default function FuelPrices() {
  const [lang] = useLang()
  const t = TEXT[lang]
  const [fuel, setFuel] = useState('euro95')
  const [address, setAddress] = useState('')
  const [radius, setRadius] = useState(10)
  const [place, setPlace] = useState(null) // { label, lat, lon } or null (whole country)
  // The answer for one query; the list is loading while it is for another query.
  const [result, setResult] = useState({ query: null, data: null, error: false })
  const [summary, setSummary] = useState(null)
  const [status, setStatus] = useState('') // '', 'loading' (address), 'locating', or a TEXT key for an error
  const query = stationsQuery({ fuel, place, radius })

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${API_BASE}/fuel/summary`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => setSummary(body?.data ?? null))
      .catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${API_BASE}/fuel/stations?${query}`, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((body) => setResult({ query, data: body.data ?? [], error: false }))
      .catch((e) => {
        if (e.name !== 'AbortError') setResult({ query, data: null, error: true })
      })
    return () => controller.abort()
  }, [query])

  async function search(event) {
    event.preventDefault()
    const query = address.trim()
    if (!query) {
      setPlace(null)
      return
    }
    setStatus('loading')
    try {
      const found = await geocode(query)
      if (found) {
        setPlace(found)
        setStatus('')
      } else setStatus('notFound')
    } catch {
      setStatus('error')
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setStatus('noLocation')
      return
    }
    setStatus('locating')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPlace({ label: t.myPosition, lat: pos.coords.latitude, lon: pos.coords.longitude })
        setStatus('')
      },
      () => setStatus('noLocation'),
      { maximumAge: 300000, timeout: 10000 },
    )
  }

  const fuelSummary = summary?.find((s) => s.fuel === fuel)
  const loading = status === 'loading' || result.query !== query
  const stations = result.query === query ? result.data : null
  const errorKey = status && status !== 'loading' && status !== 'locating' ? status : result.query === query && result.error ? 'error' : ''
  const message = errorKey ? t[errorKey] : ''

  return (
    <div className={styles.page}>
      <header>
        <div className={styles.topBar}>
          <SiteMenu />
          <LanguageSwitch />
        </div>
        <h1>{t.title} <span className={styles.beta}>beta</span></h1>
        <p className={styles.lead}>{t.lead}</p>
      </header>

      <form className={styles.form} onSubmit={search}>
        <label className={styles.field}>
          <span>{t.fuel}</span>
          <select value={fuel} onChange={(e) => setFuel(e.target.value)}>
            {FUELS.map((f) => <option key={f.code} value={f.code}>{f[lang]}</option>)}
          </select>
        </label>
        <label className={`${styles.field} ${styles.grow}`}>
          <span>{t.place}</span>
          <input
            type="search"
            value={address}
            placeholder={t.placeHint}
            autoComplete="postal-code"
            onChange={(e) => setAddress(e.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span>{t.radius}</span>
          <select value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
            {RADII.map((r) => <option key={r} value={r}>{r} km</option>)}
          </select>
        </label>
        <div className={styles.actions}>
          <button type="submit">{t.search}</button>
          <button type="button" className={styles.secondary} onClick={useMyLocation}>
            {status === 'locating' ? t.locating : t.myLocation}
          </button>
        </div>
      </form>
      <p className={styles.small}>{t.privacy}</p>

      <h2 className={styles.heading}>{place ? t.near(place.label) : t.cheapestNl}</h2>
      {fuelSummary && (
        <p className={styles.small}>{t.average(fuelSummary.stations, formatFuelPrice(fuelSummary.average))}</p>
      )}
      {fuelSummary?.national && (
        <p className={styles.small}>
          {t.national(formatFuelPrice(fuelSummary.national.price), formatDay(fuelSummary.national.day, lang))}
        </p>
      )}
      {message && <p className={styles.error} role="alert">{message}</p>}
      {loading && <p className={styles.small} aria-live="polite">{t.loading}</p>}
      {stations && stations.length === 0 && <p>{t.none}</p>}

      {stations && stations.length > 0 && (
        <ol className={styles.list}>
          {stations.map((s) => (
            <li key={`${s.retailer}-${s.url}`} className={styles.station}>
              <div className={styles.info}>
                <span className={`${styles.chain} ${styles[s.retailer] ?? ''}`}>{FUEL_CHAINS[s.retailer] ?? s.retailer}</span>
                <a className={styles.name} href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a>
                <span className={styles.address}>
                  {[s.street, [s.postcode, s.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
                  {s.distance_km != null && ` · ${formatDistance(s.distance_km)}`}
                </span>
                <span className={styles.checked}>{t.checked(formatChecked(s.checked_at))}</span>
              </div>
              <div className={styles.priceBox}>
                <span className={styles.price}>{formatFuelPrice(s.price)}</span>
                {s.advised_price > s.price && (
                  <span className={styles.advised}>{t.advised} <s>{formatFuelPrice(s.advised_price)}</s></span>
                )}
                {s.lat != null && (
                  <a className={styles.route} href={stationMapsLink(s, place)} target="_blank" rel="noopener noreferrer">{t.route} →</a>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className={styles.small}>{t.pumpNote}</p>
    </div>
  )
}
