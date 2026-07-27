'use strict';

const {
  app, BrowserWindow, ipcMain, Tray, Menu, dialog, nativeTheme, screen, shell,
} = require('electron');
const path = require('path');
const fs = require('fs');
const store = require('./store');
const { getTrayIcon, getAppIcon } = require('./icon');

const noteWindows = new Map(); // id -> BrowserWindow
let settingsWindow = null;
let managerWindow = null;
let tray = null;
let isQuitting = false;

// Minimal colour map for styling HTML exports (mirrors renderer/common/theme.js)
// and for setting each note window's solid background colour.
const NOTE_PALETTE = {
  yellow: { paper: '#FFF7C4', ink: '#4a3f00' },
  green: { paper: '#D9F5E0', ink: '#0f3d1e' },
  pink: { paper: '#FCD9E7', ink: '#4d1030' },
  blue: { paper: '#D6EBFB', ink: '#0b3350' },
  purple: { paper: '#E9DEFB', ink: '#2e1550' },
  orange: { paper: '#FFE6D2', ink: '#5a2600' },
  gray: { paper: '#E6E9EF', ink: '#20242b' },
  charcoal: { paper: '#2b2f36', ink: '#e8eaed' },
};

function paperHex(color) {
  return (NOTE_PALETTE[color] || NOTE_PALETTE.yellow).paper;
}

// Background for the settings / manager chrome, matching the active theme so the
// window paints instantly with no white flash.
function chromeBg() {
  return nativeTheme.shouldUseDarkColors ? '#1c1f24' : '#f4f5f7';
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml',
  mp4: 'video/mp4', webm: 'video/webm', ogg: 'video/ogg',
  mov: 'video/quicktime', m4v: 'video/x-m4v',
};
const MAX_MEDIA_BYTES = 15 * 1024 * 1024;

function safeExternalUrl(url) {
  try {
    const parsed = new URL(url);
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) ? parsed.href : null;
  } catch (_) {
    return null;
  }
}

function protectNavigation(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    const safe = safeExternalUrl(url);
    if (safe) shell.openExternal(safe);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
    const safe = safeExternalUrl(url);
    if (safe) shell.openExternal(safe);
  });
}

function fitNoteBounds(bounds = {}) {
  const width = Math.min(1600, Math.max(200, Number(bounds.width) || 320));
  const height = Math.min(1200, Math.max(160, Number(bounds.height) || 340));
  if (!Number.isFinite(bounds.x) || !Number.isFinite(bounds.y)) return { width, height };
  const display = screen.getDisplayMatching({ x: bounds.x, y: bounds.y, width, height });
  const area = display.workArea;
  const fittedWidth = Math.min(width, area.width);
  const fittedHeight = Math.min(height, area.height);
  return {
    x: Math.min(Math.max(bounds.x, area.x), area.x + area.width - fittedWidth),
    y: Math.min(Math.max(bounds.y, area.y), area.y + area.height - fittedHeight),
    width: fittedWidth,
    height: fittedHeight,
  };
}

// ---- Export helpers --------------------------------------------------------

function decodeEntities(s) {
  return String(s)
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

function htmlToText(html) {
  let s = String(html || '');
  s = s.replace(/<li[^>]*>/gi, '• ');
  s = s.replace(/<img[^>]*>/gi, '[image]');
  s = s.replace(/<video[\s\S]*?<\/video>/gi, '[video]');
  s = s.replace(/<iframe[\s\S]*?<\/iframe>/gi, '[video]');
  s = s.replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6]|hr)[^>]*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  return decodeEntities(s).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function htmlToMarkdown(html) {
  let s = String(html || '');
  s = s.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n');
  s = s.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n');
  s = s.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n');
  s = s.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**');
  s = s.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*');
  s = s.replace(/<s[^>]*>([\s\S]*?)<\/s>/gi, '~~$1~~');
  s = s.replace(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)');
  s = s.replace(/<img[^>]*alt="([^"]*)"[^>]*>/gi, '![$1]');
  s = s.replace(/<img[^>]*>/gi, '![image]');
  s = s.replace(/<video[\s\S]*?<\/video>/gi, '[video]');
  s = s.replace(/<iframe[^>]*src="([^"]*)"[^>]*>[\s\S]*?<\/iframe>/gi, '[video]($1)');
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n');
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, '> $1\n');
  s = s.replace(/<hr\s*\/?>/gi, '\n---\n');
  s = s.replace(/<\/(p|div|h[1-6]|ul|ol)>/gi, '\n\n');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  return decodeEntities(s).replace(/\n{3,}/g, '\n\n').trim();
}

