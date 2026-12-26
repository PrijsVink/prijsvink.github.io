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
        <p className="brand-receipt">
          <a href="/bon/">{t.receiptLink}</a>{t.receiptRest}
        </p>
        <p className="brand-receipt">
          <a href="/raad/">{t.gameLink}</a>{t.gameRest}
        </p>
        <p className="brand-receipt">
          <a href="/route/">{t.routeLink}</a>{t.routeRest}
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
        <a href="/privacy/">Privacy</a>
        <span aria-hidden="true"> · </span>
        <span>{t.noTracking}</span>
      </footer>
    </>
  )
}

export default App
