import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PALETTE, encodeApng, grid } from './generate-pixel-sprites.mjs';

const PIXEL_ROOT = join('cloudflare', 'public', 'assets', 'pixel');

function saveApng(relPath, w, h, frames, delayNum = 45) {
  const full = join(PIXEL_ROOT, relPath);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, encodeApng(w, h, frames, delayNum, 100));
}

function downsample2x(src, w, h) {
  const nw = Math.floor(w / 2), nh = Math.floor(h / 2);
  const out = Buffer.alloc(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const si = ((y * 2) * w + (x * 2)) * 4;
      const di = (y * nw + x) * 4;
      out[di] = src[si]; out[di + 1] = src[si + 1]; out[di + 2] = src[si + 2]; out[di + 3] = src[si + 3];
    }
  }
  return out;
}

function fillSky(g, bands) {
  const step = Math.ceil(g.lh / bands.length);
  for (let y = 0; y < g.lh; y++) {
    const col = bands[Math.min(bands.length - 1, Math.floor(y / step))];
    g.rect(0, y, g.lw, 1, col);
  }
}

function drawCloud(g, cx, cy, r) {
  g.disc(cx, cy, r, r * 0.6, 'p0');
  g.disc(cx - r * 0.7, cy + 1, r * 0.65, r * 0.45, 'p1');
  g.disc(cx + r * 0.7, cy + 1, r * 0.65, r * 0.45, 'p0');
}

function drawPine(g, x, y, h = 14) {
  g.rect(x - 1, y - 4, 3, 5, 'w1');
  g.poly([[x, y - h], [x - Math.round(h * 0.45), y - 3], [x + Math.round(h * 0.45), y - 3]], 'g1');
  g.poly([[x, y - h], [x - Math.round(h * 0.35), y - 5], [x + 1, y - 5]], 'g2');
  g.poly([[x, y - Math.round(h * 0.7)], [x - Math.round(h * 0.5), y - 2], [x + Math.round(h * 0.5), y - 2]], 'g0');
  g.poly([[x - 1, y - Math.round(h * 0.7)], [x - Math.round(h * 0.4), y - 3], [x + 1, y - 3]], 'g2');
}

function drawMaple(g, x, y, h = 12) {
  g.rect(x - 1, y - 4, 2, 5, 'w1');
  g.disc(x, y - h + 4, 6, 4.5, 'r1');
  g.disc(x - 2, y - h + 3, 4, 3, 'r2');
  g.disc(x + 2, y - h + 5, 3, 2.5, 'y2');
}

