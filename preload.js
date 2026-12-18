const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('copilotAPI', {
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (data) => ipcRenderer.invoke('save-settings', data),
  setClickThrough: (enable) => ipcRenderer.invoke('set-click-through', enable),
  captureScreen: () => ipcRenderer.invoke('capture-screen'),
  askGemini: (payload) => ipcRenderer.invoke('ask-gemini', payload),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  quitApp: () => ipcRenderer.invoke('quit-app'),
  onGeminiChunk: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('gemini-chunk', handler);
    return () => ipcRenderer.removeListener('gemini-chunk', handler);
  },
  onHotkeyPanic: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('hotkey-panic', handler);
    return () => ipcRenderer.removeListener('hotkey-panic', handler);
  },
  onUpdateStatus: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('update-status', handler);
    return () => ipcRenderer.removeListener('update-status', handler);
  }
});
