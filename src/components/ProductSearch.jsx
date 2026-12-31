import { Fragment, useEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import styles from './ProductSearch.module.css'
import { shopsOfKind, supermarkets, supermarketMap } from '../supermarkets'
import { LOCALES, useLang } from '../lib/i18n'
import PriceHistory, { PriceHistoryToggle } from './PriceHistory'

const TEXT = {
  nl: {
    locale: LOCALES.nl,
    placeholder: 'Zoek bijvoorbeeld melk, koffie of aardappelen',
    searchLabel: 'Zoek product',
    searching: 'Zoeken...',
    search: 'Zoeken',
    searchIn: 'Zoek in supermarkten',
    clearAll: 'Alles wissen',
    selectAll: 'Alles selecteren',
    myShops: 'Mijn supermarkten',
    shopCount: (n, total) => `${n} van ${total} winkels`,
    missingShops: 'Albert Heijn en PLUS staan niet in de prijzen: ze blokkeren onze crawler.',
    missingReceipt: 'Bon van AH of PLUS checken kan wel →',
    kinds: { supermarket: 'Supermarkten', drugstore: 'Drogisterijen', webshop: 'Webshops' },
    onlyKind: (name) => `Alleen ${name.toLowerCase()} selecteren`,
    dealsTitle: 'Aanbiedingen van deze week',
    compareDeal: (title) => `Vergelijk ${title}`,
    until: (to) => `t/m ${to}`,
    from: (from) => `vanaf ${from}`,
    fromUntil: (from, to) => `${from} t/m ${to}`,
    validTitle: (from, to) => `Actie geldig ${from ? `van ${from} ` : ''}t/m ${to || '?'}`,
    searchingFor: (term) => `Producten zoeken voor "${term}"...`,
    error: (message) => `Er ging iets mis: ${message}`,
    product: 'Product',
    shop: 'Winkel',
    price: 'Prijs',
    updated: 'Bijgewerkt',
    loadingMore: 'Meer aanbiedingen laden...',
    end: 'Einde van de resultaten.',
    none: (term) => `Geen producten gevonden voor "${term}" in de geselecteerde supermarkten.`,
    sameBarcode: 'Andere winkels',
    sameBarcodeTitle: 'Zelfde product (zelfde barcode) bij andere winkels',
    sameLoading: 'Zoeken op barcode...',
    sameNone: 'Met deze barcode niet gevonden bij andere winkels.',
    sameError: 'Barcode zoeken lukte niet.',
    unitPriceTitle: 'Prijs per kilo of liter, uit de verpakkingsgrootte',
  },
  en: {
    locale: LOCALES.en,
    placeholder: 'Search for milk, coffee or potatoes',
    searchLabel: 'Search product',
    searching: 'Searching...',
    search: 'Search',
    searchIn: 'Search in supermarkets',
    clearAll: 'Clear all',
    selectAll: 'Select all',
    myShops: 'My supermarkets',
    shopCount: (n, total) => `${n} of ${total} shops`,
    missingShops: 'Albert Heijn and PLUS are not in the prices: they block our crawler.',
    missingReceipt: 'You can still check an AH or PLUS receipt →',
    kinds: { supermarket: 'Supermarkets', drugstore: 'Drugstores', webshop: 'Web shops' },
    onlyKind: (name) => `Select only ${name.toLowerCase()}`,
    dealsTitle: 'Deals of the week',
    compareDeal: (title) => `Compare ${title}`,
    until: (to) => `until ${to}`,
    from: (from) => `from ${from}`,
    fromUntil: (from, to) => `${from} to ${to}`,
    validTitle: (from, to) => `Offer valid ${from ? `from ${from} ` : ''}until ${to || '?'}`,
    searchingFor: (term) => `Searching products for "${term}"...`,
    error: (message) => `Something went wrong: ${message}`,
    product: 'Product',
    shop: 'Shop',
    price: 'Price',
    updated: 'Updated',
    loadingMore: 'Loading more deals...',
    end: 'End of the results.',
    none: (term) => `No products found for "${term}" in the selected supermarkets.`,
    sameBarcode: 'Other shops',
    sameBarcodeTitle: 'Same product (same barcode) at other shops',
    sameLoading: 'Searching by barcode...',
    sameNone: 'Not found with this barcode at other shops.',
    sameError: 'Barcode search failed.',
    unitPriceTitle: 'Price per kilo or litre, from the pack size',
  },
  'zh-Hans': {
    locale: LOCALES['zh-Hans'],
    placeholder: '搜索牛奶、咖啡或土豆等',
    searchLabel: '搜索商品',
    searching: '搜索中…',
    search: '搜索',
    searchIn: '在以下超市中搜索',
    clearAll: '全部清除',
    selectAll: '全部选择',
    myShops: '我的超市',
    shopCount: (n, total) => `已选 ${n}/${total} 家`,
    missingShops: 'Albert Heijn 和 PLUS 不在价格搜索中：它们屏蔽了我们的爬虫。',
    missingReceipt: '但仍可核对 AH 或 PLUS 的购物小票 →',
    kinds: { supermarket: '超市', drugstore: '药妆店', webshop: '网店' },
    onlyKind: (name) => `只选择${name}`,
    dealsTitle: '本周优惠',
    compareDeal: (title) => `比较 ${title}`,
    until: (to) => `截至 ${to}`,
    from: (from) => `${from} 起`,
    fromUntil: (from, to) => `${from} 至 ${to}`,
    validTitle: (from, to) => `促销有效期：${from ? `${from} 至 ${to || '?'}` : `截至 ${to || '?'}`}`,
    searchingFor: (term) => `正在搜索“${term}”的商品…`,
    error: (message) => `出错了：${message}`,
    product: '商品',
    shop: '商店',
    price: '价格',
    updated: '更新日期',
    loadingMore: '正在加载更多优惠…',
    end: '已显示全部结果。',
    none: (term) => `在所选超市中没有找到“${term}”的商品。`,
    sameBarcode: '其他商店',
    sameBarcodeTitle: '其他商店的同一商品（相同条形码）',
    sameLoading: '正在按条形码搜索…',
    sameNone: '其他商店没有这个条形码的商品。',
    sameError: '条形码搜索失败。',
    unitPriceTitle: '每公斤或每升的价格，按包装规格计算',
  },
  'zh-Hant': {
    locale: LOCALES['zh-Hant'],
    placeholder: '搜尋牛奶、咖啡或馬鈴薯等',
    searchLabel: '搜尋商品',
    searching: '搜尋中…',
    search: '搜尋',
    searchIn: '在以下超市中搜尋',
    clearAll: '全部清除',
    selectAll: '全部選取',
    myShops: '我的超市',
    shopCount: (n, total) => `已選 ${n}/${total} 家`,
    missingShops: 'Albert Heijn 和 PLUS 不在價格搜尋中：它們封鎖了我們的爬蟲。',
    missingReceipt: '但仍可核對 AH 或 PLUS 的購物收據 →',
    kinds: { supermarket: '超市', drugstore: '藥妝店', webshop: '網路商店' },
    onlyKind: (name) => `只選取${name}`,
    dealsTitle: '本週優惠',
    compareDeal: (title) => `比較 ${title}`,
    until: (to) => `至 ${to} 止`,
    from: (from) => `${from} 起`,
    fromUntil: (from, to) => `${from} 至 ${to}`,
    validTitle: (from, to) => `促銷有效期間：${from ? `${from} 至 ${to || '?'}` : `至 ${to || '?'} 止`}`,
    searchingFor: (term) => `正在搜尋「${term}」的商品…`,
    error: (message) => `發生錯誤：${message}`,
    product: '商品',
    shop: '商店',
    price: '價格',
    updated: '更新日期',
    loadingMore: '正在載入更多優惠…',
    end: '已顯示所有結果。',
    none: (term) => `在所選超市中找不到「${term}」的商品。`,
    sameBarcode: '其他商店',
    sameBarcodeTitle: '其他商店的同一商品（相同條碼）',
    sameLoading: '正在依條碼搜尋…',
    sameNone: '其他商店找不到這個條碼的商品。',
    sameError: '條碼搜尋失敗。',
    unitPriceTitle: '每公斤或每公升的價格，依包裝規格計算',
  },
}

// "€ 1,51 per l" from the API's unit_price / unit_price_unit (per kg or litre).
const formatUnitPrice = (item) =>
  item.unit_price != null && item.unit_price_unit
    ? `€${item.unit_price.toFixed(2).replace('.', ',')}/${item.unit_price_unit}`
    : null

// Every shop that sells the product with this barcode, cheapest first.
async function fetchByEan({ queryKey }) {
  const [, ean] = queryKey
  const response = await fetch(`https://api.prijsvink.xyz/api/v1/products/by-ean?ean=${encodeURIComponent(ean)}`)
  if (!response.ok) throw new Error('by-ean failed')
  return (await response.json()).data
}

function SameBarcode({ item, t }) {
  const { data, isPending, error } = useQuery({
    queryKey: ['by-ean', item.ean],
    queryFn: fetchByEan,
    staleTime: 10 * 60 * 1000,
  })
  if (isPending) return <p className={styles.sameStatus}>{t.sameLoading}</p>
  if (error) return <p className={styles.sameStatus}>{t.sameError}</p>
  const others = data.filter((p) => p.retailer !== item.retailer)
  if (others.length === 0) return <p className={styles.sameStatus}>{t.sameNone}</p>
  return (
    <ul className={styles.sameList}>
      {others.map((p) => (
        <li key={p.retailer} className={styles.sameItem}>
          <span className={styles[`${p.retailer}_logo`]} aria-label={supermarketMap[p.retailer]} role="img" />
          <span className={styles.sameTitle}>{`${p.title} ${p.unit_size || ''}`.trim()}</span>
          <span className={styles.priceTag}>€{p.lowest_price}</span>
          {p.regular_price && <s className={styles.regularPrice}>€{p.regular_price}</s>}
          {formatUnitPrice(p) && <span className={styles.unitPrice}>{formatUnitPrice(p)}</span>}
          {p.is_bonus && p.value_note && <span className={styles.bonusBadge}>{p.value_note}</span>}
        </li>
      ))}
    </ul>
  )
}

// The shop picker's choice, kept in localStorage as the shops left out, so a
// shop added later is selected by default. Nothing is sent anywhere.
const SHOPS_KEY = 'prijsvink.shops.v1'

const loadSelectedShops = () => {
  const all = supermarkets.map((store) => store.id)
  try {
    const left = JSON.parse(localStorage.getItem(SHOPS_KEY))
    if (Array.isArray(left)) {
      const selected = all.filter((id) => !left.includes(id))
      if (selected.length > 0) return new Set(selected) // an empty choice is no use: start with all
    }
  } catch {
    // Bad data or storage blocked: all shops.
  }
  return new Set(all)
}

const saveSelectedShops = (selected) => {
  try {
    localStorage.setItem(SHOPS_KEY, JSON.stringify(supermarkets.map((store) => store.id).filter((id) => !selected.has(id))))
  } catch {
    // Private mode: the choice holds for this visit.
  }
}

// A link such as /?q=hagelslag (from the price game) starts a search right away.
const initialQuery = () => {
  try {
    return (new URLSearchParams(window.location.search).get('q') ?? '').trim().slice(0, 100)
  } catch {
    return ''
  }
}

export default function ProductSearch({ children }) {
  const [lang] = useLang()
  const t = TEXT[lang]
  const [searchTerm, setSearchTerm] = useState(initialQuery)
  const [activeSearch, setActiveSearch] = useState(() => {
    const term = initialQuery()
    // A shared link (/?q=...) searches the shops this visitor chose, as
    // the results are filtered to them: else page 1 can come back empty.
    return term ? { term, retailers: [...loadSelectedShops()].sort() } : null
  })

  const [selectedRetailers, setSelectedRetailers] = useState(loadSelectedShops)
  useEffect(() => saveSelectedShops(selectedRetailers), [selectedRetailers])

  const loadMoreRef = useRef(null)
  const [openEan, setOpenEan] = useState(null) // `${retailer}:${ean}` of the open row
  const [openHistory, setOpenHistory] = useState(null) // `${retailer}:${sku}` of the open price history

  const allSelected = selectedRetailers.size === supermarkets.length

  const fetchProducts = async ({ pageParam = 1, queryKey }) => {
    const [, searchTerm] = queryKey

    if (!searchTerm?.trim()) {
      return { items: [], nextPage: null }
    }

    const params = new URLSearchParams({
      q: searchTerm,
      page: pageParam.toString(),
      retailers: activeSearch?.retailers.join(',')
    })

    const url =
      `https://api.prijsvink.xyz/api/v1/products/cheapest?${params.toString()}`

    const response = await fetch(url)

    if (!response.ok) {
      throw new Error('Failed to fetch product data')
    }

    const rawData = await response.json()

    const formattedData = rawData.data.map((product) => ({
      ...product,
      last_updated: product.last_updated
        ? product.last_updated.split('T')[0]
        : '',
    }))

    return {
      items: formattedData,
      nextPage: rawData.has_more ? pageParam + 1 : undefined,
    }
  }

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetching,
    isFetched,
    error,
  } = useInfiniteQuery({
    queryKey: ['products', activeSearch?.term, activeSearch?.retailers],
    queryFn: fetchProducts,
    initialPageParam: 1,
    getNextPageParam: (lastPage) => lastPage.nextPage,
    enabled: !!activeSearch?.term,
    staleTime: 1000 * 60 * 5,
  })

  const products = data?.pages.flatMap((page) => page.items) || []

  const filteredProducts = products.filter((product) =>
    selectedRetailers.has(product.retailer),
  )

  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          fetchNextPage()
        }
      },
      { threshold: 0.5 },
    )

    const currentRef = loadMoreRef.current

    if (currentRef) {
      observer.observe(currentRef)
    }

    return () => {
      if (currentRef) {
        observer.unobserve(currentRef)
      }
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const toggleRetailer = (retailerId) => {
    setSelectedRetailers((current) => {
      const next = new Set(current)

      if (next.has(retailerId)) {
        next.delete(retailerId)
      } else {
        next.add(retailerId)
      }

      return next
    })
  }

  const toggleAllRetailers = () => {
    setSelectedRetailers(
      allSelected
        ? new Set()
        : new Set(supermarkets.map((store) => store.id)),
    )
  }

  // Deals of the week: the biggest grocery markdowns right now (API picks
  // them once a day). Shown until the first search; a card searches it.
  const { data: deals = [] } = useQuery({
    queryKey: ['deals'],
    queryFn: async () => {
      const response = await fetch('https://api.prijsvink.xyz/api/v1/products/deals')
      if (!response.ok) throw new Error('Failed to fetch deals')
      return (await response.json()).data ?? []
    },
    staleTime: 1000 * 60 * 60,
  })

  const searchDeal = (deal) => {
    const retailers = [...selectedRetailers].sort()
    if (retailers.length === 0) return
    setSearchTerm(deal.query)
    setActiveSearch({ term: deal.query, retailers })
  }

  const handleExecuteSearch = (event) => {
    event?.preventDefault()

    if (
      isFetching ||
      !searchTerm.trim() ||
      selectedRetailers.size === 0
    ) {
      return
    }

    const retailers = [...selectedRetailers].sort()
    setActiveSearch({
      term: searchTerm.trim(),
      retailers,
    })
  }

  // "t/m 16 dec", "vanaf 18 dec" or "10 dec t/m 16 dec" for a promotion
  // ("until 16 Dec", "from 18 Dec", "10 Dec to 16 Dec" in English).
  // Dates are inclusive YYYY-MM-DD shop days; parse them as local dates.
  const formatBonusPeriod = (from, to) => {
    const fmt = (d) =>
      new Date(`${d}T00:00:00`).toLocaleDateString(t.locale, {
        day: 'numeric',
        month: 'short',
      })
    const today = new Date().toISOString().slice(0, 10)
    if (from && from > today) return to ? t.fromUntil(fmt(from), fmt(to)) : t.from(fmt(from))
    if (to) return t.until(fmt(to))
    return ''
  }

  const formatDate = (dateString) => {
    if (!dateString) return ''

    return new Date(dateString).toLocaleDateString(t.locale, {
      day: 'numeric',
      month: 'short',
    })
  }

  return (
    <div className={styles.container}>
      <form
        className={styles.searchForm}
        onSubmit={handleExecuteSearch}
      >
        <div className={styles.inputGroup}>
          <input
            type="search"
            value={searchTerm}
            placeholder={t.placeholder}
            onChange={(event) => setSearchTerm(event.target.value)}
            className={styles.searchInput}
            aria-label={t.searchLabel}
          />

          <button
            type="submit"
            className={styles.searchButton}
            disabled={
              isFetching ||
              !searchTerm.trim() ||
              selectedRetailers.size === 0
            }
          >
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <line
                x1="21"
                y1="21"
                x2="16.65"
                y2="16.65"
              />
            </svg>

            <span className={styles.buttonText}>
              {isFetching && !isFetchingNextPage
                ? t.searching
                : t.search}
            </span>
          </button>
        </div>

        <details className={styles.retailerFilter}>
          <summary className={styles.shopSummary}>
            <span className={styles.shopSummaryTitle}>{t.myShops}</span>
            <span className={styles.selectedCount}>
              {t.shopCount(selectedRetailers.size, supermarkets.length)}
            </span>
          </summary>
          <div className={styles.filterHeader}>
            <span>{t.searchIn}</span>

            <button
              type="button"
              className={styles.selectAllButton}
              onClick={toggleAllRetailers}
            >
              {allSelected ? t.clearAll : t.selectAll}
            </button>
          </div>

          <div className={styles.kindButtons}>
            {Object.entries(t.kinds).map(([kind, name]) => {
              const ids = shopsOfKind(kind)
              const active = selectedRetailers.size === ids.length && ids.every((id) => selectedRetailers.has(id))
              return (
                <button
                  key={kind}
                  type="button"
                  className={active ? `${styles.kindButton} ${styles.kindButtonActive}` : styles.kindButton}
                  aria-pressed={active}
                  title={t.onlyKind(name)}
                  onClick={() => setSelectedRetailers(new Set(ids))}
                >
                  {name}
                </button>
              )
            })}
          </div>

          <div className={styles.retailerGrid}>
            {supermarkets.map((store) => {
              const selected = selectedRetailers.has(store.id)

              return (
                <label
                  key={store.id}
                  className={`${styles.retailerChip} ${
                    selected ? styles.retailerChipSelected : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleRetailer(store.id)}
                    className={styles.retailerCheckbox}
                  />

                  <span
                    className={styles[`${store.id}_logo`]}
                    aria-hidden="true"
                  />

                  <span className={styles.visuallyHidden}>
                    {store.name}
                  </span>
                </label>
              )
            })}
          </div>
        </details>
        <p className={styles.missingShops}>
          {t.missingShops} <a href="/bon/">{t.missingReceipt}</a>
        </p>
      </form>

      {children}

      {!activeSearch && deals.length > 0 && (
        <section className={styles.deals} aria-labelledby="deals-title">
          <h2 id="deals-title" className={styles.dealsTitle}>{t.dealsTitle}</h2>
          <div className={styles.dealsGrid}>
            {deals.map((deal) => (
              <button
                key={`${deal.retailer}-${deal.title}`}
                type="button"
                className={styles.dealCard}
                onClick={() => searchDeal(deal)}
                aria-label={t.compareDeal(deal.title)}
              >
                <span className={styles.dealShop}>
                  <span className={styles[`${deal.retailer}_logo`]} aria-hidden="true" />
                  {supermarketMap[deal.retailer] ?? deal.retailer}
                  <span className={styles.dealBadge}>-{deal.discount_pct}%</span>
                </span>
                <span className={styles.dealName}>{deal.title}</span>
                {deal.unit_size && <span className={styles.dealMeta}>{deal.unit_size}</span>}
                <span className={styles.dealPrices}>
                  <strong>€ {deal.price.toFixed(2).replace('.', ',')}</strong>
                  <s>€ {deal.regular_price.toFixed(2).replace('.', ',')}</s>
                </span>
                {deal.bonus_valid_to && (
                  <span className={styles.dealMeta}>{formatBonusPeriod(null, deal.bonus_valid_to)}</span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {isFetching && !isFetchingNextPage && (
        <p className={styles.statusMessage}>
          {t.searchingFor(activeSearch?.term)}
        </p>
      )}

      {error && (
        <p className={styles.errorMessage}>
          {t.error(error.message)}
        </p>
      )}

      {filteredProducts.length > 0 && (
        <>
          <table className={styles.resultsTable}>
            <thead>
              <tr className={styles.tableHeaderRow}>
                <th className={styles.tableCell}>{t.product}</th>
                <th className={styles.tableCell}>{t.shop}</th>
                <th className={styles.tableCell}>{t.price}</th>
                <th className={styles.tableCell}>{t.updated}</th>
              </tr>
            </thead>

            <tbody>
              {filteredProducts.map((item, index) => {
                const rowKey = `${item.retailer}:${item.ean}`
                const open = item.ean && openEan === rowKey
                const historyKey = `${item.retailer}:${item.sku}`
                const historyOpen = item.sku && openHistory === historyKey
                return (
                <Fragment key={item.id || index}>
                <tr className={styles.tableRow}>
                  <td className={styles.tableCell}>
                    <span>
                      {item.title +
                        (item.retailer !== 'jm_nl'
                          ? ` ${item.unit_size || ''}`
                          : '')}
                    </span>

                    {item.is_bonus &&
                      item.value_note?.length > 0 && (
                        <span
                          className={styles.bonusBadge}
                          title={item.value_note}
                        >
                          {item.value_note}
                        </span>
                      )}

                    {item.is_bonus &&
                      (item.bonus_valid_from || item.bonus_valid_to) && (
                        <span
                          className={styles.bonusPeriod}
                          title={t.validTitle(item.bonus_valid_from, item.bonus_valid_to)}
                        >
                          {formatBonusPeriod(item.bonus_valid_from, item.bonus_valid_to)}
                        </span>
                      )}

                    {item.ean && (
                      <button
                        type="button"
                        className={styles.sameButton}
                        title={t.sameBarcodeTitle}
                        aria-expanded={open}
                        onClick={() => setOpenEan(open ? null : rowKey)}
                      >
                        {open ? '▾' : '▸'} {t.sameBarcode}
                      </button>
                    )}

                    {item.sku && (
                      <PriceHistoryToggle
                        className={styles.sameButton}
                        open={!!historyOpen}
                        onToggle={() => setOpenHistory(historyOpen ? null : historyKey)}
                      />
                    )}
                  </td>

                  <td className={styles.storeCell}>
                    <span
                      className={
                        styles[`${item.retailer}_logo`]
                      }
                      aria-label={
                        supermarketMap[item.retailer]
                      }
                      role="img"
                    />
                  </td>

                  <td className={styles.numericCell}>
                    <span className={styles.priceTag}>
                      €{item.lowest_price}
                    </span>
                    {item.regular_price && (
                      <s className={styles.regularPrice}>
                        €{item.regular_price}
                      </s>
                    )}
                    {formatUnitPrice(item) && (
                      <span className={styles.unitPrice} title={t.unitPriceTitle}>
                        {formatUnitPrice(item)}
                      </span>
                    )}
                  </td>

                  <td className={styles.numericCell}>
                    {formatDate(item.last_updated)}
                  </td>
                </tr>
                {open && (
                  <tr className={styles.sameRow}>
                    <td colSpan={4}>
                      <SameBarcode item={item} t={t} />
                    </td>
                  </tr>
                )}
                {historyOpen && (
                  <tr className={styles.sameRow}>
                    <td colSpan={4}>
                      <PriceHistory retailer={item.retailer} sku={item.sku} />
                    </td>
                  </tr>
                )}
                </Fragment>
                )
              })}
            </tbody>
          </table>

          <div
            ref={loadMoreRef}
            className={styles.loadMore}
          >
            {isFetchingNextPage && (
              <p>{t.loadingMore}</p>
            )}

            {!hasNextPage && filteredProducts.length > 0 && (
              <p>{t.end}</p>
            )}
          </div>
        </>
      )}

      {!isFetching &&
        isFetched &&
        filteredProducts.length === 0 &&
        !error && (
          <p className={styles.emptyMessage}>
            {t.none(activeSearch?.term)}
          </p>
        )}
    </div>
  )
}