import { createElement, useEffect, useRef, useState } from 'react'
import { refreshPending } from '../lib/actions'
import { isDesktopApp, openExternal } from '../lib/platform'
import { getState, openApp, setTabTitle, useLive, useNest } from '../lib/store'
import type { NestApp, Tab } from '../lib/types'
import { Button, Icon } from './ui'

/** Sites known to refuse being shown inside another page. In the browser/PWA they open outside NEST. */
const NO_EMBED = /(^|\.)(google\.[a-z.]+|youtube\.com|github\.com|gitlab\.com|x\.com|twitter\.com|facebook\.com|instagram\.com|linkedin\.com|amazon\.[a-z.]+|chatgpt\.com|openai\.com|claude\.ai|anthropic\.com|notion\.so|slack\.com|discord\.com|figma\.com|apple\.com|icloud\.com|microsoft\.com|live\.com|office\.com|paypal\.com|reddit\.com|stackoverflow\.com|monobank\.ua|privatbank\.ua|wikipedia\.org)$/i

export function blocksEmbedding(app: NestApp) {
  if (app.kind !== 'web' || !app.url || isDesktopApp) return false
  return NO_EMBED.test(new URL(app.url).hostname)
}

/** Open an app: inside NEST, or outside when a web page can't be embedded here. */
export function launch(appId: string) {
  const app = getState().apps[appId]
  if (!app) return
  if (blocksEmbedding(app)) return openExternal(app.url!)
  openApp(appId)
}

// ---------- navigation of the frames ----------
type WebviewEl = HTMLElement & {
  goBack(): void; goForward(): void; reload(): void; canGoBack(): boolean; canGoForward(): boolean; loadURL(u: string): void
}
const frames = new Map<string, HTMLIFrameElement | WebviewEl>()

/** id is the tab's key */
export function navigate(tabKey: string, action: 'back' | 'forward' | 'reload') {
  const el = frames.get(tabKey)
  if (!el) return
  if (el instanceof HTMLIFrameElement) {
    try {
      const w = el.contentWindow!
      if (action === 'back') w.history.back()
      else if (action === 'forward') w.history.forward()
      else w.location.reload()
    } catch {
      // cross-origin page: only reload is possible
      if (action === 'reload') el.src = el.src
    }
  } else {
    if (action === 'back') el.goBack()
    else if (action === 'forward') el.goForward()
    else el.reload()
  }
}

/** Other sites run sandboxed without top navigation, so they can't replace NEST itself (frame-busting, target=_top links). */
const WEB_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation allow-pointer-lock allow-storage-access-by-user-activation'

export const srcFor = (app: NestApp) => (app.kind === 'web' ? app.url! : `${import.meta.env.BASE_URL}run/${app.id}/`)

/** All open app tabs stay mounted (hidden when inactive) so they keep their state. */
export function AppFrames() {
  const s = useNest()
  const appTabs = s.tabs.filter((t): t is Extract<typeof t, { type: 'app' }> => t.type === 'app')
  return (
    <>
      {appTabs.map((t) => {
        const app = s.apps[t.appId]
        if (!app) return null
        return <Frame key={t.key} tabKey={t.key} app={app} visible={s.active === t.key} />
      })}
      {s.tabs.map((t) => t.type === 'web' && <WebTabFrame key={t.key} tab={t} visible={s.active === t.key} />)}
    </>
  )
}

/** A page an app opened in a new tab. Pages of NEST's own apps stay in an iframe so they keep their app's data. */
function WebTabFrame({ tab, visible }: { tab: Extract<Tab, { type: 'web' }>; visible: boolean }) {
  const ref = useRef<HTMLIFrameElement | WebviewEl | null>(null)
  const own = new URL(tab.url, location.href).origin === location.origin
  useEffect(() => {
    const el = ref.current
    if (!el) return
    frames.set(tab.key, el)
    const onTitle = (e: Event) => setTabTitle(tab.key, (e as Event & { title: string }).title)
    if (!own) el.addEventListener('page-title-updated', onTitle)
    return () => {
      frames.delete(tab.key)
      el.removeEventListener('page-title-updated', onTitle)
    }
  }, [tab.key, own])
  const style = { display: visible ? 'flex' : 'none' }
  return (
    <div style={style} className="absolute inset-0 flex-col bg-white">
      {isDesktopApp && !own
        ? createElement('webview', { ref, src: tab.url, partition: 'persist:nest-tabs', allowpopups: 'true', style: { flex: 1, width: '100%', height: '100%' } })
        : (
          <iframe
            ref={ref as React.RefObject<HTMLIFrameElement>}
            title={tab.title ?? tab.url}
            src={tab.url}
            sandbox={own ? undefined : WEB_SANDBOX}
            onLoad={(e) => {
              try {
                const t = e.currentTarget.contentDocument?.title
                if (t) setTabTitle(tab.key, t)
              } catch {
                /* other site */
              }
            }}
            className="flex-1 w-full h-full border-0"
            allow="clipboard-read; clipboard-write; fullscreen; microphone; camera; geolocation; autoplay"
            allowFullScreen
          />
        )}
    </div>
  )
}

