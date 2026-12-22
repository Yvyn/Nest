import type { NestVersion } from './platform'
import { useSyncExternalStore } from 'react'
import type { Folder, NestApp, NestState, Tab } from './types'

const KEY = 'nest:state:v1'

function load(): NestState {
  const empty: NestState = { apps: {}, folders: {}, home: [], token: '', tabs: [], active: null }
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return empty
    const s = { ...empty, ...JSON.parse(raw) } as NestState
    // only app tabs survive a restart
    s.tabs = s.tabs.filter((t) => t.type === 'app' && s.apps[t.appId])
    if (!s.tabs.some((t) => t.key === s.active)) s.active = null
    return s
  } catch {
    return empty
  }
}

/** Session-only state: not persisted. */
export interface Live {
  pending: Record<string, number>
  busy: Record<string, string | undefined>
  reload: Record<string, number>
  suspended: Record<string, boolean>
  /** find-in-page bar: when it was last asked for */
  find?: number
  /** what the settings page shows */
  settings: { section: 'general' | 'apps'; appId?: string }
  toast?: { text: string; tone: 'ok' | 'error' | 'info'; at: number }
  /** desktop app: NEST's own version and whether a newer one is published */
  /** device sync: what it is doing now */
  cloud?: { syncing: boolean; error?: string }
  self?: { current?: NestVersion | null; latest?: NestVersion; available: boolean; checking?: boolean; installing?: boolean }
}

let state = load()
let live: Live = { pending: {}, busy: {}, reload: {}, suspended: {}, settings: { section: 'general' } }
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export function getState() {
  return state
}
export function getLive() {
  return live
}

export function setState(fn: (s: NestState) => NestState) {
  state = fn(state)
  localStorage.setItem(KEY, JSON.stringify(state))
  emit()
}
export function setLive(fn: (l: Live) => Live) {
  live = fn(live)
  emit()
}

export const subscribe = (f: () => void) => {
  subs.add(f)
  return () => subs.delete(f)
}
export function useNest() {
  return useSyncExternalStore(subscribe, getState)
}
export function useLive() {
  return useSyncExternalStore(subscribe, getLive)
}

export const uid = () => Math.random().toString(36).slice(2, 10)

// ---------- toasts / busy ----------
export function toast(text: string, tone: 'ok' | 'error' | 'info' = 'info') {
  setLive((l) => ({ ...l, toast: { text, tone, at: Date.now() } }))
}
export async function withBusy<T>(appId: string, label: string, fn: () => Promise<T>): Promise<T | undefined> {
  setLive((l) => ({ ...l, busy: { ...l.busy, [appId]: label } }))
  try {
    return await fn()
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error')
    return undefined
  } finally {
    setLive((l) => ({ ...l, busy: { ...l.busy, [appId]: undefined } }))
  }
}

// ---------- apps ----------
export function addApp(app: NestApp) {
  setState((s) => ({ ...s, apps: { ...s.apps, [app.id]: app }, home: [...s.home, app.id] }))
}
export function updateApp(id: string, patch: Partial<NestApp>) {
  setState((s) => (s.apps[id] ? { ...s, apps: { ...s.apps, [id]: { ...s.apps[id], ...patch } } } : s))
}
export function removeAppFromState(id: string) {
  setState((s) => {
    const apps = { ...s.apps }
    delete apps[id]
    const folders = cleanFolders(
      Object.fromEntries(Object.entries(s.folders).map(([k, f]) => [k, { ...f, appIds: f.appIds.filter((a) => a !== id) }])),
    )
    const tabs = s.tabs.filter((t) => !('appId' in t) || t.appId !== id)
    return {
      ...s,
      apps,
      folders,
      home: s.home.filter((h) => h !== id && (!s.folders[h] || folders[h])),
      tabs,
      active: tabs.some((t) => t.key === s.active) ? s.active : null,
    }
  })
}

// ---------- folders ----------
function cleanFolders(folders: Record<string, Folder>) {
  return Object.fromEntries(Object.entries(folders).filter(([, f]) => f.appIds.length > 0))
}

export function folderOf(s: NestState, appId: string): Folder | undefined {
  return Object.values(s.folders).find((f) => f.appIds.includes(appId))
}

/** Move an app to a folder (by id), a new folder (by name), or back to the home grid (null). */
export function moveApp(appId: string, target: { folderId: string } | { newFolder: string } | null) {
  setState((s) => {
    let folders: Record<string, Folder> = Object.fromEntries(
      Object.entries(s.folders).map(([k, f]) => [k, { ...f, appIds: f.appIds.filter((a) => a !== appId) }]),
    )
    let home = s.home.filter((h) => h !== appId)
    const oldFolder = folderOf(s, appId)
    const at = oldFolder ? home.indexOf(oldFolder.id) : s.home.indexOf(appId)
    if (target === null) {
      home.splice(at < 0 ? home.length : oldFolder ? at + 1 : at, 0, appId)
    } else if ('folderId' in target) {
      folders[target.folderId].appIds.push(appId)
    } else {
      const id = 'f_' + uid()
      folders[id] = { id, name: target.newFolder, appIds: [appId] }
      home.splice(at < 0 ? home.length : at, 0, id)
    }
    folders = cleanFolders(folders)
    home = home.filter((h) => s.apps[h] || folders[h])
    return { ...s, folders, home }
  })
}

