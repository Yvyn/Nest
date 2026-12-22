import { useEffect, useState } from 'react'
import { checkAllUpdates, checkBuilds, refreshPending, syncedApps } from './lib/actions'
import { registerServiceWorker } from './lib/platform'
import { getState, openWebTab } from './lib/store'
import { runCommand } from './lib/shortcuts'
import { checkSelfUpdate, watchWebUpdates } from './lib/selfUpdate'
import { scheduleSync, startSync } from './lib/sync'
import { partitionFor, partitionOf } from './components/AppFrames'
import { Desktop } from './components/Desktop'
import { Mobile } from './components/Mobile'
import { Icon, Toast } from './components/ui'
import { UpdateDialog } from './components/UpdateDialog'

function useIsMobile() {
  const q = '(max-width: 767px)'
  const [m, setM] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const f = () => setM(mq.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [])
  return m
}

export function App() {
  const mobile = useIsMobile()
  const [query, setQuery] = useState('')
  const [ready, setReady] = useState<'wait' | 'ok' | 'no-sw'>('wait')

  useEffect(() => {
    registerServiceWorker().then((ok) => setReady(ok ? 'ok' : 'no-sw'))
    // desktop: links an app opens "in a new tab" arrive here
    window.nestDesktop?.onOpenTab?.((url, background, openerId) => openWebTab(url, background, partitionOf(openerId) ?? partitionFor(url)))
    // desktop: keyboard shortcuts (onCloseTab: the only one older versions of the Mac app have)
    window.nestDesktop?.onCommand?.(runCommand)
    window.nestDesktop?.onCloseTab?.(() => runCommand('close-tab'))
    // desktop app: offer a newer NEST (installed only when the user clicks Update)
    checkSelfUpdate()
    watchWebUpdates(() => getState().tabs.some((t) => t.type === 'app' || t.type === 'web'))
    const t = setInterval(() => checkSelfUpdate(), 6 * 3600_000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (ready === 'wait') return
    // apps report data changes; recount what is not pushed yet
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin) return
      const d = e.data as { nest?: string; id?: string }
      if (d?.nest === 'data-changed' && d.id && getState().apps[d.id]) refreshPending(d.id).then(() => scheduleSync(5000))
    }
    window.addEventListener('message', onMsg)
    syncedApps().forEach((a) => refreshPending(a.id))
    startSync()
    checkAllUpdates()
    checkBuilds()
    const t = setInterval(checkAllUpdates, 30 * 60_000)
    const b = setInterval(checkBuilds, 20_000)
    window.addEventListener('focus', checkBuilds)
    return () => {
      clearInterval(b)
      window.removeEventListener('focus', checkBuilds)
      window.removeEventListener('message', onMsg)
      clearInterval(t)
    }
  }, [ready])

  if (ready === 'wait') return <div className="h-full bg-surface" />
  return (
    <div className="h-full bg-surface text-on-surface font-body antialiased">
      {ready === 'no-sw' && (
        <div className="flex items-center gap-g-sm px-g-lg py-g-sm bg-error-container text-body-sm text-on-surface">
          <Icon name="warning" size={16} /> This browser blocks the service worker NEST needs to run local and GitHub apps (private window?). Web pages still work.
        </div>
      )}
      {mobile ? <Mobile query={query} setQuery={setQuery} /> : <Desktop query={query} setQuery={setQuery} />}
      <Toast />
      <UpdateDialog />
    </div>
  )
}
