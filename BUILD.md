# Build &amp; Release Guide — Sticky Notes (Windows)

This guide explains how to compile the app into a distributable `.exe` you can
release, using [electron-builder](https://www.electron.build/).

---

## 1. Prerequisites

- **Windows 10 / 11** (building the Windows installer is easiest on Windows).
- **Node.js 18+** — <https://nodejs.org> (LTS is fine). Check with:
  ```powershell
  node -v
  npm -v
  ```
- Internet access the first time (electron-builder downloads its toolchain).

---

## 2. Install dependencies

From the project folder (`sticky notes`):

```powershell
npm install
```

This installs Electron and electron-builder into `node_modules/`.

---

## 3. Run in development (optional sanity check)

```powershell
npm start
```

A welcome note and the tray icon should appear. Close it before building.

---

## 4. Build the `.exe`

| Command | Output | Use it for |
| --- | --- | --- |
| `npm run dist` | `dist/Sticky Notes-<version>-x64.exe` | **Installer** (recommended release) |
| `npm run dist:portable` | `dist/Sticky Notes-<version>-portable.exe` | Single portable `.exe`, no install |
| `npm run dist:all` | both of the above | Ship installer + portable |
| `npm run pack` | `dist/win-unpacked/` | Unpacked folder for quick local testing |

Example:

```powershell
npm run dist
```

Each script first runs `npm run make-icon`, which generates
`build/icon.ico` + `build/icon.png` from the app's built-in glyph, then invokes
electron-builder. The finished files land in the **`dist/`** folder.

### What the installer does

- Lets the user pick an install folder (`allowToChangeInstallationDirectory`).
- Installs **per-user** (`perMachine: false`) — **no administrator rights
  required**.
- Creates **Desktop** and **Start-Menu** shortcuts.
- Registers a matching uninstaller in *Add/Remove Programs*.

---

## 5. Versioning a release

Bump the version before building so filenames and the installer version update:

```powershell
npm version patch    # 1.0.0 -> 1.0.1   (also: minor, major)
npm run dist
```

The version comes from `"version"` in `package.json` and flows into the
artifact name via `${version}`.

---

## 6. Changing the app icon

The icon is generated from code (`scripts/make-icon.js` → `src/main/png.js`), so
there are no binary assets to manage. To use your **own** icon instead:

1. Put a `256×256` (or larger) `icon.ico` in the `build/` folder.
2. Remove/skip the `make-icon` step, or just let your file be overwritten — to
   keep your own icon, delete the `make-icon &&` prefix from the `dist` scripts
   in `package.json`, or replace the logic in `scripts/make-icon.js`.

electron-builder reads `build/icon.ico` (see `build.win.icon` in
`package.json`).

---

## 7. Distributing the release

- **Direct download / GitHub Releases:** upload the file from `dist/`
  (`Sticky Notes-<version>-x64.exe`). The `.blockmap` file next to it is only
  needed for auto-update delta downloads — optional to publish.
- Users just run the `.exe` to install.

### SmartScreen / "Unknown publisher"

The build is **not code-signed**, so Windows SmartScreen may warn users on first
run ("Windows protected your PC"). This is normal for unsigned apps. To remove
the warning you need a **code-signing certificate**:

1. Buy an OV/EV certificate from a CA (e.g. DigiCert, Sectigo).
2. Provide it to electron-builder via environment variables:
   ```powershell
   $env:CSC_LINK = "C:\path\to\cert.pfx"
   $env:CSC_KEY_PASSWORD = "your-password"
   npm run dist
   ```
   electron-builder signs the executables automatically when these are set.

Until then, users can click **More info → Run anyway**.

---

## 8. Auto-start note

"Start with Windows" (Settings, or the tray menu) registers a login item that
points at the installed executable, so after installing, enabling it will make
your sticky notes reopen automatically on sign-in.

---

## 9. Troubleshooting

| Problem | Fix |
| --- | --- |
| `electron-builder` not found | Run `npm install` first. |
| Build fails downloading tools | Check your internet/proxy; delete `%LOCALAPPDATA%\electron-builder\Cache` and retry. |
| Icon looks wrong / missing | Run `npm run make-icon` and confirm `build/icon.ico` exists. |
| Antivirus flags the unsigned exe | Expected for unsigned builds — sign it (section 7) or whitelist locally. |
| Want a smaller download | Use `dist:portable`; or sign + publish only the installer. |

---

## Output at a glance

```
dist/
├── Sticky Notes-1.0.0-x64.exe          # NSIS installer  ← release this
├── Sticky Notes-1.0.0-x64.exe.blockmap # (optional) auto-update metadata
└── win-unpacked/                       # raw unpacked app (from `npm run pack`)
```
