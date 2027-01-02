import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const PIXEL_ROOT = join('cloudflare', 'public', 'assets', 'pixel');

// ===== Exact 32-Color Warm Cultivation Farming RPG Palette =====
export const PALETTE = {
  // Outline & Wood (6)
  O:  [0x1e, 0x12, 0x0e, 0xff],
  w0: [0x2e, 0x1c, 0x14, 0xff],
  w1: [0x4a, 0x2d, 0x1e, 0xff],
  w2: [0x6b, 0x42, 0x29, 0xff],
  w3: [0x8c, 0x58, 0x35, 0xff],
  w4: [0xb0, 0x74, 0x47, 0xff],
  // Parchment & Cream / Skin (5)
  p0: [0xff, 0xf6, 0xe3, 0xff],
  p1: [0xf4, 0xe4, 0xc1, 0xff],
  p2: [0xe4, 0xcc, 0xa0, 0xff],
  p3: [0xcf, 0xaf, 0x7c, 0xff],
  p4: [0xae, 0x8b, 0x5b, 0xff],
  // Foliage & Meadow (5)
  g0: [0x1d, 0x3b, 0x26, 0xff],
  g1: [0x2e, 0x5e, 0x36, 0xff],
  g2: [0x4a, 0x87, 0x46, 0xff],
  g3: [0x73, 0xb3, 0x54, 0xff],
  g4: [0xa7, 0xd6, 0x74, 0xff],
  // Jade & Qi (5)
  j0: [0x16, 0x3b, 0x3a, 0xff],
  j1: [0x21, 0x61, 0x5b, 0xff],
  j2: [0x31, 0x8c, 0x7e, 0xff],
  j3: [0x55, 0xba, 0xa4, 0xff],
  j4: [0x93, 0xe0, 0xc8, 0xff],
  // Warm Gold & Amber (4)
  y0: [0x7a, 0x4a, 0x12, 0xff],
  y1: [0xb8, 0x76, 0x1e, 0xff],
  y2: [0xe5, 0xa9, 0x3b, 0xff],
  y3: [0xfb, 0xe0, 0x7a, 0xff],
  // Crimson & Alert (3)
  r0: [0x5c, 0x1d, 0x1b, 0xff],
  r1: [0xa8, 0x32, 0x28, 0xff],
  r2: [0xe0, 0x5a, 0x47, 0xff],
  // Stone & Arcane Accents (4)
  s0: [0x49, 0x46, 0x4e, 0xff],
  s1: [0x78, 0x74, 0x82, 0xff],
  b0: [0x5a, 0x6d, 0xb8, 0xff],
  v0: [0x8b, 0x56, 0xa8, 0xff],
};

// ===== Minimal Full-Frame APNG / PNG Encoder =====
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeChunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}
function encodeScanlines(rgba, w, h) {
  const stride = w * 4;
  const raw = Buffer.alloc(h * (1 + stride));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + stride)] = 0;
    rgba.copy(raw, y * (1 + stride) + 1, y * stride, (y + 1) * stride);
  }
  return deflateSync(raw, { level: 9 });
}
export function encodePng(w, h, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', encodeScanlines(rgba, w, h)), makeChunk('IEND', Buffer.alloc(0))]);
}
export function encodeApng(w, h, frames, delayNum = 28, delayDen = 100) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const actl = Buffer.alloc(8);
  actl.writeUInt32BE(frames.length, 0);
  actl.writeUInt32BE(0, 4);
  const chunks = [sig, makeChunk('IHDR', ihdr), makeChunk('acTL', actl)];
  let seq = 0;
  for (let i = 0; i < frames.length; i++) {
    const fctl = Buffer.alloc(26);
    fctl.writeUInt32BE(seq++, 0);
    fctl.writeUInt32BE(w, 4);
    fctl.writeUInt32BE(h, 8);
    fctl.writeUInt32BE(0, 12);
    fctl.writeUInt32BE(0, 16);
    fctl.writeUInt16BE(delayNum, 20);
    fctl.writeUInt16BE(delayDen, 22);
    fctl[24] = 0; // APNG_DISPOSE_OP_NONE
    fctl[25] = 0; // APNG_BLEND_OP_SOURCE
    chunks.push(makeChunk('fcTL', fctl));
    const zdata = encodeScanlines(frames[i], w, h);
    if (i === 0) {
      chunks.push(makeChunk('IDAT', zdata));
    } else {
      const fdat = Buffer.alloc(4 + zdata.length);
      fdat.writeUInt32BE(seq++, 0);
      zdata.copy(fdat, 4);
      chunks.push(makeChunk('fdAT', fdat));
    }
  }
  chunks.push(makeChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

// ===== Pixel Canvas with Clean Pixel-Art Primitives (no bumpy circles!) =====
export function grid(lw, lh, scale = 1) {
  const cells = new Array(lw * lh).fill(null);
  const px = (x, y, c) => {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= lw || iy >= lh) return;
    cells[iy * lw + ix] = c;
  };
  const get = (x, y) => {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= lw || iy >= lh) return null;
    return cells[iy * lw + ix];
  };
  const rect = (x0, y0, w, h, c) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) px(x, y, c);
  };
  /** Smooth pixel-art disc/ellipse centered at half-integer or integer without 1px cardinal nubs */
  const disc = (cx, cy, rx, ry, c) => {
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
      for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 0.96) px(x, y, c);
      }
    }
  };
  const roundRect = (x0, y0, w, h, c) => {
    rect(x0 + 1, y0, w - 2, h, c);
    rect(x0, y0 + 1, w, h - 2, c);
  };
  const poly = (pts, c) => {
    let minY = lh, maxY = 0;
    for (const [, y] of pts) {
      if (y < minY) minY = Math.floor(y);
      if (y > maxY) maxY = Math.ceil(y);
    }
    for (let y = Math.max(0, minY); y <= Math.min(lh - 1, maxY); y++) {
      const xs = [];
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % pts.length];
        if ((y1 <= y + 0.5 && y2 > y + 0.5) || (y2 <= y + 0.5 && y1 > y + 0.5)) {
          xs.push(x1 + ((y + 0.5 - y1) * (x2 - x1)) / (y2 - y1));
        }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i < xs.length; i += 2) {
        const a = Math.floor(xs[i]);
        const b = Math.ceil(xs[i + 1] ?? xs[i]);
        for (let x = a; x < b; x++) px(x, y, c);
      }
    }
  };
  const line = (x0, y0, x1, y1, c) => {
    let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    let sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy, x = x0, y = y0;
    while (true) {
      px(x, y, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
  };
  /** 4-neighbor crisp dark pixel outline */
  const outline = (col = 'O') => {
    const add = [];
    for (let y = 0; y < lh; y++) {
      for (let x = 0; x < lw; x++) {
        if (get(x, y) !== null) continue;
        if (get(x - 1, y) || get(x + 1, y) || get(x, y - 1) || get(x, y + 1)) {
          add.push([x, y]);
        }
      }
    }
    for (const [x, y] of add) px(x, y, col);
  };
  const toRgba = () => {
    const w = lw * scale, h = lh * scale;
    const buf = Buffer.alloc(w * h * 4);
    for (let y = 0; y < lh; y++) {
      for (let x = 0; x < lw; x++) {
        const key = cells[y * lw + x];
        if (!key) continue;
        const col = PALETTE[key];
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const di = ((y * scale + sy) * w + (x * scale + sx)) * 4;
            buf[di] = col[0]; buf[di + 1] = col[1]; buf[di + 2] = col[2]; buf[di + 3] = col[3];
          }
        }
      }
    }
    return buf;
  };
  return { lw, lh, scale, px, get, rect, disc, roundRect, poly, line, outline, toRgba };
}

export function compositeRgba(w, h, layers) {
  const out = Buffer.alloc(w * h * 4);
  for (const src of layers) {
    for (let i = 0; i < w * h * 4; i += 4) {
      if (src[i + 3] > 0) {
        out[i] = src[i]; out[i + 1] = src[i + 1]; out[i + 2] = src[i + 2]; out[i + 3] = src[i + 3];
      }
    }
  }
  return out;
}

export function scaleNearest(src, w, h, factor) {
  const nw = w * factor, nh = h * factor;
  const out = Buffer.alloc(nw * nh * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = (y * w + x) * 4;
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const di = ((y * factor + dy) * nw + (x * factor + dx)) * 4;
          out[di] = src[si]; out[di + 1] = src[si + 1]; out[di + 2] = src[si + 2]; out[di + 3] = src[si + 3];
        }
      }
    }
  }
  return out;
}

