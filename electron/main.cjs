// NEST desktop: serves the built web app on a fixed local port (so the service worker
// and app data keep the same origin between launches) and opens it in a window.
const { app, BrowserWindow, ipcMain, shell } = require('electron')
const http = require('http')
const fs = require('fs')
const path = require('path')

const PORT = 47821
const DIST = path.join(__dirname, '..', 'dist')
const DEV_URL = process.env.NEST_DEV_URL
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
}

function serve() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = decodeURIComponent((req.url || '/').split('?')[0])
      let file = path.normalize(path.join(DIST, url))
      if (!file.startsWith(DIST)) return res.writeHead(403).end()
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html')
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
  win.on('close', () => saveBounds(win))
  // macOS hides the window buttons in full screen; the page moves its header into their space
  win.on('enter-full-screen', () => win.webContents.send('nest:fullscreen', true))
  win.on('leave-full-screen', () => win.webContents.send('nest:fullscreen', false))
  win.loadURL(url)
  win.webContents.setWindowOpenHandler((d) => openWindow(win.webContents, d))
}

const POPUP = { webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }
/** Links that want a new tab become a NEST tab; real popups (sign-in windows) stay popups; other schemes go to the system. */
function openWindow(host, { url, disposition }) {
  if (!/^https?:\/\//.test(url)) {
    shell.openExternal(url)
    return { action: 'deny' }
  }
  if (disposition === 'new-window') return { action: 'allow', overrideBrowserWindowOptions: POPUP }
  host.send('nest:open-tab', url)
  return { action: 'deny' }
}

app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler((d) => openWindow(contents.hostWebContents ?? contents, d))
  }
  // web pages inside <webview> get no Node access
  contents.on('will-attach-webview', (_ev, prefs) => {
    delete prefs.preload
    prefs.nodeIntegration = false
    prefs.contextIsolation = true
  })
})

ipcMain.on('nest:open-external', (_e, url) => {
  if (/^https?:\/\//.test(url)) shell.openExternal(url)
})

const single = app.requestSingleInstanceLock()
if (!single) app.quit()
else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0]
    if (w) (w.isMinimized() && w.restore(), w.focus())
  })
  app.whenReady().then(async () => {
    let url = DEV_URL
    if (!url) {
      await serve()
      url = `http://127.0.0.1:${PORT}/`
    }
    createWindow(url)
    app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow(url))
  })
  app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit())
}
