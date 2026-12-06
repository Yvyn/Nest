import { isDesktopApp, isIOS } from '../lib/platform'
import { useEffect, useRef, useState } from 'react'
import {
  checkUpdate, createDataRepo, linkDataRepo, normalizeUrl, previewGithub, pull, push, refreshPending, reloadApp,
  removeApp, replaceLocalFiles, unlinkDataRepo, updateCode, type GithubPreview,
} from '../lib/actions'
import { repoUrl } from '../lib/github'
import { fromFiles } from '../lib/importers'
import { closeTab, folderOf, getState, moveApp, toast, updateApp, useLive, useNest, withBusy } from '../lib/store'
import type { Channel, NestApp } from '../lib/types'
import { AppGlyph, Button, Card, Dot, Icon, Label, PageTitle, Pill, Spinner, Tag, Toggle, inputCls, timeAgo } from './ui'

export function AppSettings({ tabKey, appId, mobile }: { tabKey: string; appId: string; mobile: boolean }) {
  const s = useNest()
  const app = s.apps[appId]
  if (!app) return <p className="text-on-surface-variant">This app was removed.</p>
  return <Editor key={appId} app={app} tabKey={tabKey} mobile={mobile} />
}

function Editor({ app, tabKey, mobile }: { app: NestApp; tabKey: string; mobile: boolean }) {
  const s = useNest()
  const live = useLive()
  const busy = live.busy[app.id]
  const [name, setName] = useState(app.name)
  const [webUrl, setWebUrl] = useState(app.url ?? '')
  const [serverDir, setServerDir] = useState(app.server?.dir ?? '')
  const [serverCmd, setServerCmd] = useState(app.server?.command ?? 'npm run dev')
  const [channel, setChannel] = useState<Channel>(app.channel)
  const currentFolder = folderOf(s, app.id)
  const [folder, setFolder] = useState(currentFolder?.id ?? '')
  const [newFolder, setNewFolder] = useState('')
  const [repoInput, setRepoInput] = useState(app.github ? repoUrl(app.github) : '')
  const [newRepo, setNewRepo] = useState<GithubPreview | null>(null)
  const [linkUrl, setLinkUrl] = useState('')
  const [checking, setChecking] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const size = mobile ? 'lg' : 'md'
  const row = mobile ? 'flex flex-col gap-g-sm' : 'flex gap-g-sm'
  const input = `${inputCls} ${mobile ? 'min-h-[44px]' : ''}`

  useEffect(() => {
    refreshPending(app.id)
  }, [app.id])

  const g = app.github
  const pending = live.pending[app.id] ?? 0
  const branch = g?.pinnedBranch ?? g?.defaultBranch

  const fetchRepo = async () => {
    setChecking(true)
    try {
      if (g && repoInput.trim() === repoUrl(g)) {
        await checkUpdate(app.id)
        setNewRepo(null)
        toast(getState().apps[app.id].updateAvailable ? 'An update is available' : 'Up to date', 'info')
      } else setNewRepo(await previewGithub(repoInput))
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setChecking(false)
    }
  }

  const save = async () => {
    const patch: Partial<NestApp> = { name: name.trim() || app.name }
    if (app.kind === 'web') {
      try {
        patch.url = normalizeUrl(webUrl)
      } catch (e) {
        return toast(e instanceof Error ? e.message : String(e), 'error')
      }
      if (patch.url !== app.url) reloadApp(app.id)
      patch.server = serverDir.trim() && serverCmd.trim() ? { dir: serverDir.trim(), command: serverCmd.trim() } : undefined
    }
    updateApp(app.id, patch)
    if (folder === '__new') moveApp(app.id, { newFolder: newFolder.trim() || 'Folder' })
    else if (folder !== (currentFolder?.id ?? '')) moveApp(app.id, folder ? { folderId: folder } : null)

    if (newRepo && g) {
      updateApp(app.id, {
        github: { ...g, owner: newRepo.repo.owner, repo: newRepo.repo.repo, private: newRepo.private, defaultBranch: newRepo.defaultBranch, latestRelease: newRepo.release, pinnedBranch: undefined },
      })
      await updateCode(app.id, newRepo.release ? channel : 'branch')
    } else if (channel !== app.channel) {
      updateApp(app.id, { channel })
      checkUpdate(app.id).catch(() => {})
    }
    toast('Settings saved', 'ok')
    closeTab(tabKey)
  }

  const remove = async () => {
    const extra = app.sync.repo ? ` The data repo ${app.sync.repo.owner}/${app.sync.repo.repo} on GitHub stays.` : ''
    if (!confirm(`Remove ${app.name}? Its code and the data on this device will be deleted.${extra}`)) return
    await removeApp(app.id)
    toast(`${app.name} removed`, 'info')
  }

  let n = 0
  const num = () => (app.kind === 'web' ? '' : `${++n}. `)

  return (
    <div className={`w-full mx-auto flex flex-col ${mobile ? 'gap-g-lg' : 'max-w-[772px] gap-g-lg'}`}>
      {!mobile && (
        <PageTitle
          title={`App Settings — ${app.name}`}
          sub={
            app.kind === 'github'
              ? 'Configure the GitHub repository, update to a release or latest commit, and manage Data Cloud sync.'
              : app.kind === 'local'
                ? 'Replace the app code from a file and manage Data Cloud sync.'
                : 'A web page in your nest.'
          }
        />
      )}

      {/* 1. Repository */}
      {g && (
        <Card mobile={mobile} title={`${num()}GitHub Repository`} aside={<Pill tone="ok" dot>{mobile ? 'Detected' : 'Repo Detected'}</Pill>}>
          <label className="flex flex-col gap-g-xs">
            <Label>Repository URL</Label>
            <div className={row}>
              <input className={input} value={repoInput} onChange={(e) => (setRepoInput(e.target.value), setNewRepo(null))} autoCapitalize="off" />
              <Button size={size} full={mobile} icon={checking ? undefined : 'sync'} onClick={fetchRepo} disabled={checking}>
                {checking && <Spinner />} Fetch Repo
              </Button>
            </div>
          </label>
          <div className="flex items-center gap-g-md p-g-md rounded border border-outline-variant bg-surface-lowest">
            {!mobile && <AppGlyph app={app} size={40} />}
            <div className="min-w-0 flex-1">
              <div className="font-title text-title-md text-on-surface truncate">{newRepo ? newRepo.name : app.name}</div>
              <div className="font-mono text-mono-xs text-on-surface-variant truncate">
                {newRepo
                  ? `${newRepo.repo.owner}/${newRepo.repo.repo} • will be installed on Save`
                  : mobile
                    ? `Release: ${g.latestRelease ?? '—'} • ${branch}`
                    : `${g.owner}/${g.repo} • ${g.private ? 'Private' : 'Public'}${g.root ? ` • /${g.root}` : ''}`}
              </div>
            </div>
            {mobile ? (
              <Tag>{g.private ? 'Private' : 'Public'}</Tag>
            ) : (
              <div className="flex gap-g-sm">
                <Tag>Release: {g.latestRelease ?? '—'}</Tag>
                <Tag>Branch: {branch}</Tag>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* 2. Code updates */}
      {g && (
        <Card
          mobile={mobile}
          title={`${num()}App Code Updates`}
          sub={
            <>
              Update to a tagged GitHub Release or pull the latest commit from the test branch without touching user data.
              <span className="font-mono text-mono-xs"> Installed: {app.version}</span>
              {app.updateAvailable && <span className="text-primary"> • update {app.updateAvailable} available</span>}
            </>
          }
        >
          <div className={row}>
            <Button size={size} full={mobile} variant="primary" icon="upgrade" onClick={() => updateCode(app.id, 'release')} disabled={!!busy || !g.latestRelease}>
              Update Latest Release{g.latestRelease ? ` (${g.latestRelease})` : ''}
            </Button>
            <Button size={size} full={mobile} icon="science" onClick={() => updateCode(app.id, 'branch')} disabled={!!busy}>
              Update Latest Version ({branch})
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-g-md">
            <ChannelCard
              mobile={mobile}
              active={channel === 'release'}
              onClick={() => setChannel('release')}
              title="Latest Release"
              value={g.latestRelease ?? 'none'}
              text="Update only when a new stable GitHub Release tag is published."
              disabled={!g.latestRelease}
            />
            <ChannelCard
              mobile={mobile}
              active={channel === 'branch'}
              onClick={() => setChannel('branch')}
              title="Test Branch"
              value={branch ?? 'main'}
              text="Pull latest commits from branch when no release exists on GitHub."
            />
          </div>
          {busy && (
            <span className="flex items-center gap-g-xs text-label-md text-on-surface-variant">
              <Spinner size={14} /> {busy}
            </span>
          )}
        </Card>
      )}

      {app.kind === 'local' && (
        <Card mobile={mobile} title={`${num()}App Code`} sub="Have a newer build? Replace the code with a new .html / .zip or its folder (e.g. dist). Your data stays.">
          <div className={mobile ? 'flex flex-col gap-g-sm' : 'flex gap-g-sm'}>
            <Button size={size} full={mobile} icon="upload_file" onClick={() => file.current?.click()} disabled={!!busy}>
              {busy ? <Spinner /> : null} Replace from file…
            </Button>
            {!isIOS && (
              <Button size={size} full={mobile} icon="folder" onClick={() => folderInput.current?.click()} disabled={!!busy}>
                Replace from folder…
              </Button>
            )}
            {[file, folderInput].map((ref, i) => (
              <input
                key={i}
                ref={ref}
                type="file"
                className="hidden"
                {...(i === 0 ? { accept: '.html,.htm,.zip' } : ({ webkitdirectory: '', directory: '' } as object))}
                onChange={(e) => {
                  const list = e.target.files
                  if (list?.length) withBusy(app.id, 'Replacing…', async () => replaceLocalFiles(app.id, await fromFiles(Array.from(list))))
                  e.target.value = ''
                }}
              />
            ))}
          </div>
        </Card>
      )}

      {/* 3. Data sync */}
      {app.kind !== 'web' && (
        <Card
          mobile={mobile}
          title={`${num()}${mobile ? 'Data Sync' : 'Data Sync (Private Repo)'}`}
          sub={mobile ? 'Optional — stays local if unset' : 'Create a dedicated private repo or link an existing one. If neither is set, user data stays local on this device.'}
          aside={
            <Toggle
              label="Data sync"
              on={!!app.sync.enabled && !!app.sync.repo}
              onChange={(on) => {
                if (!app.sync.repo) return toast(on ? 'Create or link a private repo below first' : 'Data sync is off', 'info')
                updateApp(app.id, { sync: { ...app.sync, enabled: on } })
                setTimeout(() => refreshPending(app.id))
              }}
            />
          }
        >
          {app.sync.repo ? (
            <>
              <div className="flex flex-wrap items-center gap-g-md p-g-md rounded border border-outline-variant bg-surface-lowest">
                <Icon name="lock" className="text-primary" />
                <div className="min-w-0 flex-1">
                  <a className="font-mono text-mono-sm text-on-surface hover:underline break-all" href={repoUrl(app.sync.repo)} target="_blank" rel="noreferrer">
                    {app.sync.repo.owner}/{app.sync.repo.repo}
                  </a>
                  <div className="flex items-center gap-g-xs text-body-sm text-on-surface-variant mt-g-xs">
                    <Dot tone={!app.sync.enabled ? 'muted' : pending ? 'warn' : 'ok'} />
                    {!app.sync.enabled ? 'Paused — data stays local' : pending ? `${pending} local change(s) not pushed` : 'In sync'} • {timeAgo(app.sync.lastSyncAt)}
                  </div>
                </div>
                <Button size="sm" variant="ghost" icon="link_off" onClick={() => confirm('Stop syncing with this repo? The repo itself stays on GitHub.') && unlinkDataRepo(app.id)}>
                  Unlink
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-g-sm md:flex">
                <Button size={size} icon="cloud_download" onClick={() => pull(app.id)} disabled={!!busy || !app.sync.enabled}>
                  Pull Data
                </Button>
                <Button size={size} icon="cloud_upload" variant={pending ? 'warn' : 'secondary'} onClick={() => push(app.id)} disabled={!!busy || !app.sync.enabled}>
                  Push{pending ? ` (${pending})` : ''}
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className={row}>
                <Button size={size} full={mobile} variant="primary" icon="add_circle" onClick={() => createDataRepo(app.id)} disabled={!!busy || !s.token}>
                  Create Private Repo
                </Button>
                <div className="flex gap-g-sm flex-1">
                  <input className={input} placeholder="https://github.com/you/nest-data-app" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} autoCapitalize="off" aria-label="Existing data repo URL" />
                  <Button size={size} onClick={() => linkDataRepo(app.id, linkUrl)} disabled={!!busy || !linkUrl}>
                    Link
                  </Button>
                </div>
              </div>
              {!s.token && <p className="text-body-sm text-warning">Add a GitHub token in Global Settings to create or link a data repo.</p>}
            </>
          )}
        </Card>
      )}

      {/* Name, page address and folder */}
      <Card mobile={mobile} title={`${num()}${app.kind === 'web' ? 'Web Page' : 'Name & Folder'}`}>
        <div className={`grid gap-g-md ${mobile ? '' : 'grid-cols-2'}`}>
          <label className="flex flex-col gap-g-xs">
            <Label>Name</Label>
            <input className={`${input} !font-body text-body-md`} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-g-xs">
            <Label>Folder</Label>
            <div className="flex gap-g-sm">
              <select className={`${input} !font-body text-body-md`} value={folder} onChange={(e) => setFolder(e.target.value)}>
                <option value="">None (All Apps)</option>
                {Object.values(s.folders).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
                <option value="__new">New folder…</option>
              </select>
              {folder === '__new' && <input className={`${input} !font-body text-body-md`} placeholder="Folder name" value={newFolder} onChange={(e) => setNewFolder(e.target.value)} autoFocus />}
            </div>
          </label>
          {app.kind === 'web' && (
            <label className={`flex flex-col gap-g-xs ${mobile ? '' : 'col-span-2'}`}>
              <Label>Page URL</Label>
              <input className={input} value={webUrl} onChange={(e) => setWebUrl(e.target.value)} inputMode="url" autoCapitalize="off" />
            </label>
          )}
          {app.kind === 'web' && isDesktopApp && window.nestDesktop?.pickFolder && (
            <>
              <label className={`flex flex-col gap-g-xs ${mobile ? '' : 'col-span-2'}`}>
                <Label>Local server: project folder (NEST starts it when the page doesn't answer)</Label>
                <div className="flex gap-g-sm">
                  <input className={input} placeholder="Not set" value={serverDir} onChange={(e) => setServerDir(e.target.value)} autoCapitalize="off" />
                  <Button onClick={async () => setServerDir((await window.nestDesktop!.pickFolder!()) ?? serverDir)}>Choose…</Button>
                </div>
              </label>
              <label className={`flex flex-col gap-g-xs ${mobile ? '' : 'col-span-2'}`}>
                <Label>Start command</Label>
                <input className={input} value={serverCmd} onChange={(e) => setServerCmd(e.target.value)} autoCapitalize="off" />
              </label>
            </>
          )}
        </div>
      </Card>

      {mobile ? (
        <div className="flex flex-col gap-g-sm pb-g-lg">
          <div className="grid grid-cols-2 gap-g-sm">
            <Button size="lg" onClick={() => closeTab(tabKey)}>
              Cancel
            </Button>
            <Button size="lg" variant="primary" icon="check" onClick={save} disabled={!!busy}>
              Save Settings
            </Button>
          </div>
          <Button size="lg" variant="danger" icon="delete" onClick={remove}>
            Remove App
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-g-sm pb-g-xl">
          <Button size="sm" variant="danger" icon="delete" onClick={remove}>
            Remove App
          </Button>
          <div className="flex gap-g-sm">
            <Button onClick={() => closeTab(tabKey)}>Cancel</Button>
            <Button variant="primary" icon="check" onClick={save} disabled={!!busy}>
              Save Settings
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function ChannelCard({
  active, onClick, title, value, text, disabled, mobile,
}: { active: boolean; onClick: () => void; title: string; value: string; text: string; disabled?: boolean; mobile: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`text-left flex flex-col gap-g-xs p-g-md rounded border transition-colors disabled:opacity-40 ${
        active ? 'border-primary bg-surface-mid' : 'border-outline-variant bg-surface-lowest hover:bg-surface-mid'
      }`}
    >
      {mobile ? (
        <>
          <span className="font-body text-[16px] text-on-surface">{title}</span>
          <span className={`font-mono text-mono-sm ${active ? 'text-primary' : 'text-on-surface-variant'}`}>{value}</span>
        </>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-g-sm">
            <span className="font-title text-title-md text-on-surface">{title}</span>
            <span className={`font-mono text-mono-xs ${active ? 'text-primary' : 'text-on-surface-variant'}`}>{value}</span>
          </div>
          <span className="text-body-sm text-on-surface-variant">{text}</span>
        </>
      )}
    </button>
  )
}