function noteTitle(note) {
  const t = htmlToText(note.contentHTML).split('\n')[0].trim();
  return (t || 'Untitled note').slice(0, 60);
}

function buildHtmlDoc(notes) {
  const esc = (s) => String(s).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
  const sections = notes.map((n) => {
    const c = NOTE_PALETTE[n.color] || NOTE_PALETTE.yellow;
    const when = new Date(n.updatedAt || Date.now()).toLocaleString();
    return `<article style="background:${c.paper};color:${c.ink};border-radius:14px;padding:20px 24px;margin:0 0 22px;box-shadow:0 4px 16px rgba(0,0,0,.12)">
  <div style="font-size:12px;opacity:.6;margin-bottom:8px">${esc(noteTitle(n))} — ${esc(when)}</div>
  ${sanitizeExportHtml(n.contentHTML) || '<p><em>Empty note</em></p>'}
</article>`;
  }).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; media-src data: https:; frame-src https://www.youtube.com https://player.vimeo.com; style-src 'unsafe-inline'">
<title>Sticky Notes export</title>
<style>body{font-family:'Segoe UI',system-ui,sans-serif;background:#eceef2;margin:0;padding:28px;max-width:820px;margin:0 auto}
img,video{max-width:100%;height:auto;border-radius:8px}table{border-collapse:collapse}td,th{border:1px solid rgba(0,0,0,.2);padding:5px 8px}</style>
</head><body>
<h1 style="font-size:18px;color:#333">Sticky Notes — ${notes.length} note(s)</h1>
${sections}
</body></html>`;
}

function sanitizeExportHtml(html) {
  return String(html || '')
    .replace(/<(script|style|object|embed|form|svg|math)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(meta|link|input|button)\b[^>]*>/gi, '')
    .replace(/\s(on\w+|srcdoc)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|src)\s*=\s*(["'])([\s\S]*?)\2/gi, (match, name, quote, value) => {
      if (name.toLowerCase() === 'href') {
        const safe = safeExternalUrl(value);
        return safe ? ` href=${quote}${safe}${quote}` : '';
      }
      if (/^https:/i.test(value) || /^data:(image|video)\//i.test(value)) {
        return ` src=${quote}${value}${quote}`;
      }
      return '';
    });
}

function buildExport(notes, format) {
  if (format === 'json') return JSON.stringify(notes, null, 2);
  if (format === 'html') return buildHtmlDoc(notes);
  const sep = format === 'md' ? '\n\n---\n\n' : '\n\n' + '='.repeat(40) + '\n\n';
  const render = format === 'md' ? htmlToMarkdown : htmlToText;
  return notes.map((n) => {
    const title = noteTitle(n);
    const head = format === 'md' ? `# ${title}\n` : `${title}\n${'-'.repeat(title.length)}\n`;
    return head + render(n.contentHTML || '');
  }).join(sep) + '\n';
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------

