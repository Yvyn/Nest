/** Reads and writes one app's user data (its namespaced localStorage + IndexedDB). Prefixes match public/nest-shim.js. */

const prefix = (appId: string) => `nestapp:${appId}:`
const SYNCED_KEY = (appId: string) => `nest:synced:${appId}`

interface IdbIndex {
  name: string
  keyPath: string | string[]
  unique: boolean
  multiEntry: boolean
}
interface IdbStore {
  name: string
  keyPath: string | string[] | null
  autoIncrement: boolean
  indexes: IdbIndex[]
  records: [unknown, unknown][]
}
interface IdbDump {
  name: string
  version: number
  stores: IdbStore[]
}

export interface DataSnapshot {
  format: 1
  app: string
  savedAt: string
  localStorage: Record<string, string>
  indexedDB: IdbDump[]
}

// ---------- value encoding (structured-clone values -> JSON) ----------
type Enc = { $nest: string; v?: unknown }

async function encode(v: unknown): Promise<unknown> {
  if (v === null || typeof v !== 'object') return v
  if (v instanceof Date) return { $nest: 'date', v: v.toISOString() } satisfies Enc
  if (v instanceof Blob) {
    const b = new Uint8Array(await v.arrayBuffer())
    return { $nest: v instanceof File ? 'file' : 'blob', v: { type: v.type, name: (v as File).name, data: toB64(b) } }
  }
  if (v instanceof ArrayBuffer) return { $nest: 'ab', v: toB64(new Uint8Array(v)) }
  if (ArrayBuffer.isView(v)) {
    return { $nest: 'ta', v: { t: v.constructor.name, data: toB64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) } }
  }
  if (v instanceof Map) return { $nest: 'map', v: await Promise.all([...v].map(async ([k, x]) => [await encode(k), await encode(x)])) }
  if (v instanceof Set) return { $nest: 'set', v: await Promise.all([...v].map(encode)) }
  if (Array.isArray(v)) return Promise.all(v.map(encode))
  const out: Record<string, unknown> = {}
  for (const [k, x] of Object.entries(v)) out[k] = await encode(x)
  return out
}

function decode(v: unknown): unknown {
  if (v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map(decode)
  const e = v as Enc
  if (typeof e.$nest === 'string') {
    const x = e.v as never
    switch (e.$nest) {
      case 'date': return new Date(x)
      case 'blob': return new Blob([fromB64((x as { data: string }).data)], { type: (x as { type: string }).type })
      case 'file': {
        const f = x as { data: string; type: string; name: string }
        return new File([fromB64(f.data)], f.name, { type: f.type })
      }
      case 'ab': return fromB64(x).buffer
      case 'ta': {
        const t = x as { t: string; data: string }
        const bytes = fromB64(t.data)
        const C = (globalThis as unknown as Record<string, new (b: ArrayBuffer) => unknown>)[t.t]
        return C ? new C(bytes.buffer) : bytes
      }
      case 'map': return new Map((x as [unknown, unknown][]).map(([k, y]) => [decode(k), decode(y)]))
      case 'set': return new Set((x as unknown[]).map(decode))
    }
  }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decode(x)]))
}

function toB64(b: Uint8Array) {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}
function fromB64(s: string) {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

// ---------- IndexedDB helpers ----------
function openDb(name: string, version?: number, upgrade?: (db: IDBDatabase) => void) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = version ? indexedDB.open(name, version) : indexedDB.open(name)
    r.onupgradeneeded = () => upgrade?.(r.result)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    r.onblocked = () => reject(new Error('The app is still open somewhere. Close it and try again.'))
  })
}

async function appDbNames(appId: string): Promise<string[]> {
  if (!indexedDB.databases) return []
  const p = prefix(appId)
  return (await indexedDB.databases()).map((d) => d.name ?? '').filter((n) => n.startsWith(p))
}

