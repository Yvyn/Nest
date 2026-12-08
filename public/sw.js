/* NEST service worker
 * - serves installed app files from IndexedDB at <base>/run/<appId>/<path>
 * - injects nest-shim.js into app HTML so each app gets its own storage namespace
 * - caches the NEST shell and fonts for offline use
 */
// NEST may live at the site root (desktop app) or in a folder (e.g. GitHub Pages: /Nest/)
const BASE = new URL('./', self.location).pathname
const SHELL_CACHE = 'nest-shell-v4'
const FONT_CACHE = 'nest-fonts-v1'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((c) => c.addAll([BASE, BASE + 'manifest.webmanifest', BASE + 'icon.svg', BASE + 'nest-shim.js'])).catch(() => {}),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = [SHELL_CACHE, FONT_CACHE]
      for (const k of await caches.keys()) if (!keep.includes(k)) await caches.delete(k)
      await self.clients.claim()
    })(),
  )
})

// ---------- IndexedDB (same schema as src/lib/files.ts) ----------
let dbPromise
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('nest-files', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('files')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return dbPromise
}
async function getFile(key) {
  const d = await db()
  return new Promise((resolve, reject) => {
    const r = d.transaction('files').objectStore('files').get(key)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

const MIME = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8',
  map: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2',
  ttf: 'font/ttf', otf: 'font/otf', wasm: 'application/wasm', txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8',
  xml: 'application/xml', webmanifest: 'application/manifest+json', mp3: 'audio/mpeg', mp4: 'video/mp4', webm: 'video/webm',
  wav: 'audio/wav', csv: 'text/csv; charset=utf-8', pdf: 'application/pdf',
}
function mimeOf(path) {
  const ext = path.split('.').pop().toLowerCase()
  return MIME[ext] || 'application/octet-stream'
}

const SHIM_TAG = '<script src="' + BASE + 'nest-shim.js"></script>'
function injectShim(html) {
  const m = html.match(/<head[^>]*>/i)
  if (m) return html.replace(m[0], m[0] + SHIM_TAG)
  const h = html.match(/<html[^>]*>/i)
  if (h) return html.replace(h[0], h[0] + SHIM_TAG)
  return SHIM_TAG + html
}

async function serveAppFile(appId, rawPath, isNavigation) {
  let path = rawPath
  try { path = decodeURIComponent(rawPath) } catch (e) { /* keep raw */ }
  path = path.replace(/^\/+/, '')
  const candidates = []
  if (path === '' || path.endsWith('/')) candidates.push(path + 'index.html')
  else {
    candidates.push(path)
    if (!/\.[a-z0-9]+$/i.test(path)) candidates.push(path + '.html', path + '/index.html')
  }
  if (isNavigation) candidates.push('index.html') // single-page-app fallback
  for (const c of candidates) {
    const rec = await getFile(appId + '/' + c)
    if (!rec) continue
    const type = mimeOf(c)
    const headers = { 'Content-Type': type, 'Cache-Control': 'no-store' }
    if (type.startsWith('text/html')) {
      const text = new TextDecoder().decode(rec)
      return new Response(injectShim(text), { headers })
    }
    return new Response(rec, { headers })
  }
  return null
}

const RUN_RE = new RegExp('^' + BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 'run/([^/]+)(/.*)?$')

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(FONT_CACHE, req))
    return
  }
  if (url.origin !== self.location.origin) return

  const m = url.pathname.match(RUN_RE)
  if (m) {
    event.respondWith(
      (async () => {
        if (!m[2]) return Response.redirect(url.pathname + '/', 302)
        const res = await serveAppFile(m[1], m[2], req.mode === 'navigate')
        return res || new Response('Not found in this app', { status: 404 })
      })(),
    )
    return
  }

  // the service worker itself and the published version: always from the network
  if (url.pathname === BASE + 'sw.js' || url.pathname === BASE + 'version.json') return

  event.respondWith(
    (async () => {
      // An app built with absolute paths (e.g. "/assets/x.js") asks NEST's root.
      // If the request came from an app page, serve the app's own file.
      if (event.clientId && url.pathname !== BASE + 'nest-shim.js') {
        const client = await self.clients.get(event.clientId)
        const cm = client && new URL(client.url).pathname.match(RUN_RE)
        if (cm) {
          const res = await serveAppFile(cm[1], url.pathname, false)
          if (res) return res
        }
      }
      // outside NEST's folder (other pages on the same site): leave alone
      if (!url.pathname.startsWith(BASE)) return fetch(req)
      return shell(req, event)
    })(),
  )
})

async function cacheFirst(name, req) {
  const cache = await caches.open(name)
  const hit = await cache.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone())
  return res
}

// The NEST shell opens at once from the cache, even with no or a slow connection, and refreshes it
// in the background; the page reloads itself when a newer version is published (src/lib/selfUpdate.ts).
async function shell(req, event) {
  const cache = await caches.open(SHELL_CACHE)
  const key = req.mode === 'navigate' ? BASE : req
  const net = (req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req)).then((res) => {
    if (res.ok) cache.put(key, res.clone())
    return res
  })
  const hit = await cache.match(key)
  if (hit) {
    event.waitUntil(net.catch(() => {}))
    return hit
  }
  return net
}