// ===== CHARACTER LAYERS (64x96 logical -> 128x192 PNG, refined Stardew-cozy chibi) =====
function drawBase(frame) {
  const g = grid(64, 96, 2);
  const dy = frame === 1 ? 1 : 0;
  const blink = frame === 2;
  const flutter = frame === 1 || frame === 3 ? 1 : 0;

  // Soft elliptical ground shadow
  g.disc(32, 87.5, 12.5, 2.6, 'w0');

  // Back hair silhouette (smooth rounded bob + side locks)
  g.disc(32, 31 + dy, 13.5, 12.5, 'w0');
  g.roundRect(19, 31 + dy, 26, 13, 'w0');
  // Hair bun on top
  g.disc(32, 18.5 + dy, 5.5, 4.2, 'w0');
  g.disc(31, 17.5 + dy, 3.2, 2.2, 'w1');
  g.rect(29, 16 + dy, 3, 1, 'w2');

  // Legs & simple cloth shoes
  g.rect(25, 74, 5, 10, 'p2');
  g.rect(34, 74, 5, 10, 'p2');
  g.rect(25, 74, 2, 10, 'p1');
  g.rect(34, 74, 2, 10, 'p1');
  g.roundRect(24, 83, 6, 3, 'w2');
  g.roundRect(34, 83, 6, 3, 'w2');
  g.rect(24, 83, 3, 1, 'w3');
  g.rect(34, 83, 3, 1, 'w3');

  // Tapered inner Daoist cream tunic (no boxy shoulders, clean hands)
  g.poly([
    [24, 47 + dy], [40, 47 + dy],
    [42, 74 + dy], [22, 74 + dy],
  ], 'p1');
  g.poly([
    [24, 47 + dy], [31, 47 + dy],
    [29, 74 + dy], [22, 74 + dy],
  ], 'p0');
  g.poly([
    [36, 47 + dy], [40, 47 + dy],
    [42, 74 + dy], [37, 74 + dy],
  ], 'p2');
  // Crossed lapel lines
  g.line(27, 47 + dy, 33, 54 + dy, 'p3');
  g.line(36, 47 + dy, 31, 53 + dy, 'p3');
  // Simple cloth waist tie
  g.rect(23, 61 + dy, 18, 3, 'w3');
  g.rect(23, 61 + dy, 18, 1, 'w4');

  // Sloped sleeves + warm chibi hands
  g.poly([[23, 48 + dy], [18, 52 + dy], [18, 60 + dy], [23, 59 + dy]], 'p0');
  g.poly([[41, 48 + dy], [46, 52 + dy], [46, 60 + dy], [41, 59 + dy]], 'p2');
  // Left hand (ready to grip weapon hilt at x=19..21, y=59..62)
  g.roundRect(18, 59 + dy, 4, 4, 'p1');
  g.px(18, 59 + dy, 'p0');
  g.px(21, 62 + dy, 'p3');
  // Right hand (ready for ring at x=42..45, y=59..62)
  g.roundRect(42, 59 + dy, 4, 4, 'p1');
  g.px(42, 59 + dy, 'p0');
  g.px(45, 62 + dy, 'p3');

  // Neck
  g.rect(29, 44 + dy, 6, 4, 'p2');
  g.rect(29, 44 + dy, 3, 3, 'p1');

  // Soft rounded chibi face (warm parchment/cream skin, top-left lit)
  g.disc(32, 34.5 + dy, 11.2, 10.2, 'p1');
  g.disc(30, 32.5 + dy, 7.8, 7.2, 'p0');
  // Soft jaw/chin shading
  g.rect(26, 42 + dy, 12, 2, 'p2');
  g.px(25, 41 + dy, 'p2');
  g.px(38, 41 + dy, 'p2');
  // Cute ears
  g.rect(20, 34 + dy, 2, 4, 'p2');
  g.px(20, 34 + dy, 'p1');
  g.rect(42, 34 + dy, 2, 4, 'p2');

  // Layered hair bangs & side-locks framing cheeks
  g.disc(32, 25.5 + dy, 12, 5.5, 'w0');
  g.rect(21, 25 + dy, 22, 5, 'w0');
  // Side locks curving inward near cheeks
  g.rect(20, 29 + dy, 3, 9, 'w0');
  g.px(23, 30 + dy, 'w0');
  g.rect(41, 29 + dy, 3, 9, 'w0');
  g.px(40, 30 + dy, 'w0');
  // Soft parted bangs
  g.rect(24, 29 + dy, 4, 3, 'w0');
  g.rect(29, 29 + dy, 5, 2, 'w0');
  g.rect(35, 29 + dy, 4, 3, 'w0');
  g.px(26, 32 + dy, 'w1');
  g.px(37, 32 + dy, 'w1');
  // Hair top-left warm sheen arc
  g.rect(24, 24 + dy, 9, 2, 'w2');
  g.rect(25, 23 + dy, 6, 1, 'w3');
  g.rect(35, 25 + dy, 4, 1, 'w1');
  g.px(21, 31 + dy, 'w1');

  // Red Daoist hair ribbon tie + flowing tails
  g.rect(27, 20 + dy, 10, 2, 'r1');
  g.rect(28, 20 + dy, 4, 1, 'r2');
  g.line(36, 20 + dy, 44, 23 + dy + flutter, 'r1');
  g.line(36, 21 + dy, 43, 25 + dy + flutter, 'r0');
  g.line(38, 21 + dy, 42, 23 + dy + flutter, 'r2');

  // Expressive cozy chibi eyes (warm brown + crisp catchlight)
  if (blink) {
    g.line(25, 36 + dy, 28, 36 + dy, 'O');
    g.line(35, 36 + dy, 38, 36 + dy, 'O');
  } else if (isMain) {
    g.rect(25, 34 + dy, 4, 4, 'O');
    g.rect(35, 34 + dy, 4, 4, 'O');
    g.px(26, 34 + dy, 'p0');
    g.px(36, 34 + dy, 'p0');
    g.rect(26, 37 + dy, 2, 1, 'w3');
    g.rect(36, 37 + dy, 2, 1, 'w3');
  }
  // Rosy cheeks & gentle smile
  g.rect(23, 38 + dy, 2, 1, 'r2');
  g.rect(39, 38 + dy, 2, 1, 'r2');
  g.rect(31, 40 + dy, 2, 1, 'w2');

  g.outline('O');
  return g.toRgba();
}

function drawLayerAo(frame, alt) {
  const g = grid(64, 96, 2);
  const dy = frame === 1 ? 1 : 0;
  const [dark, mid, hi, trim, trimHi] = alt
    ? ['r0', 'r1', 'r2', 'y2', 'y3']
    : ['j0', 'j1', 'j2', 'y2', 'y3'];
  const accent = alt ? 'v0' : 'j3';

  // Flowing Daoist robe with flared hem & pleated folds
  g.poly([
    [22, 47 + dy], [42, 47 + dy],
    [45, 77 + dy], [19, 77 + dy],
  ], mid);
  // Left lit half
  g.poly([
    [22, 47 + dy], [30, 47 + dy],
    [27, 77 + dy], [19, 77 + dy],
  ], hi);
  // Right shaded half
  g.poly([
    [36, 47 + dy], [42, 47 + dy],
    [45, 77 + dy], [38, 77 + dy],
  ], dark);
  // Sloped wide Daoist sleeves (end at y=58 so hands show cleanly)
  g.poly([[22, 47 + dy], [16, 51 + dy], [16, 58 + dy], [22, 58 + dy]], hi);
  g.rect(16, 57 + dy, 6, 2, trim);
  g.poly([[42, 47 + dy], [48, 51 + dy], [48, 58 + dy], [42, 58 + dy]], mid);
  g.poly([[45, 50 + dy], [48, 51 + dy], [48, 58 + dy], [45, 58 + dy]], dark);
  g.rect(42, 57 + dy, 6, 2, trim);
  // Center inner cream slit + vertical robe folds
  g.rect(30, 64 + dy, 4, 12, 'p1');
  g.rect(30, 64 + dy, 2, 12, 'p0');
  g.line(25, 65 + dy, 23, 75 + dy, dark);
  g.line(39, 65 + dy, 41, 75 + dy, 'O');
  // Crossed gold lapel collar
  g.line(26, 47 + dy, 32, 56 + dy, trim);
  g.line(38, 47 + dy, 32, 56 + dy, trim);
  g.line(27, 47 + dy, 32, 54 + dy, trimHi);
  // Gold bottom hem
  g.rect(19, 76 + dy, 26, 2, trim);
  g.rect(19, 76 + dy, 10, 1, trimHi);
  // Shoulder embroidery
  g.rect(22, 50 + dy, 3, 2, accent);
  g.rect(39, 50 + dy, 3, 2, accent);
  if (alt) {
    g.rect(22, 71 + dy, 4, 2, 'y2');
    g.rect(38, 71 + dy, 4, 2, 'y2');
  }
  g.outline('O');
  return g.toRgba();
}

function drawLayerMu(frame, alt) {
  const g = grid(64, 96, 2);
  const dy = frame === 1 ? 1 : 0;
  if (alt) {
    g.roundRect(25, 16 + dy, 14, 5, 'y1');
    g.rect(26, 13 + dy, 12, 5, 'y2');
    g.rect(29, 10 + dy, 6, 4, 'y3');
    g.rect(25, 12 + dy, 2, 4, 'y2');
    g.rect(37, 12 + dy, 2, 4, 'y2');
    g.rect(31, 14 + dy, 2, 3, 'r2');
    g.px(31, 14 + dy, 'p0');
    g.line(22, 18 + dy, 42, 18 + dy, 'y3');
    g.px(22, 18 + dy, 'r2');
    g.px(42, 18 + dy, 'r2');
  } else if (isMain) {
    g.roundRect(26, 16 + dy, 12, 5, 'j1');
    g.rect(27, 14 + dy, 10, 3, 'j2');
    g.rect(29, 13 + dy, 6, 2, 'j3');
    g.rect(31, 15 + dy, 2, 2, 'y3');
    g.line(23, 19 + dy, 41, 19 + dy, 'w4');
    g.px(23, 19 + dy, 'y2');
    g.px(41, 19 + dy, 'y2');
  }
  if (frame === 3) g.px(30, 12 + dy, 'p0');
  g.outline('O');
  return g.toRgba();
}

