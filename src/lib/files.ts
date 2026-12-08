/** App code files in IndexedDB, read by public/sw.js (same db/store names). Never holds user data. */
let dbp: Promise<IDBDatabase> | undefined

function db() {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('nest-files', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('files')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbp
}

function done(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Saving files was aborted (storage full?)'))
  })
}

export type FileMap = Map<string, Uint8Array>

/** Replace all code files of an app. */
export async function writeAppFiles(appId: string, files: FileMap) {
  const d = await db()
  const tx = d.transaction('files', 'readwrite')
  const store = tx.objectStore('files')
  store.delete(IDBKeyRange.bound(appId + '/', appId + '/￿'))
  for (const [path, data] of files) {
    store.put(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), `${appId}/${path}`)
  }
  await done(tx)
}

export async function deleteAppFiles(appId: string) {
  const d = await db()
  const tx = d.transaction('files', 'readwrite')
  tx.objectStore('files').delete(IDBKeyRange.bound(appId + '/', appId + '/￿'))
  await done(tx)
}

/** All code files of an app. */
export async function readAppFiles(appId: string): Promise<FileMap> {
  const d = await db()
  const tx = d.transaction('files', 'readonly')
  const range = IDBKeyRange.bound(appId + '/', appId + '/\uffff')
  const store = tx.objectStore('files')
  const [keys, values] = await Promise.all(
    [store.getAllKeys(range), store.getAll(range)].map(
      (req) => new Promise<unknown[]>((resolve, reject) => ((req.onsuccess = () => resolve(req.result)), (req.onerror = () => reject(req.error)))),
    ),
  )
  const files: FileMap = new Map()
  keys.forEach((k, i) => files.set(String(k).slice(appId.length + 1), new Uint8Array(values[i] as ArrayBuffer)))
  return files
}
