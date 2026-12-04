import { useState } from 'react'
import { pullAll, pushAll, syncedApps } from '../lib/actions'
import { verifyToken } from '../lib/github'
import { setState, toast, useLive, useNest } from '../lib/store'
import { checkSelfUpdate, installSelfUpdate, versionLabel } from '../lib/selfUpdate'
import { Button, Card, Icon, PageTitle, Pill, Spinner, inputCls, timeAgo } from './ui'

export function GlobalSettings({ mobile }: { mobile: boolean }) {
  const s = useNest()
  const live = useLive()
  const [token, setToken] = useState(s.token)
  const [show, setShow] = useState(false)
  const [checking, setChecking] = useState(false)
  const size = mobile ? 'lg' : 'md'

  const apps = Object.values(s.apps).filter((a) => a.kind !== 'web')
  const synced = syncedApps()
  const local = apps.length - synced.length
  const pending = synced.reduce((n, a) => n + (live.pending[a.id] ?? 0), 0)
  const last = Math.max(0, ...synced.map((a) => a.sync.lastSyncAt ?? 0)) || undefined
  const busy = synced.some((a) => live.busy[a.id])

  const verify = async () => {
    setChecking(true)
    try {
      const login = await verifyToken(token.trim())
      setState((st) => ({ ...st, token: token.trim(), tokenLogin: login }))
      toast(`Connected as ${login}`, 'ok')
    } catch (e) {
      setState((st) => ({ ...st, tokenLogin: undefined }))
      toast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setChecking(false)
    }
  }

  const pendingPill =
    pending > 0 ? (
      <Pill tone="warn" dot mono>
        {pending} {mobile ? 'pending' : 'pending changes'}
      </Pill>
    ) : synced.length > 0 ? (
      <Pill tone="ok" dot>
        All synced
      </Pill>
    ) : null

  const tokenPill = s.tokenLogin ? (
    <Pill tone="ok" dot>
      Connected
    </Pill>
  ) : s.token ? (
    <Pill tone="warn" dot>
      Not verified
    </Pill>
  ) : (
    <Pill>Not set</Pill>
  )

  return (
    <div className={`w-full mx-auto flex flex-col ${mobile ? 'gap-g-lg' : 'max-w-[772px] gap-g-lg'}`}>
      {!mobile && <PageTitle title="Global Settings" sub="Manage your GitHub access token and sync enabled apps." />}

      <Card
        mobile={mobile}
        title="App Data Sync"
        aside={pendingPill}
        sub={
          mobile
            ? 'Each app can create or link its own private repo in App Settings. Unlinked apps stay local-only.'
            : 'Each app can create or link its own private GitHub repo in App Settings. Apps without a repo stay local-only.'
        }
      >
        <div className={mobile ? 'flex flex-col gap-g-sm' : 'flex flex-wrap items-center justify-between gap-g-md'}>
          <span className="font-mono text-mono-xs text-on-surface-variant flex items-center gap-g-xs">
            {busy && <Spinner size={14} />}
            {synced.length} synced {synced.length === 1 ? 'app' : 'apps'} • {local} local-only • Last sync: {timeAgo(last)}
          </span>
          <div className={mobile ? 'grid grid-cols-2 gap-g-sm' : 'flex gap-g-sm'}>
            <Button size={size} icon="cloud_download" onClick={() => pullAll()} disabled={!synced.length || busy}>
              {mobile ? 'Pull All' : 'Pull All Synced'}
            </Button>
            <Button size={size} icon="cloud_upload" variant={pending ? 'warn' : 'secondary'} onClick={() => pushAll()} disabled={!synced.length || busy}>
              {mobile ? `Push All${pending ? ` (${pending})` : ''}` : 'Push All Synced'}
            </Button>
          </div>
        </div>
      </Card>

      <Card
        mobile={mobile}
        title={mobile ? 'GitHub Token' : 'GitHub Personal Access Token'}
        aside={tokenPill}
        sub={mobile ? undefined : 'Used to import private app repositories, check releases, and sync your Data Cloud repo.'}
      >
        <div className={mobile ? 'flex flex-col gap-g-sm' : 'flex gap-g-sm'}>
          <div className="relative flex-1">
            <input
              className={`${inputCls} pr-10 ${mobile ? 'min-h-[44px]' : ''}`}
              type={show ? 'text' : 'password'}
              placeholder="ghp_…"
              aria-label="GitHub token"
              value={token}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(e) => setToken(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && token && verify()}
            />
            <button
              type="button"
              aria-label={show ? 'Hide token' : 'Show token'}
              onClick={() => setShow(!show)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
            >
              <Icon name={show ? 'visibility_off' : 'visibility'} size={18} />
            </button>
          </div>
          <Button size={size} full={mobile} onClick={verify} disabled={!token.trim() || checking}>
            {checking && <Spinner />} Verify Token
          </Button>
        </div>
        <p className="text-body-sm text-on-surface-variant">
          Stored only on this device.{' '}
          <a className="text-primary hover:underline" href="https://github.com/settings/tokens/new?scopes=repo&description=NEST" target="_blank" rel="noreferrer">
            Create a token
          </a>{' '}
          with the “repo” scope.
          {s.token && (
            <>
              {' '}
              <button
                type="button"
                className="text-on-surface-variant underline hover:text-on-surface"
                onClick={() => (setToken(''), setState((st) => ({ ...st, token: '', tokenLogin: undefined })))}
              >
                Remove token
              </button>
            </>
          )}
        </p>
      </Card>

      {window.nestDesktop?.checkUpdate && (
        <Card
          mobile={mobile}
          title="NEST App"
          aside={live.self?.available ? <Pill tone="warn" dot>Update available</Pill> : live.self?.current ? <Pill tone="ok" dot>Up to date</Pill> : null}
          sub="New versions of NEST are installed only when you click Update. Your apps and their data stay."
        >
          <div className="flex flex-wrap items-center justify-between gap-g-md">
            <span className="font-mono text-mono-xs text-on-surface-variant">
              Installed: {versionLabel(live.self?.current)}
              {live.self?.available && <> • Latest: {versionLabel(live.self.latest)}</>}
            </span>
            <div className="flex gap-g-sm">
              <Button size="md" icon="refresh" onClick={() => checkSelfUpdate(true)} disabled={live.self?.checking || live.self?.installing}>
                {live.self?.checking && <Spinner />} Check for Updates
              </Button>
              {live.self?.available && (
                <Button size="md" variant="primary" icon="system_update" onClick={installSelfUpdate} disabled={live.self.installing}>
                  {live.self.installing && <Spinner />} Update
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