function drawLayerGiay(frame, alt) {
  const g = grid(64, 96, 2);
  const [dark, mid, hi, trim] = alt ? ['r0', 'r1', 'y2', 'y3'] : ['w0', 'w2', 'w3', 'p1'];
  for (const bx of [24, 34]) {
    g.rect(bx, 79, 6, 7, mid);
    g.rect(bx, 79, 2, 6, hi);
    g.rect(bx + 4, 80, 2, 6, dark);
    g.rect(bx, 79, 6, 2, trim);
    g.roundRect(bx - (bx === 24 ? 1 : 0), 84, 7, 2, dark);
  }
  if (frame === 2) {
    g.px(25, 81, 'p0');
    g.px(35, 81, 'p0');
  }
  g.outline('O');
  return g.toRgba();
}

function drawLayerDai(frame, alt) {
  const g = grid(64, 96, 2);
  const dy = frame === 1 ? 1 : 0;
  const [band, hi, buckle, gem] = alt ? ['r0', 'r1', 'y3', 'j4'] : ['w1', 'w3', 'y2', 'j3'];
  g.rect(22, 60 + dy, 20, 4, band);
  g.rect(22, 60 + dy, 20, 1, hi);
  g.roundRect(30, 59 + dy, 4, 6, buckle);
  g.rect(31, 61 + dy, 2, 2, gem);
  if (frame === 3) g.px(31, 60 + dy, 'p0');
  g.outline('O');
  return g.toRgba();
}

function drawLayerVuKhi(frame, alt) {
  const g = grid(64, 96, 2);
  const dy = frame === 1 ? 1 : 0;
  const [bladeD, bladeM, bladeH, guard, tassel] = alt
    ? ['r1', 'y2', 'y3', 'y1', 'r2']
    : ['s0', 's1', 'p0', 'y2', 'r1'];
  // Sculpted Jian blade angled up-left from grip (19,58)
  for (let i = 0; i < 23; i++) {
    const x = Math.round(19 - i * 0.36);
    const y = 57 - i + dy;
    g.px(x, y, bladeM);
    g.px(x - 1, y, bladeH);
    g.px(x + 1, y, bladeD);
  }
  g.px(11, 34 + dy, 'p0');
  // Ornate lotus crossguard
  g.rect(16, 57 + dy, 8, 2, guard);
  g.rect(18, 56 + dy, 4, 1, 'y3');
  // Wrapped hilt in hand
  g.rect(19, 59 + dy, 2, 4, 'w2');
  g.px(19, 60 + dy, 'w4');
  // Pommel + flowing crimson tassel
  g.rect(19, 63 + dy, 2, 2, 'y2');
  g.line(20, 65 + dy, 20 + (frame === 3 ? 1 : 0), 70 + dy, tassel);
  g.px(19, 68 + dy, 'r2');
  if (frame === 2) g.px(14, 44 + dy, 'p0');
  if (frame === 3) g.px(12, 39 + dy, 'p0');
  g.outline('O');
  return g.toRgba();
}

function drawLayerPhiKiem(frame, alt) {
  const g = grid(64, 96, 2);
  const bob = [0, -1, -2, -1][frame % 4];
  const [bD, bM, bH, aura] = alt ? ['r1', 'r2', 'y3', 'y2'] : ['j1', 'j3', 'j4', 'j4'];
  for (let i = 0; i < 21; i++) {
    const x = Math.round(45 + i * 0.48);
    const y = 47 - i + bob;
    g.px(x, y, bM);
    g.px(x - 1, y, bH);
    g.px(x + 1, y, bD);
  }
  g.px(55, 26 + bob, 'p0');
  g.rect(42, 47 + bob, 6, 2, 'y2');
  g.rect(44, 49 + bob, 2, 4, 'w2');
  g.px(44, 53 + bob, 'y3');
  g.px(51 + (frame % 2), 34 + bob, aura);
  g.px(47, 41 + bob - (frame % 2), 'p0');
  g.outline('O');
  return g.toRgba();
}

function drawLayerNgoc(frame, alt) {
  const g = grid(64, 96, 2);
  const dy = frame === 1 ? 1 : 0;
  const [c1, c2, cord] = alt ? ['v0', 'y3', 'r2'] : ['j2', 'j4', 'r1'];
  g.line(25, 64 + dy, 25, 66 + dy, cord);
  g.roundRect(23, 66 + dy, 5, 5, c1);
  g.rect(24, 67 + dy, 2, 2, c2);
  g.px(25, 68 + dy, 'O');
  g.line(25, 71 + dy, 25, 74 + dy, cord);
  if (frame === 2) g.px(24, 67 + dy, 'p0');
  g.outline('O');
  return g.toRgba();
}

function drawLayerTui(frame, alt) {
  const g = grid(64, 96, 2);
  const dy = frame === 1 ? 1 : 0;
  const [d, m, h, tie] = alt ? ['v0', 'b0', 'y3', 'y2'] : ['w1', 'w3', 'w4', 'y2'];
  g.rect(38, 63 + dy, 5, 2, tie);
  g.disc(40.5, 68.5 + dy, 3.6, 3.8, m);
  g.rect(38, 66 + dy, 2, 3, h);
  g.rect(41, 68 + dy, 2, 3, d);
  if (frame === 3) g.px(39, 66 + dy, 'p0');
  g.outline('O');
  return g.toRgba();
}

function drawLayerNhan(frame, alt) {
  const g = grid(64, 96, 2);
  const dy = frame === 1 ? 1 : 0;
  g.rect(42, 60 + dy, 4, 3, alt ? 'y2' : 'j2');
  g.px(43, 60 + dy, alt ? 'y3' : 'j4');
  if (frame === 1 || frame === 3) {
    g.px(44, 59 + dy, 'p0');
    g.px(45, 60 + dy, 'y3');
  }
  g.outline('O');
  return g.toRgba();
}

// ===== RICH NATIVE 32x32 HAND-CRAFTED PIXEL ICONS =====
function makeIconFrames(drawFn) {
  return [0, 1].map((f) => {
    const g = grid(32, 32, 1);
    drawFn(g, f);
    g.outline('O');
    return g.toRgba();
  });
}

function drawSparkle(g, x, y, col = 'p0') {
  g.px(x, y, col);
  g.px(x - 1, y, col);
  g.px(x + 1, y, col);
  g.px(x, y - 1, col);
  g.px(x, y + 1, col);
}

