/** Everything NEST does to apps: add, update code, sync data, remove. */
import * as data from './appdata'
import { deleteAppFiles, writeAppFiles } from './files'
import * as gh from './github'
import { findIcon, rebase, type LocalBundle } from './importers'
import {
  addApp, getLive, getState, removeAppFromState, setLive, toast, uid, updateApp, withBusy,
} from './store'
import type { NestApp, RepoRef } from './types'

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
    sync: { enabled: partial.kind !== 'web' && !!getState().cloud },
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
  const codeId = uid()
  const app = newApp({ name: b.name, kind: 'local', iconData: findIcon(b.files), version: 'local', codeId, installedSha: codeId })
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
export function updateCode(appId: string, channel: NestApp['channel'], opts: { quiet?: boolean } = {}) {
  return withBusy(appId, opts.quiet ? 'Installing…' : 'Updating…', async () => {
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
    if (!opts.quiet) toast(`${app.name} updated to ${isTag ? ref : short(snap.sha)}. Your data is untouched.`, 'ok')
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
  const codeId = uid()
  updateApp(appId, { iconData: findIcon(b.files) ?? getState().apps[appId].iconData, codeId, installedSha: codeId })
  reloadApp(appId)
  toast('Code replaced. Your data is untouched.', 'ok')
}

/** Desktop: install the newest build from the app's build folder (or from a newly chosen one). */
export function updateFromBuild(appId: string, dir = getState().apps[appId]?.build?.dir) {
  return withBusy(appId, 'Updating…', async () => {
    if (!dir) return
    const b = await window.nestDesktop!.readBuild!(dir)
    // the folder name goes in front, as for a folder chosen by hand
    const name = dir.split(/[\\/]/).pop() || 'app'
    await replaceLocalFiles(appId, rebase(b.files.map((f) => [`${name}/${f.path}`, f.bytes]), name))
    updateApp(appId, { build: { dir, stamp: b.stamp }, updateAvailable: undefined })
  })
}

/** Desktop: flag local apps whose build folder has another build than the installed one. */
export async function checkBuilds() {
  const d = window.nestDesktop
  if (!d?.buildStamp) return
  for (const { id, build } of Object.values(getState().apps)) {
    if (!build) continue
    const stamp = await d.buildStamp(build.dir)
    const now = getState().apps[id]
    if (!stamp || now?.build !== build) continue
    const updateAvailable = stamp === build.stamp ? undefined : 'new build'
    if (now.updateAvailable !== updateAvailable) updateApp(id, { updateAvailable })
  }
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

// ---------- data sync (the engine is in sync.ts) ----------

export async function suspended<T>(appId: string, fn: () => Promise<T>) {
  setLive((l) => ({ ...l, suspended: { ...l.suspended, [appId]: true } }))
  await new Promise((r) => setTimeout(r, 100)) // let the iframe unload and close its DB connections
  try {
    return await fn()
  } finally {
    setLive((l) => ({ ...l, suspended: { ...l.suspended, [appId]: false } }))
  }
}

/** The app's data goes to the sync repo: sync is on and the app keeps its data in NEST (not a web page). */
export const isSynced = (app: NestApp) => app.kind !== 'web' && app.sync.enabled && !!getState().cloud

export const syncedApps = () => Object.values(getState().apps).filter(isSynced)

export async function refreshPending(appId: string) {
  const app = getState().apps[appId]
  if (!app || !isSynced(app)) {
    if (getLive().pending[appId]) setLive((l) => ({ ...l, pending: { ...l.pending, [appId]: 0 } }))
    return
  }
  try {
    const n = await data.countPending(appId, app.name)
    if (getLive().pending[appId] !== n) setLive((l) => ({ ...l, pending: { ...l.pending, [appId]: n } }))
    const a = getState().apps[appId]
    if (a && !!n !== !!a.sync.dirtyAt) updateApp(appId, { sync: { ...a.sync, dirtyAt: n ? Date.now() : undefined } })
  } catch {
    /* data busy */
  }
}
