/** Everything NEST does to apps: add, update code, sync data, remove. */
import * as data from './appdata'
import { deleteAppFiles, writeAppFiles } from './files'
import * as gh from './github'
import { findIcon, type LocalBundle } from './importers'
import {
  addApp, getLive, getState, removeAppFromState, setLive, toast, uid, updateApp, withBusy,
} from './store'
import type { NestApp, RepoRef } from './types'

const DATA_FILE = 'nest-data.json'

const SYMBOLS: [RegExp, string][] = [
  [/note|md|markdown|vault|doc|write/i, 'description'],
  [/draw|sketch|paint|excali|canvas/i, 'draw'],
  [/finance|money|budget|expense|bank/i, 'account_balance_wallet'],
  [/ai|prompt|gpt|llm|chat/i, 'auto_awesome'],
  [/todo|task|kanban|plan/i, 'checklist'],
  [/calc|math/i, 'calculate'],
  [/music|audio|sound/i, 'music_note'],
  [/video|movie|film/i, 'movie'],
  [/photo|image|pic/i, 'image'],
  [/game|play/i, 'sports_esports'],
  [/time|clock|timer|pomodoro/i, 'timer'],
  [/calendar|date/i, 'calendar_month'],
  [/map|geo/i, 'map'],
  [/code|dev|json|regex|terminal/i, 'code'],
]
const symbolFor = (name: string, kind: NestApp['kind']) =>
  SYMBOLS.find(([re]) => re.test(name))?.[1] ?? (kind === 'web' ? 'public' : 'apps')

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'app'
const short = (sha: string) => sha.slice(0, 7)

function newApp(partial: Partial<NestApp> & Pick<NestApp, 'name' | 'kind'>): NestApp {
  return {
    id: slug(partial.name) + '-' + uid().slice(0, 4),
    symbol: symbolFor(partial.name, partial.kind),
    channel: 'release',
    sync: { enabled: false },
    addedAt: Date.now(),
    ...partial,
  }
}

// ---------- add ----------

export interface GithubPreview {
  repo: RepoRef
  name: string
  private: boolean
  defaultBranch: string
  release?: string
  description?: string | null
}

export async function previewGithub(url: string): Promise<GithubPreview> {
  const r = gh.parseRepoUrl(url)
  if (!r) throw new Error('This is not a GitHub repository link')
  const info = await gh.getRepo(r)
  const release = await gh.latestRelease(r)
  return {
    repo: { owner: info.owner.login, repo: info.name },
    name: info.name,
    private: info.private,
    defaultBranch: info.default_branch,
    release,
    description: info.description,
  }
}

export async function addGithub(p: GithubPreview, onProgress?: (d: number, t: number) => void) {
  const channel = p.release ? 'release' : 'branch'
  const ref = p.release ?? p.defaultBranch
  const snap = await gh.downloadApp(p.repo, ref, onProgress)
  const app = newApp({
    name: prettify(p.name),
    kind: 'github',
    channel,
    github: {
      ...p.repo, private: p.private, defaultBranch: p.defaultBranch, root: snap.root,
      pinnedBranch: snap.pinnedBranch, latestRelease: p.release, latestSha: snap.sha, framework: snap.framework,
    },
    version: versionLabel(snap.pinnedBranch ? snap.pinnedBranch : ref, snap.sha, !!p.release && !snap.pinnedBranch),
    installedSha: snap.sha,
    iconData: findIcon(snap.files),
    lastUpdateCheck: Date.now(),
  })
  await writeAppFiles(app.id, snap.files)
  addApp(app)
  return app
}

export async function addLocal(b: LocalBundle) {
  const app = newApp({ name: b.name, kind: 'local', iconData: findIcon(b.files), version: 'local' })
  await writeAppFiles(app.id, b.files)
  addApp(app)
  return app
}

export function normalizeUrl(input: string) {
  const s = input.trim()
  if (!s) throw new Error('Enter a link')
  const withProto = /^[a-z][\w+.-]*:\/\//i.test(s) ? s : /^(localhost|127\.|\d+\.\d+\.\d+\.\d+)/.test(s) ? 'http://' + s : 'https://' + s
  const u = new URL(withProto)
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https links')
  return u.toString()
}

export function addWeb(url: string, name?: string) {
  const u = new URL(url)
  const host = u.hostname.replace(/^www\./, '')
  const app = newApp({
    name: name?.trim() || (u.port ? `${host}:${u.port}` : prettify(host.split('.')[0])),
    kind: 'web',
    url,
    version: u.port ? `:${u.port}` : undefined,
  })
  addApp(app)
  return app
}

const prettify = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
const versionLabel = (ref: string, sha: string, isTag: boolean) => (isTag ? ref : `${ref}@${short(sha)}`)

// ---------- code updates (never touch user data) ----------