function createNoteWindow(note) {
  if (noteWindows.has(note.id)) {
    const w = noteWindows.get(note.id);
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
    return w;
  }

  const b = fitNoteBounds(note.bounds);
  const win = new BrowserWindow({
    width: b.width || 320,
    height: b.height || 340,
    x: Number.isFinite(b.x) ? b.x : undefined,
    y: Number.isFinite(b.y) ? b.y : undefined,
    minWidth: 200,
    minHeight: 160,
    frame: false,
    transparent: false,
    resizable: true,
    show: false,
    skipTaskbar: false,
    alwaysOnTop: !!note.pinned,
    hasShadow: true,
    backgroundColor: paperHex(note.color),
    icon: getAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.noteId = note.id;
  win.loadFile(path.join(__dirname, '..', 'renderer', 'note', 'note.html'), {
    query: { id: note.id },
  });
  protectNavigation(win);

  const settings = store.getSettings();
  win.setOpacity(settings.noteOpacity || 1);

  win.once('ready-to-show', () => win.show());

  const saveBounds = debounce(() => {
    if (win.isDestroyed()) return;
    store.updateNote(note.id, { bounds: win.getBounds() });
  }, 350);
  win.on('resize', saveBounds);
  win.on('move', saveBounds);

  win.on('close', () => {
    if (!isQuitting) store.updateNote(note.id, { open: false });
  });
  win.on('closed', () => {
    noteWindows.delete(note.id);
    refreshTray();
  });

  noteWindows.set(note.id, win);
  store.updateNote(note.id, { open: true });
  refreshTray();
  return win;
}

function createNote(overrides = {}) {
  const settings = store.getSettings();
  const point = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(point);
  // small cascade so stacked notes don't perfectly overlap
  const jitter = (noteWindows.size % 6) * 26;
  const note = store.createNote({
    color: overrides.color || settings.defaultNoteColor,
    bounds: {
      x: Math.max(display.workArea.x,
        Math.min(point.x - 30 + jitter, display.workArea.x + display.workArea.width - 320)),
      y: Math.max(display.workArea.y,
        Math.min(point.y - 20 + jitter, display.workArea.y + display.workArea.height - 340)),
      width: 320,
      height: 340,
    },
    ...overrides,
  });
  return createNoteWindow(note);
}

function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    return settingsWindow;
  }
  settingsWindow = new BrowserWindow({
    width: 460,
    height: 640,
    minWidth: 400,
    minHeight: 500,
    title: 'Sticky Notes — Settings',
    frame: false,
    transparent: false,
    resizable: true,
    show: false,
    backgroundColor: chromeBg(),
    icon: getAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  settingsWindow.loadFile(
    path.join(__dirname, '..', 'renderer', 'settings', 'settings.html')
  );
  protectNavigation(settingsWindow);
  settingsWindow.once('ready-to-show', () => settingsWindow.show());
  settingsWindow.on('closed', () => { settingsWindow = null; });
  return settingsWindow;
}

function openManagerWindow() {
  if (managerWindow && !managerWindow.isDestroyed()) {
    managerWindow.show();
    managerWindow.focus();
    return managerWindow;
  }
  managerWindow = new BrowserWindow({
    width: 720,
    height: 620,
    minWidth: 460,
    minHeight: 420,
    title: 'Sticky Notes — All Notes',
    frame: false,
    transparent: false,
    resizable: true,
    show: false,
    backgroundColor: chromeBg(),
    icon: getAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  managerWindow.loadFile(
    path.join(__dirname, '..', 'renderer', 'manager', 'manager.html')
  );
  protectNavigation(managerWindow);
  managerWindow.once('ready-to-show', () => managerWindow.show());
  managerWindow.on('closed', () => { managerWindow = null; });
  return managerWindow;
}

// ---------------------------------------------------------------------------
// Tray
// ---------------------------------------------------------------------------

function buildTrayMenu() {
  const notes = store.getNotes()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 12);

  const noteItems = notes.length
    ? notes.map((n) => {
        const label = (stripHtml(n.contentHTML).trim() || 'Empty note').slice(0, 40);
        return {
          label: (noteWindows.has(n.id) ? '● ' : '○ ') + label,
          click: () => createNoteWindow(store.getNote(n.id) || n),
        };
      })
    : [{ label: 'No notes yet', enabled: false }];

  return Menu.buildFromTemplate([
    { label: 'New Note', click: () => { createNote(); broadcastNotesChanged(); } },
    { label: 'All Notes…', click: () => openManagerWindow() },
    { type: 'separator' },
    { label: 'Notes', enabled: false },
    ...noteItems,
    { type: 'separator' },
    { label: 'Settings…', click: () => openSettingsWindow() },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: !!store.getSettings().autoStart,
      click: (item) => {
        const s = store.setSettings({ autoStart: item.checked });
        applyAutoStart(s);
        broadcastSettings(s);
      },
    },
    { type: 'separator' },
    { label: 'Quit Sticky Notes', click: () => { isQuitting = true; app.quit(); } },
  ]);
}

function stripHtml(html) {
  return String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ');
}

const refreshTray = debounce(() => {
  if (tray && !tray.isDestroyed()) tray.setContextMenu(buildTrayMenu());
}, 100);

// Tell open windows (notably the manager) that the note set changed.
const broadcastNotesChanged = debounce(() => {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('notes:changed');
  }
  refreshTray();
}, 150);

function buildTray() {
  tray = new Tray(getTrayIcon());
  tray.setToolTip('Sticky Notes');
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', () => tray.popUpContextMenu());
  tray.on('double-click', () => createNote());
}

// ---------------------------------------------------------------------------
// System integration
// ---------------------------------------------------------------------------

function applyAutoStart(settings) {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;
  app.setLoginItemSettings({
    openAtLogin: !!settings.autoStart,
    path: process.execPath,
    args: ['--startup'],
  });
}

function broadcastSettings(settings) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('settings:changed', settings);
  }
  for (const win of noteWindows.values()) {
    if (!win.isDestroyed()) win.setOpacity(settings.noteOpacity || 1);
  }
  refreshTray();
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function senderNoteId(e) {
  const win = BrowserWindow.fromWebContents(e.sender);
  return win ? win.noteId : null;
}