// ===== 1. WORLD MAP (480x320 -> 240x160 logical x2) =====
// Exact landmarks from src/catalog/dia-diem.json:
// thanh-van:   19%, 65% -> (46, 104)
// huyen-tuyen: 22%, 36% -> (53, 58)
// linh-trieu:  57%, 80% -> (137, 128)
// bong-lai:    49%, 15% -> (118, 24)
// dai-dao:     84%, 22% -> (202, 35)
// thien-ngoai: 86%, 54% -> (206, 86)
function makeMapFrames() {
  return [0, 1].map((f) => {
    const g = grid(240, 160, 2);
    // Warm sunlit ocean base
    fillSky(g, ['j3', 'j2', 'j2', 'b0', 'j1']);
    // Subtle wave shimmer
    for (let y = 10; y < 155; y += 10) {
      for (let x = 8 + ((y + f * 6) % 16); x < 232; x += 22) {
        g.rect(x, y, 5, 1, 'j4');
      }
    }

    // Main warm green continent (left + center + upper-right)
    g.disc(72, 86, 62, 52, 'g2');
    g.disc(112, 68, 54, 40, 'g2');
    g.disc(184, 52, 52, 38, 'g1');
    // Sunlit sandy coastline
    g.disc(72, 86, 56, 46, 'g3');
    g.disc(112, 68, 48, 34, 'g3');
    g.disc(182, 50, 44, 30, 'g2');

    // Warm dirt trails connecting regions
    g.line(46, 104, 53, 58, 'p2');
    g.line(47, 104, 54, 58, 'p3');
    g.line(53, 58, 118, 52, 'p2');
    g.line(118, 52, 202, 35, 'p2');
    g.line(202, 35, 206, 86, 'p3');
    g.line(46, 104, 115, 102, 'p2');

    // River flowing from mountains down to Linh Triều sea
    for (let i = 0; i < 65; i++) {
      const rx = Math.round(78 + Math.sin(i * 0.12) * 10 + i * 0.85);
      const ry = 55 + i;
      g.rect(rx, ry, 5, 2, 'j3');
      g.px(rx + 1 + f, ry, 'j4');
    }

    // --- 1. Thanh Vân Sơn Mạch (46, 104): Bridge, red maples, waterfall ---
    g.poly([[18, 112], [38, 78], [62, 112]], 'g1');
    g.poly([[22, 112], [38, 82], [44, 112]], 'g2');
    g.rect(38, 92, 6, 22, 'j3');
    g.rect(39, 93 + f, 2, 18, 'j4');
    // Curved stone bridge at (46, 104)
    g.roundRect(35, 101, 22, 5, 'p2');
    g.rect(37, 100, 18, 2, 'p0');
    drawMaple(g, 30, 106, 11);
    drawMaple(g, 58, 108, 10);

    // --- 2. Huyền Tuyền U Cốc (53, 58): Jade crystal cave in cliff ---
    g.poly([[32, 68], [52, 38], [76, 68]], 's0');
    g.poly([[36, 68], [52, 42], [58, 68]], 's1');
    g.disc(53, 59, 9, 8, 'j0');
    g.disc(53, 60, 6, 6, 'j2');
    g.poly([[47, 63], [49, 54], [52, 63]], 'j4');
    g.poly([[55, 63], [58, 53], [60, 63]], f ? 'p0' : 'j4');
    drawPine(g, 34, 66, 12);
    drawPine(g, 72, 66, 11);

    // --- 3. Linh Triều Đại Hải (137, 128): Vortex + sailboat ---
    g.disc(137, 128, 18, 12, 'j1');
    g.disc(137, 128, 13, 8.5, 'j3');
    g.disc(137, 128, 8, 5, 'j4');
    g.disc(137, 128, 4, 2.5, f ? 'p0' : 'b0');
    // Tiny warm sailboat
    g.rect(152, 124, 9, 3, 'w2');
    g.poly([[156, 124], [156, 115], [162, 122]], 'p0');

    // --- 4. Bồng Lai Tiên Đảo (118, 24): Floating sky island + pavilion + crane ---
    drawCloud(g, 104 + f, 32, 10);
    drawCloud(g, 134 - f, 30, 9);
    g.poly([[102, 26], [134, 26], [124, 38], [112, 38]], 'w2');
    g.roundRect(102, 22, 32, 6, 'g3');
    g.rect(116, 28, 4, 18, 'j4'); // sky waterfall
    // Red-gold pavilion
    g.rect(112, 15, 12, 7, 'p1');
    g.poly([[109, 16], [118, 9], [127, 16]], 'r1');
    g.rect(115, 9, 6, 2, 'y3');
    // White crane
    g.line(132, 16 - f, 137, 14, 'p0');

    // --- 5. Đại Đạo Thần Phong (202, 35): Summit stone altar + leaning pine + sun ---
    g.disc(214, 18, 9, 9, 'y2');
    g.disc(213, 17, 6, 6, 'y3');
    g.poly([[176, 54], [202, 24], [228, 54]], 'w2');
    g.poly([[182, 54], [202, 27], [206, 54]], 'w3');
    g.disc(202, 35, 11, 5, 'p2');
    g.disc(202, 34, 8, 3.5, 'p0');
    drawPine(g, 190, 39, 11);

    // --- 6. Thiên Ngoại Hỗn Độn (206, 86): Starry purple rift + broken pillars ---
    g.disc(206, 86, 22, 17, 's0');
    g.disc(206, 86, 15, 11, 'v0');
    g.disc(206, 86, 9, 6, 'O');
    g.px(203, 84, 'y3');
    g.px(209, 88, 'p0');
    g.px(206 + f, 85, 'j4');
    // Shattered stone pillars
    g.rect(190, 76, 5, 14, 's1');
    g.rect(218, 78, 5, 13, 's1');

    // Cozy scattered meadow trees
    for (const [tx, ty] of [[86, 78], [94, 88], [134, 66], [148, 58], [74, 114]]) {
      drawPine(g, tx, ty, 9);
    }

    return g.toRgba();
  });
}

