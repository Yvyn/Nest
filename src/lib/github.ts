import { getState } from './store'
import type { FileMap } from './files'
import type { RepoRef } from './types'

const API = 'https://api.github.com'

export class GithubError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

export async function gh<T = unknown>(path: string, init: RequestInit = {}, token = getState().token): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(init.headers as Record<string, string>),
  }
  if (token) headers.Authorization = `Bearer ${token}`
  if (init.body) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch(API + path, { ...init, headers, cache: 'no-store' })
  } catch {
    throw new GithubError('No connection to GitHub', 0)
  }
  if (!res.ok) {
    let msg = res.statusText
    try {
      msg = ((await res.json()) as { message?: string }).message ?? msg
    } catch {
      /* not json */
    }
    if (res.status === 404) msg = token ? 'Not found (or the token has no access to it)' : 'Not found. Private repo? Add a GitHub token in Global Settings.'
    if (res.status === 401) msg = 'GitHub token is invalid or expired'
    if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')
      msg = token ? 'GitHub rate limit reached, try later' : 'GitHub rate limit reached. Add a token in Global Settings.'
    throw new GithubError(msg, res.status)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/** Accepts github.com URLs, "owner/repo", with or without .git and extra path. */
export function parseRepoUrl(input: string): RepoRef | null {
  const s = input.trim().replace(/\.git$/, '').replace(/\/+$/, '')
  const m = s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)/i) ?? s.match(/^([\w.-]+)\/([\w.-]+)$/)
  return m ? { owner: m[1], repo: m[2] } : null
}

export const repoUrl = (r: RepoRef) => `https://github.com/${r.owner}/${r.repo}`

interface RepoInfo {
  name: string
  full_name: string
  private: boolean
  default_branch: string
  description: string | null
  owner: { login: string }
}

export async function getRepo(r: RepoRef) {
  return gh<RepoInfo>(`/repos/${r.owner}/${r.repo}`)
}

export async function latestRelease(r: RepoRef): Promise<string | undefined> {
  try {
    const rel = await gh<{ tag_name: string }>(`/repos/${r.owner}/${r.repo}/releases/latest`)
    return rel.tag_name
  } catch (e) {
    if (e instanceof GithubError && e.status === 404) return undefined
    throw e
  }
}

export async function branchSha(r: RepoRef, branch: string): Promise<string | undefined> {
  try {
    const c = await gh<{ sha: string }>(`/repos/${r.owner}/${r.repo}/commits/${encodeURIComponent(branch)}`)
    return c.sha
  } catch (e) {
    if (e instanceof GithubError && (e.status === 404 || e.status === 422)) return undefined
    throw e
  }
}

export interface TreeEntry {
  path: string
  type: 'blob' | 'tree' | 'commit'
  sha: string
  size?: number
}

