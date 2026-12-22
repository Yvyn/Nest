const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('nestDesktop', {
  isDesktop: true,
  platform: process.platform,
  openExternal: (url) => ipcRenderer.send('nest:open-external', String(url)),
  onFullscreen: (cb) => ipcRenderer.on('nest:fullscreen', (_e, on) => cb(!!on)),
  checkUpdate: () => ipcRenderer.invoke('nest:update-check'),
  installUpdate: () => ipcRenderer.invoke('nest:update-install'),
  pickFolder: () => ipcRenderer.invoke('nest:pick-folder'),
  pickBuild: () => ipcRenderer.invoke('nest:build-pick'),
  buildStamp: (dir) => ipcRenderer.invoke('nest:build-stamp', dir),
  readBuild: (dir) => ipcRenderer.invoke('nest:build-read', dir),
  ensureServer: (s) => ipcRenderer.invoke('nest:ensure-server', s),
  fetchIcon: (id, urls) => ipcRenderer.invoke('nest:fetch-icon', id, urls),
  onCommand: (cb) => ipcRenderer.on('nest:command', (_e, cmd) => cb(String(cmd))),
  // one listener only: the page may ask twice (React dev mode), and each would open the tab again
  onOpenTab: (cb) => {
    ipcRenderer.removeAllListeners('nest:open-tab')
    ipcRenderer.on('nest:open-tab', (_e, url, background, openerId) => cb(String(url), !!background, openerId))
  },
})