export function reloadApp(appId: string) {
  setLive((l) => ({ ...l, reload: { ...l.reload, [appId]: (l.reload[appId] ?? 0) + 1 } }))
}

/** Install the newest code from the release channel or the branch channel. */
export function updateCode(appId: string, channel: NestApp['channel']) {
  return withBusy(appId, 'Updating…', async () => {
    const app = getState().apps[appId]
    const g = app?.github
    if (!g) return
    let ref: string
    let isTag = false
    if (channel === 'release') {
      const rel = await gh.latestRelease(g)
      if (!rel) throw new Error('This repo has no releases yet. Use the branch channel.')
      ref = rel
      isTag = true
    } else ref = g.defaultBranch
    const snap = await gh.downloadApp(g, ref)
    await writeAppFiles(appId, snap.files)
    updateApp(appId, {
      channel,
      version: versionLabel(snap.pinnedBranch ?? ref, snap.sha, isTag && !snap.pinnedBranch),
      installedSha: snap.sha,
      updateAvailable: undefined,
      iconData: findIcon(snap.files) ?? app.iconData,
      github: { ...g, root: snap.root, pinnedBranch: snap.pinnedBranch, latestSha: snap.sha, framework: snap.framework, latestRelease: isTag ? ref : g.latestRelease },
    })
    reloadApp(appId)
    toast(`${app.name} updated to ${isTag ? ref : short(snap.sha)}. Your data is untouched.`, 'ok')
  })
}

/** Re-read repo metadata (release, sha, privacy) and flag an available update. */
export async function checkUpdate(appId: string) {
  const app = getState().apps[appId]
  const g = app?.github
  if (!g) return
  const info = await gh.getRepo(g)
  const rel = await gh.latestRelease(g)
  const sha = await gh.branchSha(g, g.pinnedBranch ?? info.default_branch)
  let updateAvailable: string | undefined
  if (app.channel === 'release' && rel && rel !== app.version) updateAvailable = rel
  if (app.channel === 'branch' && sha && sha !== app.installedSha) updateAvailable = short(sha)
  updateApp(appId, {
    updateAvailable,
    lastUpdateCheck: Date.now(),
    github: { ...g, private: info.private, defaultBranch: info.default_branch, latestRelease: rel, latestSha: sha },
  })
}

/** Background check, at most every 6 hours per app. */
export async function checkAllUpdates() {
  const s = getState()
  for (const app of Object.values(s.apps)) {
    if (app.kind !== 'github' || Date.now() - (app.lastUpdateCheck ?? 0) < 6 * 3600_000) continue
    try {
      await checkUpdate(app.id)
    } catch {
      /* offline or rate limited: try next time */
    }
  }
}

export async function replaceLocalFiles(appId: string, b: LocalBundle) {
  await writeAppFiles(appId, b.files)
  updateApp(appId, { iconData: findIcon(b.files) ?? getState().apps[appId].iconData })
  reloadApp(appId)
  toast('Code replaced. Your data is untouched.', 'ok')
}

// ---------- remove ----------

export async function removeApp(appId: string) {
  setLive((l) => ({ ...l, suspended: { ...l.suspended, [appId]: true } }))
  removeAppFromState(appId)
  await new Promise((r) => setTimeout(r, 50))
  await deleteAppFiles(appId)
  await data.clearData(appId).catch(() => {})
  data.forgetSynced(appId)
}

// ---------- data sync ----------

async function suspended<T>(appId: string, fn: () => Promise<T>) {
  setLive((l) => ({ ...l, suspended: { ...l.suspended, [appId]: true } }))
  await new Promise((r) => setTimeout(r, 100)) // let the iframe unload and close its DB connections
  try {
    return await fn()
  } finally {
    setLive((l) => ({ ...l, suspended: { ...l.suspended, [appId]: false } }))
  }
}

export async function refreshPending(appId: string) {
  const app = getState().apps[appId]
  if (!app || app.kind === 'web' || !app.sync.enabled || !app.sync.repo) {
    if (getLive().pending[appId]) setLive((l) => ({ ...l, pending: { ...l.pending, [appId]: 0 } }))
    return
  }
  try {
    const n = await data.countPending(appId, app.name)
    if (getLive().pending[appId] !== n) setLive((l) => ({ ...l, pending: { ...l.pending, [appId]: n } }))
  } catch {
    /* data busy */
  }
}

export const syncedApps = () =>
  Object.values(getState().apps).filter((a) => a.kind !== 'web' && a.sync.enabled && a.sync.repo)