export async function tree(r: RepoRef, ref: string) {
  const t = await gh<{ tree: TreeEntry[]; truncated: boolean }>(
    `/repos/${r.owner}/${r.repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
  )
  return t.tree.filter((e) => e.type === 'blob')
}

const ROOT_PREFERENCE = ['dist', 'docs', 'build', 'out', 'public', 'site', 'www', 'web', 'app', '']

export interface RootPick {
  root: string
  framework: string
  needsBuild: boolean
}

/** Decide which folder of the repo is the runnable web app. */
export function pickRoot(paths: string[], readText?: (p: string) => string | undefined): RootPick {
  const has = (p: string) => paths.includes(p)
  const isNode = has('package.json')
  const bundler = paths.find((p) => /^(vite|webpack|next|nuxt|svelte|astro|remix)\.config\.[cm]?[jt]s$/.test(p))
  const deps = isNode && readText ? readText('package.json') ?? '' : ''
  const framework =
    /"next"/.test(deps) ? 'Next.js' :
    /"react"/.test(deps) ? (bundler?.startsWith('vite') ? 'Vite + React' : 'React') :
    /"vue"/.test(deps) ? 'Vue' :
    /"svelte"/.test(deps) ? 'Svelte' :
    bundler?.startsWith('vite') ? 'Vite' :
    isNode ? 'Node project' : 'Static HTML'

  const indexes = paths.filter((p) => /(^|\/)index\.html?$/i.test(p) && !p.includes('node_modules/'))
  const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
  const dirs = indexes.map(dirOf)

  // A root index.html that loads /src/*.tsx needs a build first.
  const rootIsSource = (d: string) => {
    if (d !== '' && d !== 'public') return false
    if (!isNode) return false
    const html = readText?.(indexes.find((p) => dirOf(p) === d) ?? '') ?? ''
    return /src=["']\/?src\//.test(html) || d === 'public' || !!bundler
  }

  for (const pref of ROOT_PREFERENCE) {
    if (dirs.includes(pref) && !rootIsSource(pref)) return { root: pref, framework, needsBuild: false }
  }
  const other = dirs.filter((d) => !rootIsSource(d)).sort((a, b) => a.split('/').length - b.split('/').length)[0]
  if (other !== undefined) return { root: other, framework, needsBuild: false }
  return { root: '', framework, needsBuild: true }
}

function b64ToBytes(b64: string) {
  const bin = atob(b64.replace(/\n/g, ''))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export interface Snapshot {
  ref: string
  sha: string
  root: string
  framework: string
  /** set when the code came from gh-pages instead of the asked ref */
  pinnedBranch?: string
  files: FileMap
}

const MAX_FILES = 3000
const MAX_BYTES = 150 * 1024 * 1024

/** Download the runnable web root of a repo at a ref (tag or branch). Falls back to gh-pages for source-only repos. */
export async function downloadApp(r: RepoRef, ref: string, onProgress?: (done: number, total: number) => void): Promise<Snapshot> {
  const sha = (await branchSha(r, ref)) ?? ref
  const entries = await tree(r, sha)
  const small = new Map<string, string>()
  const readText = (p: string) => small.get(p)
  const candidates = ['package.json', ...entries.filter((e) => /(^|\/)index\.html?$/i.test(e.path) && e.path.split('/').length <= 2).map((e) => e.path)]
  await Promise.all(
    candidates
      .filter((p) => entries.some((e) => e.path === p))
      .map(async (p) => small.set(p, new TextDecoder().decode(await blob(r, sha, entries.find((e) => e.path === p)!)))),
  )
  const pick = pickRoot(
    entries.map((e) => e.path),
    readText,
  )
  if (pick.needsBuild) {
    const pagesSha = ref !== 'gh-pages' ? await branchSha(r, 'gh-pages') : undefined
    if (pagesSha) {
      const snap = await downloadApp(r, 'gh-pages', onProgress)
      return { ...snap, framework: pick.framework, pinnedBranch: 'gh-pages' }
    }
    throw new Error(
      `${pick.framework} needs a build step and there is no built version in the repo. Commit a built "dist/" folder or publish to a gh-pages branch.`,
    )
  }
  const prefix = pick.root ? pick.root + '/' : ''
  const wanted = entries.filter((e) => e.path.startsWith(prefix) && !e.path.includes('node_modules/') && !/(^|\/)\.git/.test(e.path))
  if (wanted.length > MAX_FILES) throw new Error(`Too many files (${wanted.length}). NEST takes web apps up to ${MAX_FILES} files.`)
  const bytes = wanted.reduce((n, e) => n + (e.size ?? 0), 0)
  if (bytes > MAX_BYTES) throw new Error('App is too large (over 150 MB).')

  const files: FileMap = new Map()
  let done = 0
  const queue = [...wanted]
  let failed = false
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      try {
        for (let e = queue.shift(); e && !failed; e = queue.shift()) {
          files.set(e.path.slice(prefix.length), await blob(r, sha, e))
          if (!failed) onProgress?.(++done, wanted.length)
        }
      } catch (err) {
        failed = true
        throw err
      }
    }),
  )
  return { ref, sha, root: pick.root, framework: pick.framework, files }
}

/** Public files come straight from raw.githubusercontent.com (no API rate limit); private ones fall back to the API. */
async function blob(r: RepoRef, ref: string, e: TreeEntry) {
  const path = e.path.split('/').map(encodeURIComponent).join('/')
  try {
    const res = await fetch(`https://raw.githubusercontent.com/${r.owner}/${r.repo}/${ref}/${path}`, { cache: 'no-store' })
    if (res.ok) return new Uint8Array(await res.arrayBuffer())
  } catch {
    /* fall back to the API */
  }
  const b = await gh<{ content: string; encoding: string }>(`/repos/${r.owner}/${r.repo}/git/blobs/${e.sha}`)
  return b64ToBytes(b.content)
}

