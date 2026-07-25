'use strict';

// Lightweight rich-text editor built on a contenteditable surface.
// Handles the toolbar, media insertion, tables, checklists, links,
// paste/drop of images, and active-state tracking.

class RichEditor {
  constructor(root) {
    this.el = root.querySelector('#editor');
    this.toolbar = root.querySelector('#toolbar');
    this.root = root;
    this.onChange = () => {};
    this.savedRange = null;
    this._bind();
  }

  setContent(html) {
    this.el.innerHTML = html || '';
  }

  getContent() {
    return this.el.innerHTML;
  }

  focus() {
    this.el.focus();
  }

  _bind() {
    // Persist selection so toolbar clicks (which steal focus) still target it.
    document.addEventListener('selectionchange', () => {
      const sel = window.getSelection();
      if (sel.rangeCount && this.el.contains(sel.anchorNode)) {
        this.savedRange = sel.getRangeAt(0).cloneRange();
        this._updateActive();
      }
    });

    this.el.addEventListener('input', () => this.onChange());
    this.el.addEventListener('blur', () => this.onChange());

    // Toolbar
    this.toolbar.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cmd],[data-act]');
      if (!btn) return;
      e.preventDefault();
      this._restore();
      if (btn.dataset.cmd) {
        this.exec(btn.dataset.cmd);
      } else if (btn.dataset.act) {
        this._action(btn.dataset.act);
      }
    });
    // Prevent toolbar buttons from stealing selection before click fires.
    this.toolbar.addEventListener('mousedown', (e) => {
      if (e.target.closest('.tb-btn, .tb-select')) e.preventDefault();
    });

    // Block-style select
    const blockSel = this.toolbar.querySelector('[data-role="block"]');
    blockSel.addEventListener('change', () => {
      this._restore();
      this.exec('formatBlock', blockSel.value);
    });

    // Font size
    const sizeSel = this.toolbar.querySelector('[data-role="fontsize"]');
    sizeSel.addEventListener('change', () => {
      this._restore();
      this.exec('fontSize', sizeSel.value);
    });

    // Colour inputs
    this.toolbar.querySelector('[data-role="forecolor"]').addEventListener('input', (e) => {
      this._restore();
      this.exec('foreColor', e.target.value);
    });
    this.toolbar.querySelector('[data-role="hilite"]').addEventListener('input', (e) => {
      this._restore();
      this.exec('hiliteColor', e.target.value);
    });

    // Checklist toggling via delegation
    this.el.addEventListener('click', (e) => {
      const li = e.target.closest('.checklist > li');
      if (li && this.el.contains(li)) {
        // toggle only when clicking near the checkbox marker
        if (e.offsetX < 24) {
          li.classList.toggle('checked');
          this.onChange();
        }
      }
    });

    // Paste: keep images, strip risky markup handled by CSP anyway.
    this.el.addEventListener('paste', (e) => this._handlePaste(e));

    // Drag & drop media files
    this.el.addEventListener('dragover', (e) => { e.preventDefault(); });
    this.el.addEventListener('drop', (e) => this._handleDrop(e));
  }

  exec(cmd, value = null) {
    this.el.focus();
    try {
      document.execCommand('styleWithCSS', false, true);
    } catch (_) {}
    document.execCommand(cmd, false, value);
    this.onChange();
    this._updateActive();
  }

  insertHTML(html) {
    this.el.focus();
    this._restore();
    document.execCommand('insertHTML', false, html);
    this.onChange();
  }

  _restore() {
    if (!this.savedRange) return;
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(this.savedRange);
  }

  _updateActive() {
    const cmds = ['bold', 'italic', 'underline', 'strikeThrough',
      'insertUnorderedList', 'insertOrderedList',
      'justifyLeft', 'justifyCenter', 'justifyRight'];
    for (const cmd of cmds) {
      const btn = this.toolbar.querySelector(`[data-cmd="${cmd}"]`);
      if (!btn) continue;
      let on = false;
      try { on = document.queryCommandState(cmd); } catch (_) {}
      btn.classList.toggle('active', on);
    }
  }

  // ---- Actions -------------------------------------------------------------

  _action(act) {
    switch (act) {
      case 'checklist': return this._insertChecklist();
      case 'link': return this._insertLink();
      case 'image': return this._pickMedia('image');
      case 'video': return this._insertVideo();
      case 'table': return this._insertTable();
      default: break;
    }
  }

  _insertChecklist() {
    this.insertHTML('<ul class="checklist"><li>To-do item</li></ul>');
  }

  async _pickMedia(kind) {
    const items = await window.api.media.pick(kind);
    for (const it of items) {
      if (kind === 'image') {
        this.insertHTML(`<img src="${it.dataUrl}" alt="${escapeAttr(it.name)}" />`);
      } else {
        this.insertHTML(`<video src="${it.dataUrl}" controls></video>`);
      }
    }
  }

  _insertLink() {
    openModal({
      title: 'Insert link',
      fields: [
        { name: 'text', label: 'Text to show', type: 'text' },
        { name: 'url', label: 'URL', type: 'url', placeholder: 'https://' },
      ],
      onOk: (v) => {
        if (!v.url) return;
        const text = v.text || v.url;
        this.insertHTML(`<a href="${escapeAttr(v.url)}" target="_blank">${escapeHtml(text)}</a>`);
      },
    });
  }

  _insertVideo() {
    openModal({
      title: 'Insert video',
      fields: [
        { name: 'url', label: 'Video URL (YouTube, Vimeo, or .mp4)', type: 'url', placeholder: 'https://' },
      ],
      extraButton: {
        label: 'From file…',
        onClick: () => { closeModal(); this._pickMedia('video'); },
      },
      onOk: (v) => {
        if (!v.url) return;
        const embed = toEmbedUrl(v.url);
        if (embed) {
          this.insertHTML(`<iframe src="${escapeAttr(embed)}" allowfullscreen allow="encrypted-media"></iframe>`);
        } else {
          this.insertHTML(`<video src="${escapeAttr(v.url)}" controls></video>`);
        }
      },
    });
  }

  _insertTable() {
    openTablePicker((rows, cols, header) => {
      let html = '<table>';
      for (let r = 0; r < rows; r++) {
        html += '<tr>';
        for (let c = 0; c < cols; c++) {
          const tag = header && r === 0 ? 'th' : 'td';
          html += `<${tag}><br></${tag}>`;
        }
        html += '</tr>';
      }
      html += '</table><p><br></p>';
      this.insertHTML(html);
    });
  }

  _handlePaste(e) {
    const files = Array.from(e.clipboardData?.files || []);
    const imgFile = files.find((f) => f.type.startsWith('image/'));
    if (imgFile) {
      e.preventDefault();
      const reader = new FileReader();
      reader.onload = () => this.insertHTML(`<img src="${reader.result}" />`);
      reader.readAsDataURL(imgFile);
    }
  }

  _handleDrop(e) {
    const files = Array.from(e.dataTransfer?.files || []);
    if (!files.length) return;
    e.preventDefault();
    for (const f of files) {
      if (!f.type.startsWith('image/') && !f.type.startsWith('video/')) continue;
      const reader = new FileReader();
      reader.onload = () => {
        const tag = f.type.startsWith('video/')
          ? `<video src="${reader.result}" controls></video>`
          : `<img src="${reader.result}" />`;
        this.insertHTML(tag);
      };
      reader.readAsDataURL(f);
    }
  }
}