const ICON_DRAWERS = {
  // ===== GEAR (9) — Rich 32x32 silhouettes =====
  'gear/vu_khi': (g, f) => {
    // Classic Daoist Jian sword diagonal top-right to bottom-left
    for (let i = 0; i < 18; i++) {
      const x = 26 - i, y = 5 + i;
      g.px(x, y, 'p0');
      g.px(x - 1, y, 'p1');
      g.px(x, y + 1, 's1');
      g.px(x + 1, y + 1, 's0');
    }
    g.px(27, 4, 'p0');
    // Ornate golden crossguard
    g.line(6, 17, 14, 25, 'y1');
    g.line(7, 17, 14, 24, 'y2');
    g.line(8, 17, 13, 22, 'y3');
    g.rect(9, 20, 3, 3, 'y3');
    // Wrapped leather hilt
    for (let i = 0; i < 5; i++) {
      g.rect(8 - i, 22 + i, 2, 2, i % 2 ? 'w3' : 'w1');
    }
    // Pommel + crimson tassel
    g.roundRect(3, 26, 4, 4, 'y2');
    g.px(4, 27, 'y3');
    g.line(5, 29, 9 + f, 29, 'r1');
    g.line(6, 28, 9 + f, 28, 'r2');
    if (f === 1) drawSparkle(g, 22, 8, 'y3');
  },
  'gear/phi_kiem': (g, f) => {
    const dy = f === 1 ? -1 : 0;
    // Jade spirit flying sword with glowing aura trail
    for (let i = 0; i < 18; i++) {
      const x = 26 - i, y = 6 + i + dy;
      g.px(x, y, 'p0');
      g.px(x - 1, y, 'j4');
      g.px(x, y + 1, 'j3');
      g.px(x + 1, y + 1, 'j1');
    }
    g.px(27, 5 + dy, 'p0');
    // Winged gold guard
    g.line(6, 18 + dy, 14, 26 + dy, 'y2');
    g.line(7, 18 + dy, 13, 24 + dy, 'y3');
    g.rect(5, 23 + dy, 4, 4, 'w2');
    g.px(4, 26 + dy, 'y3');
    // Floating spirit wisps
    drawSparkle(g, 9, 8, 'j4');
    drawSparkle(g, 24, 22, 'j3');
    g.px(14, 6, 'p0');
  },
  'gear/ao': (g, f) => {
    // Layered Jade Daoist Robe with wide sleeves & gold trim
    g.poly([[8, 6], [24, 6], [26, 26], [6, 26]], 'j2');
    g.poly([[8, 6], [15, 6], [13, 26], [6, 26]], 'j3');
    g.poly([[20, 6], [24, 6], [26, 26], [21, 26]], 'j1');
    // Wide sleeves
    g.poly([[8, 6], [3, 11], [3, 18], [8, 17]], 'j3');
    g.rect(3, 16, 5, 2, 'y2');
    g.poly([[24, 6], [29, 11], [29, 18], [24, 17]], 'j1');
    g.rect(24, 16, 5, 2, 'y2');
    // Inner cream V-collar & gold lapel
    g.poly([[12, 6], [20, 6], [16, 13]], 'p0');
    g.line(11, 6, 16, 14, 'y2');
    g.line(21, 6, 16, 14, 'y2');
    g.line(12, 6, 16, 12, 'y3');
    // Waist sash & bottom gold hem
    g.rect(7, 17, 18, 3, 'w2');
    g.rect(14, 16, 4, 5, 'y2');
    g.rect(15, 17, 2, 3, f ? 'j4' : 'y3');
    g.rect(6, 25, 20, 2, 'y2');
    g.rect(6, 25, 9, 1, 'y3');
  },
  'gear/mu': (g, f) => {
    // Ornate Jade & Gold Daoist Hair Crown with horizontal hairpin
    g.roundRect(7, 15, 18, 9, 'j1');
    g.roundRect(8, 12, 16, 9, 'j2');
    g.roundRect(10, 9, 12, 6, 'j3');
    g.rect(12, 7, 8, 3, 'j4');
    // Gold filigree base band
    g.rect(7, 21, 18, 3, 'y2');
    g.rect(7, 21, 10, 1, 'y3');
    // Center lotus medallion
    g.roundRect(13, 12, 6, 7, 'y2');
    g.rect(14, 13, 4, 5, 'y3');
    g.rect(15, 14, 2, 3, f ? 'p0' : 'r2');
    // Hairpin sticking out both sides
    g.rect(3, 19, 26, 2, 'w4');
    g.roundRect(2, 18, 3, 4, 'y2');
    g.roundRect(27, 18, 3, 4, 'y2');
  },
  'gear/giay': (g, f) => {
    // Cozy warm leather Daoist boot with cream fur cuff & upturned toe
    g.roundRect(7, 6, 10, 17, 'w3');
    g.rect(7, 6, 4, 17, 'w4');
    g.rect(14, 6, 3, 17, 'w2');
    // Foot & upturned cloud-toe
    g.roundRect(7, 18, 18, 8, 'w2');
    g.rect(8, 18, 12, 3, 'w3');
    g.rect(23, 19, 3, 5, 'w3');
    // Cream cuff & gold trim
    g.roundRect(6, 5, 12, 5, 'p1');
    g.rect(6, 5, 6, 3, 'p0');
    g.rect(7, 10, 10, 2, 'y2');
    // Dark sole
    g.rect(7, 25, 19, 2, 'w0');
    if (f === 1) g.rect(10, 19, 3, 1, 'p0');
  },
  'gear/dai': (g, f) => {
    // Carved leather belt with golden jade-inlaid buckle
    g.roundRect(3, 11, 26, 10, 'w2');
    g.rect(3, 11, 26, 3, 'w3');
    g.rect(4, 12, 24, 1, 'w4');
    g.rect(3, 19, 26, 2, 'w1');
    // Decorative studs
    g.rect(6, 15, 2, 2, 'y2');
    g.rect(24, 15, 2, 2, 'y2');
    // Ornate center buckle
    g.roundRect(11, 9, 10, 14, 'y1');
    g.roundRect(12, 10, 8, 12, 'y2');
    g.rect(12, 10, 4, 4, 'y3');
    g.roundRect(14, 12, 4, 8, 'j2');
    g.rect(14, 12, 2, 4, f ? 'p0' : 'j4');
  },
  'gear/ngoc': (g, f) => {
    // Carved Bi-Jade circular pendant with crimson silk knot & tassel
    g.rect(15, 3, 2, 5, 'r1');
    g.roundRect(13, 5, 6, 3, 'r2');
    g.disc(16, 15, 8.2, 8.2, 'j1');
    g.disc(15.5, 14.5, 7.2, 7.2, 'j2');
    g.disc(14, 13, 4.5, 4.5, 'j3');
    g.rect(11, 10, 3, 2, f ? 'p0' : 'j4');
    // Inner hole
    g.disc(16, 15, 2.5, 2.5, 'O');
    // Bottom crimson silk tassel
    g.roundRect(14, 23, 4, 3, 'y2');
    g.rect(14, 26, 4, 4, 'r1');
    g.rect(14, 26, 2, 4, 'r2');
  },
  'gear/nhan': (g, f) => {
    // Ornate Gold Signet Ring with glowing Jade jewel
    g.disc(16, 18, 9, 8.5, 'y1');
    g.disc(15.5, 17.5, 8, 7.5, 'y2');
    g.disc(14, 16, 5, 4.5, 'y3');
    g.disc(16, 18.5, 5, 4.5, 'O');
    // Raised crown setting + glowing jade stone
    g.roundRect(11, 6, 10, 8, 'y2');
    g.roundRect(12, 7, 8, 6, 'j2');
    g.rect(13, 8, 4, 3, 'j4');
    if (f === 1) drawSparkle(g, 13, 7, 'p0');
  },
  'gear/tui': (g, f) => {
    // Plump Leather Storage Pouch with gold drawstring & cloud badge
    g.roundRect(11, 4, 10, 5, 'w3');
    g.rect(12, 4, 4, 3, 'w4');
    // Drawstring tie
    g.rect(10, 9, 12, 3, 'y2');
    g.rect(10, 9, 6, 1, 'y3');
    g.line(22, 10, 26, 13, 'y2');
    // Plump body
    g.disc(16, 20, 9.5, 8.5, 'w2');
    g.disc(14.5, 18.5, 7, 6.5, 'w3');
    g.disc(12.5, 16.5, 3.5, 3.5, 'w4');
    // Gold rune patch
    g.roundRect(13, 17, 6, 6, 'y1');
    g.rect(14, 18, 4, 4, f ? 'y3' : 'y2');
  },

  // ===== VARIANT (2) — High-grade distinct icons =====
  'variant/kiem': (g, f) => {
    const dy = f === 1 ? -1 : 0;
    for (let i = 0; i < 18; i++) {
      const x = 26 - i, y = 6 + i + dy;
      g.px(x, y, 'p0');
      g.px(x - 1, y, 'y3');
      g.px(x, y + 1, 'y2');
      g.px(x + 1, y + 1, 'r2');
    }
    g.px(27, 5 + dy, 'p0');
    g.line(6, 18 + dy, 14, 26 + dy, 'r1');
    g.line(7, 18 + dy, 13, 24 + dy, 'y3');
    g.rect(5, 23 + dy, 4, 4, 'r0');
    g.px(4, 26 + dy, 'y3');
    drawSparkle(g, 9, 8, 'y3');
    drawSparkle(g, 24, 22, 'r2');
  },
  'variant/giay': (g, f) => {
    g.roundRect(7, 6, 10, 17, 'r1');
    g.rect(7, 6, 4, 17, 'r2');
    g.rect(14, 6, 3, 17, 'r0');
    g.roundRect(7, 18, 18, 8, 'r0');
    g.rect(8, 18, 12, 3, 'r1');
    g.rect(23, 19, 3, 5, 'y2');
    g.roundRect(6, 5, 12, 5, 'y2');
    g.rect(6, 5, 6, 3, 'y3');
    g.rect(7, 25, 19, 2, 'y1');
    if (f === 1) g.rect(10, 19, 3, 1, 'y3');
  },

  // ===== ITEMS (14) — Completely distinct silhouettes =====
  'items/pill-qi': (g, f) => {
    // Celadon ceramic medicine bottle with wooden cork & jade qi swirl
    g.rect(13, 4, 6, 4, 'w3');
    g.rect(13, 4, 3, 3, 'w4');
    g.roundRect(11, 8, 10, 4, 'j3');
    g.disc(16, 20, 8.5, 8.5, 'j1');
    g.disc(15, 19, 7, 7, 'j2');
    g.disc(13, 17, 3.5, 4, 'j3');
    g.rect(11, 14, 2, 4, f ? 'p0' : 'j4');
    // Cream label band
    g.rect(10, 18, 12, 5, 'p1');
    g.rect(13, 19, 6, 3, 'j2');
  },
  'items/pill-buff': (g, f) => {
    // Golden Immortal Gourd (Hồ Lô) with red silk waist-tie
    g.rect(14, 3, 4, 3, 'w3');
    g.disc(16, 10, 5.2, 4.8, 'y1');
    g.disc(15, 9.5, 3.8, 3.5, 'y2');
    g.px(13, 8, 'y3');
    g.disc(16, 21, 8.2, 7.5, 'y1');
    g.disc(15, 20, 6.6, 6, 'y2');
    g.disc(13, 18, 3, 3, 'y3');
    // Red silk waist ribbon
    g.rect(11, 13, 10, 3, 'r1');
    g.rect(12, 13, 4, 1, 'r2');
    g.line(21, 15, 24, 18, 'r2');
    if (f === 1) drawSparkle(g, 23, 8, 'p0');
  },
  'items/pill-heal': (g, f) => {
    // Crimson glass elixir flask with glowing red liquid & cork
    g.rect(13, 4, 6, 4, 'w3');
    g.rect(12, 8, 8, 5, 'p0');
    g.rect(13, 8, 6, 4, 'j4');
    g.disc(16, 20, 8.2, 8, 'r0');
    g.disc(15.5, 19.5, 7, 6.8, 'r1');
    g.disc(13.5, 18, 4, 3.8, 'r2');
    // White cross/shine highlight
    g.rect(11, 15, 2, 4, 'p0');
    if (f === 1) drawSparkle(g, 21, 15, 'p0');
  },
  'items/pill-battle': (g, f) => {
    // Fiery crimson-gold war pill with twin flame wings
    g.poly([[5, 14], [10, 8], [11, 18]], 'r2');
    g.poly([[27, 14], [22, 8], [21, 18]], 'r2');
    g.disc(16, 17, 7.8, 7.8, 'r0');
    g.disc(15.5, 16.5, 6.5, 6.5, 'r1');
    g.line(11, 21, 21, 11, 'y2');
    g.line(12, 21, 21, 12, 'y3');
    if (f === 1) drawSparkle(g, 16, 9, 'y3');
  },
  'items/pill-break': (g, f) => {
    // Celestial breakthrough orb resting on a golden lotus pedestal
    g.poly([[6, 25], [10, 21], [22, 21], [26, 25], [22, 27], [10, 27]], 'y1');
    g.rect(9, 22, 14, 3, 'y2');
    g.rect(11, 22, 6, 1, 'y3');
    g.disc(16, 14, 7.5, 7.5, 'v0');
    g.disc(15, 13, 5.5, 5.5, 'y2');
    g.disc(14, 12, 3, 3, 'y3');
    g.px(13, 11, 'p0');
    if (f === 1) {
      drawSparkle(g, 7, 8, 'y3');
      drawSparkle(g, 25, 9, 'p0');
    }
  },
  'items/pill-special': (g, f) => {
    // Ornate carved wooden pill box open with glowing star-pill inside
    g.roundRect(5, 15, 22, 12, 'w2');
    g.rect(6, 16, 20, 4, 'w3');
    g.rect(14, 20, 4, 3, 'y2');
    // Open lid
    g.poly([[6, 15], [9, 6], [23, 6], [26, 15]], 'w1');
    g.poly([[8, 14], [10, 8], [22, 8], [24, 14]], 'r0');
    // Glowing azure-gold pill inside
    g.disc(16, 14, 5, 4.5, 'b0');
    g.disc(15, 13, 3, 2.8, 'j4');
    if (f === 1) drawSparkle(g, 16, 9, 'y3');
  },
  'items/core': (g, f) => {
    // Glowing Monster Core (Yêu Đan) with jagged energy wisps
    g.poly([[16, 3], [19, 9], [13, 9]], 'v0');
    g.poly([[29, 16], [23, 19], [23, 13]], 'v0');
    g.poly([[3, 16], [9, 13], [9, 19]], 'v0');
    g.disc(16, 16, 8.2, 8.2, 'v0');
    g.disc(15.5, 15.5, 6.2, 6.2, 'r1');
    g.disc(14.5, 14.5, 3.8, 3.8, 'r2');
    g.rect(13, 12, 2, 2, 'y3');
    if (f === 1) drawSparkle(g, 22, 8, 'y3');
  },
  'items/herb': (g, f) => {
    // 3-leaf Spirit Herb with glowing bud & warm roots
    g.line(16, 27, 16, 11, 'g1');
    g.line(15, 27, 15, 12, 'g2');
    // Roots
    g.line(16, 26, 12, 29, 'p3');
    g.line(16, 26, 20, 29, 'p3');
    // Left & right lush leaves
    g.poly([[15, 20], [5, 15], [7, 11], [15, 15]], 'g2');
    g.poly([[15, 17], [7, 13], [8, 12], [14, 15]], 'g3');
    g.poly([[17, 19], [27, 14], [25, 10], [17, 14]], 'g1');
    g.poly([[17, 16], [24, 12], [23, 11], [17, 14]], 'g3');
    // Top glowing spirit bud
    g.disc(16, 9, 4.5, 4.5, 'g3');
    g.disc(15.5, 8.5, 2.8, 2.8, 'g4');
    g.rect(15, 7, 2, 2, f ? 'p0' : 'y3');
  },
  'items/ore': (g, f) => {
    // Jagged mineral cluster with glowing jade & gold ore veins
    g.poly([[5, 24], [8, 11], [16, 6], [25, 12], [27, 24], [21, 27], [10, 27]], 's0');
    g.poly([[8, 22], [10, 12], [16, 8], [21, 13], [19, 23]], 's1');
    // Glowing mineral crystal pockets
    g.poly([[11, 16], [14, 10], [17, 15], [14, 19]], 'j2');
    g.rect(13, 12, 2, 4, 'j4');
    g.poly([[19, 19], [22, 15], [24, 21], [20, 23]], 'y2');
    g.px(21, 17, 'y3');
    if (f === 1) drawSparkle(g, 14, 11, 'p0');
  },
  'items/huyen-thiet': (g, f) => {
    // Forged dark-iron trapezoidal ingot bar with sharp metallic highlight
    g.poly([[4, 22], [8, 11], [24, 11], [28, 22], [25, 25], [7, 25]], 's0');
    g.poly([[8, 11], [24, 11], [21, 16], [11, 16]], 's1');
    g.rect(10, 12, 10, 2, 'p2');
    g.rect(11, 12, 5, 1, f ? 'p0' : 'p1');
    g.line(8, 22, 24, 22, 'w0');
  },
  'items/talisman': (g, f) => {
    // Yellow Daoist paper talisman strip with red brush runes
    g.roundRect(9, 3, 14, 26, 'y2');
    g.rect(10, 4, 12, 24, 'p1');
    g.rect(10, 4, 12, 3, 'y3');
    // Red calligraphy strokes
    g.rect(15, 8, 2, 16, 'r1');
    g.rect(12, 10, 8, 2, 'r1');
    g.rect(12, 15, 8, 2, 'r2');
    g.rect(13, 20, 6, 2, 'r1');
    if (f === 1) drawSparkle(g, 21, 7, 'y3');
  },
  'items/formation': (g, f) => {
    // Octagonal Bagua wooden formation compass disc
    g.poly([[11, 4], [21, 4], [28, 11], [28, 21], [21, 28], [11, 28], [4, 21], [4, 11]], 'w2');
    g.poly([[12, 6], [20, 6], [26, 12], [26, 20], [20, 26], [12, 26], [6, 20], [6, 12]], 'p1');
    g.line(16, 8, 16, 24, 'j2');
    g.line(8, 16, 24, 16, 'j2');
    g.disc(16, 16, 4.5, 4.5, 'j1');
    g.disc(15.5, 15.5, 2.8, 2.8, f ? 'y3' : 'j4');
  },
  'items/treasure': (g, f) => {
    // Glowing Golden Immortal Fruit / Spirit Lotus
    g.poly([[6, 21], [11, 14], [16, 23]], 'g2');
    g.poly([[26, 21], [21, 14], [16, 23]], 'g1');
    g.disc(16, 15, 7.5, 7.2, 'y1');
    g.disc(15, 14, 6, 5.8, 'y2');
    g.disc(13.5, 12.5, 3.2, 3.2, 'y3');
    g.rect(15, 5, 2, 4, 'g3');
    if (f === 1) drawSparkle(g, 12, 10, 'p0');
  },
  'items/scroll': (g, f) => {
    // Rolled parchment cultivation scroll with wooden rollers & red seal
    g.rect(6, 7, 20, 18, 'p1');
    g.rect(6, 7, 20, 4, 'p0');
    g.rect(6, 22, 20, 3, 'p2');
    g.roundRect(3, 5, 4, 22, 'w3');
    g.rect(4, 5, 2, 20, 'w4');
    g.roundRect(25, 5, 4, 22, 'w2');
    g.rect(26, 5, 2, 20, 'w3');
    // Text lines + crimson wax seal
    g.rect(10, 11, 12, 2, 'w2');
    g.rect(10, 15, 8, 2, 'w2');
    g.roundRect(17, 17, 6, 6, 'r1');
    g.rect(18, 18, 3, 3, f ? 'y3' : 'r2');
  },

  // ===== ELEMENTS (6) — Crisp 32x32 elemental crests =====
  'elements/kim': (g, f) => {
    g.poly([[16, 3], [20, 19], [16, 22], [12, 19]], 'y2');
    g.poly([[16, 3], [16, 22], [12, 19]], 'y3');
    g.rect(9, 20, 14, 3, 'y1');
    g.rect(10, 20, 6, 1, 'y3');
    g.rect(14, 23, 4, 5, 'w2');
    if (f === 1) drawSparkle(g, 16, 6, 'p0');
  },
  'elements/moc': (g, f) => {
    g.rect(14, 17, 4, 11, 'w2');
    g.rect(14, 17, 2, 11, 'w3');
    g.disc(16, 12, 9.5, 8.5, 'g1');
    g.disc(15, 11, 7.8, 7, 'g2');
    g.disc(13, 9, 4.5, 4, 'g3');
    g.rect(11, 7, 3, 2, f ? 'p0' : 'g4');
  },
  'elements/thuy': (g, f) => {
    g.poly([[16, 4], [24, 17], [8, 17]], 'j3');
    g.disc(16, 19, 8.2, 8, 'b0');
    g.disc(14.5, 18, 5.5, 5.5, 'j3');
    g.rect(11, 16, 2, 4, f ? 'p0' : 'j4');
  },
  'elements/hoa': (g, f) => {
    g.poly([[16, 3 - f], [25, 17], [22, 26], [10, 26], [7, 17]], 'r1');
    g.poly([[16, 7 - f], [22, 18], [19, 25], [13, 25], [10, 18]], 'r2');
    g.poly([[16, 13], [20, 21], [16, 25], [12, 21]], 'y2');
    g.rect(15, 18, 2, 5, 'y3');
  },
  'elements/tho': (g, f) => {
    g.poly([[4, 25], [12, 10], [20, 25]], 'w3');
    g.poly([[12, 10], [16, 25], [4, 25]], 'w4');
    g.poly([[13, 25], [21, 7], [28, 25]], 'w2');
    g.poly([[13, 25], [21, 7], [22, 25]], 'w3');
    g.rect(4, 24, 24, 3, 'w1');
    if (f === 1) g.px(21, 8, 'y3');
  },
  'elements/vo': (g, f) => {
    g.disc(16, 16, 11, 11, 'p1');
    for (let y = 5; y <= 27; y++) {
      for (let x = 16; x <= 27; x++) {
        if (g.get(x, y)) g.px(x, y, 's0');
      }
    }
    g.disc(16, 10.5, 5.2, 5.2, 'p0');
    g.disc(16, 21.5, 5.2, 5.2, 's0');
    g.disc(16, 10.5, 2, 2, 's0');
    g.disc(16, 21.5, 2, 2, f ? 'y3' : 'p0');
  },

  // ===== VEINS (6) — 6 distinct crystal formations =====
  'veins/2': (g, f) => {
    // Golden Spirit Sand pile + sparkling crystals
    g.poly([[5, 25], [11, 14], [21, 14], [27, 25]], 'y1');
    g.poly([[7, 24], [12, 15], [18, 15], [21, 24]], 'y2');
    g.poly([[13, 18], [16, 7], [19, 18]], 'y3');
    if (f) drawSparkle(g, 16, 7, 'p0');
  },
  'veins/4': (g, f) => {
    // Twin Emerald Earth Jade stalagmites
    g.poly([[7, 26], [10, 9], [15, 26]], 'g2');
    g.poly([[9, 25], [10, 10], [12, 25]], 'g4');
    g.poly([[15, 26], [20, 6], [25, 26]], 'g1');
    g.poly([[17, 25], [20, 7], [21, 25]], 'g3');
    if (f) drawSparkle(g, 20, 7, 'p0');
  },
  'veins/6': (g, f) => {
    // Trident Aqua Sea Crystal
    g.poly([[6, 25], [8, 13], [13, 25]], 'j2');
    g.poly([[19, 25], [24, 13], [26, 25]], 'j1');
    g.poly([[11, 26], [16, 4], [21, 26]], 'j3');
    g.poly([[13, 25], [16, 6], [17, 25]], 'j4');
    if (f) drawSparkle(g, 16, 5, 'p0');
  },
  'veins/8': (g, f) => {
    // Floating Sapphire Immortal Diamond Spire
    g.poly([[16, 3], [24, 15], [16, 27], [8, 15]], 'b0');
    g.poly([[16, 3], [16, 27], [8, 15]], 'j3');
    g.poly([[16, 7], [19, 15], [16, 21], [13, 15]], 'j4');
    if (f) drawSparkle(g, 16, 5, 'p0');
  },
  'veins/10': (g, f) => {
    // Violet Dao-Rune Monolith Pillar
    g.poly([[10, 27], [11, 7], [16, 3], [21, 7], [22, 27]], 'v0');
    g.poly([[11, 26], [12, 8], [16, 4], [16, 26]], 'b0');
    g.rect(14, 10, 4, 2, 'y3');
    g.rect(15, 14, 2, 7, 'y2');
    if (f) drawSparkle(g, 16, 4, 'p0');
  },
  'veins/15': (g, f) => {
    // Blazing Crimson-Gold Chaos Star Crystal
    g.poly([[16, 2], [20, 11], [29, 15], [20, 19], [16, 28], [12, 19], [3, 15], [12, 11]], 'r1');
    g.poly([[16, 6], [19, 13], [25, 15], [19, 17], [16, 24], [13, 17], [7, 15], [13, 13]], 'y2');
    g.disc(16, 15, 3.5, 3.5, f ? 'p0' : 'y3');
  },

  // ===== REALMS (4) — 4 distinct rank emblems =====
  'realms/pham': (g, f) => {
    g.roundRect(6, 6, 20, 20, 'w2');
    g.roundRect(8, 8, 16, 16, 'p1');
    g.line(16, 21, 16, 13, 'g1');
    g.poly([[16, 15], [11, 11], [15, 11]], 'g3');
    g.poly([[16, 15], [21, 11], [17, 11]], f ? 'g4' : 'g2');
  },
  'realms/linh': (g, f) => {
    g.poly([[16, 4], [27, 16], [16, 28], [5, 16]], 'j1');
    g.poly([[16, 7], [24, 16], [16, 25], [8, 16]], 'j3');
    g.disc(16, 16, 4.5, 4.5, f ? 'p0' : 'j4');
  },
  'realms/tien': (g, f) => {
    g.poly([[4, 14], [11, 10], [11, 20], [5, 19]], 'y2');
    g.poly([[28, 14], [21, 10], [21, 20], [27, 19]], 'y2');
    g.disc(16, 16, 8, 8, 'y1');
    g.disc(16, 16, 6, 6, 'y3');
    g.disc(16, 16, 3, 3, f ? 'p0' : 'r2');
  },
  'realms/dao': (g, f) => {
    g.poly([[16, 3], [22, 9], [28, 8], [26, 22], [16, 28], [6, 22], [4, 8], [10, 9]], 'v0');
    g.disc(16, 16, 7.5, 7.5, 'y2');
    g.disc(16, 16, 5, 5, 'p0');
    g.disc(16, 16, 2.5, 2.5, f ? 'y3' : 'v0');
  },

  // ===== RACES (5) — Expressive 32x32 chibi portraits =====
  'races/nhan': (g, f) => {
    g.disc(16, 17, 9.5, 9.5, 'p1');
    g.disc(14.5, 15.5, 6.5, 6.5, 'p0');
    g.disc(16, 10, 9.5, 5, 'w0');
    g.disc(16, 6, 4, 3, 'w0');
    g.rect(13, 7, 6, 2, 'r1');
    g.rect(11, 16, 3, 3, 'O'); g.px(12, 16, 'p0');
    g.rect(18, 16, 3, 3, 'O'); g.px(19, 16, 'p0');
    g.rect(9, 20, 2, 1, 'r2'); g.rect(21, 20, 2, 1, 'r2');
    if (f) g.rect(15, 21, 2, 1, 'w2');
  },
  'races/yeu': (g, f) => {
    // Cute fox-spirit with fluffy ears
    g.poly([[6, 13], [8, 4], [14, 10]], 'r1');
    g.poly([[8, 11], [9, 6], [12, 10]], 'p0');
    g.poly([[26, 13], [24, 4], [18, 10]], 'r1');
    g.poly([[24, 11], [23, 6], [20, 10]], 'p0');
    g.disc(16, 18, 9, 8.5, 'p1');
    g.disc(14.5, 16.5, 6, 5.5, 'p0');
    g.rect(11, 17, 3, 3, 'O'); g.px(12, 17, 'y3');
    g.rect(18, 17, 3, 3, 'O'); g.px(19, 17, 'y3');
    g.rect(15, 21, 2, 1, f ? 'r2' : 'w2');
  },
  'races/linh': (g, f) => {
    // Jade nature spirit with leaf crown
    g.disc(16, 18, 9, 8.5, 'j4');
    g.disc(14.5, 16.5, 6, 5.5, 'p0');
    g.poly([[9, 11], [16, 4], [23, 11]], 'g3');
    g.poly([[12, 11], [16, 6], [20, 11]], 'g4');
    g.rect(11, 17, 3, 3, 'j0'); g.px(12, 17, 'p0');
    g.rect(18, 17, 3, 3, 'j0'); g.px(19, 17, 'p0');
    if (f) drawSparkle(g, 16, 7, 'p0');
  },
  'races/ma': (g, f) => {
    // Horned demon cultivator
    g.poly([[7, 13], [5, 4], [12, 9]], 'v0');
    g.poly([[25, 13], [27, 4], [20, 9]], 'v0');
    g.disc(16, 18, 9, 8.5, 'p2');
    g.disc(16, 12, 9, 4.5, 's0');
    g.rect(11, 17, 3, 3, 'r1'); g.px(12, 17, f ? 'y3' : 'r2');
    g.rect(18, 17, 3, 3, 'r1'); g.px(19, 17, f ? 'y3' : 'r2');
    g.rect(14, 22, 4, 1, 'w0');
  },
  'races/co': (g, f) => {
    // Ancient golden-crowned immortal sage
    g.disc(16, 18, 9, 8.5, 'p0');
    g.roundRect(9, 6, 14, 6, 'y2');
    g.rect(12, 4, 8, 4, 'y3');
    g.rect(15, 7, 2, 2, f ? 'p0' : 'j3');
    g.rect(11, 17, 3, 2, 'y1');
    g.rect(18, 17, 3, 2, 'y1');
    g.rect(13, 23, 6, 4, 'p1');
  },

  // ===== UI ICONS (20 at 32x32) =====
  'ui/profile': (g, f) => {
    g.disc(16, 17, 9.5, 9.2, 'p1');
    g.disc(14.5, 15.5, 6.5, 6, 'p0');
    g.disc(16, 10.5, 9.5, 5, 'w0');
    g.disc(16, 6, 4.2, 3, 'w0');
    g.rect(12, 7, 8, 2, 'r1');
    g.rect(13, 7, 3, 1, 'r2');
    g.rect(11, 16, 3, 3, 'O'); g.px(12, 16, 'p0');
    g.rect(18, 16, 3, 3, 'O'); g.px(19, 16, 'p0');
    g.rect(9, 20, 2, 1, 'r2'); g.rect(21, 20, 2, 1, 'r2');
    if (f) g.px(15, 21, 'w2');
  },
  'ui/loadout': (g, f) => {
    // Cozy leather traveler satchel / backpack
    g.roundRect(11, 4, 10, 5, 'w2');
    g.rect(13, 6, 6, 3, 'O');
    g.roundRect(5, 8, 22, 19, 'w3');
    g.roundRect(5, 8, 22, 9, 'w4');
    g.rect(5, 16, 22, 2, 'w1');
    g.roundRect(13, 14, 6, 6, 'y2');
    g.rect(14, 15, 4, 4, f ? 'y3' : 'y1');
  },
  'ui/world': (g, f) => {
    // Unrolled parchment map with mountains, river & red pin
    g.roundRect(4, 6, 24, 20, 'p1');
    g.rect(6, 8, 20, 16, 'g3');
    g.poly([[8, 20], [13, 12], [18, 20]], 'g1');
    g.line(16, 9, 20, 23, 'j3');
    g.line(17, 9, 21, 23, 'j4');
    g.disc(21, 12, 3, 3, f ? 'r2' : 'r1');
    g.px(20, 11, 'p0');
  },
  'ui/secret': (g, f) => {
    // Mini red torii / spirit portal arch with swirling jade vortex
    g.rect(4, 6, 24, 4, 'w3');
    g.rect(6, 4, 20, 3, 'y2');
    g.rect(7, 10, 4, 17, 'r1');
    g.rect(7, 10, 2, 17, 'r2');
    g.rect(21, 10, 4, 17, 'r1');
    g.rect(21, 10, 2, 17, 'r2');
    g.disc(16, 18, 5.5, 6.5, 'v0');
    g.disc(16, 18, 3.5, 4.2, f ? 'j4' : 'j3');
    g.px(15, 16, 'p0');
  },
  'ui/social': (g, f) => {
    // Heavenly Chronicle scroll ledger with crimson seal
    g.roundRect(6, 4, 20, 24, 'p1');
    g.rect(7, 5, 18, 22, 'p0');
    g.rect(9, 8, 14, 2, 'w2');
    g.rect(9, 12, 14, 2, 'w2');
    g.rect(9, 16, 10, 2, 'w2');
    g.roundRect(17, 19, 6, 6, 'r1');
    g.rect(18, 20, 3, 3, f ? 'y3' : 'r2');
  },
  'ui/jade': (g, f) => {
    // Faceted glowing Spirit Stone (Linh Thạch)
    g.poly([[16, 3], [24, 10], [24, 22], [16, 29], [8, 22], [8, 10]], 'j1');
    g.poly([[16, 4], [22, 11], [22, 21], [16, 27], [10, 21], [10, 11]], 'j2');
    g.poly([[16, 4], [10, 11], [10, 21], [16, 16]], 'j3');
    g.poly([[16, 6], [12, 11], [16, 13]], 'j4');
    if (f) drawSparkle(g, 14, 9, 'p0');
  },
  'ui/furnace': (g, f) => {
    // Bronze 3-legged Alchemy Furnace with glowing flame
    g.rect(10, 5, 12, 4, 'y2');
    g.rect(11, 5, 6, 2, 'y3');
    g.disc(16, 16, 9, 7.5, 'w2');
    g.disc(14.5, 15, 6.5, 5.5, 'w3');
    g.rect(9, 22, 3, 5, 'w1');
    g.rect(20, 22, 3, 5, 'w1');
    // Glowing fire window
    g.disc(16, 17, 4, 3.8, 'r1');
    g.disc(16, 17, 2.5, 2.5, f ? 'y3' : 'r2');
  },
  'ui/crane': (g, f) => {
    // Graceful white immortal crane in flight
    g.poly([[5, 14 - f], [16, 10], [27, 14 - f], [16, 17]], 'p0');
    g.poly([[7, 15 - f], [16, 13], [25, 15 - f], [16, 18]], 'p1');
    g.disc(16, 17, 5, 4, 'p0');
    g.rect(14, 8, 4, 4, 'p0');
    g.px(16, 7, 'r2');
    g.rect(18, 9, 3, 2, 'y2');
  },
  'ui/book': (g, f) => {
    // Bound Daoist Cultivation Manual
    g.roundRect(6, 4, 20, 24, 'b0');
    g.rect(8, 6, 16, 20, 'j2');
    g.rect(6, 4, 4, 24, 'j0');
    g.roundRect(12, 8, 9, 13, 'p1');
    g.rect(14, 10, 5, 2, 'w2');
    g.rect(14, 14, 5, 2, 'w2');
    if (f) g.px(19, 9, 'y3');
  },
  'ui/lotus': (g, f) => {
    // Blooming Spirit Lotus
    g.poly([[4, 21], [11, 14], [16, 23]], 'r1');
    g.poly([[28, 21], [21, 14], [16, 23]], 'r1');
    g.poly([[9, 22], [16, 7], [23, 22]], 'p0');
    g.poly([[11, 21], [16, 9], [21, 21]], 'p1');
    g.disc(16, 18, 3.2, 3.2, f ? 'y3' : 'y2');
  },
  'ui/will': (g, f) => {
    // Warm Golden Lightning Bolt (Tinh lực)
    g.poly([[18, 3], [8, 17], [16, 17], [13, 29], [24, 14], [16, 14]], 'y2');
    g.poly([[17, 5], [10, 16], [15, 16], [14, 24]], 'y3');
    if (f) drawSparkle(g, 17, 7, 'p0');
  },
  'ui/qi': (g, f) => {
    // Swirling Jade Qi Orb (Linh khí)
    g.disc(16, 16, 9.5, 9.5, 'j1');
    g.disc(15, 15, 7.5, 7.5, 'j2');
    g.disc(14, 14, 5, 5, 'j3');
    g.disc(13, 13, 2.5, 2.5, 'j4');
    if (f) drawSparkle(g, 12, 11, 'p0');
  },
  'ui/sound-on': (g, f) => {
    g.roundRect(5, 11, 6, 10, 'w3');
    g.poly([[11, 11], [18, 6], [18, 26], [11, 21]], 'y2');
    g.poly([[11, 12], [17, 8], [17, 16], [11, 16]], 'y3');
    g.line(21, 12, 21, 20, 'j3');
    g.line(22, 11, 22, 21, 'j4');
    if (f) {
      g.line(25, 9, 25, 23, 'j3');
      g.line(26, 8, 26, 24, 'j4');
    }
  },
  'ui/sound-off': (g, f) => {
    g.roundRect(5, 11, 6, 10, 's1');
    g.poly([[11, 11], [18, 6], [18, 26], [11, 21]], 's0');
    g.line(20, 11, 27, 21, f ? 'r2' : 'r1');
    g.line(21, 11, 28, 21, 'r2');
    g.line(27, 11, 20, 21, f ? 'r2' : 'r1');
    g.line(28, 11, 21, 21, 'r2');
  },
  'ui/lock': (g, f) => {
    g.roundRect(10, 5, 12, 10, 's1');
    g.rect(13, 8, 6, 7, 'O');
    g.roundRect(6, 14, 20, 14, 'y1');
    g.roundRect(7, 15, 18, 12, 'y2');
    g.rect(7, 15, 10, 3, 'y3');
    g.rect(15, 19, 2, 5, f ? 'w0' : 'O');
  },
  'ui/repair': (g, f) => {
    // Blacksmith Hammer
    g.line(7, 25, 18, 14, 'w2');
    g.line(8, 25, 19, 14, 'w4');
    g.line(9, 25, 20, 14, 'w3');
    g.poly([[13, 9], [20, 4], [27, 11], [20, 17]], 's0');
    g.poly([[14, 9], [20, 5], [24, 9], [18, 13]], 's1');
    if (f) drawSparkle(g, 21, 7, 'p0');
  },
  'ui/upgrade': (g, f) => {
    const dy = f ? -1 : 0;
    g.poly([[16, 4 + dy], [26, 15 + dy], [20, 15 + dy], [20, 27 + dy], [12, 27 + dy], [12, 15 + dy], [6, 15 + dy]], 'y2');
    g.poly([[16, 6 + dy], [22, 14 + dy], [16, 14 + dy], [16, 25 + dy], [13, 25 + dy], [13, 14 + dy], [9, 14 + dy]], 'y3');
  },
  'ui/sell': (g, f) => {
    // Ancient Gold Coin with square center hole
    g.disc(16, 16, 10.5, 10.5, 'y1');
    g.disc(15.5, 15.5, 9, 9, 'y2');
    g.disc(13.5, 13.5, 5.5, 5.5, 'y3');
    g.rect(13, 13, 6, 6, 'w1');
    g.rect(14, 14, 4, 4, 'O');
    if (f) drawSparkle(g, 11, 10, 'p0');
  },
  'ui/trash': (g, f) => {
    // Wooden/red discard bin
    g.rect(12, 4, 8, 3, 'r1');
    g.roundRect(6, 7, 20, 4, 'r2');
    g.roundRect(8, 11, 16, 17, 'w2');
    g.rect(8, 11, 6, 17, 'w3');
    g.rect(12, 14, 2, 11, f ? 'r1' : 'w0');
    g.rect(18, 14, 2, 11, f ? 'r1' : 'w0');
  },
  'ui/preview': (g, f) => {
    // Crisp Jade Eye for "Thử ngoại hình"
    g.poly([[3, 16], [10, 9], [22, 9], [29, 16], [22, 23], [10, 23]], 'p0');
    g.disc(16, 16, 6.2, 6.2, 'j2');
    g.disc(16, 16, 3.2, 3.2, 'O');
    g.rect(13, 13, 2, 2, f ? 'y3' : 'p0');
  },
};

