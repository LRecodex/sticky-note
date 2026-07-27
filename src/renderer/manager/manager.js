'use strict';

// Notes manager: browse, search across all notes, and export to a file.

(function () {
  const $ = (id) => document.getElementById(id);
  const els = {
    grid: $('grid'),
    search: $('search'),
    searchClear: $('searchClear'),
    countBar: $('countBar'),
    empty: $('empty'),
    emptyText: $('emptyText'),
    exportBtn: $('exportBtn'),
    importBtn: $('importBtn'),
    newBtn: $('newBtn'),
    closeBtn: $('closeBtn'),
    modalOverlay: $('modalOverlay'),
    scopeSeg: $('scopeSeg'),
    exportCancel: $('exportCancel'),
    exportGo: $('exportGo'),
    toast: $('toast'),
  };

  let notes = [];
  let query = '';

  // ---- Helpers -----------------------------------------------------------
  const scratch = document.createElement('div');
  function toText(html) {
    scratch.innerHTML = String(html || '')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<img[^>]*>/gi, ' [image] ')
      .replace(/<video[\s\S]*?<\/video>/gi, ' [video] ')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' [video] ');
    return (scratch.textContent || '').replace(/\n{2,}/g, '\n').trim();
  }

  function esc(s) {
    return String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  }

  function highlight(text, q) {
    if (!q) return esc(text);
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i === -1) return esc(text);
    // center the preview around the first match
    const start = Math.max(0, i - 40);
    let slice = text.slice(start);
    if (start > 0) slice = '…' + slice;
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    return esc(slice).replace(new RegExp(esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
      (m) => `<mark>${m}</mark>`);
  }

  function relTime(ts) {
    const d = ts ? new Date(ts) : new Date();
    return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  // ---- Render ------------------------------------------------------------
  function visibleNotes() {
    const list = [...notes].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!query) return list.map((n) => ({ n, text: toText(n.contentHTML) }));
    const q = query.toLowerCase();
    return list
      .map((n) => ({ n, text: toText(n.contentHTML) }))
      .filter((x) => x.text.toLowerCase().includes(q));
  }

  function render() {
    const items = visibleNotes();
    els.grid.innerHTML = '';

    // count bar
    if (query) {
      els.countBar.textContent = `${items.length} match${items.length === 1 ? '' : 'es'} for “${query}”`;
    } else {
      els.countBar.textContent = `${notes.length} note${notes.length === 1 ? '' : 's'}`;
    }

    // empty state
    const isEmpty = items.length === 0;
    els.empty.hidden = !isEmpty;
    if (isEmpty) {
      els.emptyText.textContent = query ? 'No notes match your search.' : 'No notes yet. Click “＋ New”.';
    }

    for (const { n, text } of items) {
      const c = window.STICKY.get(n.color);
      const card = document.createElement('div');
      card.className = 'card';
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `Open note: ${text.slice(0, 80) || 'Empty note'}`);

      const preview = text
        ? `<div class="preview">${highlight(text, query)}</div>`
        : `<div class="preview"><span class="empty-note">Empty note</span></div>`;

      card.innerHTML = `
        <div class="bar" style="background:${c.header}"></div>
        ${preview}
        <div class="meta">
          <span class="date">${esc(relTime(n.updatedAt))}</span>
          ${n.pinned ? '<span class="badge" title="Kept on top">📌</span>' : ''}
          ${n.open ? '<span class="badge" title="Currently open">🟢</span>' : ''}
        </div>
        <div class="actions">
          <button data-act="open">Open</button>
          <button data-act="export">Export</button>
          <button data-act="duplicate">Copy</button>
          <button data-act="delete" class="danger">Delete</button>
        </div>`;

      card.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) { window.api.notes.open(n.id); return; }
        e.stopPropagation();
        handleAction(btn.dataset.act, n);
      });
      card.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('button')) {
          e.preventDefault();
          window.api.notes.open(n.id);
        }
      });

      els.grid.appendChild(card);
    }
  }

  function handleAction(act, n) {
    if (act === 'open') window.api.notes.open(n.id);
    else if (act === 'duplicate') window.api.notes.duplicate(n.id);
    else if (act === 'export') openExportModal([n.id]);
    else if (act === 'delete') {
      if (confirm('Delete this note permanently?')) window.api.notes.delete(n.id);
    }
  }

  // ---- Export modal ------------------------------------------------------
  let exportIds = 'all'; // 'all' | array of ids

  function openExportModal(ids) {
    exportIds = ids || 'all';
    // if exporting a single note, hide the scope switch
    const single = Array.isArray(ids) && ids.length === 1 && !query;
    els.scopeSeg.parentElement.querySelectorAll('.field-label')[0].style.display = single ? 'none' : '';
    els.scopeSeg.style.display = single ? 'none' : '';
    els.modalOverlay.hidden = false;
  }

  function closeExportModal() { els.modalOverlay.hidden = true; }

  els.scopeSeg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    els.scopeSeg.querySelectorAll('button').forEach((x) => {
      x.classList.remove('active');
      x.setAttribute('aria-pressed', 'false');
    });
    b.classList.add('active');
    b.setAttribute('aria-pressed', 'true');
  });

  els.exportBtn.addEventListener('click', () => openExportModal('all'));
  els.importBtn.addEventListener('click', async () => {
    const res = await window.api.importBackup();
    if (res?.ok) toast(`Imported ${res.count} note(s)`);
    else if (res?.reason !== 'cancel') toast(`Import failed: ${res?.reason || 'unknown error'}`);
  });
  els.exportCancel.addEventListener('click', closeExportModal);
  els.modalOverlay.addEventListener('click', (e) => {
    if (e.target === els.modalOverlay) closeExportModal();
  });

  els.exportGo.addEventListener('click', async () => {
    const fmt = document.querySelector('input[name="fmt"]:checked').value;
    let ids;
    if (Array.isArray(exportIds) && exportIds.length === 1 && els.scopeSeg.style.display === 'none') {
      ids = exportIds; // single-note export
    } else {
      const scope = els.scopeSeg.querySelector('button.active')?.dataset.scope || 'all';
      ids = scope === 'all' ? 'all' : visibleNotes().map((x) => x.n.id);
    }
    closeExportModal();
    const res = await window.api.export({ ids, format: fmt });
    if (res && res.ok) toast(`Exported ${res.count} note(s) → ${res.path.split(/[\\/]/).pop()}`);
    else if (res && res.reason !== 'cancel') toast(`Export failed: ${res.reason || 'unknown error'}`);
  });

  // ---- Toast -------------------------------------------------------------
  let toastTimer = null;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3200);
  }

  // ---- Search ------------------------------------------------------------
  els.search.addEventListener('input', () => {
    query = els.search.value.trim();
    els.searchClear.hidden = !query;
    render();
  });
  els.searchClear.addEventListener('click', () => {
    els.search.value = '';
    query = '';
    els.searchClear.hidden = true;
    render();
    els.search.focus();
  });

  els.newBtn.addEventListener('click', () => window.api.notes.create());
  els.closeBtn.addEventListener('click', () => window.api.window.close());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.modalOverlay.hidden) closeExportModal();
      else window.api.window.close();
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); els.search.focus(); }
  });

  // ---- Theme -------------------------------------------------------------
  function applyTheme(theme) {
    document.body.classList.remove('force-light', 'force-dark');
    if (theme === 'light') document.body.classList.add('force-light');
    else if (theme === 'dark') document.body.classList.add('force-dark');
  }

  // ---- Data --------------------------------------------------------------
  async function reload() {
    notes = await window.api.notes.list();
    render();
  }

  window.api.onNotesChanged(() => reload());
  window.api.onSettingsChanged((s) => applyTheme(s.theme));

  (async function init() {
    const settings = await window.api.settings.get();
    applyTheme(settings.theme);
    await reload();
    els.search.focus();
  })();
})();
