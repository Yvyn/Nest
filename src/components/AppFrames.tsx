import { createElement, useEffect, useRef, useState } from 'react'
import { refreshPending } from '../lib/actions'
import { asUrl, isDesktopApp, openExternal } from '../lib/platform'
import { getState, openApp, openWebTab, setLive, setTabTitle, updateApp, useLive, useNest } from '../lib/store'
import type { NestApp, Tab } from '../lib/types'
import { Button, Icon, IconButton } from './ui'

/** Sites known to refuse being shown inside another page. In the browser/PWA they open outside NEST. */
const NO_EMBED = /(^|\.)(google\.[a-z.]+|youtube\.com|github\.com|gitlab\.com|x\.com|twitter\.com|facebook\.com|instagram\.com|linkedin\.com|amazon\.[a-z.]+|chatgpt\.com|openai\.com|claude\.ai|anthropic\.com|notion\.so|slack\.com|discord\.com|figma\.com|apple\.com|icloud\.com|microsoft\.com|live\.com|office\.com|paypal\.com|reddit\.com|stackoverflow\.com|monobank\.ua|privatbank\.ua|wikipedia\.org)$/i

export function blocksEmbedding(app: NestApp) {
  if (app.kind !== 'web' || !app.url || isDesktopApp) return false
  return NO_EMBED.test(new URL(app.url).hostname)
}

/** Open the best match for what was typed: a link in a new tab, or an app by name. False: nothing found. */
export function openTyped(text: string): boolean {
  const q = text.trim().toLowerCase()
  if (!q) return false
  const url = asUrl(text)
  const app = Object.values(getState().apps).find((a) => a.name.toLowerCase().includes(q))
  if (app) launch(app.id)
  // in a browser / on the phone most sites refuse to be shown inside NEST
  else if (url) isDesktopApp ? openWebTab(url, false, partitionFor(url)) : openExternal(url)
  else return false
  return true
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
  goBack(): void; goForward(): void; reload(): void; reloadIgnoringCache(): void; canGoBack(): boolean; canGoForward(): boolean; loadURL(u: string): void
  findInPage(text: string, o?: { forward?: boolean; findNext?: boolean }): number; stopFindInPage(action: 'keepSelection' | 'clearSelection'): void
  getURL(): string; getWebContentsId(): number
}
const frames = new Map<string, HTMLIFrameElement | WebviewEl>()

/** Web storage of the page (webview) with this id: a page it opens in a new tab gets the same one. */
export function partitionOf(webContentsId?: number): string | undefined {
  if (webContentsId === undefined) return
  for (const el of frames.values()) {
    if (el instanceof HTMLIFrameElement) continue
    try {
      if (el.getWebContentsId() === webContentsId) return el.getAttribute('partition') ?? undefined
    } catch {
      /* not attached yet */
    }
  }
}

/** A typed link to the site of a web app opens with that app's storage (its sign-in and data). */
export function partitionFor(url: string): string | undefined {
  const origin = new URL(url).origin
  const app = Object.values(getState().apps).find((a) => a.kind === 'web' && a.url && new URL(a.url).origin === origin)
  return app && `persist:nest-${app.id}`
}

/** id is the tab's key */
export function navigate(tabKey: string, action: 'back' | 'forward' | 'reload' | 'hard-reload') {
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
      if (action === 'reload' || action === 'hard-reload') el.src = el.src
    }
  } else {
    if (action === 'back') el.goBack()
    else if (action === 'forward') el.goForward()
    else if (action === 'hard-reload') el.reloadIgnoringCache()
    else el.reload()
  }
}

/** Give the keyboard to the page of a tab. */
export const focusFrame = (tabKey: string) => frames.get(tabKey)?.focus()

type FindWindow = Window & { find(text: string, matchCase: boolean, backwards: boolean, wrap: boolean): boolean }
/** first: a new text, searched from the top of the page */
function findIn(tabKey: string, text: string, { first = false, back = false } = {}) {
  const el = frames.get(tabKey)
  if (!el) return
  if (el instanceof HTMLIFrameElement) {
    const w = el.contentWindow as FindWindow
    if (first) w.getSelection()?.removeAllRanges()
    if (text) w.find(text, false, back, true)
  } else if (text) el.findInPage(text, { forward: !back, findNext: first })
  else el.stopFindInPage('clearSelection')
}

