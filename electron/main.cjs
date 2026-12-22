// NEST desktop: serves the built web app on a fixed local port (so the service worker
// and app data keep the same origin between launches) and opens it in a window.
const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell, webContents } = require('electron')
const http = require('http')
const fs = require('fs')
const path = require('path')

// Run from the project (not the installed app): own data folder and port, so it never touches
// the installed NEST and both can be open at once.
const DEV = !app.isPackaged
if (DEV) app.setPath('userData', path.join(app.getPath('appData'), 'nest-dev'))
const PORT = DEV ? 47822 : 47821
const DIST = path.join(__dirname, '..', 'dist')
const { unzipSync } = require('fflate')
const UPDATE_URL = process.env.NEST_UPDATE_URL || require('../package.json').nest?.updateUrl
// NEST's web files: the bundled build, or a newer one the user installed from GitHub
const APP_DIR = () => path.join(app.getPath('userData'), 'app')
let ROOT = DIST
const DEV_URL = process.env.NEST_DEV_URL
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
}

const MIGRATE_PATH = '/__nest-migrate'
function serve() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = decodeURIComponent((req.url || '/').split('?')[0])
      // a page sent from outside (a script, another program): POST /__nest/open?url=… with the header X-Nest.
      // The header keeps web pages out: a browser can't send it to another site without asking first.
      if (url === '/__nest/open') {
        if (req.method !== 'POST' || !req.headers['x-nest']) return res.writeHead(403).end()
        const target = new URL(req.url, 'http://x').searchParams.get('url') || ''
        return res.writeHead(openFromOutside(target) ? 204 : 400).end()
      }
      // blank page used only by the one-time data move (it must not run NEST itself)
      if (url === MIGRATE_PATH) return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>.</title>')
      const root = ROOT
      let file = path.normalize(path.join(root, url))
      if (!file.startsWith(root)) return res.writeHead(403).end()
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html')
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'Service-Worker-Allowed': '/',
      })
      fs.createReadStream(file).pipe(res)
    })
    server.once('error', reject)
    server.listen(PORT, '127.0.0.1', () => resolve())
  })
}

// ---------- updates of NEST itself: checked automatically, installed only when the user clicks ----------
function readVersion(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8'))
  } catch {
    return null
  }
}
/** Use the downloaded build if it is newer than the one inside the app (a reinstalled .dmg may be newer). */
function pickRoot() {
  const dl = readVersion(APP_DIR())
  const bundled = readVersion(DIST)
  ROOT = dl && fs.existsSync(path.join(APP_DIR(), 'index.html')) && (!bundled || dl.built > bundled.built) ? APP_DIR() : DIST
}

// NEST's service worker opens the page from its cache first, so after an update it would show the old NEST once more.
// Only cached files are dropped: apps and their data live elsewhere.
const SHOWN_FILE = () => path.join(app.getPath('userData'), 'shown-version')
async function dropOldPage() {
  const now = readVersion(ROOT)?.built ?? ''
  let shown = null
  try {
    shown = fs.readFileSync(SHOWN_FILE(), 'utf8')
  } catch {}
  if (now === shown) return
  try {
    await session.defaultSession.clearStorageData({ origin: `http://localhost:${PORT}`, storages: ['cachestorage'] })
    fs.writeFileSync(SHOWN_FILE(), now)
  } catch (e) {
    console.error('Could not drop the cached page', e)
  }
}

// fingerprint of this app's own code (written at build time); missing when run from the project
const SHELL = (() => {
  try {
    return require('./shell.json').shell
  } catch {
    return null
  }
})()
// the running NEST.app, if it can replace itself (a packaged Mac app)
const APP_BUNDLE = app.isPackaged && process.platform === 'darwin' ? path.resolve(process.execPath, '../../..') : null
let latestSeen = null
/** The whole app has to be replaced, not only the web files. */
const needsFullUpdate = (latest) => !!(APP_BUNDLE && SHELL && latest?.shell && latest.shell !== SHELL)

