import { useEffect, useRef, useState } from 'react'
import { pull, pullAll, push, pushAll, syncedApps } from '../lib/actions'
import { isMac } from '../lib/platform'
import { activate, closeTab, goHome, newTab, openTab, useLive, useNest } from '../lib/store'
import type { Tab } from '../lib/types'
import { AddApp } from './AddApp'
import { AppFrames, launch, navigate } from './AppFrames'
import { AppSettings } from './AppSettings'
import { GlobalSettings } from './GlobalSettings'
import { Launcher } from './Launcher'
import { Button, Dot, Icon, IconButton, Logo, Spinner } from './ui'

const noDrag = '[-webkit-app-region:no-drag]'
const macDesktop = isMac && typeof window !== 'undefined' && !!window.nestDesktop

/** Header rows follow the design's 1280px column; on the Mac app they also stay clear of the window buttons (not in full screen). */
function useInsets() {
  // like Safari/Chrome: macOS hides the window buttons in full screen, so the header moves left into their space
  const [fullscreen, setFullscreen] = useState(false)
  // block body: onFullscreen returns an object, and React would call it as a cleanup on unmount
  useEffect(() => {
    window.nestDesktop?.onFullscreen(setFullscreen)
  }, [])
  const buttons = macDesktop && !fullscreen
  return {
    /** tab row: pinned to the window edges, after the macOS window buttons when shown */
    edgeLeft: `${buttons ? 84 : 16}px`,
    /** second row sits below the window buttons, so it never needs room for them */
    paddingLeft: 'max(24px, calc((100vw - 1280px) / 2 + 24px))',
    paddingRight: 'max(24px, calc((100vw - 1280px) / 2 + 24px))',
  }
}