// ---- Embed helpers ---------------------------------------------------------

function toEmbedUrl(url) {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtube.com') && u.searchParams.get('v')) {
      return `https://www.youtube.com/embed/${u.searchParams.get('v')}`;
    }
    if (u.hostname === 'youtu.be') {
      return `https://www.youtube.com/embed${u.pathname}`;
    }
    if (u.hostname.includes('vimeo.com')) {
      const id = u.pathname.split('/').filter(Boolean).pop();
      if (id) return `https://player.vimeo.com/video/${id}`;
    }
  } catch (_) {}
  return null;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}
function escapeAttr(s) { return escapeHtml(s); }

// ---- Modal system ----------------------------------------------------------

function openModal({ title, fields, onOk, extraButton }) {
  const overlay = document.getElementById('modalOverlay');
  const modal = document.getElementById('modal');
  modal.innerHTML = '';

  const h = document.createElement('h3');
  h.textContent = title;
  modal.appendChild(h);

  const inputs = {};
  for (const f of fields) {
    const label = document.createElement('label');
    label.textContent = f.label;
    const input = document.createElement('input');
    input.type = f.type || 'text';
    if (f.placeholder) input.placeholder = f.placeholder;
    inputs[f.name] = input;
    modal.appendChild(label);
    modal.appendChild(input);
  }

  const actions = document.createElement('div');
  actions.className = 'modal-actions';
  if (extraButton) {
    const eb = document.createElement('button');
    eb.className = 'btn-ghost';
    eb.textContent = extraButton.label;
    eb.onclick = extraButton.onClick;
    actions.appendChild(eb);
  }
  const cancel = document.createElement('button');
  cancel.className = 'btn-ghost';
  cancel.textContent = 'Cancel';
  cancel.onclick = closeModal;
  const ok = document.createElement('button');
  ok.className = 'btn-primary';
  ok.textContent = 'Insert';
  ok.onclick = () => {
    const values = {};
    for (const k in inputs) values[k] = inputs[k].value.trim();
    closeModal();
    onOk(values);
  };
  actions.appendChild(cancel);
  actions.appendChild(ok);
  modal.appendChild(actions);

  overlay.hidden = false;
  const first = Object.values(inputs)[0];
  if (first) first.focus();
}

