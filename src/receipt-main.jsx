import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'normalize.css'
import './index.css'
import ReceiptCompare from './components/ReceiptCompare.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ReceiptCompare />
  </StrictMode>,
)
