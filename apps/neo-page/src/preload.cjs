'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('neoNative', Object.freeze({
  saveZip: (bytes, name) => ipcRenderer.invoke('neo:save-zip', bytes, name),
  update: () => ipcRenderer.invoke('neo:update'),
  onUpdate: callback => { const l = (_e, s) => callback(s); ipcRenderer.on('neo:update-state', l); return () => ipcRenderer.removeListener('neo:update-state', l); },
}));
