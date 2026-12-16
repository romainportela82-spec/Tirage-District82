/* Application Mac : démarre le serveur local puis ouvre la fenêtre de commande. */
'use strict';
const { app, BrowserWindow, Menu, shell, dialog, clipboard } = require('electron');
const { start } = require('./server');

const PORT = 8082, BASE = 'http://127.0.0.1:' + PORT;
let win = null, preview = null, dataDir = '';

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function openCommande() {
  if (win) return win.focus();
  win = new BrowserWindow({ width: 1500, height: 940, minWidth: 1100, minHeight: 700, title: 'Tirage au sort – District 82', backgroundColor: '#0B2E6F' });
  win.loadURL(BASE + '/commande');
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(BASE + '/diffusion')) { openPreview(); return { action: 'deny' }; }
    shell.openExternal(url); return { action: 'deny' };
  });
  win.on('closed', () => { win = null; });
}
function openPreview() {
  if (preview) return preview.focus();
  preview = new BrowserWindow({ width: 960, height: 562, title: 'Aperçu de la diffusion', backgroundColor: '#000000', useContentSize: true });
  preview.setAspectRatio(16 / 9);
  preview.loadURL(BASE + '/diffusion?role=preview');
  preview.on('closed', () => { preview = null; });
}
const run = js => win && win.webContents.executeJavaScript(js).catch(() => {});

function buildMenu() {
  const t = [
    { label: 'Tirage District 82', submenu: [
      { role: 'about', label: 'À propos' }, { type: 'separator' },
      { role: 'hide', label: 'Masquer' }, { role: 'hideOthers', label: 'Masquer les autres' }, { type: 'separator' },
      { label: 'Quitter (arrête la diffusion OBS)', accelerator: 'Cmd+Q', click: () => app.quit() }] },
    { label: 'Édition', submenu: [
      { label: 'Annuler la dernière saisie', accelerator: 'Cmd+Z', click: () => run('window.D82 && D82.undo()') },
      { label: 'Rétablir', accelerator: 'Shift+Cmd+Z', click: () => run('window.D82 && D82.redo()') },
      { type: 'separator' },
      { role: 'cut', label: 'Couper' }, { role: 'copy', label: 'Copier' }, { role: 'paste', label: 'Coller' }, { role: 'selectAll', label: 'Tout sélectionner' }] },
    { label: 'Diffusion', submenu: [
      { label: 'Ouvrir l\'aperçu de la diffusion', accelerator: 'Cmd+D', click: openPreview },
      { label: 'Copier l\'adresse « Diffusion » pour OBS', click: () => clipboard.writeText(BASE + '/diffusion') },
      { label: 'Copier l\'adresse « Commande » pour OBS', click: () => clipboard.writeText(BASE + '/commande') }] },
    { label: 'Fenêtre', submenu: [
      { label: 'Fenêtre de commande', accelerator: 'Cmd+1', click: openCommande },
      { role: 'reload', label: 'Recharger' }, { role: 'togglefullscreen', label: 'Plein écran' }, { role: 'minimize', label: 'Réduire' }] },
    { label: 'Aide', submenu: [
      { label: 'Ouvrir le dossier des données et sauvegardes', click: () => shell.openPath(dataDir) }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

app.whenReady().then(async () => {
  dataDir = app.getPath('userData');
  try { await start(dataDir, PORT); }
  catch (e) {
    dialog.showErrorBox('Impossible de démarrer le tirage',
      e.code === 'EADDRINUSE' ? 'Le port ' + PORT + ' est déjà utilisé. L\'application est peut-être déjà ouverte : fermez-la (Cmd+Q) puis relancez-la.' : String(e.message));
    app.exit(1); return;
  }
  buildMenu(); openCommande();
});
// Sur Mac, fermer la fenêtre ne coupe pas le serveur : OBS continue d'afficher la diffusion.
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', openCommande);
