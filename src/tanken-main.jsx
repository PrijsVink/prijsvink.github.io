import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'normalize.css'
import './index.css'
import FuelPrices from './components/FuelPrices.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <FuelPrices />
  </StrictMode>,
)
