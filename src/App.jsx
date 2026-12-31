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
    receiptLink: 'Check je kassabon →',
    receiptRest: ' waar waren je boodschappen goedkoper?',
    gameLink: 'Raad de prijs →',
    gameRest: ' elke dag één product: weet jij wat het kost?',
    routeLink: 'Boodschappenroute (beta) →',
    routeRest: ' welke winkels bij jou in de buurt zijn samen het goedkoopst?',
    noTracking: ACCOUNTS ? 'Geen trackers. Alleen een inlogcookie als je inlogt.' : 'Geen cookies, geen trackers',
    account: 'Inloggen',
    privacy: 'Privacy',
  },
  en: {
    tagline: 'Compare supermarket prices and find the best deals.',
    receiptLink: 'Check your receipt →',
    receiptRest: ' where would your groceries have been cheaper?',
    gameLink: 'Guess the price →',
    gameRest: ' one product every day: do you know what it costs?',
    routeLink: 'Shopping route (beta) →',
    routeRest: ' which shops near you are cheapest together?',
    noTracking: ACCOUNTS ? 'No trackers. Only a sign-in cookie when you sign in.' : 'No cookies, no trackers',
    account: 'Sign in',
    privacy: 'Privacy',
  },
  'zh-Hans': {
    tagline: '比较超市价格，找到最划算的优惠。',
    receiptLink: '核对购物小票 →',
    receiptRest: ' 你买的东西在哪里更便宜？',
    gameLink: '猜价格 →',
    gameRest: ' 每天一件商品：你知道它多少钱吗？',
    routeLink: '购物路线 (beta) →',
    routeRest: ' 你附近哪几家商店加起来最便宜？',
    noTracking: ACCOUNTS ? '无追踪器。只有登录时才会使用登录 Cookie。' : '无 Cookie，无追踪器',
    account: '登录',
    privacy: '隐私',
  },
  'zh-Hant': {
    tagline: '比較超市價格，找到最划算的優惠。',
    receiptLink: '核對購物收據 →',
    receiptRest: ' 你買的東西在哪裡更便宜？',
    gameLink: '猜價格 →',
    gameRest: ' 每天一件商品：你知道它多少錢嗎？',
    routeLink: '購物路線 (beta) →',
    routeRest: ' 你附近哪幾家商店加起來最便宜？',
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
          <ProductSearch />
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
