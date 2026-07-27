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
    this.el.innerHTML = sanitizeHtml(html || '');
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
    // Native selects must keep their default mousedown behaviour or their
    // option menus will not open. Their change handlers restore savedRange.
    this.toolbar.addEventListener('mousedown', (e) => {
      if (e.target.closest('button.tb-btn')) e.preventDefault();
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

    const block = this.toolbar.querySelector('[data-role="block"]');
    const node = window.getSelection()?.anchorNode;
    const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    const blockElement = element?.closest('p,h1,h2,h3,blockquote,pre');
    if (blockElement && this.el.contains(blockElement)) block.value = blockElement.tagName;

    const size = String(document.queryCommandValue('fontSize') || '');
    const sizeSelect = this.toolbar.querySelector('[data-role="fontsize"]');
    if ([...sizeSelect.options].some((option) => option.value === size)) sizeSelect.value = size;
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
    const result = await window.api.media.pick(kind);
    const items = Array.isArray(result) ? result : (result.items || []);
    for (const it of items) {
      if (kind === 'image') {
        this.insertHTML(`<img src="${it.dataUrl}" alt="${escapeAttr(it.name)}" />`);
      } else {
        this.insertHTML(`<video src="${it.dataUrl}" controls></video>`);
      }
    }
    if (result && result.skipped) {
      alert(`${result.skipped} file(s) were skipped because each attachment must be under ${result.maxMb} MB.`);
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
        const url = normalizeWebUrl(v.url);
        if (!url) return;
        const text = v.text || url;
        this.insertHTML(`<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a>`);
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
        const url = normalizeWebUrl(v.url);
        if (!url) return;
        const embed = toEmbedUrl(url);
        if (embed) {
          this.insertHTML(`<iframe src="${escapeAttr(embed)}" allowfullscreen allow="encrypted-media"></iframe>`);
        } else {
          this.insertHTML(`<video src="${escapeAttr(url)}" controls></video>`);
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
      return;
    }
    e.preventDefault();
    const html = e.clipboardData?.getData('text/html');
    const text = e.clipboardData?.getData('text/plain') || '';
    this.insertHTML(html ? sanitizeHtml(html) : escapeHtml(text).replace(/\r?\n/g, '<br>'));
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
    if ((u.hostname === 'youtube.com' || u.hostname.endsWith('.youtube.com')) &&
        u.searchParams.get('v')) {
      return `https://www.youtube.com/embed/${u.searchParams.get('v')}`;
    }
    if (u.hostname === 'youtu.be') {
      return `https://www.youtube.com/embed${u.pathname}`;
    }
    if (u.hostname === 'vimeo.com' || u.hostname.endsWith('.vimeo.com')) {
      const id = u.pathname.split('/').filter(Boolean).pop();
      if (id) return `https://player.vimeo.com/video/${id}`;
    }
  } catch (_) {}
  return null;
}

function normalizeWebUrl(value) {
  let url = String(value || '').trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
  try {
    const parsed = new URL(url);
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) ? parsed.href : null;
  } catch (_) {
    return null;
  }
}

function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const allowed = new Set([
    'P', 'DIV', 'BR', 'H1', 'H2', 'H3', 'B', 'STRONG', 'I', 'EM', 'U', 'S',
    'STRIKE', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'A', 'IMG',
    'VIDEO', 'SOURCE', 'IFRAME', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD',
    'HR', 'SPAN', 'FONT',
  ]);
  const removeEntirely = new Set([
    'SCRIPT', 'STYLE', 'OBJECT', 'EMBED', 'META', 'LINK', 'FORM', 'INPUT',
    'BUTTON', 'SVG', 'MATH',
  ]);
  const safeStyleNames = new Set([
    'font-weight', 'font-style', 'text-decoration', 'color', 'background-color',
    'font-size', 'text-align',
  ]);

  for (const el of [...doc.body.querySelectorAll('*')]) {
    if (removeEntirely.has(el.tagName)) {
      el.remove();
      continue;
    }
    if (!allowed.has(el.tagName)) {
      el.replaceWith(...el.childNodes);
      continue;
    }

    const oldStyle = el.getAttribute('style') || '';
    const oldClass = el.getAttribute('class') || '';
    const source = el.getAttribute('src') || '';
    const href = el.getAttribute('href') || '';
    const alt = el.getAttribute('alt') || '';
    for (const attr of [...el.attributes]) el.removeAttribute(attr.name);

    if (oldStyle) {
      const probe = document.createElement('span');
      probe.setAttribute('style', oldStyle);
      const safe = [];
      for (const name of safeStyleNames) {
        const value = probe.style.getPropertyValue(name);
        if (value && !/url\s*\(/i.test(value)) safe.push(`${name}:${value}`);
      }
      if (safe.length) el.setAttribute('style', safe.join(';'));
    }

    if (el.tagName === 'UL' && /\bchecklist\b/.test(oldClass)) el.className = 'checklist';
    if (el.tagName === 'LI' && /\bchecked\b/.test(oldClass)) el.className = 'checked';

    if (el.tagName === 'A' && href) {
      const url = normalizeWebUrl(href);
      if (url) {
        el.href = url;
        el.target = '_blank';
        el.rel = 'noopener noreferrer';
      }
    }
    if (['IMG', 'VIDEO', 'SOURCE'].includes(el.tagName) && source && safeMediaUrl(source)) {
      el.setAttribute('src', source);
    }
    if (el.tagName === 'IMG') el.alt = alt;
    if (el.tagName === 'VIDEO') el.setAttribute('controls', '');
    if (el.tagName === 'IFRAME' && source) {
      const embed = toEmbedUrl(source);
      if (embed) {
        el.src = embed;
        el.setAttribute('allowfullscreen', '');
      }
    }
  }
  return doc.body.innerHTML;
}

function safeMediaUrl(value) {
  if (/^data:/i.test(value)) return /^data:(image|video)\//i.test(value);
  try {
    const parsed = new URL(value, location.href);
    return ['https:', 'data:', 'blob:'].includes(parsed.protocol);
  } catch (_) {
    return false;
  }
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
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault();
      ok.click();
    }
  }, { once: true });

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