ipcMain.handle('note:get', (_e, id) => store.getNote(id));
ipcMain.handle('notes:list', () => store.getNotes());
ipcMain.handle('note:new', () => {
  const w = createNote();
  broadcastNotesChanged();
  return w.noteId;
});
ipcMain.handle('note:open', (_e, id) => {
  const n = store.getNote(id);
  if (n) createNoteWindow(n);
});
ipcMain.handle('note:update', (_e, id, patch) => {
  const updated = store.updateNote(id, patch);
  if (patch && patch.color) {
    const w = noteWindows.get(id);
    if (w && !w.isDestroyed()) w.setBackgroundColor(paperHex(patch.color));
  }
  broadcastNotesChanged();
  return updated;
});
ipcMain.on('note:flush', (e, id, patch) => {
  const ownId = senderNoteId(e);
  e.returnValue = ownId && ownId === id ? store.updateNote(id, patch) : null;
  if (e.returnValue) broadcastNotesChanged();
});
ipcMain.handle('note:delete', (_e, id) => {
  store.deleteNote(id);
  const w = noteWindows.get(id);
  if (w && !w.isDestroyed()) w.destroy();
  noteWindows.delete(id);
  broadcastNotesChanged();
});
ipcMain.handle('note:duplicate', (_e, id) => {
  const src = store.getNote(id);
  if (!src) return null;
  const copy = store.createNote({
    contentHTML: src.contentHTML,
    color: src.color,
    bounds: { ...src.bounds, x: (src.bounds?.x || 100) + 24, y: (src.bounds?.y || 100) + 24 },
  });
  createNoteWindow(copy);
  broadcastNotesChanged();
  return copy.id;
});

ipcMain.handle('window:minimize', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) win.minimize();
});
ipcMain.handle('window:close', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) win.close();
});
ipcMain.handle('window:setPinned', (e, v) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win) return;
  win.setAlwaysOnTop(!!v);
  const id = senderNoteId(e);
  if (id) store.updateNote(id, { pinned: !!v });
});

ipcMain.handle('settings:get', () => store.getSettings());
ipcMain.handle('settings:set', (_e, patch) => {
  const s = store.setSettings(patch);
  nativeTheme.themeSource = s.theme || 'system';
  applyAutoStart(s);
  broadcastSettings(s);
  return s;
});

ipcMain.handle('app:openSettings', () => { openSettingsWindow(); });
ipcMain.handle('app:openManager', () => { openManagerWindow(); });

