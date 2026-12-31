import { useEffect, useMemo, useRef, useState } from 'react'
import styles from './PriceGame.module.css'
import logos from './ProductSearch.module.css'
import { API_BASE, supermarketMap } from '../supermarkets'
import { formatEuro } from '../lib/receipt'
import LanguageSwitch from './LanguageSwitch'
import SiteMenu from './SiteMenu'
import { useLang } from '../lib/i18n'
import {
  EMPTY_STATS, MAX_GUESSES, currentStreak, gameState, localDate, parseEuro, shareText, updateStats,
} from '../lib/game'

const GAME_KEY = 'prijsvink.game.v1' // { date, guesses }
const STATS_KEY = 'prijsvink.game.stats.v1'

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private mode or full storage: the game still works for this visit.
  }
}

const TEXT = {
  nl: {
    hint: { higher: 'Hoger', lower: 'Lager', win: 'Goed!' },
    heat: { hot: 'heel dichtbij', warm: 'in de buurt', cold: 'ver weg', win: '' },
    title: 'Raad de prijs',
    lead: `Elke dag één product uit de supermarkt. Raad de prijs in ${MAX_GUESSES} pogingen. Binnen 5% is goed.`,
    loadError: 'Het product van vandaag kon niet worden geladen. Probeer het later opnieuw.',
    loading: 'Product van vandaag laden…',
    todayLabel: 'Product van vandaag',
    badPrice: 'Typ een prijs, bijvoorbeeld 2,49',
    guessLabel: (n) => `Jouw gok (poging ${n} van ${MAX_GUESSES})`,
    guess: 'Raden',
    won: (n) => `Goed geraden in ${n} ${n === 1 ? 'poging' : 'pogingen'}!`,
    lost: 'Helaas, niet geraden.',
    priceWas: (shop) => `De prijs bij ${shop} was `,
    perKg: (price) => ` (${price} per kg)`,
    stop: '.',
    copied: 'Gekopieerd!',
    share: 'Deel je score',
    compare: 'Vergelijk dit product →',
    tomorrow: 'Morgen een nieuw product.',
    score: 'Jouw score',
    played: 'Gespeeld',
    wins: 'Gewonnen',
    streak: 'Reeks',
    maxStreak: 'Langste reeks',
  },
  en: {
    hint: { higher: 'Higher', lower: 'Lower', win: 'Correct!' },
    heat: { hot: 'very close', warm: 'close', cold: 'far off', win: '' },
    title: 'Guess the price',
    lead: `One supermarket product every day. Guess the price in ${MAX_GUESSES} tries. Within 5% counts as correct.`,
    loadError: "Today's product could not be loaded. Please try again later.",
    loading: "Loading today's product…",
    todayLabel: "Today's product",
    badPrice: 'Type a price, for example 2,49',
    guessLabel: (n) => `Your guess (try ${n} of ${MAX_GUESSES})`,
    guess: 'Guess',
    won: (n) => `You got it in ${n} ${n === 1 ? 'try' : 'tries'}!`,
    lost: 'Sorry, you did not get it.',
    priceWas: (shop) => `The price at ${shop} was `,
    perKg: (price) => ` (${price} per kg)`,
    stop: '.',
    copied: 'Copied!',
    share: 'Share your score',
    compare: 'Compare this product →',
    tomorrow: 'A new product tomorrow.',
    score: 'Your score',
    played: 'Played',
    wins: 'Won',
    streak: 'Streak',
    maxStreak: 'Longest streak',
  },
  'zh-Hans': {
    hint: { higher: '再高一点', lower: '再低一点', win: '猜对了！' },
    heat: { hot: '非常接近', warm: '比较接近', cold: '差得远', win: '' },
    title: '猜价格',
    lead: `每天一件超市商品。在 ${MAX_GUESSES} 次内猜出价格。误差在 5% 以内就算猜对。`,
    loadError: '无法加载今天的商品，请稍后再试。',
    loading: '正在加载今天的商品…',
    todayLabel: '今天的商品',
    badPrice: '请输入价格，例如 2,49',
    guessLabel: (n) => `你的猜测（第 ${n} 次，共 ${MAX_GUESSES} 次）`,
    guess: '猜',
    won: (n) => `猜对了！用了 ${n} 次。`,
    lost: '很遗憾，没有猜中。',
    priceWas: (shop) => `${shop} 的价格是 `,
    perKg: (price) => `（每公斤 ${price}）`,
    stop: '。',
    copied: '已复制！',
    share: '分享你的成绩',
    compare: '比较这件商品 →',
    tomorrow: '明天会有新商品。',
    score: '你的成绩',
    played: '已玩局数',
    wins: '胜率',
    streak: '连胜',
    maxStreak: '最长连胜',
  },
  'zh-Hant': {
    hint: { higher: '再高一點', lower: '再低一點', win: '猜對了！' },
    heat: { hot: '非常接近', warm: '有點接近', cold: '差很遠', win: '' },
    title: '猜價格',
    lead: `每天一件超市商品。在 ${MAX_GUESSES} 次內猜出價格。誤差在 5% 以內就算猜對。`,
    loadError: '無法載入今天的商品，請稍後再試。',
    loading: '正在載入今天的商品…',
    todayLabel: '今天的商品',
    badPrice: '請輸入價格，例如 2,49',
    guessLabel: (n) => `你的猜測（第 ${n} 次，共 ${MAX_GUESSES} 次）`,
    guess: '猜',
    won: (n) => `猜對了！用了 ${n} 次。`,
    lost: '很可惜，沒有猜中。',
    priceWas: (shop) => `${shop} 的價格是 `,
    perKg: (price) => `（每公斤 ${price}）`,
    stop: '。',
    copied: '已複製！',
    share: '分享你的成績',
    compare: '比較這件商品 →',
    tomorrow: '明天會有新商品。',
    score: '你的成績',
    played: '已玩局數',
    wins: '勝率',
    streak: '連勝',
    maxStreak: '最長連勝',
  },
}

