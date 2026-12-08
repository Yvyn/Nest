import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'

// iOS shifts the page up for the keyboard or an app's own scrolling and may leave it there
const unshift = () => window.scrollY && window.scrollTo(0, 0)
window.addEventListener('scroll', unshift)
document.addEventListener('focusout', () => setTimeout(unshift, 50))
document.addEventListener('visibilitychange', unshift)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
