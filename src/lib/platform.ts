declare global {
  interface Window {
    nestDesktop?: {
      isDesktop: true
      platform: string
      openExternal: (url: string) => void
      onFullscreen: (cb: (on: boolean) => void) => void
      pickFolder?: () => Promise<string | null>
      ensureServer?: (s: { id: string; url: string; dir: string; command: string }) => Promise<{ ok: boolean; error?: string }>
      onCloseTab?: (cb: () => void) => void
      onOpenTab?: (cb: (url: string) => void) => void
      checkUpdate?: () => Promise<{ current?: NestVersion | null; latest?: NestVersion; available: boolean }>
      installUpdate?: () => Promise<void>
    }
  }
}

export interface NestVersion {
  version: string
  built: string
}

export const isDesktopApp = typeof window !== 'undefined' && !!window.nestDesktop
export const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const isStandalone =
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
export const isMac = /Mac/.test(navigator.platform)

export function openExternal(url: string) {
  if (window.nestDesktop) window.nestDesktop.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

/** Resolves once the service worker controls this page, so /run/<app>/ URLs work. */
export async function registerServiceWorker(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false
  try {
    const base = import.meta.env.BASE_URL
    await navigator.serviceWorker.register(`${base}sw.js`, { scope: base })
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true })
        setTimeout(resolve, 3000)
      })
    }
    return true
  } catch (e) {
    // offline: the browser cannot re-check sw.js, but the installed one still runs this page
    if (navigator.serviceWorker.controller) return true
    console.error('Service worker failed', e)
    return false
  }
}