export default function PriceGame() {
  const [lang] = useLang()
  const t = TEXT[lang]
  const [today] = useState(localDate)
  const [product, setProduct] = useState(null)
  const [error, setError] = useState('')
  const [guesses, setGuesses] = useState(() => {
    const saved = load(GAME_KEY, null)
    return saved?.date === today && Array.isArray(saved.guesses) ? saved.guesses : []
  })
  const [stats, setStats] = useState(() => load(STATS_KEY, EMPTY_STATS))
  const [input, setInput] = useState('')
  const [inputError, setInputError] = useState('')
  const [copied, setCopied] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${API_BASE}/game/daily?date=${today}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then(setProduct)
      .catch((e) => {
        if (e.name !== 'AbortError') setError('loadError')
      })
    return () => controller.abort()
  }, [today])

  const state = useMemo(() => (product ? gameState(guesses, product.price) : null), [guesses, product])


  function submit(event) {
    event.preventDefault()
    if (!state || state.done) return
    const value = parseEuro(input)
    if (value === null) {
      setInputError('badPrice')
      return
    }
    setInputError('')
    setInput('')
    const next = [...guesses, value]
    setGuesses(next)
    save(GAME_KEY, { date: today, guesses: next })
    const after = gameState(next, product.price)
    if (after.done) {
      // Count the finished game (won or lost, guesses used); nothing else
      // is sent. Only the first finish of the day counts.
      if (stats?.lastDate !== today) {
        fetch(`${API_BASE}/game/result`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ won: after.won, guesses: after.won ? next.length : 0 }),
          keepalive: true,
        }).catch(() => {})
      }
      // updateStats ignores a second finish of the same day.
      const nextStats = updateStats(stats, today, after.won, next.length)
      setStats(nextStats)
      save(STATS_KEY, nextStats)
    }
    inputRef.current?.focus()
  }

  async function share() {
    const text = shareText(product.number, state.results, state.won, lang)
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ text })
      } else {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }
    } catch {
      // The user closed the share sheet.
    }
  }

  const shopName = product ? (supermarketMap[product.retailer] ?? product.retailer) : ''
  const logoClass = product ? logos[`${product.retailer}_logo`] : undefined
  const streak = currentStreak(stats, today)
  const maxDist = Math.max(1, ...stats.dist)

  return (
    <div className={styles.page}>
      <header>
        <div className={styles.topBar}>
          <SiteMenu />
          <LanguageSwitch />
        </div>
        <h1>{t.title}{product?.number > 0 ? ` #${product.number}` : ''}</h1>
        <p className={styles.lead}>
          {t.lead}
        </p>
      </header>

      {error && <p className={styles.error} role="alert">{t[error]}</p>}
      {!product && !error && <p className={styles.muted}>{t.loading}</p>}

      {product && (
        <>
          <section className={styles.card} aria-label={t.todayLabel}>
            {logoClass && <span className={`${styles.logo} ${logoClass}`} aria-hidden="true" />}
            <div>
              <p className={styles.shop}>{shopName}</p>
              <h2 className={styles.title}>{product.title}</h2>
              {product.unit_size && <p className={styles.muted}>{product.unit_size}</p>}
            </div>
          </section>

          <ol className={styles.guesses}>
            {state.results.map((r, i) => (
              <li key={i} className={`${styles.guess} ${styles[r.heat]}`}>
                <span className={styles.amount}>{formatEuro(r.guess)}</span>
                <span>
                  {r.direction === 'higher' ? '⬆️ ' : r.direction === 'lower' ? '⬇️ ' : '✅ '}
                  {t.hint[r.direction]}
                  {t.heat[r.heat] && <span className={styles.muted}>, {t.heat[r.heat]}</span>}
                </span>
              </li>
            ))}
          </ol>

          {!state.done && (
            <form className={styles.form} onSubmit={submit}>
              <label htmlFor="guess">{t.guessLabel(guesses.length + 1)}</label>
              <div className={styles.row}>
                <span className={styles.euro}>€</span>
                <input
                  id="guess"
                  ref={inputRef}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="2,49"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  aria-invalid={Boolean(inputError)}
                  aria-describedby={inputError ? 'guess-error' : undefined}
                />
                <button type="submit" className={styles.primary}>{t.guess}</button>
              </div>
              {inputError && <p id="guess-error" className={styles.error}>{t[inputError]}</p>}
            </form>
          )}

          {state.done && (
            <section className={styles.result} aria-live="polite">
              <p className={styles.verdict}>
                {state.won ? t.won(guesses.length) : t.lost}
              </p>
              <p>
                {t.priceWas(shopName)}<strong>{formatEuro(product.price)}</strong>
                {product.price_per_kg ? t.perKg(formatEuro(product.price_per_kg)) : ''}{t.stop}
              </p>
              <div className={styles.actions}>
                <button type="button" className={styles.primary} onClick={share}>
                  {copied ? t.copied : t.share}
                </button>
                <a className={styles.link} href={`/?q=${encodeURIComponent(product.title)}`}>
                  {t.compare}
                </a>
              </div>
              <p className={styles.muted}>{t.tomorrow}</p>
            </section>
          )}

          <section className={styles.stats} aria-label={t.score}>
            <h3>{t.score}</h3>
            <dl>
              <div><dt>{t.played}</dt><dd>{stats.played}</dd></div>
              <div><dt>{t.wins}</dt><dd>{stats.played ? Math.round((stats.wins / stats.played) * 100) : 0}%</dd></div>
              <div><dt>{t.streak}</dt><dd>{streak}</dd></div>
              <div><dt>{t.maxStreak}</dt><dd>{stats.maxStreak}</dd></div>
            </dl>
            <ol className={styles.dist}>
              {stats.dist.map((n, i) => (
                <li key={i}>
                  <span>{i + 1}</span>
                  <span className={styles.bar} style={{ width: `${Math.max(6, (n / maxDist) * 100)}%` }}>{n}</span>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  )
}
