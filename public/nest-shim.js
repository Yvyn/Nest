/* NEST app shim — runs first inside every installed app (<base>/run/<appId>/).
 * Gives each app its own localStorage / sessionStorage / IndexedDB namespace,
 * so apps don't see each other's data or NEST's, and tells NEST when data changes.
 * Links to other sites open in a new tab, so they don't replace the app.
 * Keep the prefixes in sync with src/lib/appdata.ts.
 */
;(function () {
  var m = location.pathname.match(/\/run\/([^/]+)\//)
  if (!m) return
  var id = m[1]
  var LS = 'nestapp:' + id + ':'
  var IDB = 'nestapp:' + id + ':'

  var timer = null
  function changed() {
    if (timer) return
    timer = setTimeout(function () {
      timer = null
      try { parent.postMessage({ nest: 'data-changed', id: id }, location.origin) } catch (e) {}
    }, 300)
  }

  // most sites refuse to be shown in the app's frame; the app may still handle the click itself
  window.addEventListener('click', function (e) {
    if (e.defaultPrevented) return
    var a = e.composedPath().find(function (n) { return n.tagName === 'A' && n.href })
    if (!a || a.hasAttribute('download') || !/^https?:$/.test(a.protocol) || a.origin === location.origin) return
    if (a.target && !/^_(self|top|parent)$/i.test(a.target)) return
    a.target = '_blank'
    a.relList.add('noopener')
  })

  function wrapStorage(real, prefix, notify) {
    function keys() {
      var out = []
      for (var i = 0; i < real.length; i++) {
        var k = real.key(i)
        if (k && k.indexOf(prefix) === 0) out.push(k.slice(prefix.length))
      }
      return out
    }
    var api = {
      getItem: function (k) { return real.getItem(prefix + String(k)) },
      setItem: function (k, v) { real.setItem(prefix + String(k), String(v)); notify() },
      removeItem: function (k) { real.removeItem(prefix + String(k)); notify() },
      clear: function () { keys().forEach(function (k) { real.removeItem(prefix + k) }); notify() },
      key: function (i) { var k = keys()[i]; return k === undefined ? null : k },
    }
    Object.defineProperty(api, 'length', { get: function () { return keys().length }, enumerable: false, configurable: true })
    return new Proxy(api, {
      get: function (t, p) {
        if (p in t) return t[p]
        if (typeof p === 'string') { var v = t.getItem(p); return v === null ? undefined : v }
        return undefined
      },
      set: function (t, p, v) { t.setItem(p, v); return true },
      deleteProperty: function (t, p) { t.removeItem(p); return true },
      has: function (t, p) { return p in t || (typeof p === 'string' && t.getItem(p) !== null) },
      ownKeys: function () { return keys() },
      getOwnPropertyDescriptor: function (t, p) {
        if (typeof p !== 'string') return undefined
        var v = t.getItem(p)
        return v === null ? undefined : { value: v, enumerable: true, configurable: true, writable: true }
      },
    })
  }

  try {
    var ls = wrapStorage(window.localStorage, LS, changed)
    Object.defineProperty(window, 'localStorage', { value: ls, configurable: true })
  } catch (e) {}
  try {
    var ss = wrapStorage(window.sessionStorage, LS, function () {})
    Object.defineProperty(window, 'sessionStorage', { value: ss, configurable: true })
  } catch (e) {}

  // IndexedDB: prefix database names, report writes.
  try {
    var f = window.indexedDB
    var open = f.open.bind(f)
    var del = f.deleteDatabase.bind(f)
    f.open = function (name, version) {
      return version === undefined ? open(IDB + name) : open(IDB + name, version)
    }
    f.deleteDatabase = function (name) { changed(); return del(IDB + name) }
    if (f.databases) {
      var list = f.databases.bind(f)
      f.databases = function () {
        return list().then(function (dbs) {
          return dbs
            .filter(function (d) { return d.name && d.name.indexOf(IDB) === 0 })
            .map(function (d) { return { name: d.name.slice(IDB.length), version: d.version } })
        })
      }
    }
    var OS = IDBObjectStore.prototype
    ;['put', 'add', 'delete', 'clear'].forEach(function (fn) {
      var orig = OS[fn]
      OS[fn] = function () { changed(); return orig.apply(this, arguments) }
    })
    var CP = IDBCursor.prototype
    ;['update', 'delete'].forEach(function (fn) {
      var orig = CP[fn]
      CP[fn] = function () { changed(); return orig.apply(this, arguments) }
    })
    // IDBDatabase.name should look unprefixed to the app
    var nameDesc = Object.getOwnPropertyDescriptor(IDBDatabase.prototype, 'name')
    if (nameDesc && nameDesc.get) {
      Object.defineProperty(IDBDatabase.prototype, 'name', {
        configurable: true,
        get: function () { var n = nameDesc.get.call(this); return n.indexOf(IDB) === 0 ? n.slice(IDB.length) : n },
      })
    }
  } catch (e) {}
})()