function makeGateFrames() {
  return [0, 1, 2, 3].map((f) => {
    const g = grid(48, 32, 2);
    // Warm Daoist stone/wood portal arch (48x32 -> 96x64)
    g.rect(5, 26, 38, 4, 's0');
    g.rect(7, 25, 34, 2, 's1');
    g.rect(10, 9, 5, 17, 'r1');
    g.rect(10, 9, 2, 17, 'r2');
    g.rect(33, 9, 5, 17, 'r1');
    g.rect(33, 9, 2, 17, 'r2');
    // Sweeping timber roof
    g.poly([[3, 10], [8, 4], [40, 4], [45, 10]], 'w2');
    g.poly([[6, 8], [10, 3], [38, 3], [42, 8]], 'w3');
    g.rect(12, 2, 24, 2, 'y2');
    g.rect(12, 2, 12, 1, 'y3');
    // Glowing swirling vortex inside arch
    g.disc(24, 18, 8.8, 7.8, 'j1');
    g.disc(24, 18, 6.2, 5.5, f % 2 ? 'j3' : 'j2');
    g.disc(24, 18, 3.2, 3.2, f % 2 ? 'j4' : 'y3');
    g.px(21 + f * 2, 15, 'p0');
    g.px(27 - f * 2, 21, 'y3');
    g.outline('O');
    return g.toRgba();
  });
}