async function dumpDb(fullName: string, appId: string): Promise<IdbDump> {
  const db = await openDb(fullName)
  try {
    const stores: IdbStore[] = []
    for (const name of Array.from(db.objectStoreNames)) {
      const os = db.transaction(name).objectStore(name)
      const indexes = Array.from(os.indexNames).map((n) => {
        const ix = os.index(n)
        return { name: n, keyPath: ix.keyPath, unique: ix.unique, multiEntry: ix.multiEntry }
      })
      const records: [unknown, unknown][] = []
      await new Promise<void>((resolve, reject) => {
        const c = db.transaction(name).objectStore(name).openCursor()
        c.onsuccess = () => {
          const cur = c.result
          if (!cur) return resolve()
          records.push([cur.primaryKey, cur.value])
          cur.continue()
        }
        c.onerror = () => reject(c.error)
      })
      const enc: [unknown, unknown][] = []
      for (const [k, v] of records) enc.push([await encode(k), await encode(v)])
      stores.push({ name, keyPath: os.keyPath, autoIncrement: os.autoIncrement, indexes, records: enc })
    }
    return { name: fullName.slice(prefix(appId).length), version: db.version, stores }
  } finally {
    db.close()
  }
}

// ---------- public API ----------
export async function snapshot(appId: string, appName: string): Promise<DataSnapshot> {
  const p = prefix(appId)
  const ls: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith(p)) ls[k.slice(p.length)] = localStorage.getItem(k) ?? ''
  }
  const dbs: IdbDump[] = []
  for (const n of await appDbNames(appId)) dbs.push(await dumpDb(n, appId))
  return { format: 1, app: appName, savedAt: new Date().toISOString(), localStorage: ls, indexedDB: dbs }
}

/** Replace the app's local data with a snapshot. The app must not be running. */
export async function restore(appId: string, snap: DataSnapshot) {
  await clearData(appId)
  const p = prefix(appId)
  for (const [k, v] of Object.entries(snap.localStorage ?? {})) localStorage.setItem(p + k, v)
  for (const d of snap.indexedDB ?? []) {
    const db = await openDb(p + d.name, d.version, (db) => {
      for (const s of d.stores) {
        const os = db.createObjectStore(s.name, { keyPath: s.keyPath ?? undefined, autoIncrement: s.autoIncrement })
        for (const ix of s.indexes) os.createIndex(ix.name, ix.keyPath, { unique: ix.unique, multiEntry: ix.multiEntry })
      }
    })
    try {
      for (const s of d.stores) {
        const tx = db.transaction(s.name, 'readwrite')
        const os = tx.objectStore(s.name)
        for (const [k, v] of s.records) {
          if (os.keyPath === null) os.put(decode(v), decode(k) as IDBValidKey)
          else os.put(decode(v))
        }
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        })
      }
    } finally {
      db.close()
    }
  }
}

export async function clearData(appId: string) {
  const p = prefix(appId)
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith(p)) keys.push(k)
  }
  keys.forEach((k) => localStorage.removeItem(k))
  for (const n of await appDbNames(appId)) {
    await new Promise<void>((resolve, reject) => {
      const r = indexedDB.deleteDatabase(n)
      r.onsuccess = () => resolve()
      r.onerror = () => reject(r.error)
      r.onblocked = () => reject(new Error('The app is still open. Close it and try again.'))
    })
  }
}

// ---------- change tracking ----------
function hash(s: string) {
  let h1 = 0xdeadbeef ^ s.length, h2 = 0x41c6ce57 ^ s.length
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36)
}

/** One hash per localStorage key and per IndexedDB record. */
function fingerprint(snap: DataSnapshot): Record<string, string> {
  const fp: Record<string, string> = {}
  for (const [k, v] of Object.entries(snap.localStorage)) fp['ls:' + k] = hash(v)
  for (const d of snap.indexedDB)
    for (const s of d.stores)
      for (const [k, v] of s.records) fp[`idb:${d.name}/${s.name}/${JSON.stringify(k)}`] = hash(JSON.stringify(v))
  return fp
}

export function markSynced(appId: string, snap: DataSnapshot) {
  localStorage.setItem(SYNCED_KEY(appId), JSON.stringify(fingerprint(snap)))
}

/** Number of keys/records added, changed or removed since the last Pull/Push. */
export async function countPending(appId: string, appName: string): Promise<number> {
  const now = fingerprint(await snapshot(appId, appName))
  let base: Record<string, string> = {}
  try {
    base = JSON.parse(localStorage.getItem(SYNCED_KEY(appId)) ?? '{}')
  } catch {
    /* none */
  }
  let n = 0
  for (const k of Object.keys(now)) if (now[k] !== base[k]) n++
  for (const k of Object.keys(base)) if (!(k in now)) n++
  return n
}

export function forgetSynced(appId: string) {
  localStorage.removeItem(SYNCED_KEY(appId))
}
