'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Safe, whitelisted bridge between the sandboxed renderer and the main process.
contextBridge.exposeInMainWorld('api', {
  notes: {
    get: (id) => ipcRenderer.invoke('note:get', id),
    list: () => ipcRenderer.invoke('notes:list'),
    create: () => ipcRenderer.invoke('note:new'),
    update: (id, patch) => ipcRenderer.invoke('note:update', id, patch),
    flush: (id, patch) => ipcRenderer.sendSync('note:flush', id, patch),
    delete: (id) => ipcRenderer.invoke('note:delete', id),
    duplicate: (id) => ipcRenderer.invoke('note:duplicate', id),
    open: (id) => ipcRenderer.invoke('note:open', id),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch),
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    close: () => ipcRenderer.invoke('window:close'),
    setPinned: (v) => ipcRenderer.invoke('window:setPinned', v),
  },
  media: {
    pick: (kind) => ipcRenderer.invoke('dialog:pickMedia', kind),
  },
  export: (payload) => ipcRenderer.invoke('export:run', payload),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  openSettings: () => ipcRenderer.invoke('app:openSettings'),
  openManager: () => ipcRenderer.invoke('app:openManager'),
  onSettingsChanged: (cb) =>
    ipcRenderer.on('settings:changed', (_e, s) => cb(s)),
  onNotesChanged: (cb) =>
    ipcRenderer.on('notes:changed', () => cb()),
});
