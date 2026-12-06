import { useState, type ReactNode } from 'react'
import { pull, pullAll, push, pushAll, syncedApps } from '../lib/actions'
import { activate, closeTab, goHome, openTab, useLive, useNest } from '../lib/store'
import type { Tab } from '../lib/types'
import { AppFrames, navigate } from './AppFrames'
import { TabPage } from './Desktop'
import { Launcher } from './Launcher'
import { Button, Icon, IconButton, Logo, Spinner } from './ui'

const SAFE_TOP = 'pt-[env(safe-area-inset-top)]'

export function Mobile({ query, setQuery }: { query: string; setQuery: (q: string) => void }) {
  const s = useNest()
  const [view, setView] = useState<'main' | 'tabs'>('main')
  const [sheet, setSheet] = useState(false)
  const found = s.tabs.find((t) => t.key === s.active)
  const active = found?.type === 'home' ? undefined : found
  const app = active?.type === 'app' ? s.apps[active.appId] : undefined
  /** an app or a page it opened in a new tab: shown in a frame, with back / forward / reload */
  const frameId = app ? app.id : active?.type === 'web' ? active.key : undefined
  const frameTitle = app ? app.name : active?.type === 'web' ? active.title ?? active.url : undefined
  const showTabs = view === 'tabs'

  const appTabs = s.tabs.filter((t) => t.type === 'app')
  // on iPhone, settings / add pages are screens, not tabs: leaving one closes it
  const go = (fn: () => void) => {
    setView('main')
    setSheet(false)
    if (active && active.type !== 'app') closeTab(active.key)
    fn()
  }

  let header: ReactNode
  if (showTabs) header = <PageHeader title="Open Apps" right={<span className="px-g-md py-g-xs rounded border border-outline-variant font-mono text-mono-sm text-on-surface-variant">{appTabs.length} active</span>} />
  else if (frameId)
    header = (
      <PageHeader
        title={frameTitle!}
        small
        right={
          <div className="flex items-center gap-g-xs shrink-0">
            <IconButton icon="arrow_back" label="Back" onClick={() => navigate(frameId, 'back')} />
            <IconButton icon="arrow_forward" label="Forward" onClick={() => navigate(frameId, 'forward')} />
            <IconButton icon="refresh" label="Reload" onClick={() => navigate(frameId, 'reload')} />
          </div>
        }
      />
    )
  else if (active?.type === 'add') header = <PageHeader title="Add App" right="Import" />
  else if (active?.type === 'global') header = <PageHeader title="Global Settings" right="Hub & Sync" />
  else if (active?.type === 'appSettings') header = <PageHeader title="App Settings" right={s.apps[active.appId]?.name} />
  else
    header = (
      <header className={`shrink-0 ${SAFE_TOP} bg-surface border-b border-outline-variant`}>
        <div className="flex items-center justify-between px-g-lg pt-g-md pb-g-sm">
          <div className="flex items-center gap-g-md">
            <Logo className="w-8 h-8" />
            <span className="font-headline text-headline-md text-on-surface">NEST</span>
          </div>
          <Button size="lg" variant="primary" icon="add" onClick={() => openTab({ type: 'add' })}>
            Add
          </Button>
        </div>
        <div className="px-g-lg pb-g-md pt-g-xs">
          <div className="flex items-center rounded border border-outline-variant bg-surface-low focus-within:border-primary">
            <Icon name="search" size={20} className="text-on-surface-variant pl-g-md box-content" />
            <input
              type="search"
              aria-label="Search apps"
              placeholder="Search apps..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full bg-transparent py-g-md px-g-sm text-[16px] text-on-surface placeholder:text-on-surface-variant outline-none"
            />
          </div>
        </div>
      </header>
    )

  return (
    <div className="h-full flex flex-col">
      {header}

      <main className="relative flex-1 min-h-0">
        <AppFrames />
        {showTabs ? (
          <div className="absolute inset-0 overflow-y-auto bg-surface">
            <TabsOverview onPick={(k) => go(() => activate(k))} onHome={() => go(goHome)} />
          </div>
        ) : (
          !frameId && (
            <div className="absolute inset-0 overflow-y-auto bg-surface">
              <div className="px-g-lg py-g-lg">{active ? <TabPage tab={active} mobile /> : <Launcher mobile query={query} />}</div>
            </div>
          )
        )}
        {sheet && <SyncSheet appId={showTabs ? undefined : app?.id} onClose={() => setSheet(false)} />}
      </main>

      <nav aria-label="Primary navigation" className="shrink-0 border-t border-outline-variant bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-4">
          <NavButton icon="home" label="Home" active={!active && !showTabs && !sheet} onClick={() => go(goHome)} />
          <NavButton label="Tabs" active={showTabs && !sheet} onClick={() => (setSheet(false), setView(showTabs ? 'main' : 'tabs'))} badge={appTabs.length} />
          <NavButton
            icon="tune"
            label="Settings"
            active={!showTabs && !sheet && (active?.type === 'global' || active?.type === 'appSettings')}
            onClick={() => go(() => (app ? openTab({ type: 'appSettings', appId: app.id }) : openTab({ type: 'global' })))}
          />
          <NavButton icon="cloud_sync" label="Sync" active={sheet} onClick={() => setSheet(!sheet)} />
        </div>
      </nav>
    </div>
  )
}

