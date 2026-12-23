import { useEffect, useMemo, useRef, useState } from 'react'
import styles from './PriceGame.module.css'
import logos from './ProductSearch.module.css'
import { API_BASE, supermarketMap } from '../supermarkets'
import { formatEuro } from '../lib/receipt'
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

const HINT = {
  higher: 'Hoger',
  lower: 'Lager',
  win: 'Goed!',
}
const HEAT = {
  hot: 'heel dichtbij',
  warm: 'in de buurt',
  cold: 'ver weg',
  win: '',
}

export default function PriceGame() {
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
        if (e.name !== 'AbortError') setError('Het product van vandaag kon niet worden geladen. Probeer het later opnieuw.')
      })
    return () => controller.abort()
  }, [today])

  const state = useMemo(() => (product ? gameState(guesses, product.price) : null), [guesses, product])


  function submit(event) {
    event.preventDefault()
    if (!state || state.done) return
    const value = parseEuro(input)
    if (value === null) {
      setInputError('Typ een prijs, bijvoorbeeld 2,49')
      return
    }
    setInputError('')
    setInput('')
    const next = [...guesses, value]
    setGuesses(next)
    save(GAME_KEY, { date: today, guesses: next })
    const after = gameState(next, product.price)
    if (after.done) {
      // updateStats ignores a second finish of the same day.
      const nextStats = updateStats(stats, today, after.won, next.length)
      setStats(nextStats)
      save(STATS_KEY, nextStats)
    }
    inputRef.current?.focus()
  }

  async function share() {
    const text = shareText(product.number, state.results, state.won)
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
        <a href="/" className={styles.back}>← PrijsVink</a>
        <h1>Raad de prijs{product?.number > 0 ? ` #${product.number}` : ''}</h1>
        <p className={styles.lead}>
          Elke dag één product uit de supermarkt. Raad de prijs in {MAX_GUESSES} pogingen.
          Binnen 5% is goed.
        </p>
      </header>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {!product && !error && <p className={styles.muted}>Product van vandaag laden…</p>}

      {product && (
        <>
          <section className={styles.card} aria-label="Product van vandaag">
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
                  {HINT[r.direction]}
                  {HEAT[r.heat] && <span className={styles.muted}>, {HEAT[r.heat]}</span>}
                </span>
              </li>
            ))}
          </ol>

          {!state.done && (
            <form className={styles.form} onSubmit={submit}>
              <label htmlFor="guess">Jouw gok (poging {guesses.length + 1} van {MAX_GUESSES})</label>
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
                <button type="submit" className={styles.primary}>Raden</button>
              </div>
              {inputError && <p id="guess-error" className={styles.error}>{inputError}</p>}
            </form>
          )}

          {state.done && (
            <section className={styles.result} aria-live="polite">
              <p className={styles.verdict}>
                {state.won
                  ? `Goed geraden in ${guesses.length} ${guesses.length === 1 ? 'poging' : 'pogingen'}!`
                  : 'Helaas, niet geraden.'}
              </p>
              <p>
                De prijs bij {shopName} was <strong>{formatEuro(product.price)}</strong>
                {product.price_per_kg ? ` (${formatEuro(product.price_per_kg)} per kg)` : ''}.
              </p>
              <div className={styles.actions}>
                <button type="button" className={styles.primary} onClick={share}>
                  {copied ? 'Gekopieerd!' : 'Deel je score'}
                </button>
                <a className={styles.link} href={`/?q=${encodeURIComponent(product.title)}`}>
                  Vergelijk dit product →
                </a>
              </div>
              <p className={styles.muted}>Morgen een nieuw product.</p>
            </section>
          )}

          <section className={styles.stats} aria-label="Jouw score">
            <h3>Jouw score</h3>
            <dl>
              <div><dt>Gespeeld</dt><dd>{stats.played}</dd></div>
              <div><dt>Gewonnen</dt><dd>{stats.played ? Math.round((stats.wins / stats.played) * 100) : 0}%</dd></div>
              <div><dt>Reeks</dt><dd>{streak}</dd></div>
              <div><dt>Langste reeks</dt><dd>{stats.maxStreak}</dd></div>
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