ipcMain.handle('nest:update-check', async () => {
  const current = readVersion(ROOT)
  if (!UPDATE_URL) return { current, available: false }
  const res = await fetch(UPDATE_URL + 'version.json', { cache: 'no-store' })
  if (!res.ok) throw new Error('Could not check for updates')
  const latest = (latestSeen = await res.json())
  return { current, latest, available: !current || latest.built > current.built || needsFullUpdate(latest) }
})

/** Download the new NEST.app, swap it in after this one quits, and start it. Data lives elsewhere and stays. */
async function installFullUpdate() {
  const { execFile, spawn } = require('child_process')
  const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, (err) => (err ? no(err) : ok())))
  try {
    fs.accessSync(path.dirname(APP_BUNDLE), fs.constants.W_OK)
  } catch {
    throw new Error(`NEST cannot update itself in ${path.dirname(APP_BUNDLE)}. Install the new version from the .dmg.`)
  }
  const res = await fetch(UPDATE_URL + `NEST-${process.arch}.zip`, { cache: 'no-store' })
  if (!res.ok) throw new Error('Download failed')
  const work = path.join(app.getPath('temp'), 'nest-update')
  fs.rmSync(work, { recursive: true, force: true })
  fs.mkdirSync(work, { recursive: true })
  const zip = path.join(work, 'NEST.zip')
  fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()))
  await run('/usr/bin/ditto', ['-x', '-k', zip, work]) // keeps the symlinks inside the .app
  const next = path.join(work, 'NEST.app')
  if (!fs.existsSync(path.join(next, 'Contents', 'MacOS'))) throw new Error('The downloaded update is broken')
  // runs after NEST quits: keep the old app until the new one is in place, put it back if anything fails
  const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`
  const script = `
    while kill -0 ${process.pid} 2>/dev/null; do sleep 0.2; done
    xattr -cr ${q(next)} 2>/dev/null
    if mv ${q(APP_BUNDLE)} ${q(APP_BUNDLE + '.old')}; then
      if mv ${q(next)} ${q(APP_BUNDLE)}; then rm -rf ${q(APP_BUNDLE + '.old')}; else mv ${q(APP_BUNDLE + '.old')} ${q(APP_BUNDLE)}; fi
    fi
    open ${q(APP_BUNDLE)}
    rm -rf ${q(work)}`
  spawn('/bin/sh', ['-c', script], { detached: true, stdio: 'ignore' }).unref()
  app.quit()
}

ipcMain.handle('nest:update-install', async (e) => {
  if (needsFullUpdate(latestSeen)) return installFullUpdate()
  const res = await fetch(UPDATE_URL + 'nest-desktop.zip', { cache: 'no-store' })
  if (!res.ok) throw new Error('Download failed')
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()))
  if (!files['index.html'] || !files['version.json']) throw new Error('The downloaded update is broken')
  const next = APP_DIR() + '.new'
  fs.rmSync(next, { recursive: true, force: true })
  for (const [name, bytes] of Object.entries(files)) {
    if (name.endsWith('/')) continue
    const out = path.normalize(path.join(next, name))
    if (!out.startsWith(next + path.sep)) continue
    fs.mkdirSync(path.dirname(out), { recursive: true })
    fs.writeFileSync(out, bytes)
  }
  fs.rmSync(APP_DIR(), { recursive: true, force: true })
  fs.renameSync(next, APP_DIR())
  ROOT = APP_DIR()
  await dropOldPage()
  e.sender.reloadIgnoringCache()
})

// ---------- one-time move of the user's data from http://127.0.0.1 to http://localhost ----------
// The browser treats them as different sites, so without this NEST would start empty.
const MIGRATED_FILE = () => path.join(app.getPath('userData'), 'migrated-to-localhost')

// runs inside the old page: every localStorage key and every IndexedDB database
const DUMP_JS = `(async () => {
  const enc = async (v) => {
    if (v instanceof Blob) return { __nestBlob: true, type: v.type, name: v instanceof File ? v.name : null, bytes: new Uint8Array(await v.arrayBuffer()) }
    if (Array.isArray(v)) return Promise.all(v.map(enc))
    if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
      const o = {}
      for (const k of Object.keys(v)) o[k] = await enc(v[k])
      return o
    }
    return v
  }
  const ls = {}
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); ls[k] = localStorage.getItem(k) }
  const dbs = []
  for (const { name } of await indexedDB.databases()) {
    if (!name) continue
    const db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
    const stores = []
    for (const s of Array.from(db.objectStoreNames)) {
      const os = db.transaction(s).objectStore(s)
      const indexes = Array.from(os.indexNames).map((n) => { const ix = os.index(n); return { name: n, keyPath: ix.keyPath, unique: ix.unique, multiEntry: ix.multiEntry } })
      const records = await new Promise((ok, no) => {
        const out = []
        const c = db.transaction(s).objectStore(s).openCursor()
        c.onsuccess = () => { const cur = c.result; if (!cur) return ok(out); out.push([cur.primaryKey, cur.value]); cur.continue() }
        c.onerror = () => no(c.error)
      })
      for (const r of records) r[1] = await enc(r[1])
      stores.push({ name: s, keyPath: os.keyPath, autoIncrement: os.autoIncrement, indexes, records })
    }
    dbs.push({ name, version: db.version, stores })
    db.close()
  }
  return { ls, dbs }
})()`

// runs inside the new page: writes the dump back
const LOAD_JS = `(async () => {
  const dump = await window.nestMigrate.take()
  const dec = (v) => {
    if (v && v.__nestBlob) return v.name != null ? new File([v.bytes], v.name, { type: v.type }) : new Blob([v.bytes], { type: v.type })
    if (Array.isArray(v)) return v.map(dec)
    if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) { for (const k of Object.keys(v)) v[k] = dec(v[k]) }
    return v
  }
  for (const [k, v] of Object.entries(dump.ls)) localStorage.setItem(k, v)
  for (const d of dump.dbs) {
    await new Promise((ok, no) => indexedDB.deleteDatabase(d.name).onsuccess = ok)
    const db = await new Promise((ok, no) => {
      const r = indexedDB.open(d.name, d.version)
      r.onupgradeneeded = () => {
        for (const s of d.stores) {
          const os = r.result.createObjectStore(s.name, { keyPath: s.keyPath ?? undefined, autoIncrement: s.autoIncrement })
          for (const ix of s.indexes) os.createIndex(ix.name, ix.keyPath, { unique: ix.unique, multiEntry: ix.multiEntry })
        }
      }
      r.onsuccess = () => ok(r.result)
      r.onerror = () => no(r.error)
    })
    for (const s of d.stores) {
      if (!s.records.length) continue
      await new Promise((ok, no) => {
        const tx = db.transaction(s.name, 'readwrite')
        const os = tx.objectStore(s.name)
        for (const [k, v] of s.records) s.keyPath != null ? os.put(dec(v)) : os.put(dec(v), k)
        tx.oncomplete = ok
        tx.onerror = tx.onabort = () => no(tx.error)
      })
    }
    db.close()
  }
})()`

async function migrateToLocalhost() {
  if (fs.existsSync(MIGRATED_FILE())) return
  let dump = null
  ipcMain.handle('nest:migrate-take', () => dump)
  const win = new BrowserWindow({
    show: false,
    webPreferences: { preload: path.join(__dirname, 'migrate-preload.cjs'), contextIsolation: true, nodeIntegration: false },
  })
  try {
    await win.loadURL(`http://127.0.0.1:${PORT}${MIGRATE_PATH}`)
    dump = await win.webContents.executeJavaScript(DUMP_JS)
    if (Object.keys(dump.ls).length || dump.dbs.length) {
      await win.loadURL(`http://localhost:${PORT}${MIGRATE_PATH}`)
      await win.webContents.executeJavaScript(LOAD_JS)
    }
    fs.writeFileSync(MIGRATED_FILE(), new Date().toISOString())
  } catch (e) {
    console.error('Moving data to localhost failed; will try again next launch', e)
  } finally {
    ipcMain.removeHandler('nest:migrate-take')
    win.destroy()
  }
}