function PageHeader({ title, right, small }: { title: string; right?: ReactNode; small?: boolean }) {
  return (
    <header className={`shrink-0 ${SAFE_TOP} bg-surface border-b border-outline-variant`}>
      <div className={`flex items-center justify-between gap-g-md ${small ? 'px-g-md py-g-md' : 'px-g-lg py-g-lg'}`}>
        <h1 className={`font-headline text-on-surface truncate ${small ? 'text-[20px] leading-[26px] font-semibold' : 'text-headline-lg'}`}>{title}</h1>
        {typeof right === 'string' ? <span className="font-mono text-mono-sm text-on-surface-variant truncate shrink-0 max-w-[50%]">{right}</span> : right}
      </div>
    </header>
  )
}

function NavButton({ icon, label, active, onClick, badge }: { icon?: string; label: string; active?: boolean; onClick: () => void; badge?: number }) {
  return (
    <button type="button" onClick={onClick} className={`flex flex-col items-center gap-[2px] pt-g-sm pb-g-xs ${active ? 'text-primary' : 'text-on-surface-variant'}`}>
      {badge !== undefined ? (
        <span className="inline-flex items-center justify-center w-[22px] h-[22px] my-[1px] rounded-[5px] border-[1.5px] border-current font-mono text-mono-xs">{badge}</span>
      ) : (
        <Icon name={icon!} size={24} />
      )}
      <span className="text-[14px] leading-[18px]">{label}</span>
    </button>
  )
}

