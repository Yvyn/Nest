import { useEffect, useRef, useState } from 'react'
import { pullAll, pushAll, syncedApps } from '../lib/actions'
import { isDesktopApp, isIOS, isStandalone } from '../lib/platform'
import { dropOn, folderOf, getState, moveApp, openTab, renameFolder, toast, useLive, useNest } from '../lib/store'
import type { Folder, NestApp } from '../lib/types'
import { launch } from './AppFrames'
import { AppGlyph, Button, Icon, Spinner } from './ui'

export function Launcher({ mobile, query }: { mobile: boolean; query: string }) {
  const s = useNest()
  const [openFolder, setOpenFolder] = useState<string | null>(null)
  const folder = openFolder ? s.folders[openFolder] : undefined
  useEffect(() => {
    if (openFolder && !s.folders[openFolder]) setOpenFolder(null)
  }, [s.folders, openFolder])

  const q = query.trim().toLowerCase()
  const results = q ? Object.values(s.apps).filter((a) => a.name.toLowerCase().includes(q)) : null
  const items = results ? results.map((a) => a.id) : folder ? folder.appIds : s.home
  const total = Object.keys(s.apps).length
  const count = (
    <span className="font-mono text-mono-xs text-on-surface-variant tabular-nums shrink-0">
      {items.length} {items.length === 1 ? 'item' : 'items'}
    </span>
  )

  return (
    <div className={`flex flex-col ${mobile ? 'gap-g-lg' : 'gap-g-xl'}`}>
      <section
        aria-label="Apps"
        className={`rounded-lg border border-outline-variant bg-surface-low flex flex-col ${mobile ? 'p-g-lg gap-g-lg' : 'p-g-xl gap-g-xl'}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-g-md">
          <div className={`flex items-center gap-g-md min-w-0 ${mobile ? 'flex-1 justify-between' : ''}`}>
            <div className="flex items-center gap-g-sm min-w-0">
              {folder && !results ? (
                <>
                  <button
                    type="button"
                    aria-label="Back to all apps"
                    onClick={() => setOpenFolder(null)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      const id = e.dataTransfer.getData('text/nest-app')
                      if (id) moveApp(id, null)
                    }}
                    className="inline-flex items-center text-on-surface-variant hover:text-on-surface -ml-g-xs"
                  >
                    <Icon name="chevron_left" size={24} />
                  </button>
                  <FolderTitle folder={folder} />
                </>
              ) : (
                <h1 className="font-headline text-headline-lg text-on-surface">{results ? 'Search' : 'All Apps'}</h1>
              )}
            </div>
            {count}
            {!mobile && !results && total > 1 && (
              <span className="hidden lg:inline text-label-sm text-on-surface-variant">
                • {folder ? 'Drag an app onto the arrow to take it out of the folder' : 'Drag an app onto another to create a folder'}
              </span>
            )}
          </div>
          {!mobile && total > 0 && <SyncAllButtons />}
        </div>

        {total === 0 ? (
          <Empty />
        ) : items.length === 0 ? (
          <p className="text-body-md text-on-surface-variant py-g-xl text-center">Nothing matches “{query}”.</p>
        ) : (
          <div className={`grid ${mobile ? 'grid-cols-3 gap-x-g-sm gap-y-g-lg' : 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-g-xl'}`}>
            {items.map((id) =>
              s.apps[id] ? (
                <AppTile key={id} app={s.apps[id]} mobile={mobile} />
              ) : s.folders[id] ? (
                <FolderTile key={id} folder={s.folders[id]} mobile={mobile} onOpen={() => setOpenFolder(id)} />
              ) : null,
            )}
          </div>
        )}

        {mobile && total > 0 && (
          <div className="border-t border-outline-variant pt-g-lg">
            <SyncAllButtons mobile />
          </div>
        )}
      </section>

      <InstallCard mobile={mobile} />
    </div>
  )
}

function SyncAllButtons({ mobile }: { mobile?: boolean }) {
  const live = useLive()
  const pending = syncedApps().reduce((n, a) => n + (live.pending[a.id] ?? 0), 0)
  return (
    <div className={mobile ? 'grid grid-cols-2 gap-g-sm' : 'flex items-center gap-g-sm'}>
      <Button size={mobile ? 'lg' : 'sm'} icon="cloud_download" onClick={() => pullAll()}>
        Pull All Data
      </Button>
      <Button size={mobile ? 'lg' : 'sm'} variant={pending ? 'warn' : 'secondary'} icon="cloud_upload" onClick={() => pushAll()}>
        Push All Data{pending ? ` (${pending})` : ''}
      </Button>
    </div>
  )
}

function FolderTitle({ folder }: { folder: Folder }) {
  const [name, setName] = useState(folder.name)
  useEffect(() => setName(folder.name), [folder.name])
  return (
    <input
      aria-label="Folder name"
      value={name}
      onChange={(e) => setName(e.target.value)}
      onBlur={() => renameFolder(folder.id, name.trim() || 'Folder')}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className="min-w-0 w-[12ch] sm:w-[18ch] bg-transparent font-headline text-headline-lg text-on-surface rounded px-g-xs -mx-g-xs outline-none hover:bg-surface-mid focus:bg-surface-mid"
    />
  )
}