function openTablePicker(onPick) {
  const overlay = document.getElementById('modalOverlay');
  const modal = document.getElementById('modal');
  modal.innerHTML = '';
  const ROWS = 8, COLS = 8;

  const h = document.createElement('h3');
  h.textContent = 'Insert table';
  modal.appendChild(h);

  const picker = document.createElement('div');
  picker.className = 'grid-picker';
  const cells = [];
  let selR = 1, selC = 1;

  const paint = () => {
    cells.forEach((cell, i) => {
      const r = Math.floor(i / COLS), c = i % COLS;
      cell.classList.toggle('on', r < selR && c < selC);
    });
    label.textContent = `${selR} × ${selC}`;
  };

  for (let i = 0; i < ROWS * COLS; i++) {
    const cell = document.createElement('div');
    const r = Math.floor(i / COLS), c = i % COLS;
    cell.onmouseenter = () => { selR = r + 1; selC = c + 1; paint(); };
    cell.onclick = () => finish();
    cells.push(cell);
    picker.appendChild(cell);
  }
  modal.appendChild(picker);

  const label = document.createElement('div');
  label.className = 'grid-label';
  modal.appendChild(label);

  const headerLabel = document.createElement('label');
  const headerChk = document.createElement('input');
  headerChk.type = 'checkbox';
  headerChk.checked = true;
  headerLabel.style.display = 'flex';
  headerLabel.style.alignItems = 'center';
  headerLabel.style.gap = '6px';
  headerLabel.appendChild(headerChk);
  headerLabel.appendChild(document.createTextNode('First row is a header'));
  modal.appendChild(headerLabel);

  const actions = document.createElement('div');
  actions.className = 'modal-actions';
  const cancel = document.createElement('button');
  cancel.className = 'btn-ghost';
  cancel.textContent = 'Cancel';
  cancel.onclick = closeModal;
  actions.appendChild(cancel);
  modal.appendChild(actions);

  const finish = () => { closeModal(); onPick(selR, selC, headerChk.checked); };

  paint();
  overlay.hidden = false;
}

function closeModal() {
  document.getElementById('modalOverlay').hidden = true;
}

document.addEventListener('click', (e) => {
  if (e.target.id === 'modalOverlay') closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

window.RichEditor = RichEditor;
