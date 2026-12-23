import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import brandImg from './assets/brand-hero.png'
import './App.css'
import ProductSearch from './components/ProductSearch'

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

function App() {
  const [count, setCount] = useState(0)

  return (
    <>
      <section className="brand-intro">
        <img
          className="brand-logo"
          src={brandImg}
          alt="PrijsVink"
        />

        {/* <h1 className="brand-name">PrijsVink</h1> */}

        <p className="brand-tagline">
          Vergelijk supermarktprijzen en vind de beste aanbiedingen.
        </p>
        <p className="brand-receipt">
          <a href="/bon/">Check je kassabon →</a> waar waren je boodschappen goedkoper?
        </p>
        <p className="brand-receipt">
          <a href="/raad/">Raad de prijs →</a> elke dag één product: weet jij wat het kost?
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
        <span>Geen cookies, geen trackers</span>
      </footer>
    </>
  )
}

export default App
