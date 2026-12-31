// Price history of one product (search results, "Price history" toggle):
// a small step chart in plain SVG from /api/v1/products/history, with a text
// summary for screen readers. Helpers in lib/history.js.
import { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import styles from './PriceHistory.module.css'
import { API_BASE } from '../supermarkets'
import { LOCALES, useLang, pick } from '../lib/i18n'
import { chartModel, formatDay, formatPrice, promoCheck, summarize, todayNl } from '../lib/history'

const TEXT = {
  nl: {
    toggle: 'Prijsverloop',
    toggleTitle: 'Prijs van dit product door de tijd: is de aanbieding echt goedkoper?',
    loading: 'Prijsverloop laden...',
    error: 'Prijsverloop laden lukte niet.',
    notYet: 'Prijsverloop is nog niet beschikbaar.',
    none: 'Nog geen prijsverloop voor dit product.',
    chart: 'Prijsverloop',
    regular: 'Normale prijs',
    promo: 'Aanbiedingsprijs',
    now: 'nu',
    summary: (s, d) =>
      `Laagste prijs ${formatPrice(s.lowest.price)} op ${d(s.lowest.day)}, hoogste ${formatPrice(s.highest.price)} op ${d(s.highest.day)}, nu ${formatPrice(s.now.price)}${s.now.promo ? ' (aanbieding)' : ''}. Gegevens sinds ${d(s.first)}.`,
    real: (p) => `Aanbieding lager dan de laagste prijs in de 30 dagen ervoor (${formatPrice(p)}).`,
    notReal: (p) => `Let op: in de 30 dagen voor deze aanbieding was de prijs al ${formatPrice(p)}.`,
  },
  en: {
    toggle: 'Price history',
    toggleTitle: 'Price of this product over time: is the promotion really cheaper?',
    loading: 'Loading price history...',
    error: 'Could not load the price history.',
    notYet: 'Price history is not available yet.',
    none: 'No price history for this product yet.',
    chart: 'Price history',
    regular: 'Regular price',
    promo: 'Promotion price',
    now: 'now',
    summary: (s, d) =>
      `Lowest price ${formatPrice(s.lowest.price)} on ${d(s.lowest.day)}, highest ${formatPrice(s.highest.price)} on ${d(s.highest.day)}, now ${formatPrice(s.now.price)}${s.now.promo ? ' (promotion)' : ''}. Data since ${d(s.first)}.`,
    real: (p) => `Promotion below the lowest price of the 30 days before it (${formatPrice(p)}).`,
    notReal: (p) => `Note: in the 30 days before this promotion the price was already ${formatPrice(p)}.`,
  },
  'zh-Hans': {
    toggle: '价格走势',
    toggleTitle: '这件商品的价格变化：促销是否真的更便宜？',
    loading: '正在加载价格走势…',
    error: '价格走势加载失败。',
    notYet: '价格走势暂不可用。',
    none: '这件商品还没有价格记录。',
    chart: '价格走势',
    regular: '原价',
    promo: '促销价',
    now: '现在',
    summary: (s, d) =>
      `最低价 ${formatPrice(s.lowest.price)}（${d(s.lowest.day)}），最高价 ${formatPrice(s.highest.price)}（${d(s.highest.day)}），现在 ${formatPrice(s.now.price)}${s.now.promo ? '（促销）' : ''}。数据始于 ${d(s.first)}。`,
    real: (p) => `促销价低于促销前 30 天的最低价（${formatPrice(p)}）。`,
    notReal: (p) => `注意：促销前 30 天内价格已低至 ${formatPrice(p)}。`,
  },
  'zh-Hant': {
    toggle: '價格走勢',
    toggleTitle: '這項商品的價格變化：促銷是否真的比較便宜？',
    loading: '正在載入價格走勢…',
    error: '價格走勢載入失敗。',
    notYet: '價格走勢尚未提供。',
    none: '這項商品還沒有價格紀錄。',
    chart: '價格走勢',
    regular: '原價',
    promo: '促銷價',
    now: '目前',
    summary: (s, d) =>
      `最低價 ${formatPrice(s.lowest.price)}（${d(s.lowest.day)}），最高價 ${formatPrice(s.highest.price)}（${d(s.highest.day)}），目前 ${formatPrice(s.now.price)}${s.now.promo ? '（促銷）' : ''}。資料始於 ${d(s.first)}。`,
    real: (p) => `促銷價低於促銷前 30 天的最低價（${formatPrice(p)}）。`,
    notReal: (p) => `注意：促銷前 30 天內價格已低至 ${formatPrice(p)}。`,
  },
}

class NotDeployed extends Error {}

async function fetchHistory({ queryKey }) {
  const [, retailer, sku] = queryKey
  const params = new URLSearchParams({ retailer, sku })
  const response = await fetch(`${API_BASE}/products/history?${params}`)
  if (response.status === 404) throw new NotDeployed('history endpoint not found')
  if (!response.ok) throw new Error('history failed')
  return (await response.json()).data
}

/** The toggle button for a result row. */
export function PriceHistoryToggle({ open, onToggle, className }) {
  const [lang] = useLang()
  const t = pick(TEXT, lang)
  return (
    <button type="button" className={className} title={t.toggleTitle} aria-expanded={open} onClick={onToggle}>
      {open ? '▾' : '▸'} {t.toggle}
    </button>
  )
}

export default function PriceHistory({ retailer, sku }) {
  const [lang] = useLang()
  const t = pick(TEXT, lang)
  const locale = LOCALES[lang] ?? LOCALES.nl
  const titleId = useId()
  const { data, isPending, error } = useQuery({
    queryKey: ['history', retailer, sku],
    queryFn: fetchHistory,
    staleTime: 60 * 60 * 1000,
    retry: (count, err) => !(err instanceof NotDeployed) && count < 2,
  })
  if (isPending) return <p className={styles.status}>{t.loading}</p>
  if (error) return <p className={styles.status}>{error instanceof NotDeployed ? t.notYet : t.error}</p>

  const points = data?.points ?? []
  const summary = summarize(points)
  const model = chartModel(points, { width: 360, height: 130, endDay: todayNl() })
  if (!summary || !model) return <p className={styles.status}>{t.none}</p>

  const day = (d) => formatDay(d, locale)
  const longDay = (d) => formatDay(d, locale, true)
  const check = promoCheck(points)
  const sameYear = model.firstDay.slice(0, 4) === model.lastDay.slice(0, 4)

  return (
    <figure className={styles.box} aria-labelledby={titleId}>
      <figcaption id={titleId} className={styles.srOnly}>
        {t.chart}: {t.summary(summary, longDay)}
      </figcaption>
      <svg className={styles.chart} viewBox={`0 0 ${model.width} ${model.height}`} aria-hidden="true" focusable="false">
        {model.ticks.map((tick) => (
          <g key={tick.price}>
            <line className={styles.grid} x1={model.left} x2={model.right} y1={tick.y} y2={tick.y} />
            <text className={styles.axis} x={model.left - 4} y={tick.y} textAnchor="end" dominantBaseline="middle">
              {formatPrice(tick.price)}
            </text>
          </g>
        ))}
        <path className={styles.regular} d={model.regular} />
        {model.promo.map((d) => (
          <path key={d} className={styles.promo} d={d} />
        ))}
        <circle className={model.now.promo ? styles.nowPromo : styles.nowDot} cx={model.now.x} cy={model.now.y} r="3.5" />
        <text className={styles.axis} x={model.left} y={model.height - 4} textAnchor="start">
          {sameYear ? day(model.firstDay) : longDay(model.firstDay)}
        </text>
        <text className={styles.axis} x={model.right} y={model.height - 4} textAnchor="end">
          {sameYear ? day(model.lastDay) : longDay(model.lastDay)}
        </text>
      </svg>
      <p className={styles.legend} aria-hidden="true">
        <span className={styles.keyRegular} /> {t.regular}
        {model.promo.length > 0 && (
          <>
            <span className={styles.keyPromo} /> {t.promo}
          </>
        )}
        <span className={styles.nowText}>
          {t.now} <strong>{formatPrice(summary.now.price)}</strong>
        </span>
      </p>
      {check && <p className={check.real ? styles.real : styles.notReal}>{check.real ? t.real(check.lowestBefore) : t.notReal(check.lowestBefore)}</p>}
    </figure>
  )
}
