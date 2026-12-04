'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('shopNative', Object.freeze({
  info: () => ipcRenderer.invoke('shop:info'),
  apply: id => ipcRenderer.invoke('shop:apply', id),
  restore: id => ipcRenderer.invoke('shop:restore', id),
  update: () => ipcRenderer.invoke('shop:update'),
  onUpdate: callback => { const l = (_e, s) => callback(s); ipcRenderer.on('shop:update-state', l); return () => ipcRenderer.removeListener('shop:update-state', l); },
}));
