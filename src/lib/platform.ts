declare global {
  interface Window {
    nestDesktop?: {
      isDesktop: true
      platform: string
      openExternal: (url: string) => void
      onFullscreen: (cb: (on: boolean) => void) => void
      pickFolder?: () => Promise<string | null>
      /** folder a local app is updated from */
      pickBuild?: () => Promise<string | null>
      buildStamp?: (dir: string) => Promise<string | null>
      readBuild?: (dir: string) => Promise<{ stamp: string; files: { path: string; bytes: Uint8Array<ArrayBuffer> }[] }>
      ensureServer?: (s: { id: string; url: string; dir: string; command: string }) => Promise<{ ok: boolean; error?: string }>
      onCloseTab?: (cb: () => void) => void
      onOpenTab?: (cb: (url: string, background?: boolean, openerId?: number) => void) => void
      onCommand?: (cb: (cmd: string) => void) => void
      /** the best of a page's icons as a data: URL */
      fetchIcon?: (webContentsId: number, urls: string[]) => Promise<string | null>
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

/** What was typed, as a web address, or null when it is not one ("example.com/page", "localhost:5173", "https://…"). */
export function asUrl(text: string): string | null {
  const t = text.trim()
  if (!t || /\s/.test(t)) return null
  const local = /^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?([/?#]|$)/i.test(t)
  const full = /^https?:\/\//i.test(t) ? t : local ? `http://${t}` : /^([\w-]+\.)+[a-z]{2,}(:\d+)?([/?#]|$)/i.test(t) ? `https://${t}` : ''
  try {
    return full ? new URL(full).href : null
  } catch {
    return null
  }
}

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
