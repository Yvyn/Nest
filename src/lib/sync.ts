/**
 * Keeps apps, folders and app data the same on every device through one private GitHub repo:
 *   nest.json               apps, folders and their order
 *   apps/<id>/data.json     one app's data (localStorage + IndexedDB)
 *   apps/<id>/code/…        a local app's code (GitHub apps download theirs from their own repo)
 * Syncs on its own: after changes, when NEST comes back to the front, and every minute while it is open.
 */
import { isSynced, refreshPending, removeApp, suspended, updateCode } from './actions'
import * as data from './appdata'
import { writeAppFiles, readAppFiles, type FileMap } from './files'
import * as gh from './github'
import { getLive, getState, setLive, setState, subscribe, toast, uid, updateApp } from './store'
import type { Folder, NestApp, NestState } from './types'

const REPO_NAME = 'nest-sync'
const LAUNCHER = 'nest.json'
const BASE_KEY = 'nest:cloud:base'
const appDir = (id: string) => `apps/${id}/`
const dataPath = (id: string) => `apps/${id}/data.json`
const codeDir = (id: string) => `apps/${id}/code/`

const README = `# NEST sync

Your NEST apps, folders and app data, kept the same on all your devices.
NEST writes this repo itself. Keep it private.
`

// ---------- the launcher file ----------

/** The part of an app every device shares. Device-only fields (installed version, update checks, dev server) stay out. */
type SyncedApp = Pick<NestApp, 'id' | 'name' | 'kind' | 'symbol' | 'iconData' | 'url' | 'channel' | 'addedAt' | 'codeId'> & {
  github?: Pick<NonNullable<NestApp['github']>, 'owner' | 'repo' | 'private' | 'defaultBranch'>
  sync: { enabled: boolean }
}
const SHARED: (keyof SyncedApp)[] = ['name', 'kind', 'symbol', 'iconData', 'url', 'channel', 'addedAt', 'codeId']

interface Launcher {
  apps: Record<string, SyncedApp>
  folders: Record<string, Folder>
  home: string[]
}

const clean = <T>(v: T): T => JSON.parse(JSON.stringify(v))

function project(a: NestApp): SyncedApp {
  const g = a.github
  return clean({
    id: a.id, name: a.name, kind: a.kind, symbol: a.symbol, iconData: a.iconData, url: a.url,
    channel: a.channel, addedAt: a.addedAt, codeId: a.codeId,
    github: g && { owner: g.owner, repo: g.repo, private: g.private, defaultBranch: g.defaultBranch },
    sync: { enabled: a.sync.enabled },
  })
}

const launcherOf = (s: NestState): Launcher => ({
  apps: Object.fromEntries(Object.values(s.apps).map((a) => [a.id, project(a)])),
  folders: clean(s.folders),
  home: [...s.home],
})

/** JSON with sorted keys, to compare two values. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (v && typeof v === 'object')
    return `{${Object.keys(v).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort()
      .map((k) => JSON.stringify(k) + ':' + stable((v as Record<string, unknown>)[k])).join(',')}}`
  return JSON.stringify(v)
}
const same = (a: unknown, b: unknown) => stable(a) === stable(b)

function loadBase(): Launcher | undefined {
  try {
    return JSON.parse(localStorage.getItem(BASE_KEY) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}
const saveBase = (l: Launcher) => localStorage.setItem(BASE_KEY, JSON.stringify(l))

/** Folders keep only known apps, each app sits in one place, and every app is somewhere. */
function normalize(l: Launcher): Launcher {
  const seen = new Set<string>()
  const folders: Record<string, Folder> = {}
  for (const f of Object.values(l.folders)) {
    const appIds = f.appIds.filter((id) => l.apps[id] && !seen.has(id) && seen.add(id))
    if (appIds.length) folders[f.id] = { ...f, appIds }
  }
  const home: string[] = []
  for (const h of l.home) {
    if (home.includes(h)) continue
    if (folders[h]) home.push(h)
    else if (l.apps[h] && !seen.has(h)) home.push(h), seen.add(h)
  }
  for (const f of Object.keys(folders)) if (!home.includes(f)) home.push(f)
  for (const id of Object.keys(l.apps)) if (!seen.has(id)) home.push(id)
  return { apps: l.apps, folders, home }
}

