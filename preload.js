'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ezan', {
  cities: () => ipcRenderer.invoke('cities'),
  districts: (cityId) => ipcRenderer.invoke('districts', cityId),
  location: () => ipcRenderer.invoke('getLocation'),
  save: (loc) => ipcRenderer.invoke('setLocation', loc),
  close: () => ipcRenderer.send('closePicker'),
});
