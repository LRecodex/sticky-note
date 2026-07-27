# Changelog

All notable changes to Sticky Notes are documented here.

## 1.1.0 — 2026-07-27

### Added
- JSON backup import in All Notes.
- Visible autosave status and a synchronous final save when a note closes.
- Collapsible formatting toolbar and a native minimize control.
- Keyboard navigation and focus styling for note cards, colour choices, settings,
  and dialogs.

### Fixed
- Style and font-size dropdowns now open and apply formatting correctly.
- Text and highlight colour pickers no longer have their native click cancelled.
- Notes can no longer lose the last fraction of a second of edits when closing.
- Restored note windows are moved back on-screen after monitor/layout changes.
- A normal app launch always shows All Notes when note restoration is disabled.
- Pasted rich text, imported content, exported HTML, and external links are
  sanitized or constrained to safe protocols.
- Large media files are rejected before they can freeze or excessively inflate
  the notes database.
- Settings and note updates are schema-checked before being persisted.

### Changed
- Upgraded to Electron 43.2 and electron-builder 26.15.3.
- Dependency audit is clean with zero known vulnerabilities.

## 1.0.1 — 2026-07-25

### Fixed
- **First-open rendering bug**: on launch a note showed a dark overlay, a stray
  white box, and the colour/context menus already open. Root cause was the CSS
  `display` rules overriding the `hidden` attribute; the `hidden` attribute now
  always wins. Notes now open clean and smooth.
- Switched note / settings / manager windows to **opaque backgrounds** (from
  transparent) to eliminate compositing artifacts and muddy colours on Windows;
  each note window now paints its paper colour instantly with no white flash.

### Changed
- **New modern app icon** — a stacked, anti-aliased sticky-notes glyph
  (coral + gradient-yellow with text lines), generated from code.
- README now includes the app icon and real UI screenshots.

## 1.0.0 — 2026-07-25

First public release. A professional sticky-notes app for Windows built with
Electron.

### Notes
- Create unlimited notes, each in its own frameless, **resizable** window.
- Windows remember their position, size, colour and pinned state.
- **Keep on top** (pin) per note.
- 8 built-in note colours, changeable per note.

### Rich text editor (in every note)
- Bold, italic, underline, strikethrough.
- Headings, quotes and code blocks.
- Text colour and highlight colour.
- Bullet / numbered lists and interactive **checklists**.
- Alignment, dividers and links.
- **Tables** with a visual size picker.
- **Images** — from a file, pasted, or drag-and-dropped (embedded in the note).
- **Video** — from a file, or embedded from YouTube / Vimeo / a direct `.mp4`.

### All Notes manager
- Grid of every note with live previews and status badges.
- **Search across all notes** with matches highlighted (`Ctrl+F`).
- **Export to file**: a single note, the current search results, or all notes to
  **HTML**, **Markdown**, **plain text**, or a **JSON** backup.
- Per-note Open / Copy / Delete, updating live as notes change.

### Settings
- App theme: **System / Light / Dark**.
- Default note colour, font family, base font size and note opacity.

### Startup & system integration
- **Start with Windows** (login item) — optional.
- **Restore notes on startup** so pinned/open notes reappear automatically after
  sign-in, with no need to open the app manually.
- System-tray menu: New Note, All Notes, recent notes, Settings and auto-start.

### Packaging
- One-command Windows build via electron-builder (`npm run dist`) producing an
  NSIS installer; portable build available (`npm run dist:portable`).
- App/tray icon generated from code — no binary assets checked in.
- Per-user install (no administrator rights required), with Desktop and
  Start-Menu shortcuts.