function useLongPress(fn: () => void) {
  const t = useRef<number | undefined>(undefined)
  const fired = useRef(false)
  return {
    onTouchStart: () => {
      fired.current = false
      t.current = window.setTimeout(() => {
        fired.current = true
        fn()
      }, 550)
    },
    onTouchEnd: () => clearTimeout(t.current),
    onTouchMove: () => clearTimeout(t.current),
    wasLongPress: () => fired.current,
  }
}

function AppTile({ app, mobile }: { app: NestApp; mobile: boolean }) {
  const live = useLive()
  const pending = live.pending[app.id] ?? 0
  const busy = live.busy[app.id]
  const settings = () => openTab({ type: 'appSettings', appId: app.id })
  const lp = useLongPress(settings)
  const [over, setOver] = useState(false)
  return (
    <div
      role="button"
      tabIndex={0}
      draggable={!mobile}
      title={mobile ? undefined : `${app.name} — right-click for settings`}
      onClick={() => !lp.wasLongPress() && launch(app.id)}
      onKeyDown={(e) => e.key === 'Enter' && launch(app.id)}
      onContextMenu={(e) => {
        e.preventDefault()
        settings()
      }}
      onTouchStart={lp.onTouchStart}
      onTouchEnd={lp.onTouchEnd}
      onTouchMove={lp.onTouchMove}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/nest-app', app.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(e) => {
        if (folderOf(getState(), app.id)) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false)
        const id = e.dataTransfer.getData('text/nest-app')
        if (id) dropOn(id, app.id)
      }}
      className={`group relative cursor-pointer select-none flex flex-col items-center gap-g-sm p-g-sm rounded-md border transition-colors duration-100 [-webkit-touch-callout:none] ${
        over ? 'border-primary bg-surface-mid' : 'border-transparent hover:bg-surface-mid'
      }`}
    >
      <div className="relative">
        <AppGlyph app={app} size={mobile ? 64 : 72} />
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-surface-lowest/80 text-primary">
            <Spinner size={22} />
          </span>
        )}
        {pending > 0 && (
          <span
            aria-label={`${pending} changes not pushed`}
            className="absolute -top-2 -right-2 inline-flex items-center justify-center min-w-6 h-6 px-g-xs rounded-full bg-warning text-on-warning font-mono text-mono-xs tabular-nums"
          >
            {pending}
          </span>
        )}
        {app.updateAvailable && (
          <span aria-label="Update available" className="absolute -top-1 -left-1 w-3.5 h-3.5 rounded-full bg-primary border-2 border-surface-low" />
        )}
        {app.kind === 'web' ? (
          <span className="absolute -bottom-1 -right-1 inline-flex items-center justify-center w-6 h-6 rounded-full border border-outline-variant bg-surface-mid text-primary">
            <Icon name="public" size={13} />
          </span>
        ) : (
          app.kind === 'github' &&
          app.version && (
            <span className="absolute -bottom-1 -right-1 max-w-[64px] truncate px-g-xs rounded-sm bg-primary-container text-on-primary-container text-label-sm leading-[16px]">
              {app.version.split('@')[0]}
            </span>
          )
        )}
      </div>
      <span className={`font-body text-on-surface text-center leading-tight line-clamp-2 max-w-full [overflow-wrap:anywhere] ${mobile ? 'text-[15px] font-medium' : 'text-title-sm'}`}>{app.name}</span>
      {!mobile && (
        <button
          type="button"
          aria-label={`${app.name} settings`}
          onClick={(e) => {
            e.stopPropagation()
            settings()
          }}
          className="absolute top-g-xs left-g-xs w-7 h-7 inline-flex items-center justify-center rounded-full bg-surface-high border border-outline-variant opacity-0 group-hover:opacity-100 focus:opacity-100 text-on-surface-variant hover:text-on-surface transition-opacity"
        >
          <Icon name="tune" size={15} />
        </button>
      )}
    </div>
  )
}