/** Desktop: Cmd+F. Enter: next match, Shift+Enter: previous, Esc: close. */
function FindBar({ tabKey, asked }: { tabKey: string; asked: number }) {
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [asked])
  // closed with Esc or by switching to another tab
  useEffect(
    () => () => {
      const el = frames.get(tabKey)
      if (el && !(el instanceof HTMLIFrameElement)) el.stopFindInPage('keepSelection')
    },
    [tabKey],
  )
  const close = () => {
    setLive((l) => ({ ...l, find: undefined }))
    focusFrame(tabKey)
  }
  return (
    <div className="absolute top-g-sm right-g-lg z-10 flex items-center gap-g-xs p-g-xs rounded border border-outline-variant bg-surface-low shadow-2xl">
      <input
        ref={input}
        aria-label="Find in page"
        placeholder="Find in page"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          findIn(tabKey, e.target.value, { first: true })
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') findIn(tabKey, text, { back: e.shiftKey })
          if (e.key === 'Escape') close()
        }}
        className="w-56 bg-transparent px-g-sm text-body-md text-on-surface placeholder:text-on-surface-variant outline-none"
      />
      <IconButton icon="keyboard_arrow_up" label="Previous match" onClick={() => findIn(tabKey, text, { back: true })} />
      <IconButton icon="keyboard_arrow_down" label="Next match" onClick={() => findIn(tabKey, text)} />
      <IconButton icon="close" label="Close" onClick={close} />
    </div>
  )
}

/** Other sites run sandboxed without top navigation, so they can't replace NEST itself (frame-busting, target=_top links). */
const WEB_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation allow-pointer-lock allow-storage-access-by-user-activation'

export const srcFor = (app: NestApp) => (app.kind === 'web' ? app.url! : `${import.meta.env.BASE_URL}run/${app.id}/`)

/** All open app tabs stay mounted (hidden when inactive) so they keep their state. */
export function AppFrames() {
  const s = useNest()
  const { find } = useLive()
  // the find bar belongs to the tab it was opened in
  useEffect(() => setLive((l) => (l.find ? { ...l, find: undefined } : l)), [s.active])
  const appTabs = s.tabs.filter((t): t is Extract<typeof t, { type: 'app' }> => t.type === 'app')
  return (
    <>
      {appTabs.map((t) => {
        const app = s.apps[t.appId]
        if (!app) return null
        return <Frame key={t.key} tabKey={t.key} app={app} visible={s.active === t.key} />
      })}
      {s.tabs.map((t) => t.type === 'web' && <WebTabFrame key={t.key} tab={t} visible={s.active === t.key} />)}
      {find && s.active && <FindBar key={s.active} tabKey={s.active} asked={find} />}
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
        ? createElement('webview', { ref, src: tab.url, partition: tab.partition ?? 'persist:nest-tabs', allowpopups: 'true', style: { flex: 1, width: '100%', height: '100%' } })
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
  // desktop: a web app without an icon takes the one its page has (not that of a sign-in page on another site)
  useEffect(() => {
    const el = ref.current
    if (!el || el instanceof HTMLIFrameElement || app.iconData || !window.nestDesktop?.fetchIcon) return
    const host = (u: string) => new URL(u).host.replace(/^www\./, '')
    const onIcon = async (e: Event) => {
      if (host(el.getURL()) !== host(app.url!)) return
      const icon = await window.nestDesktop!.fetchIcon!(el.getWebContentsId(), (e as Event & { favicons: string[] }).favicons)
      const now = getState().apps[app.id]
      if (icon && now && !now.iconData && now.url === app.url) updateApp(app.id, { iconData: icon })
    }
    el.addEventListener('page-favicon-updated', onIcon)
    return () => el.removeEventListener('page-favicon-updated', onIcon)
  }, [app.id, app.url, app.iconData, server.state, suspended, nonce])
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
