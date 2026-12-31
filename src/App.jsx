import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import brandImg from './assets/brand-hero.png'
import './App.css'
import ProductSearch from './components/ProductSearch'
import LanguageSwitch from './components/LanguageSwitch'
import SiteMenu, { ACCOUNTS } from './components/SiteMenu'
import { useText } from './lib/i18n'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 30,
      refetchOnWindowFocus: false,
      retry: 2,
    },
  },
})

const TEXT = {
  nl: {
    tagline: 'Vergelijk supermarktprijzen en vind de beste aanbiedingen.',
    usesLabel: 'Wat wil je doen?',
    routeTitle: 'Vergelijk je boodschappenlijst',
    routeRest: 'Welke winkels zijn samen het goedkoopst?',
    receiptTitle: 'Check je kassabon',
    receiptRest: 'Was het ergens anders goedkoper?',
    gameLink: 'Raad de prijs →',
    gameRest: ' elke dag één product: weet jij wat het kost?',
    noTracking: ACCOUNTS ? 'Geen trackers. Alleen een inlogcookie als je inlogt.' : 'Geen cookies, geen trackers',
    account: 'Inloggen',
    privacy: 'Privacy',
  },
  en: {
    tagline: 'Compare supermarket prices and find the best deals.',
    usesLabel: 'What do you want to do?',
    routeTitle: 'Compare my shopping list',
    routeRest: 'Which shops are cheapest together?',
    receiptTitle: 'Check my receipt',
    receiptRest: 'Would it have been cheaper elsewhere?',
    gameLink: 'Guess the price →',
    gameRest: ' one product every day: do you know what it costs?',
    noTracking: ACCOUNTS ? 'No trackers. Only a sign-in cookie when you sign in.' : 'No cookies, no trackers',
    account: 'Sign in',
    privacy: 'Privacy',
  },
  'zh-Hans': {
    tagline: '比较超市价格，找到最划算的优惠。',
    usesLabel: '你想做什么？',
    routeTitle: '比较我的购物清单',
    routeRest: '哪几家超市加起来最便宜？',
    receiptTitle: '核对购物小票',
    receiptRest: '在别处买会更便宜吗？',
    gameLink: '猜价格 →',
    gameRest: ' 每天一件商品：你知道它多少钱吗？',
    noTracking: ACCOUNTS ? '无追踪器。只有登录时才会使用登录 Cookie。' : '无 Cookie，无追踪器',
    account: '登录',
    privacy: '隐私',
  },
  'zh-Hant': {
    tagline: '比較超市價格，找到最划算的優惠。',
    usesLabel: '你想做什麼？',
    routeTitle: '比較我的購物清單',
    routeRest: '哪幾家超市加起來最便宜？',
    receiptTitle: '核對購物收據',
    receiptRest: '在別處買會更便宜嗎？',
    gameLink: '猜價格 →',
    gameRest: ' 每天一件商品：你知道它多少錢嗎？',
    noTracking: ACCOUNTS ? '無追蹤器。只有登入時才會使用登入 Cookie。' : '無 Cookie，無追蹤器',
    account: '登入',
    privacy: '隱私',
  },
}

function App() {
  const t = useText(TEXT)

  return (
    <>
      <div className="lang-bar">
        <div className="top-menu">
          <SiteMenu brand={false} />
        </div>
        <div className="top-links">
          {ACCOUNTS && <a href="/account/">{t.account}</a>}
          <LanguageSwitch />
        </div>
      </div>
      <section className="brand-intro">
        <img
          className="brand-logo"
          src={brandImg}
          alt="PrijsVink"
        />

        {/* <h1 className="brand-name">PrijsVink</h1> */}

        <p className="brand-tagline">
          {t.tagline}
        </p>
      </section>
      <section id="center">
        {/* <div>
          <p>Let's try it out</p>
        </div> */}
        <QueryClientProvider client={queryClient}>
          <ProductSearch>
            <nav className="home-uses" aria-label={t.usesLabel}>
              <a className="home-use" href="/route/">
                <svg className="home-use-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 6h11M9 12h11M9 18h11" />
                  <path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" />
                </svg>
                <span className="home-use-text">
                  <strong>{t.routeTitle}</strong>
                  <span>{t.routeRest}</span>
                </span>
              </a>
              <a className="home-use" href="/bon/">
                <svg className="home-use-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
                  <path d="M9 8h6M9 12h6M9 16h3" />
                </svg>
                <span className="home-use-text">
                  <strong>{t.receiptTitle}</strong>
                  <span>{t.receiptRest}</span>
                </span>
              </a>
            </nav>
          </ProductSearch>
        </QueryClientProvider>
      </section>

      <section id="spacer"></section>

      <footer className="site-footer">
        <a href="/privacy/">{t.privacy}</a>
        <span aria-hidden="true"> · </span>
        <span>{t.noTracking}</span>
      </footer>
    </>
  )
}

export default App