// window size/position is remembered between launches; first launch fills the screen
const BOUNDS_FILE = () => path.join(app.getPath('userData'), 'window.json')
function loadBounds() {
  try {
    return JSON.parse(fs.readFileSync(BOUNDS_FILE(), 'utf8'))
  } catch {
    return null
  }
}
function saveBounds(win) {
  try {
    fs.writeFileSync(BOUNDS_FILE(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }))
  } catch {}
}

// ---------- pages sent from outside: `open -a NEST <link>`, a link given at launch, or POST /__nest/open ----------
const waiting = [] // links that came before NEST's page was ready
let pageReady = false
/** Opens an http(s) link in a NEST tab; false if it is not one. */
function openFromOutside(url) {
  if (!/^https?:\/\//i.test(String(url))) return false
  if (!mainWin || !pageReady) waiting.push(url)
  else {
    mainWin.webContents.send('nest:open-tab', url, false)
    if (mainWin.isMinimized()) mainWin.restore()
    mainWin.show()
    mainWin.focus()
  }
  return true
}
const linksIn = (argv) => argv.filter((a) => /^https?:\/\//i.test(a))
// macOS sends it before the app is ready too, so it is listened for right away
app.on('open-url', (e, url) => {
  e.preventDefault()
  openFromOutside(url)
})

let mainWin = null
function createWindow(url) {
  const saved = loadBounds()
  const win = new BrowserWindow({
    width: saved?.width ?? 1320,
    height: saved?.height ?? 860,
    ...(saved ? { x: saved.x, y: saved.y } : {}),
    show: false,
    minWidth: 420,
    minHeight: 500,
    backgroundColor: '#121319',
    title: 'NEST',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 20 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  win.once('ready-to-show', () => {
    if (!saved || saved.maximized) win.maximize()
    win.show()
  })
  mainWin = win
  win.on('closed', () => (mainWin = null))
  win.on('close', () => saveBounds(win))
  // macOS hides the window buttons in full screen; the page moves its header into their space
  win.on('enter-full-screen', () => win.webContents.send('nest:fullscreen', true))
  win.on('leave-full-screen', () => win.webContents.send('nest:fullscreen', false))
  pageReady = false
  // the page listens for new tabs once it has started; links that came earlier are opened then
  win.webContents.on('did-finish-load', () => {
    setTimeout(() => {
      pageReady = true
      waiting.splice(0).forEach(openFromOutside)
    }, 800)
  })
  win.loadURL(url)
  win.webContents.setWindowOpenHandler((d) => openWindow(win.webContents, win.webContents, d))
  win.webContents.on('did-create-window', (child, d) => adoptBlank(win.webContents, win.webContents, child, d.url))
}

const POPUP = { webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }
/** Links that want a new tab become a NEST tab; real popups (sign-in windows) stay popups; other schemes go to the system.
 *  opener: the page that asked; its id goes along so the tab gets that page's storage. */
function openWindow(host, opener, { url, disposition }) {
  // a page the app fills itself (window.open('about:blank') then sets its address) or builds (blob:)
  if (url === 'about:blank' || url === '' || /^blob:/.test(url)) {
    return { action: 'allow', overrideBrowserWindowOptions: { ...POPUP, show: /^blob:/.test(url) } }
  }
  if (!/^https?:\/\//.test(url)) {
    shell.openExternal(url)
    return { action: 'deny' }
  }
  if (disposition === 'new-window') return { action: 'allow', overrideBrowserWindowOptions: POPUP }
  host.send('nest:open-tab', url, disposition === 'background-tab', opener.id) // Cmd+click: stay on the current tab
  return { action: 'deny' }
}

/** An empty window an app opened: once the app sends it to a web address, that page becomes a NEST tab.
 *  If the app writes into it instead, it is shown as a window. */
function adoptBlank(host, opener, child, url) {
  if (url !== 'about:blank' && url !== '') return
  const page = child.webContents
  const show = setTimeout(() => !child.isDestroyed() && child.show(), 1500)
  page.on('did-start-navigation', (d) => {
    if (!d.isMainFrame || !/^https?:\/\//.test(d.url) || child.isVisible() || child.isDestroyed()) return
    clearTimeout(show)
    host.send('nest:open-tab', d.url, false, opener.id)
    child.destroy()
  })
  child.on('closed', () => clearTimeout(show))
}

app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler((d) => openWindow(contents.hostWebContents ?? contents, contents, d))
    contents.on('did-create-window', (child, d) => adoptBlank(contents.hostWebContents ?? contents, contents, child, d.url))
  }
  // right-click menu: open links in a new NEST tab, copy/paste, inspect
  contents.on('context-menu', (_e, p) => {
    const host = contents.getType() === 'webview' ? contents.hostWebContents ?? contents : contents
    const items = []
    if (/^https?:\/\//.test(p.linkURL)) {
      items.push(
        { label: 'Open Link in New Tab', click: () => host.send('nest:open-tab', p.linkURL) },
        { label: 'Open Link in Browser', click: () => shell.openExternal(p.linkURL) },
        { label: 'Copy Link', click: () => require('electron').clipboard.writeText(p.linkURL) },
        { type: 'separator' },
      )
    }
    if (p.isEditable) items.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' })
    else if (p.selectionText) items.push({ role: 'copy' }, { type: 'separator' })
    // only for other sites: in NEST's own window these would act on NEST itself
    if (contents.getType() === 'webview') {
      items.push(
        { label: 'Back', enabled: contents.navigationHistory.canGoBack(), click: () => contents.navigationHistory.goBack() },
        { label: 'Reload', click: () => contents.reload() },
        { type: 'separator' },
      )
    }
    items.push({ label: 'Inspect Element', click: () => contents.inspectElement(p.x, p.y) })
    Menu.buildFromTemplate(items).popup()
  })
  // web pages inside <webview> get no Node access
  contents.on('will-attach-webview', (_ev, prefs) => {
    delete prefs.preload
    prefs.nodeIntegration = false
    prefs.contextIsolation = true
  })
})

// a web app's icon, loaded with that page's own cookies; vector icons first, then the largest file
ipcMain.handle('nest:fetch-icon', async (_e, id, urls) => {
  const page = webContents.fromId(id)
  if (!page || page.getType() !== 'webview') return null
  let best = null
  for (const url of urls.slice(0, 6)) {
    if (/^data:image\//.test(url) && url.length < 200 * 1024) return url
    if (!/^https?:\/\//.test(url)) continue
    try {
      const res = await page.session.fetch(url, { signal: AbortSignal.timeout(10_000) })
      const type = (res.headers.get('content-type') || '').split(';')[0].trim()
      if (!res.ok || !type.startsWith('image/')) continue
      const bytes = Buffer.from(await res.arrayBuffer())
      if (!bytes.length || bytes.length > 150 * 1024) continue
      const icon = { size: type === 'image/svg+xml' ? Infinity : bytes.length, data: `data:${type};base64,${bytes.toString('base64')}` }
      if (!best || icon.size > best.size) best = icon
    } catch {}
  }
  return best?.data ?? null
})

ipcMain.on('nest:open-external', (_e, url) => {
  if (/^https?:\/\//.test(url)) shell.openExternal(url)
})

// ---------- local dev servers of web apps: started on demand, stopped when NEST quits ----------
const servers = new Map() // app id -> { child, log }
const answers = async (url) => {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1500) })
    return true
  } catch {
    return false
  }
}

ipcMain.handle('nest:pick-folder', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openDirectory'] })
  return r.canceled ? null : r.filePaths[0]
})

