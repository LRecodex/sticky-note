'use strict';

// Per-note window controller: loads the note, wires the header controls,
// applies colour + theme, and saves edits back to the main process.

(async function () {
  const params = new URLSearchParams(location.search);
  const noteId = params.get('id');

  const els = {
    body: document.body,
    note: document.getElementById('note'),
    colorBtn: document.getElementById('colorBtn'),
    colorMenu: document.getElementById('colorMenu'),
    pinBtn: document.getElementById('pinBtn'),
    newBtn: document.getElementById('newBtn'),
    moreBtn: document.getElementById('moreBtn'),
    moreMenu: document.getElementById('moreMenu'),
    closeBtn: document.getElementById('closeBtn'),
    resizeHandle: document.getElementById('resizeHandle'),
  };

  let note = await window.api.notes.get(noteId);
  if (!note) { window.close(); return; }

  const editor = new window.RichEditor(document);
  editor.setContent(note.contentHTML);

  // ---- Apply text settings (font family + base size) ---------------------
  function applyTextSettings(s) {
    const ed = document.getElementById('editor');
    if (s.fontFamily) ed.style.fontFamily = s.fontFamily;
    if (s.fontSize) ed.style.fontSize = `${s.fontSize}px`;
  }
  applyTextSettings(await window.api.settings.get());

  // ---- Persistence -------------------------------------------------------
  let saveTimer = null;
  editor.onChange = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      window.api.notes.update(noteId, { contentHTML: editor.getContent() });
    }, 400);
  };

  // ---- Colour + theme ----------------------------------------------------
  function applyColor(key) {
    const c = window.STICKY.get(key);
    const r = document.documentElement.style;
    r.setProperty('--paper', c.paper);
    r.setProperty('--header', c.header);
    r.setProperty('--ink', c.ink);
    r.setProperty('--accent', c.accent);
    els.body.classList.toggle('note-dark', !!c.dark);
    els.colorBtn.style.background = c.accent;
  }
  applyColor(note.color);

  function buildColorMenu() {
    els.colorMenu.innerHTML = '';
    for (const key of window.STICKY.order) {
      const c = window.STICKY.get(key);
      const sw = document.createElement('div');
      sw.className = 'swatch' + (key === note.color ? ' active' : '');
      sw.style.background = c.paper;
      sw.style.boxShadow = `inset 0 0 0 8px ${c.header}`;
      sw.title = c.name;
      sw.onclick = () => {
        note.color = key;
        applyColor(key);
        window.api.notes.update(noteId, { color: key });
        els.colorMenu.hidden = true;
      };
      els.colorMenu.appendChild(sw);
    }
  }
  buildColorMenu();

  // ---- Pin ---------------------------------------------------------------
  function applyPinned(v) {
    note.pinned = v;
    els.pinBtn.classList.toggle('active', v);
    window.api.window.setPinned(v);
  }
  els.pinBtn.classList.toggle('active', !!note.pinned);

  // ---- Header controls ---------------------------------------------------
  els.colorBtn.onclick = (e) => {
    e.stopPropagation();
    els.moreMenu.hidden = true;
    els.colorMenu.hidden = !els.colorMenu.hidden;
  };
  els.pinBtn.onclick = () => applyPinned(!note.pinned);
  els.newBtn.onclick = () => window.api.notes.create();
  els.moreBtn.onclick = (e) => {
    e.stopPropagation();
    els.colorMenu.hidden = true;
    els.moreMenu.hidden = !els.moreMenu.hidden;
  };
  els.closeBtn.onclick = () => window.api.window.close();

  els.moreMenu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    els.moreMenu.hidden = true;
    const act = btn.dataset.act;
    if (act === 'duplicate') window.api.notes.duplicate(noteId);
    else if (act === 'manager') window.api.openManager();
    else if (act === 'settings') window.api.openSettings();
    else if (act === 'delete') {
      if (confirm('Delete this note permanently?')) window.api.notes.delete(noteId);
    }
  });

  // close popovers on outside click
  document.addEventListener('click', () => {
    els.colorMenu.hidden = true;
    els.moreMenu.hidden = true;
  });

  // ---- Manual resize handle (bottom-right) --------------------------------
  els.resizeHandle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const startX = e.screenX, startY = e.screenY;
    const startW = window.outerWidth, startH = window.outerHeight;
    const onMove = (ev) => {
      const w = Math.max(200, startW + (ev.screenX - startX));
      const h = Math.max(160, startH + (ev.screenY - startY));
      window.resizeTo(w, h);
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  // ---- Keyboard shortcuts -------------------------------------------------
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key.toLowerCase() === 'n') { e.preventDefault(); window.api.notes.create(); }
    if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); window.api.notes.update(noteId, { contentHTML: editor.getContent() }); }
  });

  // ---- React to settings changes -----------------------------------------
  // (opacity is applied on the window by the main process)
  window.api.onSettingsChanged((s) => applyTextSettings(s));

  editor.focus();
})();
