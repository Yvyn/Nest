const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('nestDesktop', {
  isDesktop: true,
  platform: process.platform,
  openExternal: (url) => ipcRenderer.send('nest:open-external', String(url)),
  onFullscreen: (cb) => ipcRenderer.on('nest:fullscreen', (_e, on) => cb(!!on)),
  checkUpdate: () => ipcRenderer.invoke('nest:update-check'),
  installUpdate: () => ipcRenderer.invoke('nest:update-install'),
  onCloseTab: (cb) => ipcRenderer.on('nest:close-tab', () => cb()),
  onOpenTab: (cb) => ipcRenderer.on('nest:open-tab', (_e, url) => cb(String(url))),
})
