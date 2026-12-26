import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'normalize.css'
import './index.css'
import BlogEditor from './components/BlogEditor.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BlogEditor />
  </StrictMode>,
)
