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
  fs.renameSync(tmp, file);
}

// ---- Settings --------------------------------------------------------------

function getSettings() {
  return { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, {}) };
}

function setSettings(patch) {
  const next = { ...getSettings(), ...patch };
  writeJsonAtomic(SETTINGS_FILE, next);
  return next;
}

// ---- Notes -----------------------------------------------------------------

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
    ...overrides,
  };
  notes.push(note);
  saveNotes(notes);
  return note;
}

function updateNote(id, patch) {
  const notes = getNotes();
  const idx = notes.findIndex((n) => n.id === id);
  if (idx === -1) return null;
  notes[idx] = { ...notes[idx], ...patch, updatedAt: Date.now() };
  saveNotes(notes);
  return notes[idx];
}

function deleteNote(id) {
  const notes = getNotes().filter((n) => n.id !== id);
  saveNotes(notes);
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
};
