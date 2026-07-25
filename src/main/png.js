'use strict';

// Pure PNG generator (no Electron dependency) so the same sticky-note glyph can
// be produced at runtime for the tray AND at build time for the app icon.

const zlib = require('zlib');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    let c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

// Rounded-square sticky-note glyph with a folded top-right corner, RGBA.
function buildPng(size) {
  const radius = Math.round(size * 0.22);
  const fill = [255, 209, 102];      // note yellow
  const foldShade = [230, 180, 70];  // folded corner
  const foldSize = Math.round(size * 0.34);

  const dist = (x, y, c) => Math.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2);
  const inRounded = (x, y) => {
    if (x < radius && y < radius) return dist(x, y, [radius, radius]) <= radius;
    if (x > size - radius - 1 && y < radius) return dist(x, y, [size - radius - 1, radius]) <= radius;
    if (x < radius && y > size - radius - 1) return dist(x, y, [radius, size - radius - 1]) <= radius;
    if (x > size - radius - 1 && y > size - radius - 1) return dist(x, y, [size - radius - 1, size - radius - 1]) <= radius;
    return true;
  };

  const stride = size * 4 + 1; // +1 filter byte per row
  const raw = Buffer.alloc(size * stride);

  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const o = y * stride + 1 + x * 4;
      if (!inRounded(x, y)) {
        raw[o] = raw[o + 1] = raw[o + 2] = raw[o + 3] = 0;
        continue;
      }
      const inFold = x >= size - foldSize && y <= foldSize && (size - x) + y <= foldSize;
      const c = inFold ? foldShade : fill;
      raw[o] = c[0];
      raw[o + 1] = c[1];
      raw[o + 2] = c[2];
      raw[o + 3] = 255;
    }
  }

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

module.exports = { buildPng };
