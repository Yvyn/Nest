import { getLive, setLive, toast } from './store'

/** Desktop app only: look for a newer NEST on GitHub. Never installs by itself. */
export async function checkSelfUpdate(manual = false) {
  const d = window.nestDesktop
  if (!d?.checkUpdate) return
  setLive((l) => ({ ...l, self: { available: false, ...l.self, checking: true } }))
  try {
    const r = await d.checkUpdate()
    setLive((l) => ({ ...l, self: { ...r, checking: false } }))
    if (manual) toast(r.available ? 'A new version of NEST is available' : 'NEST is up to date', r.available ? 'info' : 'ok')
  } catch (e) {
    setLive((l) => ({ ...l, self: { available: false, ...l.self, checking: false } }))
    if (manual) toast(e instanceof Error ? e.message : String(e), 'error')
  }
}

/** Download the new NEST and reload the window. Apps and their data stay. */
export async function installSelfUpdate() {
  const d = window.nestDesktop
  if (!d?.installUpdate || getLive().self?.installing) return
  setLive((l) => ({ ...l, self: { available: true, ...l.self, installing: true } }))
  try {
    await d.installUpdate() // the window reloads when done
  } catch (e) {
    setLive((l) => ({ ...l, self: { available: true, ...l.self, installing: false } }))
    toast(e instanceof Error ? e.message : String(e), 'error')
  }
}

export const versionLabel = (v?: { version: string; built: string } | null) =>
  v ? `${v.version} · ${new Date(v.built).toLocaleDateString()}` : 'unknown'

const DISMISSED = 'nest:updateDismissed'
/** The update dialog shows once per new version; after Close, updating stays available in Global Settings. */
export const updateDismissed = (v?: { built: string }) => !!v && localStorage.getItem(DISMISSED) === v.built
export function dismissUpdate(v?: { built: string }) {
  if (v) localStorage.setItem(DISMISSED, v.built)
}

/**
 * Web NEST (phone, browser): a newer NEST is published → reload into it, but only when no app is open,
 * so nothing in use is interrupted. Checked whenever NEST comes back to the front.
 */
export function watchWebUpdates(hasOpenApps: () => boolean) {
  if (window.nestDesktop || import.meta.env.DEV || __NEST_VERSION__ === 'dev') return
  let waiting = false
  const check = async () => {
    if (document.visibilityState !== 'visible') return
    try {
      if (!waiting) {
        const res = await fetch(import.meta.env.BASE_URL + 'version.json', { cache: 'no-store' })
        if (!res.ok) return
        waiting = ((await res.json()) as { version?: string }).version !== __NEST_VERSION__
      }
      if (waiting && !hasOpenApps()) location.reload()
    } catch {
      /* offline */
    }
  }
  document.addEventListener('visibilitychange', check)
  setInterval(check, 30 * 60_000)
  check()
}