export function Desktop({ query, setQuery }: { query: string; setQuery: (q: string) => void }) {
  const s = useNest()
  const active = s.tabs.find((t) => t.key === s.active)
  const home = !active || active.type === 'home'
  const framed = active?.type === 'app' || active?.type === 'web'
  const search = useRef<HTMLInputElement>(null)
  const insets = useInsets()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!home) goHome()
        setTimeout(() => search.current?.focus())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="h-full flex flex-col">
      <header className="shrink-0 bg-surface [-webkit-app-region:drag]">
        <div className="border-b border-outline-variant">
          <TabStrip active={active} insets={insets} />
        </div>
        {home && (
          <div className="border-b border-outline-variant">
            <CommandBar query={query} setQuery={setQuery} inputRef={search} insets={insets} />
          </div>
        )}
      </header>
      <main className="relative flex-1 min-h-0">
        <div className={`absolute inset-0 ${framed ? '' : 'invisible'}`}>
          <div className="relative w-full h-full overflow-hidden bg-surface-lowest">
            <AppFrames />
          </div>
        </div>
        {home && (
          <div className="absolute inset-0 overflow-y-auto bg-surface">
            <div className="max-w-[1120px] mx-auto px-g-xl py-g-xl">
              <Launcher mobile={false} query={query} />
            </div>
          </div>
        )}
        {active && !home && !framed && (
          <div className="absolute inset-0 overflow-y-auto bg-surface">
            <div className="px-g-xl py-g-xl">
              <TabPage tab={active} mobile={false} />
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

export function TabPage({ tab, mobile }: { tab: Tab; mobile: boolean }) {
  if (tab.type === 'add') return <AddApp tabKey={tab.key} mobile={mobile} />
  if (tab.type === 'appSettings') return <AppSettings tabKey={tab.key} appId={tab.appId} mobile={mobile} />
  if (tab.type === 'global') return <GlobalSettings mobile={mobile} />
  return null
}

/** Row 1: navigation · open tabs · contextual sync actions · settings. */
type Insets = { edgeLeft: string; paddingLeft: string; paddingRight: string }

function TabStrip({ active, insets }: { active?: Tab; insets: Insets }) {
  const s = useNest()
  const live = useLive()
  const appId = active && 'appId' in active ? active.appId : undefined
  const app = appId ? s.apps[appId] : undefined
  const appSynced = app && app.kind !== 'web' && app.sync.enabled && app.sync.repo
  const pending = appId ? live.pending[appId] ?? 0 : 0
  const synced = syncedApps()
  const allPending = synced.reduce((n, a) => n + (live.pending[a.id] ?? 0), 0)
  const isAppView = active?.type === 'app' || active?.type === 'web'
  const frameId = appId ?? (active?.type === 'web' ? active.key : undefined)
  const onSettingsPage = active?.type === 'global' || active?.type === 'add'

  return (
    <div
      className="flex items-center justify-between gap-g-md py-g-sm pr-g-lg transition-[padding] duration-300 ease-[cubic-bezier(0.2,0,0,1)]"
      style={{ paddingLeft: insets.edgeLeft }}
    >
      {/* navigation at the window's left edge, settings at its right edge */}
      <div className={`flex items-center gap-g-sm min-w-0 ${noDrag}`}>
        <div className="flex items-center gap-g-xs shrink-0">
          <IconButton icon="arrow_back" label="Back" disabled={!isAppView} onClick={() => frameId && navigate(frameId, 'back')} />
          <IconButton icon="arrow_forward" label="Forward" disabled={!isAppView} onClick={() => frameId && navigate(frameId, 'forward')} />
          <IconButton icon="refresh" label="Reload" disabled={!isAppView} onClick={() => frameId && navigate(frameId, 'reload')} />
          <IconButton icon="home" label="Home" active={!active} onClick={goHome} />
        </div>
        {s.tabs.length > 0 && <div className="h-5 border-r border-outline-variant shrink-0 mx-g-xs" />}
        <div className="flex items-center gap-g-sm overflow-x-auto min-w-0 [scrollbar-width:none]">
          {s.tabs.map((t) => (
            <TabChip key={t.key} tab={t} active={t.key === active?.key} />
          ))}
        </div>
        <IconButton icon="add" label="New Tab" onClick={newTab} />
      </div>

      <div className={`flex items-center gap-g-sm shrink-0 ${noDrag}`}>
        {appSynced && (
          <>
            <Button size="sm" icon="cloud_download" onClick={() => pull(app.id)} disabled={!!live.busy[app.id]}>
              Pull
            </Button>
            <Button size="sm" icon="cloud_upload" variant={pending ? 'warn' : 'secondary'} onClick={() => push(app.id)} disabled={!!live.busy[app.id]}>
              Push{pending ? ` (${pending})` : ''}
            </Button>
          </>
        )}
        {onSettingsPage && synced.length > 0 && (
          <>
            <Button size="sm" icon="cloud_download" onClick={() => pullAll()}>
              Pull All
            </Button>
            <Button size="sm" icon="cloud_upload" variant={allPending ? 'warn' : 'secondary'} onClick={() => pushAll()}>
              Push All{allPending ? ` (${allPending})` : ''}
            </Button>
          </>
        )}
        {app ? (
          <IconButton icon="tune" label="App Settings" active={active?.type === 'appSettings'} onClick={() => openTab({ type: 'appSettings', appId: app.id })} />
        ) : (
          <IconButton icon="tune" label="Global Settings" active={active?.type === 'global'} onClick={() => openTab({ type: 'global' })} />
        )}
      </div>
    </div>
  )
}

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '')
  } catch {
    return u
  }
}

