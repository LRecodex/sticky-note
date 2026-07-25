'use strict';

// Generates build/icon.ico and build/icon.png from the app's PNG glyph so
// electron-builder has a real Windows icon. Runs in plain Node (no Electron).
//
//   node scripts/make-icon.js

const fs = require('fs');
const path = require('path');
const { buildPng } = require('../src/main/png');

const OUT_DIR = path.join(__dirname, '..', 'build');
const SIZES = [16, 24, 32, 48, 64, 128, 256];

function buildIco(sizes) {
  const images = sizes.map((s) => ({ size: s, data: buildPng(s) }));

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);

  const dirEntrySize = 16;
  let offset = header.length + images.length * dirEntrySize;

  const entries = [];
  const blobs = [];
  for (const img of images) {
    const entry = Buffer.alloc(dirEntrySize);
    entry.writeUInt8(img.size >= 256 ? 0 : img.size, 0); // width (0 = 256)
    entry.writeUInt8(img.size >= 256 ? 0 : img.size, 1); // height
    entry.writeUInt8(0, 2);  // colour palette
    entry.writeUInt8(0, 3);  // reserved
    entry.writeUInt16LE(1, 4);   // colour planes
    entry.writeUInt16LE(32, 6);  // bits per pixel
    entry.writeUInt32LE(img.data.length, 8); // size of PNG data
    entry.writeUInt32LE(offset, 12);         // offset of PNG data
    offset += img.data.length;
    entries.push(entry);
    blobs.push(img.data);
  }

  return Buffer.concat([header, ...entries, ...blobs]);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), buildIco(SIZES));
fs.writeFileSync(path.join(OUT_DIR, 'icon.png'), buildPng(256));
console.log('Wrote build/icon.ico and build/icon.png');
