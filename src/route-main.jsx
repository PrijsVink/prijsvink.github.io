import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'normalize.css'
import './index.css'
import RoutePlanner from './components/RoutePlanner.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RoutePlanner />
  </StrictMode>,
)