// ---------- build folders of local apps: NEST updates the app from there ----------
// only folders the user chose in the dialog can be read
const BUILDS_FILE = () => path.join(app.getPath('userData'), 'build-folders.json')
const buildFolders = () => {
  try {
    return JSON.parse(fs.readFileSync(BUILDS_FILE(), 'utf8'))
  } catch {
    return []
  }
}
async function listBuild(dir) {
  if (!buildFolders().includes(dir)) throw new Error('Choose the folder again')
  const out = []
  const walk = async (rel) => {
    for (const e of await fs.promises.readdir(path.join(dir, rel), { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const p = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) await walk(p)
      else if (e.isFile()) {
        const st = await fs.promises.stat(path.join(dir, p))
        out.push({ path: p, size: st.size, time: st.mtimeMs })
      }
      if (out.length > 5000) throw new Error('Too many files. Choose the folder of the built app (e.g. dist).')
    }
  }
  await walk('')
  if (out.reduce((n, f) => n + f.size, 0) > 300 * 1024 * 1024) throw new Error('The folder is too big. Choose the folder of the built app (e.g. dist).')
  return out.sort((a, b) => (a.path < b.path ? -1 : 1))
}
const stampOf = (files) => require('crypto').createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 16)

ipcMain.handle('nest:build-pick', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openDirectory'] })
  if (r.canceled) return null
  const dir = r.filePaths[0]
  fs.writeFileSync(BUILDS_FILE(), JSON.stringify([...new Set([...buildFolders(), dir])]))
  return dir
})
/** Fingerprint of the build; null while there is none or it is still being written. */
ipcMain.handle('nest:build-stamp', async (_e, dir) => {
  try {
    const files = await listBuild(dir)
    if (!files.some((f) => /\.html?$/i.test(f.path)) || files.some((f) => Date.now() - f.time < 3000)) return null
    return stampOf(files)
  } catch {
    return null
  }
})
ipcMain.handle('nest:build-read', async (_e, dir) => {
  const files = await listBuild(dir)
  const read = await Promise.all(files.map(async (f) => ({ path: f.path, bytes: await fs.promises.readFile(path.join(dir, f.path)) })))
  if (stampOf(await listBuild(dir)) !== stampOf(files)) throw new Error('The app is being built right now. Try again in a moment.')
  return { stamp: stampOf(files), files: read }
})