/**
 * Three-way merge against the last state both sides agreed on: a change made on only one side wins;
 * an app changed on both sides keeps this device's version. Layout: whoever changed it.
 */
function merge(base: Launcher | undefined, local: Launcher, remote: Launcher, joining: boolean): Launcher {
  const b = base?.apps ?? {}
  const apps: Record<string, SyncedApp> = {}
  for (const id of new Set([...Object.keys(local.apps), ...Object.keys(remote.apps), ...Object.keys(b)])) {
    const [o, l, r] = [b[id], local.apps[id], remote.apps[id]]
    let v: SyncedApp | undefined
    if (!o) v = l ?? r
    else if (!l) v = r && !same(r, o) ? r : undefined // removed here, kept if changed there
    else if (!r) v = !same(l, o) ? l : undefined
    else v = same(l, o) ? r : l
    if (v) apps[id] = v
  }
  const layout = (x: Launcher) => ({ folders: x.folders, home: x.home })
  const useLocal = !joining && base && !same(layout(local), layout(base))
  return normalize({ apps, ...layout(useLocal ? local : remote) })
}

/** On the first sync of a device: the same app added on two devices becomes one. */
const sourceKey = (a: SyncedApp) =>
  (a.kind === 'github' && a.github ? `gh:${a.github.owner}/${a.github.repo}` : a.kind === 'web' ? `web:${a.url}` : `local:${a.name}`).toLowerCase()

// ---------- applying what came from the repo ----------

function fromRemote(p: SyncedApp, cur: NestApp | undefined): NestApp {
  const app = { ...cur } as NestApp
  app.id = p.id
  for (const k of SHARED) (app as unknown as Record<string, unknown>)[k] = p[k]
  app.github = p.github ? { root: '', ...cur?.github, ...p.github } : undefined
  app.sync = { ...cur?.sync, enabled: p.sync.enabled }
  return app
}

const text = (b: Uint8Array) => new TextDecoder().decode(b)
const bytes = (s: string) => new TextEncoder().encode(s)

async function restoreData(appId: string, snap: data.DataSnapshot) {
  await suspended(appId, () => data.restore(appId, snap))
  data.markSynced(appId, snap)
}

// ---------- one sync ----------

class Moved extends Error {}
let counted = false

