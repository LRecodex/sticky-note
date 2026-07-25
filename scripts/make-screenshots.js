'use strict';

// Renders the REAL note / manager UI (actual HTML + CSS) with representative
// content injected at runtime, and captures PNG screenshots into docs/ for the
// README. The page's own scripts fail early (no window.api outside the app),
// which is fine — we inject the demo content ourselves.
//
//   npx electron scripts/make-screenshots.js

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.disableHardwareAcceleration();

const ROOT = path.resolve(__dirname, '..');
const NOTE_HTML = path.join(ROOT, 'src', 'renderer', 'note', 'note.html');
const MGR_HTML = path.join(ROOT, 'src', 'renderer', 'manager', 'manager.html');
const DOCS = path.join(ROOT, 'docs');
fs.mkdirSync(DOCS, { recursive: true });

const HERO_NOTE = `
  <h2>🚀 Project launch</h2>
  <p>Ship checklist for <b>Friday</b>:</p>
  <ul class="checklist">
    <li class="checked">Finalize the release notes</li>
    <li class="checked">Build the Windows installer</li>
    <li>Record the demo video</li>
    <li>Publish <b>v1.0.1</b></li>
  </ul>
  <p><span style="background:#ffe873">Reminder:</span> tag the release 🎉</p>`;

const GREEN_NOTE = `
  <h3>🛒 Weekend</h3>
  <ol><li>Oat milk</li><li>Avocados</li><li>Coffee beans</li></ol>
  <p>Call <b>Sam</b> about dinner 🍝</p>
  <blockquote>“Small notes, big calm.”</blockquote>`;

const CARDS = [
  { h: '#FFE873', t: '🚀 Project launch\nFinalize release notes, build the installer, then <mark>ship</mark> v1.0.1 🎉', d: 'Jul 25, 16:04', pin: true, open: true },
  { h: '#9BE7AE', t: '🛒 Groceries\nOat milk · Avocados · Coffee beans\nCall Sam about dinner', d: 'Jul 25, 14:20', open: true },
  { h: '#9CCDF5', t: '📦 Release checklist\nTag the build and <mark>ship</mark> the Windows installer to GitHub', d: 'Jul 24, 09:11' },
  { h: '#F5A9C7', t: '💡 Ideas\nDark mode ✓ · Search ✓ · Export ✓ · Reminders?', d: 'Jul 23, 20:45' },
  { h: '#C4A9F5', t: '📚 Reading\n“Deep Work”, chapter 3 — notes and quotes', d: 'Jul 22, 08:02' },
  { h: '#FFB877', t: '🎬 Demo script\nRecord a 60s clip, then <mark>ship</mark> to the release page', d: 'Jul 21, 17:30', open: true },
];

function noteInjectJs(vars, content) {
  return `(function(){
    var v=${JSON.stringify(vars || '')};
    if(v){v.split(';').forEach(function(p){if(!p.trim())return;var kv=p.split(':');document.documentElement.style.setProperty(kv[0].trim(),kv[1].trim());});}
    var dot=document.getElementById('colorBtn');
    if(dot){dot.style.background=getComputedStyle(document.documentElement).getPropertyValue('--accent');}
    var ed=document.getElementById('editor'); if(ed) ed.innerHTML=${JSON.stringify(content)};
  })();`;
}

function managerInjectJs() {
  const cards = CARDS.map((c) => `
    <div class="card">
      <div class="bar" style="background:${c.h}"></div>
      <div class="preview">${c.t}</div>
      <div class="meta"><span class="date">${c.d}</span>${c.pin ? '<span class="badge">📌</span>' : ''}${c.open ? '<span class="badge">🟢</span>' : ''}</div>
      <div class="actions"><button>Open</button><button>Export</button><button>Copy</button><button class="danger">Delete</button></div>
    </div>`).join('');
  return `(function(){
    var g=document.getElementById('grid'); if(g) g.innerHTML=${JSON.stringify(cards)};
    var s=document.getElementById('search'); if(s) s.value='ship';
    var c=document.getElementById('countBar'); if(c) c.textContent='3 matches for \\u201Cship\\u201D';
    var x=document.getElementById('searchClear'); if(x) x.hidden=false;
  })();`;
}

const shots = [
  { file: 'note-hero.png', htmlFile: NOTE_HTML, w: 360, h: 440, bg: '#FFF7C4', js: noteInjectJs(null, HERO_NOTE) },
  { file: 'note-green.png', htmlFile: NOTE_HTML, w: 320, h: 360, bg: '#D9F5E0',
    js: noteInjectJs('--paper:#D9F5E0;--header:#9BE7AE;--ink:#0f3d1e;--accent:#3aa564', GREEN_NOTE) },
  { file: 'manager.png', htmlFile: MGR_HTML, w: 760, h: 560, bg: '#f4f5f7', js: managerInjectJs() },
];

async function capture(s) {
  const win = new BrowserWindow({
    x: 40, y: 40, width: s.w, height: s.h,
    frame: false, show: true, useContentSize: true,
    backgroundColor: s.bg,
    webPreferences: { contextIsolation: true },
  });
  try {
    await win.loadFile(s.htmlFile);
    await new Promise((r) => setTimeout(r, 400));
    await win.webContents.executeJavaScript(s.js);
    await new Promise((r) => setTimeout(r, 500));
    const png = (await win.webContents.capturePage()).toPNG();
    fs.writeFileSync(path.join(DOCS, s.file), png);
    console.log(`wrote docs/${s.file} (${png.length} bytes)`);
  } catch (err) {
    console.log(`FAILED ${s.file}: ${err.message}`);
  } finally {
    win.destroy();
  }
}

app.whenReady().then(async () => {
  const arg = process.argv.find((a) => a.startsWith('--shot='));
  const idx = arg ? Number(arg.split('=')[1]) : null;
  const list = idx == null ? shots : [shots[idx]];
  for (const s of list) await capture(s);
  app.quit();
});