/** Drop app `dragId` onto item `targetId` (an app or folder) on the home grid. */
export function dropOn(dragId: string, targetId: string) {
  if (dragId === targetId) return
  const s = getState()
  if (s.folders[targetId]) return moveApp(dragId, { folderId: targetId })
  if (!s.apps[targetId] || folderOf(s, targetId)) return
  setState((st) => {
    const id = 'f_' + uid()
    const folders = Object.fromEntries(
      Object.entries(st.folders).map(([k, f]) => [k, { ...f, appIds: f.appIds.filter((a) => a !== dragId) }]),
    )
    folders[id] = { id, name: 'Folder', appIds: [targetId, dragId] }
    const clean = cleanFolders(folders)
    const home = st.home.map((h) => (h === targetId ? id : h)).filter((h) => h !== dragId && (st.apps[h] || clean[h]))
    return { ...st, folders: clean, home }
  })
}

export function renameFolder(id: string, name: string) {
  setState((s) => ({ ...s, folders: { ...s.folders, [id]: { ...s.folders[id], name } } }))
}

// ---------- tabs ----------
type NewTab = Tab extends infer T ? (T extends Tab ? Omit<T, 'key'> & { key?: string } : never) : never

export function openTab(tab: NewTab) {
  setState((s) => {
    const key =
      tab.key ?? (tab.type === 'app' || tab.type === 'appSettings' ? `${tab.type}:${(tab as unknown as { appId: string }).appId}` : tab.type)
    // a "new tab" is replaced by whatever is opened from it
    const cur = s.tabs.find((t) => t.key === s.active)
    let tabs = s.tabs
    if (cur?.type === 'home' && tab.type !== 'home') {
      const i = tabs.indexOf(cur)
      tabs = tabs.filter((t) => t !== cur)
      if (!tabs.some((t) => t.key === key)) tabs = [...tabs.slice(0, i), { ...tab, key } as Tab, ...tabs.slice(i)]
      return { ...s, tabs, active: key }
    }
    const exists = tabs.find((t) => t.key === key)
    return exists ? { ...s, active: key } : { ...s, tabs: [...tabs, { ...tab, key } as Tab], active: key }
  })
}
export function showSettings(section: 'general' | 'apps', appId?: string) {
  setLive((l) => ({ ...l, settings: { section, appId } }))
}
/** The Settings button always starts at the general settings. */
export function openSettings() {
  showSettings('general')
  openTab({ type: 'global' })
}
export function newTab() {
  openTab({ type: 'home', key: `home:${Date.now()}` })
}
/** background: open it without leaving the current tab (Cmd+click) */
/** partition: the web storage of the app that opened the page, so it keeps that app's sign-in and data */
export function openWebTab(url: string, background = false, partition?: string) {
  const key = `web:${uid()}`
  const tab = { type: 'web' as const, url, key, ...(partition ? { partition } : {}) }
  if (background) setState((s) => ({ ...s, tabs: [...s.tabs, tab] }))
  else openTab(tab)
}
/** Closed apps and pages of this session, last one at the end. */
const closed: { tab: Tab; at: number }[] = []
/** Bring back the last closed tab at its old place; returns its key. */
export function reopenTab(): string | undefined {
  for (let c = closed.pop(); c; c = closed.pop()) {
    const { tab, at } = c
    if ('appId' in tab && !state.apps[tab.appId]) continue
    setState((s) => ({ ...s, tabs: [...s.tabs.slice(0, at), tab, ...s.tabs.slice(at)], active: tab.key }))
    return tab.key
  }
}
export function setTabTitle(key: string, title: string) {
  setState((s) => ({ ...s, tabs: s.tabs.map((t) => (t.key === key && t.type === 'web' && t.title !== title ? { ...t, title } : t)) }))
}
export function closeTab(key: string) {
  const at = state.tabs.findIndex((t) => t.key === key)
  const tab = state.tabs[at]
  if (tab?.type === 'app' || tab?.type === 'web') closed.push({ tab, at })
  setState((s) => {
    const i = s.tabs.findIndex((t) => t.key === key)
    const tabs = s.tabs.filter((t) => t.key !== key)
    let active = s.active
    if (active === key) active = tabs[Math.min(i, tabs.length - 1)]?.key ?? null
    return { ...s, tabs, active }
  })
}
export function goHome() {
  setState((s) => ({ ...s, active: null }))
}
export function activate(key: string) {
  setState((s) => ({ ...s, active: key }))
}
export function openApp(appId: string) {
  openTab({ type: 'app', appId, key: `app:${appId}:${Date.now()}` })
}