async function syncOnce() {
  const cloud = getState().cloud!
  const { repo, branch } = cloud
  let head = await gh.headSha(repo, branch)
  if (!head) {
    await gh.writeFile(repo, 'README.md', README, 'NEST: start sync repo')
    head = await gh.headSha(repo, branch)
    if (!head) throw new Error('Could not start the sync repo')
  }
  const joining = !cloud.joined

  // apps report their changes as they happen; count once per session in case NEST was closed meanwhile
  if (!counted || joining) for (const a of Object.values(getState().apps)) if (isSynced(a)) await refreshPending(a.id)
  counted = true

  // 1. what the repo holds now
  let base = loadBase()
  let files: Map<string, string> | undefined
  const list = async () => (files ??= new Map((await gh.tree(repo, head!)).map((e) => [e.path, e.sha])))
  let remote: Launcher | undefined
  const changed = head !== cloud.head || !base || joining
  if (!changed) remote = base
  else {
    const sha = (await list()).get(LAUNCHER)
    remote = sha ? JSON.parse(text(await gh.readBlob(repo, sha))) : undefined
  }

  // 2. bring its changes here
  const carry = new Map<string, data.DataSnapshot>()
  if (remote && changed) {
    if (joining) {
      const byKey = new Map(Object.values(remote.apps).map((a) => [sourceKey(a), a.id]))
      for (const a of Object.values(getState().apps)) {
        const twin = !remote.apps[a.id] && byKey.get(sourceKey(project(a)))
        if (!twin) continue
        // keep this device's data when the repo has none for that app
        if (a.kind !== 'web' && !(await list()).has(dataPath(twin))) carry.set(twin, await data.snapshot(a.id, a.name))
        await removeApp(a.id)
      }
    }
    const merged = merge(joining ? undefined : base, launcherOf(getState()), remote, joining)
    for (const id of Object.keys(getState().apps)) if (!merged.apps[id]) await removeApp(id)
    setState((s) => {
      const apps = { ...s.apps }
      for (const [id, p] of Object.entries(merged.apps)) apps[id] = fromRemote(p, s.apps[id])
      return { ...s, apps, folders: merged.folders, home: merged.home }
    })

    // code for apps new on this device
    for (const a of Object.values(getState().apps)) {
      if (a.kind === 'github' && !a.installedSha) await updateCode(a.id, a.channel, { quiet: true })
      if (a.kind === 'local' && a.codeId && a.codeId !== a.installedSha) {
        const fl = await list()
        const paths = [...fl.keys()].filter((p) => p.startsWith(codeDir(a.id)))
        if (!paths.length) continue // the other device has not uploaded it yet
        const code: FileMap = new Map()
        for (const p of paths) code.set(p.slice(codeDir(a.id).length), await gh.readBlob(repo, fl.get(p)!))
        await writeAppFiles(a.id, code)
        updateApp(a.id, { installedSha: a.codeId })
      }
    }

    // app data
    const fl = await list()
    for (const a of Object.values(getState().apps)) {
      if (!isSynced(a)) continue
      const snap = carry.get(a.id)
      if (snap) {
        await suspended(a.id, () => data.restore(a.id, snap))
        data.forgetSynced(a.id)
        continue
      }
      const sha = fl.get(dataPath(a.id))
      if (!sha || sha === a.sync.remoteSha) continue
      const remoteSnap = JSON.parse(text(await gh.readBlob(repo, sha))) as data.DataSnapshot
      const pending = getLive().pending[a.id] ?? 0
      const theirsNewer = Date.parse(remoteSnap.savedAt) > (a.sync.dirtyAt ?? 0)
      if (!pending || joining || theirsNewer) {
        await restoreData(a.id, remoteSnap)
        updateApp(a.id, { sync: { ...a.sync, remoteSha: sha, lastSyncAt: Date.now(), dirtyAt: undefined } })
        if (pending && !joining) toast(`${a.name}: newer data from another device replaced the changes here`, 'info')
      }
      // otherwise this device's newer data goes up below
    }
    for (const a of Object.values(getState().apps)) if (isSynced(a)) await refreshPending(a.id)

    base = remote
    saveBase(remote)
    setState((s) => ({ ...s, cloud: s.cloud && { ...s.cloud, head, joined: true } }))
  } else if (joining) {
    setState((s) => ({ ...s, cloud: s.cloud && { ...s.cloud, head, joined: true } }))
  }

  // 3. send this device's changes
  const changes: gh.Change[] = []
  const after = launcherOf(getState())
  if (!remote || !same(after, remote)) changes.push({ path: LAUNCHER, bytes: bytes(JSON.stringify({ ...after, savedAt: new Date().toISOString() }, null, 1)) })

  const snaps = new Map<string, data.DataSnapshot>()
  for (const a of Object.values(getState().apps)) {
    if (!isSynced(a)) continue
    const inRepo = a.sync.remoteSha && (!files || files.has(dataPath(a.id)))
    if (inRepo && !getLive().pending[a.id]) continue
    const snap = await data.snapshot(a.id, a.name)
    snaps.set(a.id, snap)
    changes.push({ path: dataPath(a.id), bytes: bytes(JSON.stringify(snap)) })
  }

  for (const a of Object.values(getState().apps)) {
    if (a.kind !== 'local' || !a.codeId || a.installedSha !== a.codeId || remote?.apps[a.id]?.codeId === a.codeId) continue
    const code = await readAppFiles(a.id)
    const fresh = new Set([...code.keys()].map((p) => codeDir(a.id) + p))
    for (const p of (await list()).keys()) if (p.startsWith(codeDir(a.id)) && !fresh.has(p)) changes.push({ path: p, bytes: null })
    for (const [p, b] of code) changes.push({ path: codeDir(a.id) + p, bytes: b })
  }

  // apps removed here: drop their folder in the repo
  for (const id of Object.keys(remote?.apps ?? {})) {
    if (getState().apps[id]) continue
    for (const p of (await list()).keys()) if (p.startsWith(appDir(id))) changes.push({ path: p, bytes: null })
  }

  if (changes.length) {
    const names = [...new Set(changes.map((c) => c.path.split('/')[1] ?? c.path))]
    let res
    try {
      res = await gh.commitFiles(repo, branch, head, changes, `NEST: sync ${names.slice(0, 5).join(', ')}${names.length > 5 ? '…' : ''}`)
    } catch (e) {
      if (e instanceof gh.GithubError && e.status === 422) throw new Moved()
      throw e
    }
    head = res.commit
    for (const [id, snap] of snaps) {
      data.markSynced(id, snap)
      const a = getState().apps[id]
      if (a) updateApp(id, { sync: { ...a.sync, remoteSha: res.blobs.get(dataPath(id)), lastSyncAt: Date.now(), dirtyAt: undefined } })
      await refreshPending(id)
    }
  }
  saveBase(after)
  setState((s) => ({ ...s, cloud: s.cloud && { ...s.cloud, head, lastAt: Date.now(), joined: true } }))
}