function FolderTile({ folder, onOpen, mobile }: { folder: Folder; onOpen: () => void; mobile: boolean }) {
  const s = useNest()
  const live = useLive()
  const [over, setOver] = useState(false)
  const apps = folder.appIds.map((id) => s.apps[id]).filter(Boolean)
  const pending = apps.reduce((n, a) => n + (live.pending[a.id] ?? 0), 0)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false)
        const id = e.dataTransfer.getData('text/nest-app')
        if (id) dropOn(id, folder.id)
      }}
      className={`cursor-pointer select-none flex flex-col items-center gap-g-sm p-g-sm rounded-md border transition-colors duration-100 ${
        over ? 'border-primary bg-surface-mid' : 'border-transparent hover:bg-surface-mid'
      }`}
    >
      <div
        className="relative p-g-sm border border-outline-variant bg-surface-mid grid grid-cols-2 grid-rows-2 gap-g-xs"
        style={{ width: mobile ? 64 : 72, height: mobile ? 64 : 72, borderRadius: Math.round((mobile ? 64 : 72) * 0.22) }}
      >
        {apps.slice(0, 4).map((a) => (
          <div key={a.id} className="w-full h-full rounded-sm bg-surface-lowest flex items-center justify-center text-primary overflow-hidden">
            {a.iconData ? <img src={a.iconData} alt="" className="w-[70%] h-[70%] object-contain" /> : <Icon name={a.symbol} size={14} />}
          </div>
        ))}
        {pending > 0 && (
          <span className="absolute -top-2 -right-2 inline-flex items-center justify-center min-w-6 h-6 px-g-xs rounded-full bg-warning text-on-warning font-mono text-mono-xs">
            {pending}
          </span>
        )}
      </div>
      <span className={`font-body text-on-surface text-center leading-tight line-clamp-2 max-w-full [overflow-wrap:anywhere] ${mobile ? 'text-[15px] font-medium' : 'text-title-sm'}`}>{folder.name}</span>
    </div>
  )
}

function Empty() {
  return (
    <div className="flex flex-col items-center text-center gap-g-md py-section">
      <div className="w-16 h-16 rounded-lg border border-dashed border-outline-variant flex items-center justify-center text-on-surface-variant">
        <Icon name="add" size={28} />
      </div>
      <div>
        <p className="font-title text-title-md text-on-surface">Your nest is empty</p>
        <p className="text-body-md text-on-surface-variant max-w-sm mt-g-xs">
          Add an app from a GitHub link, a local .html / .zip / folder, or any web page.
        </p>
      </div>
      <Button variant="primary" icon="add" onClick={() => openTab({ type: 'add' })}>
        Add App
      </Button>
    </div>
  )
}

type InstallEvent = Event & { prompt: () => Promise<void> }
let deferred: InstallEvent | null = null
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e as InstallEvent
})

function InstallCard({ mobile }: { mobile: boolean }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem('nest:hideInstall') === '1')
  const [steps, setSteps] = useState(false)
  if (isStandalone || isDesktopApp || hidden) return null
  const installPwa = async () => {
    if (deferred && !isIOS) {
      await deferred.prompt()
      deferred = null
    } else setSteps(true)
  }
  // iPhone can't install a web app from a button: Safari's Share menu is the only way
  const howTo = steps && (
    <ol className="list-decimal pl-g-lg text-body-md text-on-surface flex flex-col gap-g-xs">
      <li>Open this page in <b>Safari</b>.</li>
      <li>Tap <b>Share</b> <Icon name="ios_share" size={16} className="align-[-3px]" /> at the bottom.</li>
      <li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
    </ol>
  )
  const desktop = async () => {
    if (deferred && !mobile) {
      await deferred.prompt()
      deferred = null
    } else toast('Desktop app: on your computer run “npm run desktop” in the NEST folder.', 'info')
  }
  const hide = (
    <button
      type="button"
      aria-label="Hide"
      onClick={() => (localStorage.setItem('nest:hideInstall', '1'), setHidden(true))}
      className="text-on-surface-variant hover:text-on-surface"
    >
      <Icon name="close" size={18} />
    </button>
  )
  if (mobile)
    return (
      <section className="rounded-lg border border-outline-variant bg-surface-low p-g-lg flex flex-col gap-g-md">
        <div className="flex items-start justify-between gap-g-sm">
          <div>
            <h2 className="font-headline text-[20px] leading-[26px] font-semibold text-on-surface">Get NEST</h2>
            <p className="text-body-md text-on-surface-variant mt-g-xs">Install PWA on iPhone or download the Desktop app for localhost &amp; CLI.</p>
          </div>
          {hide}
        </div>
        <div className="grid grid-cols-2 gap-g-sm">
          <Button size="lg" variant="primary" icon="install_mobile" onClick={installPwa}>
            Install PWA
          </Button>
          <Button size="lg" icon="download" onClick={desktop}>
            Desktop App
          </Button>
        </div>
        {howTo}
      </section>
    )
  return (
    <section className="rounded-lg border border-outline-variant bg-surface-low p-g-lg flex flex-wrap items-center justify-between gap-g-md">
      <div className="flex flex-col gap-g-xs">
        <h2 className="font-body text-title-sm text-on-surface">Get NEST on your devices</h2>
        <p className="text-body-sm text-on-surface-variant">Download the Desktop app for localhost &amp; CLI scripts, or install the iPhone PWA.</p>
      </div>
      <div className="flex items-center gap-g-sm">
        <Button size="sm" icon="install_mobile" onClick={installPwa}>
          Install iOS PWA
        </Button>
        <Button size="sm" variant="primary" icon="download" onClick={desktop}>
          Download Desktop App
        </Button>
        {hide}
      </div>
      {howTo && <div className="w-full">{howTo}</div>}
    </section>
  )
}
