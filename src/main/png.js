'use strict';

// Pure PNG generator (no Electron dependency) so the same modern app glyph can
// be produced at runtime for the tray AND at build time for the app icon.
//
// The icon is a small stack of rounded sticky notes — a coral note behind a
// yellow note with a few "text" lines — rendered with 3× supersampling for
// smooth, anti-aliased edges at every size.

const zlib = require('zlib');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    let c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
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

// Renders the glyph into a straight-alpha RGBA float buffer at S×S, then
// downsamples with coverage-weighted averaging for anti-aliasing.
function buildPng(size) {
  const SS = 3;                 // supersample factor
  const S = size * SS;
  const buf = new Float32Array(S * S * 4); // r,g,b (0-255), a (0-1)

  const blend = (x, y, r, g, b, a) => {
    if (x < 0 || y < 0 || x >= S || y >= S || a <= 0) return;
    const i = (y * S + x) * 4;
    const da = buf[i + 3];
    const outA = a + da * (1 - a);
    if (outA <= 0) return;
    buf[i]     = (r * a + buf[i]     * da * (1 - a)) / outA;
    buf[i + 1] = (g * a + buf[i + 1] * da * (1 - a)) / outA;
    buf[i + 2] = (b * a + buf[i + 2] * da * (1 - a)) / outA;
    buf[i + 3] = outA;
  };

  const inRound = (px, py, x0, y0, w, h, r) => {
    if (px < x0 || py < y0 || px >= x0 + w || py >= y0 + h) return false;
    const rx0 = x0 + r, rx1 = x0 + w - r, ry0 = y0 + r, ry1 = y0 + h - r;
    const cornerX = px < rx0 || px > rx1;
    const cornerY = py < ry0 || py > ry1;
    if (cornerX && cornerY) {
      const cx = px < rx0 ? rx0 : rx1;
      const cy = py < ry0 ? ry0 : ry1;
      return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
    }
    return true;
  };

  const fillRound = (x0, y0, w, h, r, colorFn, alpha) => {
    for (let y = Math.floor(y0); y < Math.ceil(y0 + h); y++) {
      for (let x = Math.floor(x0); x < Math.ceil(x0 + w); x++) {
        if (inRound(x + 0.5, y + 0.5, x0, y0, w, h, r)) {
          const c = colorFn(x, y);
          blend(x, y, c[0], c[1], c[2], alpha);
        }
      }
    }
  };

  const lerp = (a, b, t) => a + (b - a) * t;

  // --- Layers (geometry in supersampled units) ---------------------------
  // Back note: soft coral, peeking top-right.
  fillRound(0.30 * S, 0.10 * S, 0.56 * S, 0.56 * S, 0.13 * S,
    () => [255, 138, 152], 1);

  // Front note: warm yellow vertical gradient.
  const fx = 0.14 * S, fy = 0.22 * S, fw = 0.66 * S, fh = 0.66 * S, fr = 0.14 * S;
  fillRound(fx, fy, fw, fh, fr, (x, y) => {
    const t = Math.min(1, Math.max(0, (y - fy) / fh));
    return [lerp(255, 255, t), lerp(226, 198, t), lerp(133, 58, t)];
  }, 1);

  // "Text" lines on the front note (skip on tiny icons to stay clean).
  if (size >= 20) {
    const ink = [92, 74, 20];
    const th = 0.05 * S;
    const lx = fx + 0.16 * S;
    const lines = [
      [0.44, 0.42], // [y, length]
      [0.57, 0.42],
      [0.70, 0.26],
    ];
    for (const [ly, len] of lines) {
      fillRound(lx, ly * S, len * S, th, th / 2, () => ink, 0.55);
    }
  }

  // --- Downsample with coverage-weighted averaging -----------------------
  const stride = size * 4 + 1; // +1 filter byte per row
  const raw = Buffer.alloc(size * stride);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const n = SS * SS;

  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, aSum = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * S + (x * SS + sx)) * 4;
          const pa = buf[i + 3];
          r += buf[i] * pa;
          g += buf[i + 1] * pa;
          b += buf[i + 2] * pa;
          aSum += pa;
        }
      }
      const o = y * stride + 1 + x * 4;
      if (aSum > 0) {
        raw[o] = clamp(r / aSum);
        raw[o + 1] = clamp(g / aSum);
        raw[o + 2] = clamp(b / aSum);
      }
      raw[o + 3] = clamp((aSum / n) * 255);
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