function saveApng(relPath, w, h, frames, delayNum = 28) {
  const full = join(PIXEL_ROOT, relPath);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, encodeApng(w, h, frames, delayNum, 100));
}

const LAYER_DRAWERS = {
  ao: drawLayerAo,
  mu: drawLayerMu,
  giay: drawLayerGiay,
  dai: drawLayerDai,
  vu_khi: drawLayerVuKhi,
  phi_kiem: drawLayerPhiKiem,
  ngoc: drawLayerNgoc,
  tui: drawLayerTui,
  nhan: drawLayerNhan,
};

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
const mode = process.argv[2] ?? 'all';

if (isMain && mode === 'prototype') {
  const outDir = process.argv[3] ?? '.';
  mkdirSync(outDir, { recursive: true });
  const base0 = drawBase(0);
  const order = ['phi_kiem', 'ao', 'giay', 'dai', 'vu_khi', 'mu', 'tui', 'ngoc', 'nhan'];
  const baseSet = compositeRgba(128, 192, [
    drawLayerPhiKiem(0, false),
    base0,
    ...order.filter((k) => k !== 'phi_kiem').map((k) => LAYER_DRAWERS[k](0, false)),
  ]);
  const altSet = compositeRgba(128, 192, [
    drawLayerPhiKiem(0, true),
    base0,
    ...order.filter((k) => k !== 'phi_kiem').map((k) => LAYER_DRAWERS[k](0, true)),
  ]);
  const vk = makeIconFrames(ICON_DRAWERS['gear/vu_khi'])[0];
  const pk = makeIconFrames(ICON_DRAWERS['gear/phi_kiem'])[0];

  const pw = 128 * 3 + 96, ph = 224;
  const canvas = Buffer.alloc(pw * ph * 4);
  for (let i = 0; i < pw * ph * 4; i += 4) {
    canvas[i] = 0xf4; canvas[i + 1] = 0xe4; canvas[i + 2] = 0xc1; canvas[i + 3] = 0xff;
  }
  const blit = (src, sw, sh, dx, dy) => {
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const si = (y * sw + x) * 4;
        if (src[si + 3] === 0) continue;
        const di = ((dy + y) * pw + (dx + x)) * 4;
        canvas[di] = src[si]; canvas[di + 1] = src[si + 1]; canvas[di + 2] = src[si + 2]; canvas[di + 3] = 0xff;
      }
    }
  };
  blit(base0, 128, 192, 16, 16);
  blit(baseSet, 128, 192, 152, 16);
  blit(altSet, 128, 192, 288, 16);
  blit(vk, 32, 32, 428, 40);
  blit(pk, 32, 32, 428, 100);
  writeFileSync(join(outDir, 'prototype.png'), encodePng(pw, ph, canvas));
  console.log('Saved prototype preview:', join(outDir, 'prototype.png'));
} else if (isMain) {
  // 1. Character base + 9 layers + 9 alt (19 APNGs, 128x192)
  saveApng('layers/base.png', 128, 192, [0, 1, 2, 3].map(drawBase), 30);
  for (const [slot, fn] of Object.entries(LAYER_DRAWERS)) {
    saveApng(`layers/${slot}.png`, 128, 192, [0, 1, 2, 3].map((f) => fn(f, false)), 30);
    saveApng(`alt/${slot}.png`, 128, 192, [0, 1, 2, 3].map((f) => fn(f, true)), 30);
  }
  // 2. All 32x32 native icons (gear, variant, items, elements, veins, realms, races, ui)
  for (const [rel, fn] of Object.entries(ICON_DRAWERS)) {
    saveApng(`${rel}.png`, 32, 32, makeIconFrames(fn), 45);
  }
  // 3. Gate (96x64)
  saveApng('ui/gate.png', 96, 64, makeGateFrames(), 26);

  const count = 1 + Object.keys(LAYER_DRAWERS).length * 2 + Object.keys(ICON_DRAWERS).length + 1;
  console.log(`Generated ${count} refined 32-color APNG sprites in ${PIXEL_ROOT}`);

  const sheetDir = process.argv[3];
  if (sheetDir) {
    mkdirSync(sheetDir, { recursive: true });
    const base0 = drawBase(0);
    const order = ['phi_kiem', 'ao', 'giay', 'dai', 'vu_khi', 'mu', 'tui', 'ngoc', 'nhan'];
    const baseSet = compositeRgba(128, 192, [
      drawLayerPhiKiem(0, false),
      base0,
      ...order.filter((k) => k !== 'phi_kiem').map((k) => LAYER_DRAWERS[k](0, false)),
    ]);
    const altSet = compositeRgba(128, 192, [
      drawLayerPhiKiem(0, true),
      base0,
      ...order.filter((k) => k !== 'phi_kiem').map((k) => LAYER_DRAWERS[k](0, true)),
    ]);
    const cw = (128 * 3 + 48) * 2, ch = (192 + 32) * 2;
    const cBuf = Buffer.alloc(cw * ch * 4);
    for (let i = 0; i < cw * ch * 4; i += 4) {
      cBuf[i] = 0xf4; cBuf[i + 1] = 0xe4; cBuf[i + 2] = 0xc1; cBuf[i + 3] = 0xff;
    }
    const blit2 = (src, sw, sh, dx, dy, target, tw) => {
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          const si = (y * sw + x) * 4;
          if (src[si + 3] === 0) continue;
          const di = ((dy + y) * tw + (dx + x)) * 4;
          target[di] = src[si]; target[di + 1] = src[si + 1]; target[di + 2] = src[si + 2]; target[di + 3] = 0xff;
        }
      }
    };
    blit2(scaleNearest(base0, 128, 192, 2), 256, 384, 24, 32, cBuf, cw);
    blit2(scaleNearest(baseSet, 128, 192, 2), 256, 384, 296, 32, cBuf, cw);
    blit2(scaleNearest(altSet, 128, 192, 2), 256, 384, 568, 32, cBuf, cw);
    writeFileSync(join(sheetDir, 'phase3-character-sets.png'), encodePng(cw, ch, cBuf));

    const iconKeys = Object.keys(ICON_DRAWERS);
    const cols = 10;
    const rows = Math.ceil(iconKeys.length / cols);
    const cell = 32 * 4 + 16;
    const sw = cols * cell + 16;
    const sh = rows * cell + 64 * 4 + 48;
    const sBuf = Buffer.alloc(sw * sh * 4);
    for (let i = 0; i < sw * sh * 4; i += 4) {
      sBuf[i] = 0xf4; sBuf[i + 1] = 0xe4; sBuf[i + 2] = 0xc1; sBuf[i + 3] = 0xff;
    }
    iconKeys.forEach((key, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const raw = makeIconFrames(ICON_DRAWERS[key])[0];
      const up = scaleNearest(raw, 32, 32, 4);
      blit2(up, 128, 128, 16 + col * cell, 16 + row * cell, sBuf, sw);
    });
    const gateUp = scaleNearest(makeGateFrames()[0], 96, 64, 4);
    blit2(gateUp, 384, 256, 16, 16 + rows * cell + 16, sBuf, sw);
    writeFileSync(join(sheetDir, 'phase3-spritesheet-4x.png'), encodePng(sw, sh, sBuf));
    console.log('Exported refined review sheets to', sheetDir);
  }
}
