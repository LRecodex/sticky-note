'use strict';

const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// ---------------------------------------------------------------------------
// Simple JSON-file backed store for notes and settings.
// Files live in the OS-specific userData folder so they survive app updates.
// ---------------------------------------------------------------------------

const DATA_DIR = app.getPath('userData');
const NOTES_FILE = path.join(DATA_DIR, 'notes.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const NOTE_COLORS = new Set([
  'yellow', 'green', 'pink', 'blue', 'purple', 'orange', 'gray', 'charcoal',
]);
const FONT_FAMILIES = new Set([
  "'Segoe UI', system-ui, sans-serif",
  'Arial, sans-serif',
  "'Georgia', serif",
  "'Times New Roman', serif",
  "'Cascadia Code', 'Consolas', monospace",
  "'Comic Sans MS', cursive",
]);

const DEFAULT_SETTINGS = {
  theme: 'system',            // 'system' | 'light' | 'dark'
  defaultNoteColor: 'yellow', // key into the shared colour palette
  autoStart: false,           // launch app when Windows starts
  restoreNotesOnStartup: true,// re-open notes that were open at last quit
  fontFamily: "'Segoe UI', system-ui, sans-serif",
  fontSize: 15,               // px, editor default
  noteOpacity: 1,             // 0.5 - 1
};

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (_) {
    return fallback;
  }
}

function writeJsonAtomic(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    // Windows can reject replacing an existing destination. Keep a backup so a
    // failed replacement never leaves the user without the last good file.
    const backup = `${file}.bak`;
    if (fs.existsSync(file)) fs.copyFileSync(file, backup);
    fs.copyFileSync(tmp, file);
    fs.unlinkSync(tmp);
    if (!fs.existsSync(file)) throw err;
  }
}

// ---- Settings --------------------------------------------------------------

function cleanSettings(patch = {}) {
  const clean = {};
  if (['system', 'light', 'dark'].includes(patch.theme)) clean.theme = patch.theme;
  if (NOTE_COLORS.has(patch.defaultNoteColor)) clean.defaultNoteColor = patch.defaultNoteColor;
  if (typeof patch.autoStart === 'boolean') clean.autoStart = patch.autoStart;
  if (typeof patch.restoreNotesOnStartup === 'boolean') {
    clean.restoreNotesOnStartup = patch.restoreNotesOnStartup;
  }
  if (FONT_FAMILIES.has(patch.fontFamily)) clean.fontFamily = patch.fontFamily;
  if (Number.isFinite(patch.fontSize)) {
    clean.fontSize = Math.round(Math.min(24, Math.max(12, patch.fontSize)));
  }
  if (Number.isFinite(patch.noteOpacity)) {
    clean.noteOpacity = Math.min(1, Math.max(0.5, patch.noteOpacity));
  }
  return clean;
}

function getSettings() {
  return { ...DEFAULT_SETTINGS, ...cleanSettings(readJson(SETTINGS_FILE, {})) };
}

function setSettings(patch) {
  const next = { ...getSettings(), ...cleanSettings(patch) };
  writeJsonAtomic(SETTINGS_FILE, next);
  return next;
}

// ---- Notes -----------------------------------------------------------------

function cleanBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return undefined;
  const clean = {};
  for (const key of ['x', 'y', 'width', 'height']) {
    if (Number.isFinite(bounds[key])) clean[key] = Math.round(bounds[key]);
  }
  if (clean.width !== undefined) clean.width = Math.min(1600, Math.max(200, clean.width));
  if (clean.height !== undefined) clean.height = Math.min(1200, Math.max(160, clean.height));
  return clean;
}

function cleanNotePatch(patch = {}) {
  const clean = {};
  if (typeof patch.title === 'string') clean.title = patch.title.slice(0, 200);
  if (typeof patch.contentHTML === 'string') clean.contentHTML = patch.contentHTML;
  if (NOTE_COLORS.has(patch.color)) clean.color = patch.color;
  const bounds = cleanBounds(patch.bounds);
  if (bounds) clean.bounds = bounds;
  if (typeof patch.pinned === 'boolean') clean.pinned = patch.pinned;
  if (typeof patch.open === 'boolean') clean.open = patch.open;
  return clean;
}

function getNotes() {
  const notes = readJson(NOTES_FILE, null);
  return Array.isArray(notes) ? notes : [];
}

function saveNotes(notes) {
  writeJsonAtomic(NOTES_FILE, notes);
}

function getNote(id) {
  return getNotes().find((n) => n.id === id) || null;
}

function createNote(overrides = {}) {
  const notes = getNotes();
  const now = Date.now();
  const clean = cleanNotePatch(overrides);
  const note = {
    id: crypto.randomUUID(),
    title: '',
    contentHTML: '',
    color: getSettings().defaultNoteColor,
    bounds: { x: undefined, y: undefined, width: 320, height: 340 },
    pinned: false,
    open: true,
    createdAt: now,
    updatedAt: now,
    ...clean,
  };
  notes.push(note);
  saveNotes(notes);
  return note;
}

function updateNote(id, patch) {
  const notes = getNotes();
  const idx = notes.findIndex((n) => n.id === id);
  if (idx === -1) return null;
  notes[idx] = { ...notes[idx], ...cleanNotePatch(patch), updatedAt: Date.now() };
  saveNotes(notes);
  return notes[idx];
}

function deleteNote(id) {
  const notes = getNotes().filter((n) => n.id !== id);
  saveNotes(notes);
}

function importNotes(input) {
  if (!Array.isArray(input)) throw new Error('Backup must contain an array of notes.');
  const notes = getNotes();
  const ids = new Set(notes.map((note) => note.id));
  const now = Date.now();
  let imported = 0;

  for (const raw of input.slice(0, 5000)) {
    if (!raw || typeof raw !== 'object') continue;
    const clean = cleanNotePatch(raw);
    if (typeof clean.contentHTML !== 'string') continue;
    let id = typeof raw.id === 'string' && raw.id.length <= 100 ? raw.id : crypto.randomUUID();
    if (ids.has(id)) id = crypto.randomUUID();
    ids.add(id);
    notes.push({
      id,
      title: clean.title || '',
      contentHTML: clean.contentHTML,
      color: clean.color || DEFAULT_SETTINGS.defaultNoteColor,
      bounds: clean.bounds || { width: 320, height: 340 },
      pinned: !!clean.pinned,
      open: false,
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : now,
      updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
    });
    imported++;
  }

  if (!imported) throw new Error('No valid notes were found in this backup.');
  saveNotes(notes);
  return imported;
}

module.exports = {
  DATA_DIR,
  getSettings,
  setSettings,
  getNotes,
  getNote,
  createNote,
  updateNote,
  deleteNote,
  importNotes,
};