ipcMain.handle('nest:ensure-server', async (_e, { id, url, dir, command }) => {
  if (await answers(url)) return { ok: true }
  if (!fs.existsSync(dir)) return { ok: false, error: `Folder not found: ${dir}` }
  let s = servers.get(id)
  if (!s || s.child.exitCode !== null) {
    const { spawn } = require('child_process')
    // the user's shell with their profile, so npm/node/pnpm are found as in Terminal
    const sh = process.env.SHELL || '/bin/zsh'
    const child = spawn(sh, ['-ilc', command], { cwd: dir, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' } })
    s = { child, log: '' }
    const keep = (d) => (s.log = (s.log + d).slice(-2000))
    child.stdout.on('data', keep)
    child.stderr.on('data', keep)
    servers.set(id, s)
  }
  for (let i = 0; i < 120; i++) {
    if (await answers(url)) return { ok: true }
    if (s.child.exitCode !== null) break
    await new Promise((r) => setTimeout(r, 500))
  }
  const last = s.log.trim().split('\n').slice(-6).join('\n')
  return { ok: false, error: s.child.exitCode !== null ? `The server stopped.\n${last}` : `No answer from ${url} after 60 s.\n${last}` }
})

app.on('will-quit', () => {
  for (const { child } of servers.values()) {
    try {
      process.kill(-child.pid, 'SIGTERM') // the whole group: shell, npm and the server it started
    } catch {}
  }
})

// Browser shortcuts. They are menu items, so they work while a page has the focus too;
// NEST's page carries them out (src/lib/shortcuts.ts).
function command(cmd, focusNest) {
  const win = BrowserWindow.getFocusedWindow()
  // a sign-in popup is in front: act on it, not on the tabs behind it
  if (win && mainWin && win !== mainWin) {
    if (cmd === 'close-tab') win.close()
    else if (cmd === 'reload') win.webContents.reload()
    return
  }
  if (!mainWin) return
  if (focusNest) mainWin.webContents.focus() // the cursor goes to NEST's own field, out of the page
  mainWin.webContents.send('nest:command', cmd)
}
function setMenu() {
  const mac = process.platform === 'darwin'
  const sep = { type: 'separator' }
  const item = (label, accelerator, cmd, focusNest) => ({ label, accelerator, click: () => command(cmd, focusNest) })
  // second key for the same action, not shown in the menu
  const alias = (accelerator, cmd) => ({ ...item(cmd, accelerator, cmd), visible: false })
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac ? [{ role: 'appMenu' }] : []),
      {
        label: 'File',
        submenu: [
          item('New Tab', 'CmdOrCtrl+T', 'new-tab', true),
          item('Search or Open Link', 'CmdOrCtrl+L', 'search', true),
          item('Reopen Closed Tab', 'CmdOrCtrl+Shift+T', 'reopen-tab'),
          item('Close Tab', 'CmdOrCtrl+W', 'close-tab'),
          sep,
          item('Settings', 'CmdOrCtrl+,', 'settings'),
          ...(mac ? [] : [{ role: 'quit' }]),
        ],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          item('Find in Page', 'CmdOrCtrl+F', 'find', true),
          sep,
          item('Reload Page', 'CmdOrCtrl+R', 'reload'),
          item('Reload Page Without Cache', 'CmdOrCtrl+Shift+R', 'hard-reload'),
          { label: 'Reload NEST', click: () => mainWin?.webContents.reload() },
          { role: 'toggleDevTools' },
          sep,
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          sep,
          { role: 'togglefullscreen' },
        ],
      },
      {
        label: 'Tabs',
        submenu: [
          item('Back', mac ? 'Cmd+[' : 'Alt+Left', 'back'),
          item('Forward', mac ? 'Cmd+]' : 'Alt+Right', 'forward'),
          item('Home', mac ? 'Cmd+Shift+H' : 'Alt+Home', 'home'),
          sep,
          item('Next Tab', 'Ctrl+Tab', 'next-tab'),
          item('Previous Tab', 'Ctrl+Shift+Tab', 'prev-tab'),
          ...(mac
            ? [alias('Cmd+Shift+]', 'next-tab'), alias('Cmd+Shift+[', 'prev-tab'), alias('Cmd+Alt+Right', 'next-tab'), alias('Cmd+Alt+Left', 'prev-tab')]
            : [alias('Ctrl+PageDown', 'next-tab'), alias('Ctrl+PageUp', 'prev-tab')]),
          // 1–8: that tab, 9: the last one
          ...Array.from({ length: 9 }, (_, i) => alias(`CmdOrCtrl+${i + 1}`, `tab-${i + 1}`)),
        ],
      },
      // no 'close' item here: its Cmd+W would win over Close Tab
      { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, ...(mac ? [sep, { role: 'front' }] : [])] },
    ]),
  )
}

const single = app.requestSingleInstanceLock()
if (!single) app.quit()
else {
  app.on('second-instance', (_e, argv) => {
    const w = BrowserWindow.getAllWindows()[0]
    if (w) (w.isMinimized() && w.restore(), w.focus())
    linksIn(argv).forEach(openFromOutside)
  })
  linksIn(process.argv.slice(1)).forEach(openFromOutside)
  app.whenReady().then(async () => {
    let url = DEV_URL
    if (!url) {
      pickRoot()
      await serve()
      await migrateToLocalhost()
      await dropOldPage()
      // localhost, not 127.0.0.1: some embedded players (video clips) refuse IP-address sites
      url = `http://localhost:${PORT}/`
    }
    setMenu()
    createWindow(url)
    app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow(url))
  })
  app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit())
}