export function push(appId: string, opts: { force?: boolean } = {}) {
  return withBusy(appId, 'Pushing…', async () => {
    const app = getState().apps[appId]
    const repo = app.sync.repo
    if (!app.sync.enabled || !repo) throw new Error(`${app.name}: data sync is off`)
    const remote = await gh.readFile(repo, DATA_FILE)
    if (remote && app.sync.remoteSha && remote.sha !== app.sync.remoteSha && !opts.force) {
      if (!confirm(`${app.name}: the data in the repo changed on another device since your last sync. Overwrite it with this device's data?`)) return
    }
    const snap = await data.snapshot(appId, app.name)
    const sha = await gh.writeFile(repo, DATA_FILE, JSON.stringify(snap, null, 1), `NEST: push ${app.name} data`, remote?.sha)
    data.markSynced(appId, snap)
    updateApp(appId, { sync: { ...app.sync, remoteSha: sha, lastSyncAt: Date.now() } })
    await refreshPending(appId)
    toast(`${app.name}: data pushed`, 'ok')
  })
}

export function pull(appId: string, opts: { force?: boolean } = {}) {
  return withBusy(appId, 'Pulling…', async () => {
    const app = getState().apps[appId]
    const repo = app.sync.repo
    if (!app.sync.enabled || !repo) throw new Error(`${app.name}: data sync is off`)
    const remote = await gh.readFile(repo, DATA_FILE)
    if (!remote) {
      toast(`${app.name}: the repo has no data yet. Push first.`, 'info')
      return
    }
    if (remote.sha === app.sync.remoteSha && !getLive().pending[appId]) {
      toast(`${app.name}: already up to date`, 'info')
      return
    }
    const pending = getLive().pending[appId] ?? 0
    if (pending && !opts.force && !confirm(`${app.name}: ${pending} local change(s) not pushed yet will be replaced by the repo's data. Continue?`)) return
    let snap: data.DataSnapshot
    try {
      snap = JSON.parse(remote.text)
    } catch {
      throw new Error(`${DATA_FILE} in the repo is not valid`)
    }
    await suspended(appId, () => data.restore(appId, snap))
    data.markSynced(appId, snap)
    updateApp(appId, { sync: { ...app.sync, remoteSha: remote.sha, lastSyncAt: Date.now() } })
    await refreshPending(appId)
    toast(`${app.name}: data pulled`, 'ok')
  })
}

export async function pushAll() {
  const apps = syncedApps()
  if (!apps.length) return toast('No apps have data sync turned on', 'info')
  for (const a of apps) await push(a.id)
}
export async function pullAll() {
  const apps = syncedApps()
  if (!apps.length) return toast('No apps have data sync turned on', 'info')
  for (const a of apps) await pull(a.id)
}

/** Create a new private repo for the app's data and push the current data into it. */
export function createDataRepo(appId: string) {
  return withBusy(appId, 'Creating repo…', async () => {
    if (!getState().token) throw new Error('Add a GitHub token in Global Settings first')
    const app = getState().apps[appId]
    const base = `nest-data-${slug(app.name)}`
    let info
    for (let i = 0; i < 5 && !info; i++) {
      try {
        info = await gh.createPrivateRepo(i ? `${base}-${i + 1}` : base, `NEST data for ${app.name}`)
      } catch (e) {
        if (!(e instanceof gh.GithubError && e.status === 422)) throw e
      }
    }
    if (!info) throw new Error('Could not pick a free repo name')
    updateApp(appId, { sync: { enabled: true, repo: { owner: info.owner.login, repo: info.name } } })
    data.forgetSynced(appId)
    toast(`Created private repo ${info.full_name}`, 'ok')
    return true
  }).then(async (ok) => {
    if (ok) await push(appId, { force: true })
  })
}

/** Link an existing repo. If it already has data, offer to pull it (e.g. second device). */
export function linkDataRepo(appId: string, url: string) {
  return withBusy(appId, 'Linking…', async () => {
    const r = gh.parseRepoUrl(url)
    if (!r) throw new Error('This is not a GitHub repository link')
    const info = await gh.getRepo(r)
    if (!info.private && !confirm(`${info.full_name} is PUBLIC. Anyone could read this app's data. Link it anyway?`)) return
    const app = getState().apps[appId]
    updateApp(appId, { sync: { enabled: true, repo: { owner: info.owner.login, repo: info.name } } })
    data.forgetSynced(appId)
    const remote = await gh.readFile(r, DATA_FILE)
    toast(`Linked ${info.full_name}`, 'ok')
    return { app, hasData: !!remote }
  }).then(async (res) => {
    if (!res) return
    if (res.hasData) {
      if (confirm('The repo already has data. Pull it to this device now? (Your local data for this app will be replaced.)'))
        await pull(appId, { force: true })
    } else await push(appId, { force: true })
  })
}

export function unlinkDataRepo(appId: string) {
  const app = getState().apps[appId]
  updateApp(appId, { sync: { enabled: false } })
  data.forgetSynced(appId)
  setLive((l) => ({ ...l, pending: { ...l.pending, [appId]: 0 } }))
  toast(`${app.name}: data now stays on this device only`, 'info')
}