/** Desktop: a web app with a local server set in its settings gets that server started before the page loads. */
function useServer(app: NestApp, nonce: number) {
  const need = !!(app.kind === 'web' && app.url && app.server?.dir && app.server.command && window.nestDesktop?.ensureServer)
  const [state, setState] = useState<{ state: 'starting' | 'ok' | 'error'; error?: string }>({ state: need ? 'starting' : 'ok' })
  const [attempt, setAttempt] = useState(0)
  const { url, server } = app
  useEffect(() => {
    if (!need) return setState({ state: 'ok' })
    let live = true
    setState({ state: 'starting' })
    window.nestDesktop!.ensureServer!({ id: app.id, url: url!, dir: server!.dir, command: server!.command })
      .then((r) => live && setState(r.ok ? { state: 'ok' } : { state: 'error', error: r.error }))
      .catch((e) => live && setState({ state: 'error', error: String(e) }))
    return () => {
      live = false
    }
  }, [need, app.id, url, server?.dir, server?.command, nonce, attempt])
  return { ...state, retry: () => setAttempt((n) => n + 1) }
}

function Frame({ app, tabKey, visible }: { app: NestApp; tabKey: string; visible: boolean }) {
  const live = useLive()
  const nonce = live.reload[app.id] ?? 0
  const suspended = live.suspended[app.id]
  const ref = useRef<HTMLIFrameElement | WebviewEl | null>(null)
  const [hint, setHint] = useState(false)
  const server = useServer(app, nonce)

  useEffect(() => {
    if (ref.current) frames.set(tabKey, ref.current)
    return () => {
      frames.delete(tabKey)
    }
  })
  useEffect(() => {
    if (app.kind !== 'web' || isDesktopApp) return
    setHint(false)
    const t = setTimeout(() => setHint(true), 2500)
    return () => clearTimeout(t)
  }, [app.kind, nonce])
  useEffect(() => {
    if (visible) refreshPending(app.id)
  }, [visible, app.id])

  const style = { display: visible ? 'flex' : 'none' }
  if (suspended) {
    return (
      <div style={style} className="absolute inset-0 items-center justify-center bg-surface text-on-surface-variant gap-g-sm">
        <Icon name="sync" className="animate-spin" /> Updating data…
      </div>
    )
  }

  if (server.state !== 'ok') {
    return (
      <div style={style} className="absolute inset-0 flex-col items-center justify-center gap-g-md bg-surface text-on-surface-variant p-g-lg">
        {server.state === 'starting' ? (
          <span className="flex items-center gap-g-sm">
            <Icon name="sync" className="animate-spin" /> Starting server…
          </span>
        ) : (
          <>
            <span className="text-on-surface">Could not start the server</span>
            <pre className="max-w-[720px] w-full whitespace-pre-wrap font-mono text-mono-sm bg-surface-lowest rounded p-g-md">{server.error}</pre>
            <Button size="sm" icon="refresh" onClick={server.retry}>
              Try Again
            </Button>
          </>
        )}
      </div>
    )
  }

  const useWebview = isDesktopApp && app.kind === 'web'
  return (
    <div style={style} className="absolute inset-0 flex-col bg-white">
      {app.kind === 'web' && !isDesktopApp && hint && (
        <div className="flex items-center justify-between gap-g-sm px-g-md py-g-xs bg-surface-low border-b border-outline-variant text-body-sm text-on-surface-variant">
          <span>Page blank? This site doesn’t allow being shown inside other apps.</span>
          <div className="flex gap-g-xs">
            <Button size="sm" variant="ghost" onClick={() => setHint(false)}>
              Hide
            </Button>
            <Button size="sm" icon="open_in_new" onClick={() => openExternal(app.url!)}>
              Open in browser
            </Button>
          </div>
        </div>
      )}
      {useWebview
        ? createElement('webview', {
            key: nonce,
            ref,
            src: app.url,
            partition: `persist:nest-${app.id}`,
            allowpopups: 'true',
            style: { flex: 1, width: '100%', height: '100%' },
          })
        : (
          <iframe
            key={nonce}
            ref={ref as React.RefObject<HTMLIFrameElement>}
            title={app.name}
            src={srcFor(app)}
            sandbox={app.kind === 'web' ? WEB_SANDBOX : undefined}
            className="flex-1 w-full h-full border-0"
            allow="clipboard-read; clipboard-write; fullscreen; microphone; camera; geolocation; autoplay"
            allowFullScreen
          />
        )}
    </div>
  )
}
