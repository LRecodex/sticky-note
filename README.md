<p align="center">
  <img src="docs/icon.png" width="120" alt="Sticky Notes icon" />
</p>

<h1 align="center">Sticky Notes</h1>

<p align="center">
  A professional, user-friendly sticky-notes app for <b>Windows</b> — with a full
  rich-text editor, themes, search, export, and auto-start.<br/>
  Built with Electron.
</p>

<p align="center">
  <img src="docs/manager.png" width="820" alt="All Notes manager with live search and export" />
</p>

<p align="center">
  <img src="docs/note-hero.png" width="300" alt="A sticky note with a heading, checklist and highlight" />
  &nbsp;&nbsp;
  <img src="docs/note-green.png" width="266" alt="A green sticky note with a list and quote" />
</p>

---

## ✨ Features

- **Many notes** — each note is its own resizable, always-available window that
  remembers its position, size, colour and pinned state.
- **Rich text editor** in every note:
  - Bold, italic, underline, strikethrough
  - Headings, quotes and code blocks
  - Text colour and highlight colour
  - Bullet / numbered lists and interactive **checklists**
  - Alignment, dividers, links
  - **Tables** (visual size picker)
  - **Images** — insert from file, paste, or drag & drop
  - **Video** — from a file, or embed YouTube / Vimeo / a direct `.mp4`
- **All Notes manager** (pictured above):
  - **Search across all notes** with matches highlighted (`Ctrl+F`)
  - **Export** a single note, your search results, or all notes to **HTML**
    (keeps formatting/images/video), **Markdown**, **plain text**, or a **JSON**
    backup
  - **Import JSON backups** without overwriting existing notes
  - Per-note Open / Copy / Delete, updating live as notes change
- **Reliable autosave** — a visible save indicator and final close-time flush
  protect the latest edits.
- **More writing space** — collapse the formatting toolbar with the `Aa` button.
- **Note colours** — 8 built-in colours, changeable per note.
- **App theme** — System / Light / Dark, plus font, size and note opacity.
- **Start with Windows** — launch on sign-in and automatically re-open the notes
  that were showing, so your stickies are there without opening anything.
- **System-tray icon** — quick access to New Note, All Notes, recent notes,
  Settings and auto-start.
- Frameless, rounded, responsive windows with a clean UI.

## 🚀 Run it (development)

```powershell
cd "sticky notes"
npm install
npm start
```

> `npm install` downloads Electron (~100 MB) the first time.

## 📦 Build a Windows `.exe`

```powershell
npm run dist            # installer  → dist/Sticky Notes-<version>-x64.exe
npm run dist:portable   # portable   → dist/Sticky Notes-<version>-portable.exe
```

Full step-by-step instructions, versioning and troubleshooting are in
**[BUILD.md](BUILD.md)**. Download a ready-made build from the
[**Releases**](../../releases) page.

## 💾 Where is my data?

Notes and settings are stored as JSON in your Windows user-data folder:

```
%APPDATA%/sticky-notes/notes.json
%APPDATA%/sticky-notes/settings.json
```

## 💡 Tips

- **New note:** the `＋` button on any note, the tray menu, or `Ctrl+N`.
- **Recolour:** click the coloured dot on a note's header.
- **Keep on top:** the 📌 button.
- **All notes / search / backup:** open **All Notes** from the tray, a note's
  `⋯` menu, or Settings — then use Search, Import, or Export.
- **Delete:** the `⋯` menu → *Delete note*.
- **Resize:** drag any window edge, or the grip in the bottom-right corner.

## 🖼 Notes on media

Images and short videos added from a file are embedded directly in the note so
they always display, even offline. Very large video files make the note's data
bigger — for long videos, prefer a YouTube/Vimeo link instead.

## 🎨 About the assets

The app / tray icon and the README screenshots are generated from code — see
`scripts/make-icon.js` and `scripts/make-screenshots.js`. No binary assets are
committed except the small README images in `docs/`.