function SyncSheet({ appId, onClose }: { appId?: string; onClose: () => void }) {
  const s = useNest()
  const live = useLive()
  const app = appId ? s.apps[appId] : undefined
  const appSynced = !!(app && app.kind !== 'web' && app.sync.enabled && app.sync.repo)
  const synced = syncedApps()
  const pending = appSynced ? live.pending[app!.id] ?? 0 : synced.reduce((n, a) => n + (live.pending[a.id] ?? 0), 0)
  const busy = appSynced ? live.busy[app!.id] : synced.find((a) => live.busy[a.id]) && 'Syncing…'
  const none = !appSynced && synced.length === 0

  const act = (fn: () => unknown) => {
    onClose()
    fn()
  }
  return (
    <>
      <div className="absolute inset-0 z-30" onClick={onClose} />
      <div className="absolute left-0 right-0 bottom-0 z-40 px-g-lg pb-g-lg">
        <div className="rounded-lg border border-outline-variant bg-surface-low p-g-lg flex flex-col gap-g-md shadow-2xl">
          <div className="flex items-center justify-between">
            <span className="font-headline text-[20px] leading-[26px] font-semibold text-on-surface">Data Cloud Sync</span>
            <button type="button" aria-label="Close sync menu" onClick={onClose} className="text-on-surface-variant">
              <Icon name="close" size={22} />
            </button>
          </div>
          {none ? (
            <p className="text-body-md text-on-surface-variant">
              {app ? `${app.name} keeps its data on this device. Turn on Data Sync in its settings.` : 'No apps sync their data yet. Turn it on in an app’s settings.'}
            </p>
          ) : (
            <>
              <SheetRow icon="cloud_download" label="Pull Data" note="From repo" disabled={!!busy} onClick={() => act(() => (appSynced ? pull(app!.id) : pullAll()))} />
              <SheetRow
                icon="cloud_upload"
                label={`Push Changes${pending ? ` (${pending})` : ''}`}
                note="Confirm"
                warn={pending > 0}
                disabled={!!busy}
                onClick={() => act(() => (appSynced ? push(app!.id) : pushAll()))}
              />
              {busy && (
                <div className="flex items-center gap-g-sm text-body-sm text-on-surface-variant">
                  <Spinner size={14} /> {busy}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}

function SheetRow({ icon, label, note, onClick, warn, disabled }: { icon: string; label: string; note: string; onClick: () => void; warn?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center justify-between px-g-lg min-h-[48px] rounded-md disabled:opacity-40 ${
        warn ? 'bg-warning-container text-warning' : 'border border-outline-variant bg-surface-lowest text-on-surface'
      }`}
    >
      <span className="flex items-center gap-g-md text-[17px]">
        <Icon name={icon} size={22} /> {label}
      </span>
      <span className={`font-mono text-mono-sm ${warn ? 'text-warning' : 'text-on-surface-variant'}`}>{note}</span>
    </button>
  )
}

function TabsOverview({ onPick, onHome }: { onPick: (key: string) => void; onHome: () => void }) {
  const s = useNest()
  const live = useLive()
  return (
    <div className="px-g-lg py-g-lg grid grid-cols-2 gap-g-md">
      {s.tabs.filter((t) => t.type === 'app').map((t: Tab) => {
        const app = 'appId' in t ? s.apps[t.appId] : undefined
        const pending = app && t.type === 'app' ? live.pending[app.id] ?? 0 : 0
        const title = t.type === 'app' ? app?.name : t.type === 'appSettings' ? 'App Settings' : t.type === 'add' ? 'Add App' : 'Settings'
        const icon = t.type === 'app' ? app?.symbol ?? 'apps' : 'tune'
        const synced = app && app.kind !== 'web' && app.sync.enabled && app.sync.repo
        const status = pending ? (
          <span className="text-warning">{pending} pending</span>
        ) : synced ? (
          <span className="text-success">Synced</span>
        ) : app ? (
          <span className="text-on-surface-variant">{app.kind === 'web' ? 'Web Page' : 'Local data'}</span>
        ) : null
        return (
          <div
            key={t.key}
            className={`rounded-lg border-2 overflow-hidden bg-surface-lowest flex flex-col aspect-[19/20] ${s.active === t.key ? 'border-primary' : 'border-outline-variant/70'}`}
          >
            <div className="flex items-center gap-g-sm pl-g-md pr-g-xs h-11 bg-surface-low border-b border-outline-variant">
              <Icon name={icon} size={18} className="text-on-surface-variant" />
              <span className="flex-1 min-w-0 truncate text-[15px] text-on-surface">{title}</span>
              <button type="button" aria-label={`Close ${title}`} onClick={() => closeTab(t.key)} className="w-9 h-9 flex items-center justify-center text-on-surface-variant">
                <Icon name="close" size={20} />
              </button>
            </div>
            <button type="button" onClick={() => onPick(t.key)} className="flex-1 flex flex-col justify-between p-g-md text-left">
              <div className="flex items-center justify-between font-mono text-mono-sm text-on-surface-variant">
                <span className="truncate">{app?.version?.split('@')[0] ?? ''}</span>
                {pending > 0 && <span className="w-2.5 h-2.5 rounded-full bg-warning" />}
              </div>
              <div className="self-center text-on-surface-variant">
                {app?.iconData ? <img src={app.iconData} alt="" className="w-10 h-10 object-contain" /> : <Icon name={icon} size={40} />}
              </div>
              <div className="font-mono text-mono-sm">{status}</div>
            </button>
          </div>
        )
      })}
      <button
        type="button"
        onClick={onHome}
        className="rounded-lg border-2 border-dashed border-outline-variant aspect-[19/20] flex flex-col items-center justify-center gap-g-sm text-on-surface-variant"
      >
        <Icon name="add" size={30} />
        <span className="text-[16px]">Open App</span>
      </button>
    </div>
  )
}