// ===== 2. SANCTUM BACKGROUND (480x270 -> 240x135 logical x2) =====
function makeSanctumBgFrames() {
  return [0, 1].map((f) => {
    const g = grid(240, 135, 2);
    // Warm sunlit golden-hour sky
    fillSky(g, ['p0', 'p1', 'p1', 'y3', 'p2']);
    // Warm sun & clouds
    g.disc(192, 26, 14, 14, 'y3');
    g.disc(190, 24, 10, 10, 'p0');
    drawCloud(g, 56 + f * 2, 24, 14);
    drawCloud(g, 146 - f, 20, 12);

    // Distant jade mountains
    g.poly([[0, 86], [42, 42], [92, 86]], 'j3');
    g.poly([[74, 86], [128, 36], [182, 86]], 'j2');
    g.poly([[156, 86], [208, 44], [240, 80], [240, 86]], 'j3');
    // Mid emerald hills
    g.poly([[0, 100], [56, 66], [116, 100]], 'g2');
    g.poly([[130, 100], [188, 64], [240, 96], [240, 100]], 'g1');

    // Foreground cliff meadow
    g.rect(0, 90, 240, 45, 'g2');
    g.rect(0, 90, 240, 10, 'g3');
    // Warm stone meditation terrace (centered under character!)
    g.disc(120, 108, 58, 16, 'w2');
    g.disc(120, 106, 54, 14, 'p2');
    g.disc(120, 105, 44, 11, 'p1');
    g.disc(120, 105, 24, 6, 'p0');

    // Left cozy pine tree with hanging red-gold lanterns
    g.rect(24, 56, 10, 44, 'w1');
    g.rect(24, 56, 4, 44, 'w2');
    g.line(32, 66, 66, 56, 'w1');
    g.line(32, 67, 66, 57, 'w2');
    g.disc(28, 44, 24, 15, 'g1');
    g.disc(22, 40, 18, 11, 'g2');
    g.disc(56, 50, 18, 11, 'g1');
    g.disc(52, 48, 13, 8, 'g3');
    // Hanging glowing lanterns
    for (const [lx, ly] of [[42, 62], [60, 59]]) {
      g.line(lx, ly - 5, lx, ly, 'w0');
      g.roundRect(lx - 3, ly, 6, 8, 'r1');
      g.rect(lx - 2, ly + 1, 3, 5, f ? 'y3' : 'r2');
      g.rect(lx - 2, ly, 4, 1, 'y2');
    }

    // Right decorative boulders & warm wildflowers
    g.disc(206, 102, 16, 10, 's0');
    g.disc(202, 99, 12, 7, 's1');
    for (const [fx, fy, c] of [[24, 112, 'y3'], [36, 118, 'r2'], [188, 116, 'y3'], [216, 112, 'p0']]) {
      g.px(fx, fy, c);
      g.px(fx + 1, fy + 1, 'g4');
    }

    return g.toRgba();
  });
}

// ===== 3. 6 SCENES (384x168 -> 192x84 logical x2) + 6 THUMBS (192x84) =====
function makeSceneFrames(id) {
  return [0, 1].map((f) => {
    const g = grid(192, 84, 2);
    if (id === 'thanh-van') {
      fillSky(g, ['p0', 'p1', 'y3', 'p2']);
      g.poly([[0, 62], [44, 18], [96, 62]], 'g2');
      g.poly([[96, 62], [148, 20], [192, 58], [192, 62]], 'g1');
      g.rect(86, 26, 20, 58, 'j3');
      g.rect(90, 28 + f * 2, 6, 52, 'j4');
      g.rect(0, 58, 192, 26, 'g2');
      g.rect(62, 58, 68, 26, 'j2');
      // Curved stone bridge
      g.roundRect(48, 48, 96, 10, 'p2');
      g.rect(52, 46, 88, 3, 'p0');
      drawMaple(g, 30, 62, 22);
      drawMaple(g, 162, 62, 20);
    } else if (id === 'huyen-tuyen') {
      fillSky(g, ['j0', 'j1', 'b0', 'j2']);
      g.disc(96, 16, 10, 10, 'p0');
      g.poly([[0, 84], [0, 14], [52, 14], [40, 84]], 's0');
      g.poly([[192, 84], [192, 14], [140, 14], [152, 84]], 's0');
      g.rect(0, 60, 192, 24, 'j1');
      g.rect(24, 64, 144, 16, 'j3');
      g.rect(68 + f * 2, 68, 56, 4, 'j4');
      // Glowing ice crystals
      g.poly([[42, 62], [48, 34], [56, 62]], 'j4');
      g.poly([[134, 62], [142, 32], [150, 62]], f ? 'p0' : 'j4');
    } else if (id === 'linh-trieu') {
      fillSky(g, ['p0', 'p1', 'y3', 'j4']);
      g.disc(148, 22, 11, 11, 'y3');
      g.rect(0, 40, 192, 44, 'b0');
      g.rect(0, 44, 192, 36, 'j2');
      g.disc(96, 64, 42, 14, 'j3');
      g.disc(96, 64, 24, 8, 'j4');
      g.disc(96, 64, 10, 4, f ? 'p0' : 'j1');
      // Sailboat
      g.rect(134, 54, 18, 5, 'w2');
      g.poly([[142, 54], [142, 34], [154, 50]], 'p0');
    } else if (id === 'bong-lai') {
      fillSky(g, ['p0', 'j4', 'p1', 'p0']);
      drawCloud(g, 34 + f * 2, 66, 18);
      drawCloud(g, 156 - f * 2, 64, 18);
      g.poly([[48, 46], [144, 46], [122, 74], [70, 74]], 'w2');
      g.roundRect(46, 40, 100, 10, 'g3');
      g.rect(92, 50, 8, 34, 'j4');
      // Immortal pavilion
      g.rect(74, 24, 44, 16, 'p1');
      g.poly([[64, 26], [96, 10], [128, 26]], 'r1');
      g.rect(86, 10, 20, 3, 'y3');
      g.line(134, 22 - f, 146, 18, 'p0');
    } else if (id === 'dai-dao') {
      fillSky(g, ['r2', 'y2', 'y3', 'p0']);
      g.disc(96, 28, 16, 16, 'y3');
      g.disc(96, 28, 12, 12, 'p0');
      drawCloud(g, 40 + f, 68, 22);
      drawCloud(g, 150 - f, 68, 22);
      g.poly([[34, 84], [96, 44], [158, 84]], 'w2');
      g.disc(96, 52, 38, 10, 'p2');
      g.disc(96, 50, 30, 7, 'p0');
      drawPine(g, 60, 56, 22);
    } else {
      // thien-ngoai
      fillSky(g, ['O', 'v0', 'b0', 's0']);
      g.disc(96, 42, 40, 24, 'v0');
      g.disc(96, 42, 24, 14, 'O');
      for (const [sx, sy] of [[86, 38], [104, 44], [96, 34], [92, 48], [108 + f, 36]]) {
        g.px(sx, sy, 'y3');
        g.px(sx + 1, sy, 'p0');
      }
      g.rect(28, 26, 16, 58, 's1');
      g.rect(148, 22, 16, 62, 's1');
      g.rect(0, 68, 192, 16, 's0');
    }
    return g.toRgba();
  });
}