function TabChip({ tab, active }: { tab: Tab; active: boolean }) {
  const s = useNest()
  const live = useLive()
  const app = 'appId' in tab ? s.apps[tab.appId] : undefined
  const pending = app && tab.type === 'app' ? live.pending[app.id] ?? 0 : 0
  const busy = app && live.busy[app.id]
  const label =
    tab.type === 'app' ? app?.name :
    tab.type === 'appSettings' ? 'App Settings' :
    tab.type === 'add' ? 'Add App' :
    tab.type === 'home' ? 'New Tab' :
    tab.type === 'web' ? tab.title || hostOf(tab.url) :
    'Global Settings'
  const icon = tab.type === 'app' ? app?.symbol : tab.type === 'add' ? 'add_box' : tab.type === 'home' ? 'home' : tab.type === 'web' ? 'public' : 'tune'
  return (
    <div
      role="button"
      tabIndex={0}
      title={tab.type === 'appSettings' ? `${app?.name} settings` : label}
      onClick={() => activate(tab.key)}
      onKeyDown={(e) => e.key === 'Enter' && activate(tab.key)}
      onAuxClick={(e) => e.button === 1 && closeTab(tab.key)}
      className={`inline-flex items-center gap-g-sm pl-g-md pr-g-xs h-9 max-w-[240px] rounded border shrink-0 cursor-pointer transition-colors ${
        active ? 'border-primary bg-surface-mid text-on-surface' : 'border-outline-variant bg-surface-low text-on-surface-variant hover:text-on-surface'
      }`}
    >
      {busy ? (
        <Spinner size={16} />
      ) : tab.type === 'app' && app?.kind === 'web' && app.version ? (
        <Dot tone="ok" />
      ) : tab.type === 'app' && app?.iconData ? (
        <img src={app.iconData} alt="" className="w-4 h-4 object-contain" />
      ) : (
        <Icon name={icon ?? 'apps'} size={16} />
      )}
      <span className="text-label-md truncate">{label}</span>
      {pending > 0 && <Dot tone="warn" />}
      {tab.type === 'app' && app?.kind === 'web' && app.version && <span className="font-mono text-mono-xs">{app.version}</span>}
      <button
        type="button"
        aria-label={`Close ${label}`}
        onClick={(e) => {
          e.stopPropagation()
          closeTab(tab.key)
        }}
        className="inline-flex items-center justify-center w-6 h-6 rounded-sm hover:bg-surface-highest hover:text-on-surface"
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  )
}

/** Row 2 (home only): brand · search · data status · Add App. */
function CommandBar({
  query, setQuery, inputRef, insets,
}: { query: string; setQuery: (q: string) => void; inputRef: React.RefObject<HTMLInputElement | null>; insets: Insets }) {
  const s = useNest()
  const live = useLive()
  const synced = syncedApps()
  const pending = synced.reduce((n, a) => n + (live.pending[a.id] ?? 0), 0)

  return (
    <div
      className="py-g-md flex items-center justify-between gap-g-lg"
      style={{ paddingLeft: insets.paddingLeft, paddingRight: insets.paddingRight }}
    >
      <div className="flex items-center gap-g-md shrink-0">
        <Logo className="w-8 h-8" />
        <div className="flex items-baseline gap-g-sm">
          <span className="font-headline text-headline-md text-on-surface">NEST</span>
          <span className="font-mono text-mono-xs text-on-surface-variant">Folder View</span>
        </div>
      </div>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          const q = query.trim().toLowerCase()
          const a = q && Object.values(s.apps).find((x) => x.name.toLowerCase().includes(q))
          if (a) {
            launch(a.id)
            setQuery('')
          }
        }}
        className={`relative flex items-center flex-1 max-w-md rounded border border-outline-variant bg-surface-low focus-within:border-primary transition-colors ${noDrag}`}
      >
        <Icon name="search" className="text-on-surface-variant pl-g-md box-content" />
        <input
          ref={inputRef}
          type="search"
          aria-label="Search apps"
          placeholder="Search apps..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          className="w-full bg-transparent border-0 py-g-sm px-g-sm text-body-md text-on-surface placeholder:text-on-surface-variant outline-none"
        />
        <kbd className="inline-flex items-center px-g-xs py-[2px] mr-g-sm rounded-sm border border-outline-variant bg-surface-mid font-mono text-mono-xs text-on-surface-variant">
          {isMac ? '⌘K' : 'Ctrl K'}
        </kbd>
      </form>
      <div className={`flex items-center gap-g-sm shrink-0 ${noDrag}`}>
        {synced.length > 0 && (
          <div className="hidden lg:flex items-center gap-g-xs px-g-md h-9 rounded border border-outline-variant bg-surface-low">
            <Dot tone={pending ? 'warn' : 'ok'} />
            <span className="text-label-md text-on-surface-variant">Data Cloud:</span>
            <span className="font-mono text-mono-xs text-on-surface tabular-nums">{pending ? `${pending} pending` : 'synced'}</span>
          </div>
        )}
        <Button variant="primary" icon="add" onClick={() => openTab({ type: 'add' })}>
          Add App
        </Button>
      </div>
    </div>
  )
}
