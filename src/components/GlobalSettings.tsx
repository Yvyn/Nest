import { useState } from 'react'
import { syncedApps } from '../lib/actions'
import { repoUrl, verifyToken } from '../lib/github'
import { connectSync, disconnectSync } from '../lib/sync'
import { SyncButton } from './SyncButton'
import { setState, toast, useLive, useNest } from '../lib/store'
import { checkSelfUpdate, installSelfUpdate, versionLabel } from '../lib/selfUpdate'
import { Button, Card, Icon, PageTitle, Pill, Spinner, inputCls, timeAgo } from './ui'

export function GlobalSettings({ mobile }: { mobile: boolean }) {
  const s = useNest()
  const live = useLive()
  const [token, setToken] = useState(s.token)
  const [show, setShow] = useState(false)
  const [checking, setChecking] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const size = mobile ? 'lg' : 'md'

  const apps = Object.values(s.apps).filter((a) => a.kind !== 'web')
  const synced = syncedApps()
  const local = apps.length - synced.length
  const pending = synced.reduce((n, a) => n + (live.pending[a.id] ?? 0), 0)

  const connect = async () => {
    setConnecting(true)
    try {
      await connectSync()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setConnecting(false)
    }
  }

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

  const syncPill = !s.cloud ? (
    <Pill>Off</Pill>
  ) : live.cloud?.syncing ? (
    <Pill dot>Syncing</Pill>
  ) : live.cloud?.error ? (
    <Pill tone="warn" dot>
      Not synced
    </Pill>
  ) : pending > 0 ? (
    <Pill tone="warn" dot mono>
      {pending} {mobile ? 'pending' : 'waiting to sync'}
    </Pill>
  ) : (
    <Pill tone="ok" dot>
      In sync
    </Pill>
  )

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
      {!mobile && <PageTitle title="Global Settings" sub="Manage your GitHub access token and sync between devices." />}

      <Card
        mobile={mobile}
        title="Sync Between Devices"
        aside={syncPill}
        sub="Your apps, folders and app data stay the same on every device where you turn this on. Kept in one private GitHub repo; changes sync on their own."
      >
        {s.cloud ? (
          <>
            <div className={mobile ? 'flex flex-col gap-g-sm' : 'flex flex-wrap items-center justify-between gap-g-md'}>
              <span className="font-mono text-mono-xs text-on-surface-variant">
                <a className="text-on-surface hover:underline" href={repoUrl(s.cloud.repo)} target="_blank" rel="noreferrer">
                  {s.cloud.repo.owner}/{s.cloud.repo.repo}
                </a>{' '}
                • {synced.length} {synced.length === 1 ? 'app' : 'apps'} with data • {local} device-only • Last sync: {timeAgo(s.cloud.lastAt)}
              </span>
              <div className={mobile ? 'grid grid-cols-2 gap-g-sm' : 'flex gap-g-sm'}>
                <SyncButton size={size} full={mobile} label="Sync Now" />
                <Button
                  size={size}
                  variant="ghost"
                  icon="cloud_off"
                  onClick={() => confirm('Stop syncing this device? Everything here stays, and so does the repo on GitHub.') && disconnectSync()}
                >
                  Turn Off
                </Button>
              </div>
            </div>
            {live.cloud?.error && !live.cloud.syncing && <p className="text-body-sm text-error">{live.cloud.error}</p>}
          </>
        ) : (
          <div className={mobile ? 'flex flex-col gap-g-sm' : 'flex flex-wrap items-center justify-between gap-g-md'}>
            <span className="text-body-sm text-on-surface-variant">
              {s.tokenLogin
                ? `Uses the private repo ${s.tokenLogin}/nest-sync (created if missing). On a second device, turn it on with the same GitHub account.`
                : 'Add and verify a GitHub token below first.'}
            </span>
            <Button size={size} full={mobile} variant="primary" icon="cloud_sync" onClick={connect} disabled={!s.tokenLogin || connecting}>
              {connecting && <Spinner />} Turn On Sync
            </Button>
          </div>
        )}
      </Card>

      <Card
        mobile={mobile}
        title={mobile ? 'GitHub Token' : 'GitHub Personal Access Token'}
        aside={tokenPill}
        sub={mobile ? undefined : 'Used to import private app repositories, check releases, and sync between devices.'}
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
