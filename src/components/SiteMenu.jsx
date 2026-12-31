import { useEffect, useId, useRef, useState } from 'react'
import styles from './SiteMenu.module.css'
import { useLang } from '../lib/i18n'

// Accounts go live with the auth Worker (api/auth-worker). Until then the
// menu does not link to them: VITE_ACCOUNTS=1 npm run build to show them.
export const ACCOUNTS = import.meta.env?.VITE_ACCOUNTS === '1'

const LINKS = [
  { href: '/', icon: '🔍', nl: 'Prijzen vergelijken', en: 'Compare prices', 'zh-Hans': '比较价格', 'zh-Hant': '比較價格' },
  { href: '/bon/', icon: '🧾', nl: 'Check je kassabon', en: 'Check your receipt', 'zh-Hans': '核对购物小票', 'zh-Hant': '核對購物收據' },
  { href: '/route/', icon: '🗺️', nl: 'Boodschappenroute', en: 'Shopping route', 'zh-Hans': '购物路线', 'zh-Hant': '購物路線', beta: true },
  { href: '/tanken/', icon: '⛽', nl: 'Tankprijzen', en: 'Fuel prices', 'zh-Hans': '油价', 'zh-Hant': '油價', beta: true },
  { href: '/raad/', icon: '🎯', nl: 'Raad de prijs', en: 'Guess the price', 'zh-Hans': '猜价格', 'zh-Hant': '猜價格' },
  { href: '/blog/', icon: '📰', nl: 'Blog', en: 'Blog', 'zh-Hans': '博客', 'zh-Hant': '部落格' },
  { href: '/feedback/', icon: '💬', nl: 'Feedback', en: 'Feedback', 'zh-Hans': '意见反馈', 'zh-Hant': '意見回饋' },
  { href: '/account/', icon: '👤', nl: 'Account', en: 'Account', 'zh-Hans': '账户', 'zh-Hant': '帳戶', accounts: true },
]

const TEXT = {
  nl: { menu: 'Menu', close: 'Menu sluiten', nav: 'Hoofdmenu', home: 'PrijsVink, naar de startpagina', privacy: 'Privacy', note: 'Geen trackers' },
  en: { menu: 'Menu', close: 'Close menu', nav: 'Main menu', home: 'PrijsVink, to the home page', privacy: 'Privacy', note: 'No trackers' },
  'zh-Hans': { menu: '菜单', close: '关闭菜单', nav: '主菜单', home: 'PrijsVink，返回首页', privacy: '隐私', note: '无追踪器' },
  'zh-Hant': { menu: '選單', close: '關閉選單', nav: '主選單', home: 'PrijsVink，回到首頁', privacy: '隱私', note: '無追蹤器' },
}

/** The page a link belongs to: "/bon/" for "/bon/" and "/bon/index.html". */
const isCurrent = (href, path) => (href === '/' ? path === '/' || path === '/index.html' : path.startsWith(href))

/**
 * Menu button with the brand name, and a side panel with the site's pages.
 * Esc, the close button or a click outside closes it; focus goes back to
 * the button.
 */
export default function SiteMenu({ brand = true }) {
  const [lang] = useLang()
  const t = TEXT[lang]
  const [open, setOpen] = useState(false)
  const id = useId()
  const button = useRef(null)
  const panel = useRef(null)
  const path = typeof location !== 'undefined' ? location.pathname : '/'

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
      // Keep Tab inside the panel while it is open.
      if (e.key === 'Tab' && panel.current) {
        const items = panel.current.querySelectorAll('a, button')
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel.current?.querySelector('a')?.focus()
    const opener = button.current
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      opener?.focus()
    }
  }, [open])

  return (
    <div className={styles.bar}>
      <button
        ref={button}
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(true)}
      >
        <span className={styles.burger} aria-hidden="true"><span /><span /><span /></span>
        <span className={styles.label}>{t.menu}</span>
      </button>
      {brand && <a href="/" className={styles.brand} aria-label={t.home}>PrijsVink</a>}

      <div className={`${styles.overlay} ${open ? styles.shown : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />
      <nav
        id={id}
        ref={panel}
        className={`${styles.panel} ${open ? styles.open : ''}`}
        aria-label={t.nav}
        aria-hidden={!open}
        inert={!open}
      >
        <div className={styles.head}>
          <a href="/" className={styles.panelBrand}>PrijsVink</a>
          <button type="button" className={styles.close} onClick={() => setOpen(false)} aria-label={t.close}>×</button>
        </div>
        <ul className={styles.links}>
          {LINKS.filter((l) => ACCOUNTS || !l.accounts).map((l) => (
            <li key={l.href}>
              <a href={l.href} aria-current={isCurrent(l.href, path) ? 'page' : undefined}>
                <span className={styles.icon} aria-hidden="true">{l.icon}</span>
                {l[lang]}
                {l.beta && <span className={styles.beta}>beta</span>}
              </a>
            </li>
          ))}
        </ul>
        <div className={styles.foot}>
          <a href="/privacy/">{t.privacy}</a>
          <span aria-hidden="true"> · </span>
          <span>{t.note}</span>
        </div>
      </nav>
    </div>
  )
}