// ---------- running it ----------

let running: Promise<void> | undefined
let again = false

/** Sync now. `manual` shows the result; background syncs stay quiet unless they fail repeatedly. */
export function syncNow(manual = false): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    setLive((l) => ({ ...l, cloud: { syncing: true } }))
    try {
      do {
        again = false
        if (!getState().cloud || !getState().token) break
        for (let i = 0; ; i++) {
          try {
            await syncOnce()
            break
          } catch (e) {
            if (!(e instanceof Moved) || i >= 3) throw e // another device synced meanwhile: start over
          }
        }
      } while (again)
      setLive((l) => ({ ...l, cloud: { syncing: false } }))
      if (manual) toast('Everything is in sync', 'ok')
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e)
      setLive((l) => ({ ...l, cloud: { syncing: false, error } }))
      if (manual) toast(error, 'error')
    } finally {
      running = undefined
    }
  })()
  return running
}

let timer: ReturnType<typeof setTimeout> | undefined
export function scheduleSync(ms = 3000) {
  if (!getState().cloud) return
  clearTimeout(timer)
  timer = setTimeout(() => syncNow(), ms)
}

/** Start syncing on its own. Call once when NEST starts. */
let started = false
export function startSync() {
  if (started) return
  started = true
  let seen = getState()
  let key = stable(launcherOf(seen))
  subscribe(() => {
    const s = getState()
    if (!s.cloud || (s.apps === seen.apps && s.folders === seen.folders && s.home === seen.home)) return
    seen = s
    const k = stable(launcherOf(s))
    if (k === key) return
    key = k
    scheduleSync()
  })
  const wake = () => {
    if (document.visibilityState === 'visible' && Date.now() - (getState().cloud?.lastAt ?? 0) > 15_000) scheduleSync(0)
  }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('focus', wake)
  window.addEventListener('online', () => scheduleSync(0))
  setInterval(() => document.visibilityState === 'visible' && scheduleSync(0), 60_000)
  scheduleSync(0)
}

// ---------- turning it on and off ----------

/** Use the private repo <you>/nest-sync, creating it when it does not exist yet. */
export async function connectSync() {
  const s = getState()
  if (!s.token || !s.tokenLogin) throw new Error('Verify a GitHub token first')
  const r = { owner: s.tokenLogin, repo: REPO_NAME }
  let info
  try {
    info = await gh.getRepo(r)
  } catch (e) {
    if (!(e instanceof gh.GithubError && e.status === 404)) throw e
  }
  info ??= await gh.createPrivateRepo(REPO_NAME, 'NEST: apps, folders and app data, the same on every device')
  if (!info.private) throw new Error(`${info.full_name} is public. Make it private on GitHub first.`)
  setState((st) => ({
    ...st,
    cloud: { repo: { owner: info.owner.login, repo: info.name }, branch: info.default_branch, joined: false },
    apps: Object.fromEntries(
      Object.values(st.apps).map((a) => {
        const codeId = a.kind === 'local' ? a.codeId ?? uid() : a.codeId
        return [a.id, {
          ...a, codeId,
          installedSha: a.kind === 'local' && !a.codeId ? codeId : a.installedSha,
          sync: { enabled: a.kind !== 'web', lastSyncAt: a.sync.lastSyncAt },
        }]
      }),
    ),
  }))
  localStorage.removeItem(BASE_KEY)
  for (const id of Object.keys(getState().apps)) data.forgetSynced(id)
  await syncNow(true)
}

export function disconnectSync() {
  setState((s) => ({ ...s, cloud: undefined }))
  localStorage.removeItem(BASE_KEY)
  setLive((l) => ({ ...l, cloud: undefined }))
}
