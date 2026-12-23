import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'normalize.css'
import './index.css'
import PriceGame from './components/PriceGame.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <PriceGame />
  </StrictMode>,
)
