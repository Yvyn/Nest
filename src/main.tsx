import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'

// iOS shifts the page up for the keyboard or an app's own scrolling and may leave it there
const unshift = () => window.scrollY && window.scrollTo(0, 0)
window.addEventListener('scroll', unshift)
document.addEventListener('focusout', () => setTimeout(unshift, 50))
document.addEventListener('visibilitychange', unshift)

// Some iPhones end a home-screen app's page above the home indicator already; then the bottom bar
// must not add the indicator's space again (it would sit far too high)
function fitBottom() {
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone
  const portrait = window.innerHeight > window.innerWidth
  const endsAbove = standalone && portrait && screen.height - window.innerHeight > 20
  document.documentElement.style.setProperty('--nest-safe-bottom', endsAbove ? '0px' : 'env(safe-area-inset-bottom)')
}
fitBottom()
window.addEventListener('resize', fitBottom)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
