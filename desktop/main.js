/* Codexus Write desktop shell for Windows, macOS and Linux */
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const APP_ROOT = path.join(__dirname, '..', 'src');
const isMac = process.platform === 'darwin';
let win = null;
let pendingFile = null;

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
]);

const OPENABLE = ['.cxw', '.docx', '.md', '.markdown', '.txt', '.html', '.htm'];
function fileFromArgs(argv) {
  return argv.slice(1).find((a) => OPENABLE.includes(path.extname(a).toLowerCase()) && fs.existsSync(a)) || null;
}
function sendFile(p) {
  if (!p) return;
  if (!win || win.webContents.isLoading()) { pendingFile = p; return; }
  const data = fs.readFileSync(p).toString('base64');
  win.webContents.send('open-file', { name: path.basename(p), path: p, data });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (e, argv) => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    sendFile(fileFromArgs(argv));
  });
}
app.on('open-file', (e, p) => { e.preventDefault(); sendFile(p); });

function createWindow() {
  win = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 760,
    minHeight: 520,
    title: 'Codexus Write',
    backgroundColor: '#eef1f8',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL('app://codexus/index.html');
  win.webContents.on('did-finish-load', () => { if (pendingFile) { const p = pendingFile; pendingFile = null; sendFile(p); } });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });

  // Spelling suggestions in the context menu
  win.webContents.on('context-menu', (e, params) => {
    const items = [];
    if (params.misspelledWord) {
      params.dictionarySuggestions.slice(0, 6).forEach((s) => items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) }));
      items.push({ label: 'Add to dictionary', click: () => win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord) });
      items.push({ type: 'separator' });
    }
    if (params.isEditable) items.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle', label: 'Paste as plain text' }, { type: 'separator' }, { role: 'selectAll' });
    else if (params.selectionText) items.push({ role: 'copy' });
    if (items.length) Menu.buildFromTemplate(items).popup();
  });
}

function send(cmd) { if (win) win.webContents.send('menu', cmd); }
function buildMenu() {
  const template = [
    ...(isMac ? [{ label: 'Codexus Write', submenu: [{ label: 'About Codexus Write', click: () => send('about') }, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    { label: 'File', submenu: [
      { label: 'New', accelerator: 'CmdOrCtrl+N', click: () => send('new') },
      { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
      { type: 'separator' },
      { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
      { label: 'Save a Copy as Codexus File…', click: () => send('saveAs') },
      { label: 'Export', submenu: [
        { label: 'Word Document (.docx)…', click: () => send('exportDocx') },
        { label: 'PDF…', click: () => send('exportPdf') },
        { label: 'Web Page (.html)…', click: () => send('exportHtml') },
        { label: 'Markdown (.md)…', click: () => send('exportMd') },
        { label: 'Plain Text (.txt)…', click: () => send('exportTxt') }
      ] },
      { type: 'separator' },
      { label: 'Print…', accelerator: 'CmdOrCtrl+P', click: () => send('print') },
      { label: 'Properties', click: () => send('properties') },
      ...(isMac ? [] : [{ type: 'separator' }, { role: 'quit', label: 'Exit' }])
    ] },
    { label: 'Edit', submenu: [
      { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => send('undo') }, { label: 'Redo', accelerator: isMac ? 'Cmd+Shift+Z' : 'Ctrl+Y', click: () => send('redo') }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle', label: 'Paste as Plain Text' }, { role: 'selectAll' },
      { type: 'separator' },
      { label: 'Find…', accelerator: 'CmdOrCtrl+F', click: () => send('find') },
      { label: 'Replace…', accelerator: 'CmdOrCtrl+H', click: () => send('replace') },
      { label: 'Search Commands…', accelerator: 'CmdOrCtrl+Shift+P', click: () => send('palette') }
    ] },
    { label: 'View', submenu: [
      { label: 'Print Layout', click: () => send('printLayout') },
      { label: 'Web Layout', click: () => send('webLayout') },
      { label: 'Read Mode', click: () => send('readMode') },
      { type: 'separator' },
      { label: 'Focus Mode', accelerator: 'F11', click: () => send('focus') },
      { label: 'Dark Mode', click: () => send('darkMode') },
      { label: 'Navigation Pane', click: () => send('toggleNav') },
      { type: 'separator' },
      { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', click: () => send('zoomIn') },
      { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => send('zoomOut') },
      { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: () => send('zoomReset') },
      { type: 'separator' },
      { role: 'togglefullscreen' },
      ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }])
    ] },
    { role: 'windowMenu' },
    { label: 'Help', submenu: [
      { label: 'Keyboard Shortcuts', click: () => send('shortcuts') },
      { label: 'Codexus Write on GitHub', click: () => shell.openExternal('https://github.com/CodexusTechnologies/Codexus-Write') },
      ...(isMac ? [] : [{ type: 'separator' }, { label: 'About Codexus Write', click: () => send('about') }])
    ] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* IPC: file system access for the renderer */
const FILTERS = {
  docx: { name: 'Word Document', extensions: ['docx'] },
  cxw: { name: 'Codexus Write Document', extensions: ['cxw'] },
  pdf: { name: 'PDF', extensions: ['pdf'] },
  html: { name: 'Web Page', extensions: ['html'] },
  md: { name: 'Markdown', extensions: ['md'] },
  txt: { name: 'Plain Text', extensions: ['txt'] }
};
ipcMain.handle('save-file', async (e, { name, data, path: target, saveAs }) => {
  let out = target;
  if (!out || saveAs) {
    const ext = path.extname(name).slice(1).toLowerCase();
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), name), filters: [FILTERS[ext] || { name: 'All Files', extensions: ['*'] }] });
    if (r.canceled || !r.filePath) return null;
    out = r.filePath;
  }
  fs.writeFileSync(out, Buffer.from(data, 'base64'));
  return out;
});
ipcMain.handle('open-file', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Documents', extensions: ['cxw', 'docx', 'md', 'markdown', 'txt', 'html', 'htm'] }, { name: 'All Files', extensions: ['*'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  return { name: path.basename(p), path: p, data: fs.readFileSync(p).toString('base64') };
});
ipcMain.handle('print', async () => new Promise((resolve) => win.webContents.print({ printBackground: true }, (ok) => resolve(ok))));
ipcMain.handle('print-pdf', async (e, name) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), name), filters: [FILTERS.pdf] });
  if (r.canceled || !r.filePath) return null;
  const pdf = await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
  fs.writeFileSync(r.filePath, pdf);
  shell.openPath(r.filePath);
  return r.filePath;
});
ipcMain.on('set-title', (e, t) => { if (win) win.setTitle(String(t).slice(0, 200)); });
ipcMain.on('paste', () => { if (win) win.webContents.paste(); });

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const url = new URL(req.url);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.normalize(path.join(APP_ROOT, rel));
    if (!file.startsWith(APP_ROOT)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  buildMenu();
  createWindow();
  pendingFile = pendingFile || fileFromArgs(process.argv);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (!isMac) app.quit(); });
