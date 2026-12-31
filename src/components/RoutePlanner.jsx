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
import {
  LISTS_KEY, MAX_LISTS, MAX_NAME, countItems, defaultName, deleteList, findByName, findList, isChanged, parseStore, renameList,
  saveList, serializeStore, setActive, sortedLists,
} from '../lib/lists'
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
    savedTitle: 'Mijn lijsten',
    saveList: 'Lijst opslaan',
    saveAs: 'Naam van de lijst',
    saveNow: 'Opslaan',
    cancel: 'Annuleren',
    listName: (n) => `Lijst ${n}`,
    load: 'Openen',
    rename: 'Naam wijzigen',
    remove: 'Verwijderen',
    inUse: 'in gebruik',
    changed: 'gewijzigd',
    saved: (name) => `Opgeslagen als "${name}".`,
    overwriteNote: (name) => `Er is al een lijst "${name}"; die wordt vervangen.`,
    confirmLoad: (name) => `"${name}" openen? Je huidige lijst wordt vervangen.`,
    confirmDelete: (name) => `Lijst "${name}" verwijderen?`,
    errName: 'Geef de lijst een naam.',
    errText: 'De lijst is leeg.',
    errFull: `Je kunt maximaal ${MAX_LISTS} lijsten bewaren. Verwijder er eerst een.`,
    errTaken: 'Er is al een lijst met deze naam.',
    storedLocal: 'Lijsten blijven alleen in deze browser; er wordt niets verstuurd.',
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
    savedTitle: 'My lists',
    saveList: 'Save list',
    saveAs: 'List name',
    saveNow: 'Save',
    cancel: 'Cancel',
    listName: (n) => `List ${n}`,
    load: 'Open',
    rename: 'Rename',
    remove: 'Delete',
    inUse: 'in use',
    changed: 'changed',
    saved: (name) => `Saved as "${name}".`,
    overwriteNote: (name) => `A list "${name}" exists already; it will be replaced.`,
    confirmLoad: (name) => `Open "${name}"? Your current list will be replaced.`,
    confirmDelete: (name) => `Delete list "${name}"?`,
    errName: 'Give the list a name.',
    errText: 'The list is empty.',
    errFull: `You can keep at most ${MAX_LISTS} lists. Delete one first.`,
    errTaken: 'A list with this name exists already.',
    storedLocal: 'Lists stay in this browser only; nothing is sent.',
  },
  'zh-Hans': {
    title: '购物路线',
    beta: 'beta',
    lead: '输入你的购物清单或上传一张购物小票。我们会找出每件商品在哪里最便宜，以及你附近哪些超市最适合组合在一起去。',
    listLabel: '购物清单，每行一件商品',
    listPlaceholder: '2 x halfvolle melk\nbananen\njong belegen kaas\n6 eieren',
    uploadReceipt: '上传小票',
    reading: (pct) => `正在读取小票… ${pct}%`,
    loadingOcr: '正在加载文字识别…',
    photoStays: '照片留在你的设备上，只使用从中识别出的文字。',
    addressLabel: '地址或邮政编码',
    addressPlaceholder: '例如 3068 JK 25 或 Coolsingel 40, Rotterdam',
    addressFromReceipt: '已填入小票上的超市地址。你可以改成自己的地址。',
    modeLabel: '你怎么去？',
    limitLabel: '最长路线（往返）',
    limitAuto: (dist) => `自动（${dist}以内的超市）`,
    limitShort: (dist) => `最多 ${dist}`,
    savingLabel: '多去一家超市，仅当它至少节省',
    savingAny: '任意金额',
    savingAfter: '（扣除交通成本后）',
    modes: { walk: '步行', bike: '骑自行车', car: '开车' },
    next: '核对',
    findingAddress: '正在查找地址…',
    confirmTitle: '这些信息对吗？',
    confirmAddress: '地址',
    confirmProducts: (n) => `${n} 件商品`,
    confirmMode: '交通方式',
    confirmSent: '确认后，我们只会把商品名称发送到 PrijsVink API。你的地址只在 PDOK（荷兰土地登记局）查询过，不会被保存或记录。路线在你的浏览器中计算。',
    confirm: '确认并查找路线',
    back: '修改',
    searching: '正在查找价格和超市…',
    resultTitle: '最佳路线',
    planOption: (n) => `${n} 家超市`,
    best: '最佳',
    summary: (products, travel, total) => <>商品 <strong>{products}</strong> + 交通 ≈ {travel} = <strong>{total}</strong></>,
    trip: (dist, minutes) => `约 ${dist}，往返 ${minutes} 分钟`,
    openMaps: '在 Google Maps 中打开路线',
    mapsNote: '这样 Google Maps 会获得你的地址和这些超市。',
    missing: (names) => `这些超市里没有找到：${names}`,
    noneNear: (dist) => `${dist}以内没有超市卖这些商品。请选择骑自行车或开车、更长的路线，或检查商品名称。`,
    noItems: '请至少输入一件商品。',
    noAddress: '请输入地址或邮政编码。',
    addressNotFound: '找不到该地址。请试试街道 + 门牌号 + 城镇，或你的邮政编码。',
    failed: (msg) => `出错了：${msg}。请稍后再试。`,
    readFailed: (msg) => `无法读取照片：${msg}`,
    unit: (qty, price) => (qty > 1 ? `${qty} × ${price}` : price),
    notes: `Beta。距离是直线距离乘以绕行系数，不是真正的路线规划。交通时间按每小时 € ${TIME_VALUE} 计算，开车另加每公里 € 0.23。价格为网上价格，门店价格可能不同。`,
    osm: '超市位置：© OpenStreetMap 贡献者 (ODbL)',
    newSearch: '新清单',
    dealHint: '多件优惠：调整数量即可享受。',
    savedTitle: '我的清单',
    saveList: '保存清单',
    saveAs: '清单名称',
    saveNow: '保存',
    cancel: '取消',
    listName: (n) => `清单 ${n}`,
    load: '打开',
    rename: '重命名',
    remove: '删除',
    inUse: '使用中',
    changed: '已修改',
    saved: (name) => `已保存为“${name}”。`,
    overwriteNote: (name) => `已有名为“${name}”的清单，保存会替换它。`,
    confirmLoad: (name) => `打开“${name}”？当前的清单会被替换。`,
    confirmDelete: (name) => `删除清单“${name}”？`,
    errName: '请给清单起个名字。',
    errText: '清单是空的。',
    errFull: `最多可以保存 ${MAX_LISTS} 个清单。请先删除一个。`,
    errTaken: '已经有同名的清单了。',
    storedLocal: '清单只保存在这个浏览器里，不会发送到任何地方。',
  },
  'zh-Hant': {
    title: '購物路線',
    beta: 'beta',
    lead: '輸入你的購物清單或上傳一張購物收據。我們會找出每件商品在哪裡最便宜，以及你附近哪些超市最適合搭配著去。',
    listLabel: '購物清單，每行一件商品',
    listPlaceholder: '2 x halfvolle melk\nbananen\njong belegen kaas\n6 eieren',
    uploadReceipt: '上傳收據',
    reading: (pct) => `正在讀取收據… ${pct}%`,
    loadingOcr: '正在載入文字辨識…',
    photoStays: '照片留在你的裝置上，只使用從中辨識出的文字。',
    addressLabel: '地址或郵遞區號',
    addressPlaceholder: '例如 3068 JK 25 或 Coolsingel 40, Rotterdam',
    addressFromReceipt: '已填入收據上的超市地址。你可以改成自己的地址。',
    modeLabel: '你怎麼去？',
    limitLabel: '最長路線（來回）',
    limitAuto: (dist) => `自動（${dist}以內的超市）`,
    limitShort: (dist) => `最多 ${dist}`,
    savingLabel: '多去一家超市，僅當它至少節省',
    savingAny: '任意金額',
    savingAfter: '（扣除交通成本後）',
    modes: { walk: '步行', bike: '騎腳踏車', car: '開車' },
    next: '核對',
    findingAddress: '正在查詢地址…',
    confirmTitle: '這些資訊對嗎？',
    confirmAddress: '地址',
    confirmProducts: (n) => `${n} 件商品`,
    confirmMode: '交通方式',
    confirmSent: '確認後，我們只會把商品名稱傳送到 PrijsVink API。你的地址只在 PDOK（荷蘭土地登記局）查詢過，不會被儲存或記錄。路線在你的瀏覽器中計算。',
    confirm: '確認並尋找路線',
    back: '修改',
    searching: '正在尋找價格和超市…',
    resultTitle: '最佳路線',
    planOption: (n) => `${n} 家超市`,
    best: '最佳',
    summary: (products, travel, total) => <>商品 <strong>{products}</strong> + 交通 ≈ {travel} = <strong>{total}</strong></>,
    trip: (dist, minutes) => `約 ${dist}，來回 ${minutes} 分鐘`,
    openMaps: '在 Google Maps 中開啟路線',
    mapsNote: '這樣 Google Maps 會取得你的地址和這些超市。',
    missing: (names) => `這些超市裡沒有找到：${names}`,
    noneNear: (dist) => `${dist}以內沒有超市賣這些商品。請選擇騎腳踏車或開車、更長的路線，或檢查商品名稱。`,
    noItems: '請至少輸入一件商品。',
    noAddress: '請輸入地址或郵遞區號。',
    addressNotFound: '找不到該地址。請試試街道 + 門牌號碼 + 城鎮，或你的郵遞區號。',
    failed: (msg) => `發生錯誤：${msg}。請稍後再試。`,
    readFailed: (msg) => `無法讀取照片：${msg}`,
    unit: (qty, price) => (qty > 1 ? `${qty} × ${price}` : price),
    notes: `Beta。距離是直線距離乘以繞行係數，不是真正的路線規劃。交通時間以每小時 € ${TIME_VALUE} 計算，開車另加每公里 € 0.23。價格為網路價格，門市價格可能不同。`,
    osm: '超市位置：© OpenStreetMap 貢獻者 (ODbL)',
    newSearch: '新清單',
    dealHint: '多件優惠：調整數量即可使用。',
    savedTitle: '我的清單',
    saveList: '儲存清單',
    saveAs: '清單名稱',
    saveNow: '儲存',
    cancel: '取消',
    listName: (n) => `清單 ${n}`,
    load: '開啟',
    rename: '重新命名',
    remove: '刪除',
    inUse: '使用中',
    changed: '已修改',
    saved: (name) => `已儲存為「${name}」。`,
    overwriteNote: (name) => `已有名為「${name}」的清單，儲存後會取代它。`,
    confirmLoad: (name) => `開啟「${name}」？目前的清單會被取代。`,
    confirmDelete: (name) => `刪除清單「${name}」？`,
    errName: '請替清單取個名字。',
    errText: '清單是空的。',
    errFull: `最多可以儲存 ${MAX_LISTS} 個清單。請先刪除一個。`,
    errTaken: '已經有同名的清單了。',
    storedLocal: '清單只儲存在這個瀏覽器中，不會傳送到任何地方。',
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
  // Saved lists (localStorage only). The current list text itself is kept
  // under LIST_KEY and comes back on the next visit.
  const [lists, setLists] = useState(() => parseStore(load(LISTS_KEY, null)))
  const [saving, setSaving] = useState(null) // name being typed, or null
  const [renaming, setRenaming] = useState(null) // { id, name } or null
  const [listMsg, setListMsg] = useState(null) // { text, error }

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

  const setListsSaved = (next) => {
    setLists(next)
    save(LISTS_KEY, serializeStore(next))
  }
  const listError = (code) => ({ name: t.errName, text: t.errText, full: t.errFull, taken: t.errTaken })[code]

  const startSave = () => {
    const active = findList(lists, lists.active)
    setRenaming(null)
    setListMsg(null)
    setSaving(active ? active.name : defaultName(lists, t.listName))
  }
  const finishSave = () => {
    const { store, error, id } = saveList(lists, saving, list)
    if (error) return setListMsg({ text: listError(error), error: true })
    setListsSaved(store)
    setSaving(null)
    setListMsg({ text: t.saved(findList(store, id).name) })
  }
  const openList = (saved) => {
    const current = list.trim()
    const unsaved = current && current !== saved.text.trim() && (!findList(lists, lists.active) || isChanged(lists, lists.active, list))
    if (unsaved && !window.confirm(t.confirmLoad(saved.name))) return
    setListSaved(saved.text)
    setListsSaved(setActive(lists, saved.id))
    setListMsg(null)
    setError('')
  }
  const finishRename = () => {
    const { store, error } = renameList(lists, renaming.id, renaming.name)
    if (error) return setListMsg({ text: listError(error), error: true })
    setListsSaved(store)
    setRenaming(null)
    setListMsg(null)
  }
  const removeList = (saved) => {
    if (!window.confirm(t.confirmDelete(saved.name))) return
    setListsSaved(deleteList(lists, saved.id))
    if (renaming?.id === saved.id) setRenaming(null)
    setListMsg(null)
  }
  // Enter in a name field saves it instead of submitting the route form.
  const onNameKey = (done) => (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      done()
    } else if (event.key === 'Escape') {
      setSaving(null)
      setRenaming(null)
    }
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
          <button type="button" disabled={busy || !list.trim()} aria-expanded={saving !== null} onClick={startSave}>{t.saveList}</button>
        </div>
        {msgAt === 'upload' && messages}
        <p className={styles.privacy}>{t.photoStays}</p>
        {saving !== null && (
          <div className={own.saveForm}>
            <label htmlFor="route-list-name">{t.saveAs}</label>
            <div className={own.nameRow}>
              <input
                id="route-list-name"
                className={own.address}
                value={saving}
                maxLength={MAX_NAME}
                autoFocus
                onChange={(e) => setSaving(e.target.value)}
                onKeyDown={onNameKey(finishSave)}
              />
              <button type="button" className={styles.primary} onClick={finishSave}>{t.saveNow}</button>
              <button type="button" onClick={() => setSaving(null)}>{t.cancel}</button>
            </div>
            {findByName(lists, saving) && findByName(lists, saving).text.trim() !== list.trim() && (
              <p className={styles.muted}>{t.overwriteNote(findByName(lists, saving).name)}</p>
            )}
          </div>
        )}
        {listMsg && (
          <p className={listMsg.error ? styles.error : styles.muted} role={listMsg.error ? 'alert' : 'status'}>{listMsg.text}</p>
        )}
        {lists.lists.length > 0 && (
          <section className={own.saved} aria-labelledby="saved-lists-title">
            <h2 id="saved-lists-title" className={own.savedTitle}>{t.savedTitle} <span className={styles.muted}>({lists.lists.length})</span></h2>
            <ul className={own.savedList}>
              {sortedLists(lists).map((saved) => {
                const active = saved.id === lists.active
                return (
                  <li key={saved.id} className={active ? `${own.savedRow} ${own.savedActive}` : own.savedRow}>
                    {renaming?.id === saved.id ? (
                      <div className={own.nameRow}>
                        <input
                          className={own.address}
                          value={renaming.name}
                          maxLength={MAX_NAME}
                          autoFocus
                          aria-label={t.rename}
                          onChange={(e) => setRenaming({ id: saved.id, name: e.target.value })}
                          onKeyDown={onNameKey(finishRename)}
                        />
                        <button type="button" className={styles.primary} onClick={finishRename}>{t.saveNow}</button>
                        <button type="button" onClick={() => setRenaming(null)}>{t.cancel}</button>
                      </div>
                    ) : (
                      <>
                        <span className={own.savedName}>
                          <strong>{saved.name}</strong>
                          <span className={styles.muted}>
                            {' '}{t.confirmProducts(countItems(saved.text))}
                            {active && ` · ${isChanged(lists, saved.id, list) ? t.changed : t.inUse}`}
                          </span>
                        </span>
                        <span className={own.savedActions}>
                          <button type="button" disabled={busy} onClick={() => openList(saved)}>{t.load}</button>
                          <button
                            type="button"
                            onClick={() => {
                              setSaving(null)
                              setListMsg(null)
                              setRenaming({ id: saved.id, name: saved.name })
                            }}
                          >
                            {t.rename}
                          </button>
                          <button type="button" className={own.danger} onClick={() => removeList(saved)}>{t.remove}</button>
                        </span>
                      </>
                    )}
                  </li>
                )
              })}
            </ul>
            <p className={styles.muted}>{t.storedLocal}</p>
          </section>
        )}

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
