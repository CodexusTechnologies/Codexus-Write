/* Safe bridge between the Codexus Write interface and the desktop shell */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('codexusDesktop', {
  os: process.platform === 'darwin' ? 'macos' : process.platform === 'win32' ? 'windows' : 'linux',
  saveFile: (opts) => ipcRenderer.invoke('save-file', opts),
  openFile: () => ipcRenderer.invoke('open-file'),
  print: () => ipcRenderer.invoke('print'),
  printToPDF: (name) => ipcRenderer.invoke('print-pdf', name),
  setTitle: (t) => ipcRenderer.send('set-title', t),
  paste: () => ipcRenderer.send('paste'),
  onMenu: (cb) => ipcRenderer.on('menu', (e, cmd) => cb(cmd)),
  onOpenFile: (cb) => ipcRenderer.on('open-file', (e, f) => cb(f))
});
