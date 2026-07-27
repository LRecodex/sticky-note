'use strict';

// Settings window controller. Every change is written immediately and the main
// process broadcasts it to all open notes.

(async function () {
  let settings = await window.api.settings.get();

  const $ = (id) => document.getElementById(id);

  // ---- Save helper -------------------------------------------------------
  async function save(patch) {
    settings = await window.api.settings.set(patch);
    applyWindowTheme(settings.theme);
  }

  // ---- Window theme (for the settings window itself) ---------------------
  function applyWindowTheme(theme) {
    document.body.classList.remove('force-light', 'force-dark');
    if (theme === 'light') document.body.classList.add('force-light');
    else if (theme === 'dark') document.body.classList.add('force-dark');
  }

  // ---- Theme segmented control -------------------------------------------
  const themeSeg = $('themeSeg');
  function paintTheme() {
    themeSeg.querySelectorAll('button').forEach((b) => {
      const active = b.dataset.theme === settings.theme;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }
  themeSeg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    settings.theme = b.dataset.theme;
    paintTheme();
    save({ theme: b.dataset.theme });
  });

  // ---- Default note colour swatches --------------------------------------
  const swatches = $('swatches');
  function buildSwatches() {
    swatches.innerHTML = '';
    for (const key of window.STICKY.order) {
      const c = window.STICKY.get(key);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'swatch' + (key === settings.defaultNoteColor ? ' active' : '');
      el.style.background = c.paper;
      el.style.color = c.ink;
      el.innerHTML = `<span>${c.name}</span>`;
      el.style.boxShadow = `inset 0 22px 0 -8px ${c.header}`;
      el.setAttribute('aria-label', `${c.name} default note colour`);
      el.setAttribute('aria-pressed', String(key === settings.defaultNoteColor));
      el.onclick = () => {
        settings.defaultNoteColor = key;
        buildSwatches();
        save({ defaultNoteColor: key });
      };
      swatches.appendChild(el);
    }
  }

  // ---- Text controls -----------------------------------------------------
  const fontFamily = $('fontFamily');
  fontFamily.value = settings.fontFamily;
  fontFamily.addEventListener('change', () => save({ fontFamily: fontFamily.value }));

  const fontSize = $('fontSize');
  const fontSizeVal = $('fontSizeVal');
  fontSize.value = settings.fontSize;
  fontSizeVal.textContent = `${settings.fontSize}px`;
  fontSize.addEventListener('input', () => { fontSizeVal.textContent = `${fontSize.value}px`; });
  fontSize.addEventListener('change', () => save({ fontSize: Number(fontSize.value) }));

  const opacity = $('opacity');
  const opacityVal = $('opacityVal');
  opacity.value = Math.round((settings.noteOpacity || 1) * 100);
  opacityVal.textContent = `${opacity.value}%`;
  opacity.addEventListener('input', () => { opacityVal.textContent = `${opacity.value}%`; });
  opacity.addEventListener('change', () => save({ noteOpacity: Number(opacity.value) / 100 }));

  // ---- Toggles -----------------------------------------------------------
  const autoStart = $('autoStart');
  autoStart.checked = !!settings.autoStart;
  autoStart.addEventListener('change', () => save({ autoStart: autoStart.checked }));

  const restoreNotes = $('restoreNotes');
  restoreNotes.checked = !!settings.restoreNotesOnStartup;
  restoreNotes.addEventListener('change', () => save({ restoreNotesOnStartup: restoreNotes.checked }));

  // ---- Buttons -----------------------------------------------------------
  $('newNoteBtn').addEventListener('click', () => window.api.notes.create());
  $('managerBtn').addEventListener('click', () => window.api.openManager());
  $('closeBtn').addEventListener('click', () => window.api.window.close());

  // ---- Init --------------------------------------------------------------
  paintTheme();
  buildSwatches();
  applyWindowTheme(settings.theme);
})();
