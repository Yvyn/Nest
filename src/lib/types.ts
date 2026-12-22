export type AppKind = 'github' | 'local' | 'web'
export type Channel = 'release' | 'branch'

export interface RepoRef {
  owner: string
  repo: string
}

export interface GithubSource extends RepoRef {
  private: boolean
  defaultBranch: string
  /** folder inside the repo that holds index.html ('' = repo root) */
  root: string
  /** ref the root was found on, when it is not the channel's ref (e.g. gh-pages) */
  pinnedBranch?: string
  latestRelease?: string
  latestSha?: string
  framework?: string
}

export interface NestApp {
  id: string
  name: string
  kind: AppKind
  /** Material Symbols name used when there is no image icon */
  symbol: string
  /** data: URL taken from the app's own favicon, if any */
  iconData?: string
  /** web page URL (kind 'web') */
  url?: string
  /** desktop: a local dev server NEST starts itself when the page does not answer */
  server?: { dir: string; command: string }
  /** desktop, local apps: the build folder on this computer the app is updated from, and the build installed */
  build?: { dir: string; stamp?: string }
  github?: GithubSource
  channel: Channel
  /** human version of installed code: tag, or branch@sha */
  version?: string
  installedSha?: string
  updateAvailable?: string
  lastUpdateCheck?: number
  /** local apps: id of the code version, so other devices know when to fetch it from the sync repo */
  codeId?: string
  sync: {
    enabled: boolean
    /** old per-app data repo (before the shared sync repo); no longer used */
    repo?: RepoRef
    /** blob sha of apps/<id>/data.json in the sync repo at the last sync */
    remoteSha?: string
    lastSyncAt?: number
    /** when this device's data first differed from the last sync */
    dirtyAt?: number
  }
  addedAt: number
}

export interface Folder {
  id: string
  name: string
  appIds: string[]
}

export type Tab =
  | { key: string; type: 'app'; appId: string }
  | { key: string; type: 'add' }
  | { key: string; type: 'appSettings'; appId: string }
  | { key: string; type: 'global' }
  | { key: string; type: 'tabs' }
  /** an empty "new tab" showing the launcher; opening something from it replaces it */
  | { key: string; type: 'home' }
  /** a page an app opened in a new window/tab */
  | { key: string; type: 'web'; url: string; title?: string; partition?: string }

export interface NestState {
  apps: Record<string, NestApp>
  folders: Record<string, Folder>
  /** top-level order of app ids and folder ids */
  home: string[]
  token: string
  tokenLogin?: string
  /** the one private repo that keeps apps, folders and app data the same on every device */
  cloud?: Cloud
  tabs: Tab[]
  /** key of the active tab, or null for the launcher */
  active: string | null
}

export interface Cloud {
  repo: RepoRef
  branch: string
  /** commit this device last synced with */
  head?: string
  lastAt?: number
  /** false until the first sync on this device finished (the repo's data wins then) */
  joined: boolean
}