ipcMain.handle('export:run', async (e, payload) => {
  const { ids, format } = payload || {};
  const fmt = ['html', 'md', 'txt', 'json'].includes(format) ? format : 'txt';
  const all = store.getNotes();
  const notes = (!ids || ids === 'all') ? all : all.filter((n) => ids.includes(n.id));
  if (!notes.length) return { ok: false, reason: 'empty' };

  const win = BrowserWindow.fromWebContents(e.sender);
  const defaultName = notes.length === 1
    ? `${noteTitle(notes[0]).replace(/[\\/:*?"<>|]/g, '_')}.${fmt}`
    : `sticky-notes-export.${fmt}`;
  const res = await dialog.showSaveDialog(win, {
    defaultPath: defaultName,
    filters: [{ name: fmt.toUpperCase(), extensions: [fmt] }],
  });
  if (res.canceled || !res.filePath) return { ok: false, reason: 'cancel' };

  try {
    fs.writeFileSync(res.filePath, buildExport(notes, fmt), 'utf-8');
    return { ok: true, path: res.filePath, count: notes.length };
  } catch (err) {
    return { ok: false, reason: String(err.message || err) };
  }
});

ipcMain.handle('backup:import', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const res = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'Sticky Notes backup', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePaths[0]) return { ok: false, reason: 'cancel' };
  try {
    const stat = fs.statSync(res.filePaths[0]);
    if (stat.size > 50 * 1024 * 1024) throw new Error('Backup is larger than 50 MB.');
    const data = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf-8'));
    const count = store.importNotes(data);
    broadcastNotesChanged();
    return { ok: true, count };
  } catch (err) {
    return { ok: false, reason: String(err.message || err) };
  }
});

ipcMain.handle('dialog:pickMedia', async (e, kind) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const filters = kind === 'video'
    ? [{ name: 'Video', extensions: ['mp4', 'webm', 'ogg', 'mov', 'm4v'] }]
    : [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'] }];
  const res = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters,
  });
  if (res.canceled) return [];
  let skipped = 0;
  const items = res.filePaths.flatMap((fp) => {
    if (fs.statSync(fp).size > MAX_MEDIA_BYTES) {
      skipped++;
      return [];
    }
    const buf = fs.readFileSync(fp);
    const ext = path.extname(fp).slice(1).toLowerCase();
    const mime = MIME[ext] || 'application/octet-stream';
    return [{
      name: path.basename(fp),
      mime,
      dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
    }];
  });
  return { items, skipped, maxMb: MAX_MEDIA_BYTES / 1024 / 1024 };
});

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (noteWindows.size === 0) {
      if (store.getNotes().length) openManagerWindow();
      else createNote();
    } else {
      const windows = [...noteWindows.values()];
      windows.forEach((w) => w.show());
      windows[0].focus();
    }
  });

  app.whenReady().then(() => {
    const settings = store.getSettings();
    nativeTheme.themeSource = settings.theme || 'system';
    applyAutoStart(settings);
    const ses = require('electron').session.defaultSession;
    ses.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
    buildTray();

    const notes = store.getNotes();
    const openNotes = notes.filter((n) => n.open);

    if (settings.restoreNotesOnStartup && openNotes.length) {
      openNotes.forEach(createNoteWindow);
    } else if (notes.length === 0) {
      // First run — greet the user with a welcome note.
      createNote({
        contentHTML:
          '<h2>Welcome to Sticky Notes 👋</h2>' +
          '<p>This note is yours to edit. Try the toolbar above to add ' +
          '<b>bold</b> text, <i>lists</i>, <u>tables</u>, images and video.</p>' +
          '<ul><li>Click <b>+</b> for a new note</li>' +
          '<li>Click the <b>colour dot</b> to recolour</li>' +
          '<li>Click <b>More (⋯)</b> to open Settings &amp; enable auto-start</li></ul>',
      });
    } else if (!process.argv.includes('--startup')) {
      // A normal app launch should always show something, even when the user
      // has intentionally disabled restoring previously open notes.
      openManagerWindow();
    }
  });

  app.on('before-quit', () => { isQuitting = true; });

  // Keep running in the tray even when all note windows are closed.
  app.on('window-all-closed', (e) => {
    e.preventDefault?.();
  });
}