// ===== 4. BRUSH ASSETS (ring 96x96, stroke 150x32, seal 24x32) =====
function makeRingFrames() {
  return [0, 1].map((f) => {
    const g = grid(48, 48, 2);
    for (let y = 0; y < 48; y++) {
      for (let x = 0; x < 48; x++) {
        const d = Math.hypot(x + 0.5 - 24, y + 0.5 - 24);
        if (d >= 18.5 && d <= 21.5) {
          const ang = Math.atan2(y - 24, x - 24);
          const notch = Math.sin(ang * 4 + f * 0.8) > -0.65;
          if (notch) g.px(x, y, d < 20 ? 'j4' : 'j3');
        }
      }
    }
    g.px(24, 3, 'p0');
    g.px(44, 24, f ? 'p0' : 'y3');
    g.px(24, 44, 'p0');
    g.px(3, 24, f ? 'y3' : 'p0');
    return g.toRgba();
  });
}

function makeStrokeFrames() {
  return [0, 1].map((f) => {
    const g = grid(75, 16, 2);
    g.roundRect(2, 2, 71, 12, 'w2');
    g.rect(4, 4, 67, 8, 'y2');
    g.rect(4, 4, 67, 2, f ? 'y3' : 'p0');
    g.outline('O');
    return g.toRgba();
  });
}

function makeSealFrames() {
  return [0, 1].map((f) => {
    const g = grid(12, 16, 2);
    g.roundRect(1, 1, 10, 14, 'r1');
    g.rect(2, 2, 8, 12, 'r2');
    g.rect(3, 3, 6, 10, 'r1');
    g.rect(4, 4, 4, 2, 'p0');
    g.rect(5, 6, 2, 5, f ? 'y3' : 'p0');
    g.outline('O');
    return g.toRgba();
  });
}

saveApng('map.png', 480, 320, makeMapFrames(), 55);
saveApng('bg.png', 480, 270, makeSanctumBgFrames(), 60);
for (const id of ['thanh-van', 'huyen-tuyen', 'linh-trieu', 'bong-lai', 'dai-dao', 'thien-ngoai']) {
  const frames = makeSceneFrames(id);
  saveApng(`scenes/${id}.png`, 384, 168, frames, 55);
  saveApng(`thumbs/${id}.png`, 192, 84, frames.map((fr) => downsample2x(fr, 384, 168)), 55);
}
saveApng('ring.png', 96, 96, makeRingFrames(), 45);
saveApng('stroke.png', 150, 32, makeStrokeFrames(), 50);
saveApng('seal.png', 24, 32, makeSealFrames(), 50);

console.log('Generated 17 32-color world/scenery/bg/brush APNGs.');