// ---------- contents API (data repos) ----------

export async function readFile(r: RepoRef, path: string): Promise<{ text: string; sha: string } | null> {
  try {
    const f = await gh<{ content: string; sha: string; size: number; download_url: string }>(
      `/repos/${r.owner}/${r.repo}/contents/${path}`,
    )
    let bytes: Uint8Array
    if (f.content) bytes = b64ToBytes(f.content)
    else bytes = b64ToBytes((await gh<{ content: string }>(`/repos/${r.owner}/${r.repo}/git/blobs/${f.sha}`)).content)
    return { text: new TextDecoder().decode(bytes), sha: f.sha }
  } catch (e) {
    if (e instanceof GithubError && e.status === 404) return null
    throw e
  }
}

function textToB64(text: string) {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export async function writeFile(r: RepoRef, path: string, text: string, message: string, sha?: string) {
  const res = await gh<{ content: { sha: string } }>(`/repos/${r.owner}/${r.repo}/contents/${path}`, {
    method: 'PUT',
    body: JSON.stringify({ message, content: textToB64(text), ...(sha ? { sha } : {}) }),
  })
  return res.content.sha
}

export async function createPrivateRepo(name: string, description: string) {
  return gh<RepoInfo>('/user/repos', {
    method: 'POST',
    body: JSON.stringify({ name, description, private: true, auto_init: true }),
  })
}

export async function verifyToken(token: string) {
  const u = await gh<{ login: string }>('/user', {}, token)
  return u.login
}

// ---------- git data API (the sync repo: many files in one commit) ----------

export function bytesToB64(bytes: Uint8Array) {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** Commit sha the branch points at, or undefined when the repo has no commits yet. */
export async function headSha(r: RepoRef, branch: string): Promise<string | undefined> {
  try {
    const ref = await gh<{ object: { sha: string } }>(`/repos/${r.owner}/${r.repo}/git/ref/heads/${encodeURIComponent(branch)}`)
    return ref.object.sha
  } catch (e) {
    if (e instanceof GithubError && (e.status === 404 || e.status === 409)) return undefined
    throw e
  }
}

export async function readBlob(r: RepoRef, sha: string) {
  const b = await gh<{ content: string }>(`/repos/${r.owner}/${r.repo}/git/blobs/${sha}`)
  return b64ToBytes(b.content)
}

/** A file to write (bytes) or delete (null). */
export interface Change {
  path: string
  bytes: Uint8Array | null
}

/** Write and delete files in one commit on top of `parent`. Fails with status 422 if the branch moved meanwhile. */
export async function commitFiles(r: RepoRef, branch: string, parent: string, changes: Change[], message: string) {
  const base = `/repos/${r.owner}/${r.repo}/git`
  const shas = new Map<string, string>()
  const queue = changes.filter((c) => c.bytes)
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        const b = await gh<{ sha: string }>(`${base}/blobs`, { method: 'POST', body: JSON.stringify({ content: bytesToB64(c.bytes!), encoding: 'base64' }) })
        shas.set(c.path, b.sha)
      }
    }),
  )
  const parentCommit = await gh<{ tree: { sha: string } }>(`${base}/commits/${parent}`)
  const t = await gh<{ sha: string }>(`${base}/trees`, {
    method: 'POST',
    body: JSON.stringify({
      base_tree: parentCommit.tree.sha,
      tree: changes.map((c) => ({ path: c.path, mode: '100644', type: 'blob', sha: c.bytes ? shas.get(c.path) : null })),
    }),
  })
  const commit = await gh<{ sha: string }>(`${base}/commits`, { method: 'POST', body: JSON.stringify({ message, tree: t.sha, parents: [parent] }) })
  await gh(`${base}/refs/heads/${encodeURIComponent(branch)}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) })
  return { commit: commit.sha, blobs: shas }
}
