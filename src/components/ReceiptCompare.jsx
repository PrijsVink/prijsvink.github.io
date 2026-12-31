import { useEffect, useRef, useState } from 'react'
import styles from './ReceiptCompare.module.css'
import logos from './ProductSearch.module.css'
import { supermarketMap, supermarkets } from '../supermarkets'
import {
  detectShop,
  formatEuro,
  checkReceipt,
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
    totalMismatch: (sum, total) => `De prijzen tellen op tot ${sum}, maar de bon zegt ${total}. De tekstherkenning heeft waarschijnlijk een cijfer verkeerd gelezen: controleer de prijzen met de bon.`,
    checkPrice: 'Aantal x stukprijs klopt niet met dit bedrag: controleer de prijs.',
    fixedPrice: 'Berekend als aantal x stukprijs, omdat dat met het totaal van de bon klopt.',
    guessedPrice: 'Dit bedrag was niet leesbaar en is berekend uit het totaal van de bon: controleer de prijs.',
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
    paidStop: '.',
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
    totalMismatch: (sum, total) => `The prices add up to ${sum}, but the receipt says ${total}. The text recognition probably misread a digit: check the prices against the receipt.`,
    checkPrice: 'Quantity x unit price does not match this amount: check the price.',
    fixedPrice: 'Worked out as quantity x unit price, because that matches the receipt total.',
    guessedPrice: 'This amount could not be read and was worked out from the receipt total: check the price.',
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
    paidStop: '.',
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
  'zh-Hans': {
    reading: (pct) => `正在读取小票… ${pct}%`,
    loadingOcr: '正在加载文字识别…',
    products: (n) => `${n} 件商品`,
    noItems: () => '没有找到带价格的商品。请检查文字，或自己添加商品。',
    totalMismatch: (sum, total) => `这些价格加起来是 ${sum}，但小票上写的是 ${total}。文字识别可能读错了某个数字：请对照小票检查价格。`,
    checkPrice: '数量 × 单价与这个金额不符：请检查价格。',
    fixedPrice: '按数量 × 单价计算，因为这样与小票总额相符。',
    guessedPrice: '这个金额无法识别，是根据小票总额推算的：请检查价格。',
    photoFailed: (message) => `无法读取照片（${message}）。请试试更清晰的照片，或粘贴文字。`,
    compareFailed: (status, message) =>
      `${status === 429 ? '目前请求过多' : status ? `搜索失败（${status}）` : message}。请稍后再试；已找到的价格会保留。`,
    searchingPrices: (n) => `正在搜索 ${n} 件商品的价格…`,
    title: '核对购物小票',
    lead: '给小票拍张照片或粘贴文字。我们会找出每件商品的最低价格，并显示你的日用品在哪里最便宜。',
    routeLink: '新功能 (beta)：规划你附近最便宜的购物路线 →',
    privacy: '照片留在你的设备上：文字在你的浏览器中识别。只有商品名称会被发送用于查找价格；我们不会保存。',
    choosePhoto: '选择小票照片',
    pasteSummary: '或粘贴小票上的文字',
    pasteLabel: '小票文字',
    useText: '使用文字',
    yourProducts: '你的商品',
    receiptFrom: '小票来自',
    unknownShop: '未知超市',
    hint: '请检查名称：把缩写写完整（例如 “halfvolle melk” 而不是 “HALFV MLK”），结果会更准确。',
    product: '商品',
    qty: '数量',
    paid: '已付',
    cheapest: '找到的最低价',
    remove: '删除',
    productName: '商品名称',
    paidEuro: '已付金额（欧元）',
    notFound: '没有找到。请修改名称。',
    chooseFor: (name) => `为 ${name} 选择商品`,
    searchedFor: (query) => `搜索词：“${query}”`,
    yourShop: '你的超市',
    offer: '促销',
    perKg: (price) => `${price}/公斤`,
    weighedTitle: '称重商品：我们按相同重量比较价格。',
    dealNotUsed: '此优惠需购买更多件数；目前按原价计算。',
    otherSizeTitle: '包装规格不同或未知，或价格相差很大。选定这件商品之前，不计入节省金额。',
    otherSize: '规格不同？',
    removeItem: (name) => `删除 ${name}`,
    addProduct: '添加商品',
    compare: '比较价格',
    clear: '清空',
    result: '结果',
    paidTotal: '已付：',
    paidStop: '。',
    plan: '购物计划',
    shopCount: '超市数量',
    planOption: (n) => (n === Infinity ? '所有超市' : n === 1 ? '1 家超市' : `最多 ${n} 家超市`),
    noCheaper: '小票上带价格的商品，没有找到更便宜的。',
    planTotal: (total, paid) => <>总计 <strong>{total}</strong>（实付 {paid}）：{' '}</>,
    planSaving: (saving, pct) => `节省 ${saving}（${pct}%）`,
    kept: (limited, names) =>
      `与小票价格相同（${limited ? '这些超市里' : ''}没有更便宜的选择）：${names}。`,
    offerNote: '标有“促销”的商品只在促销期间才这么便宜。',
    noPaidNote: '没有已付价格的商品不计入购物计划。',
    noPrices: (shop) =>
      `我们没有 ${shop} 的最新价格，所以与你在小票上支付的金额比较。`,
    perShop: '各超市',
    shopLine: (found, products, paid) => `${products}中找到 ${found} 件 · 你为这些支付了 ${paid}`,
    disclaimer:
      '价格来自各超市的网站，店内价格可能不同。小票上的商品与找到的商品不一定完全相同：请核对品牌和包装规格。',
  },
  'zh-Hant': {
    reading: (pct) => `正在讀取收據… ${pct}%`,
    loadingOcr: '正在載入文字辨識…',
    products: (n) => `${n} 件商品`,
    noItems: () => '沒有找到附價格的商品。請檢查文字，或自行新增商品。',
    totalMismatch: (sum, total) => `這些價格加起來是 ${sum}，但收據上寫的是 ${total}。文字辨識可能讀錯了某個數字：請對照收據檢查價格。`,
    checkPrice: '數量 × 單價與這個金額不符：請檢查價格。',
    fixedPrice: '依數量 × 單價計算，因為這樣與收據總額相符。',
    guessedPrice: '這個金額無法辨識，是根據收據總額推算的：請檢查價格。',
    photoFailed: (message) => `無法讀取照片（${message}）。請試試更清晰的照片，或貼上文字。`,
    compareFailed: (status, message) =>
      `${status === 429 ? '目前請求過多' : status ? `搜尋失敗（${status}）` : message}。請稍後再試；已找到的價格會保留。`,
    searchingPrices: (n) => `正在搜尋 ${n} 件商品的價格…`,
    title: '核對購物收據',
    lead: '幫收據拍張照片或貼上文字。我們會找出每件商品的最低價格，並顯示你的日用品在哪裡最便宜。',
    routeLink: '新功能 (beta)：規劃你附近最便宜的購物路線 →',
    privacy: '照片留在你的裝置上：文字在你的瀏覽器中辨識。只有商品名稱會被傳送用來查詢價格；我們不會儲存。',
    choosePhoto: '選擇收據照片',
    pasteSummary: '或貼上收據上的文字',
    pasteLabel: '收據文字',
    useText: '使用文字',
    yourProducts: '你的商品',
    receiptFrom: '收據來自',
    unknownShop: '未知超市',
    hint: '請檢查名稱：把縮寫寫完整（例如「halfvolle melk」而不是「HALFV MLK」），結果會更準確。',
    product: '商品',
    qty: '數量',
    paid: '已付',
    cheapest: '找到的最低價',
    remove: '刪除',
    productName: '商品名稱',
    paidEuro: '已付金額（歐元）',
    notFound: '沒有找到。請修改名稱。',
    chooseFor: (name) => `為 ${name} 選擇商品`,
    searchedFor: (query) => `搜尋詞：「${query}」`,
    yourShop: '你的超市',
    offer: '促銷',
    perKg: (price) => `${price}/公斤`,
    weighedTitle: '秤重商品：我們以相同重量比較價格。',
    dealNotUsed: '此優惠需購買更多件數；目前以原價計算。',
    otherSizeTitle: '包裝規格不同或未知，或價格差異很大。選定這件商品之前，不計入節省金額。',
    otherSize: '規格不同？',
    removeItem: (name) => `刪除 ${name}`,
    addProduct: '新增商品',
    compare: '比較價格',
    clear: '清除',
    result: '結果',
    paidTotal: '已付：',
    paidStop: '。',
    plan: '購物計畫',
    shopCount: '超市數量',
    planOption: (n) => (n === Infinity ? '所有超市' : n === 1 ? '1 家超市' : `最多 ${n} 家超市`),
    noCheaper: '收據上附價格的商品，沒有找到更便宜的。',
    planTotal: (total, paid) => <>總計 <strong>{total}</strong>（實付 {paid}）：{' '}</>,
    planSaving: (saving, pct) => `節省 ${saving}（${pct}%）`,
    kept: (limited, names) =>
      `與收據價格相同（${limited ? '這些超市裡' : ''}沒有更便宜的選擇）：${names}。`,
    offerNote: '標有「促銷」的商品只在促銷期間才這麼便宜。',
    noPaidNote: '沒有已付價格的商品不計入購物計畫。',
    noPrices: (shop) =>
      `我們沒有 ${shop} 的最新價格，所以與你在收據上支付的金額比較。`,
    perShop: '各超市',
    shopLine: (found, products, paid) => `${products}中找到 ${found} 件 · 你為這些支付了 ${paid}`,
    disclaimer:
      '價格來自各超市的網站，店內價格可能不同。收據上的商品與找到的商品不一定完全相同：請核對品牌和包裝規格。',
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
  // The total printed on the receipt (euros), to check the prices read.
  const [receiptTotal, setReceiptTotal] = useState(null)
  // Deposit and stamps on the receipt: in its total, not in the items.
  const [receiptExtra, setReceiptExtra] = useState(0)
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
    const checked = checkReceipt(raw)
    const parsed = checked.items.map((item) => ({ ...item, id: nextLocalId++ }))
    if (parsed.length === 0) {
      setError({ key: 'noItems', args: [] })
      return
    }
    setError(null)
    setItems(parsed)
    setReceiptTotal(checked.total)
    setReceiptExtra(checked.extra || 0)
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
  // Updates as the visitor corrects prices; gone once they add up.
  const sumPaid = items.reduce((sum, item) => sum + (Number(item.paid) || 0), 0) + receiptExtra
  const totalOff = receiptTotal != null && Math.abs(sumPaid - receiptTotal) > 0.005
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
          {totalOff && (
            <p className={styles.totalOff} role="alert">{t.totalMismatch(formatEuro(sumPaid), formatEuro(receiptTotal))}</p>
          )}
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
                        className={`${styles.smallInput} ${raw.check || raw.guessed ? styles.checkInput : ''}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={raw.paid}
                        title={raw.check ? t.checkPrice : raw.guessed ? t.guessedPrice : raw.fixed ? t.fixedPrice : undefined}
                        onChange={(e) => updateItem(id, { paid: e.target.value, check: false, fixed: false, guessed: false })}
                        aria-label={t.paidEuro}
                        aria-invalid={raw.check || raw.guessed || undefined}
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
            <button type="button" onClick={() => { setItems([]); setResults({}); setText(''); setReceiptShop(''); setReceiptTotal(null); setReceiptExtra(0) }} disabled={busy}>
              {t.clear}
            </button>
          </div>
        </section>
      )}

      {compared.length > 0 && (
        <section className={styles.summary}>
          <h2>{t.result}</h2>
          <p>
            {t.paidTotal}<strong>{formatEuro(totalPaid)}</strong>{t.paidStop}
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
