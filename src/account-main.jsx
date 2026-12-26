import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'normalize.css'
import './index.css'
import AccountPage from './components/AccountPage.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AccountPage />
  </StrictMode>,
)
