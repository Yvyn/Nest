// Used only by the hidden window of the one-time data move (see migrateToLocalhost in main.cjs).
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('nestMigrate', { take: () => ipcRenderer.invoke('nest:migrate-take') })
