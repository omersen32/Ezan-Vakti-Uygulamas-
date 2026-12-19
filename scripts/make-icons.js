'use strict';

// Hilal ikonlarını (tray + uygulama ikonu) kodla üretir; harici bağımlılık yok.
// Kullanım: node scripts/make-icons.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bit, RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Hilal = büyük daire − kaydırılmış daire. 4x4 süper örnekleme ile yumuşatılır.
function crescentCoverage(x, y, size) {
  const c = size / 2;
  const R = size * 0.36;
  const r = size * 0.30;
  const ox = size * 0.14;
  const oy = -size * 0.05;
  const inBig = (x - c) ** 2 + (y - c) ** 2 <= R * R;
  const inCut = (x - c - ox) ** 2 + (y - c - oy) ** 2 <= r * r;
  return inBig && !inCut;
}

function render(size, { fg, bg }) {
  const buf = Buffer.alloc(size * size * 4);
  const S = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hit = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        if (crescentCoverage(x + (sx + 0.5) / S, y + (sy + 0.5) / S, size)) hit++;
      }
      const a = hit / (S * S);
      const i = (y * size + x) * 4;
      if (bg) { // arka plan: yuvarlatılmış kare
        const m = size * 0.04;
        const rr = size * 0.22;
        const cx = Math.min(Math.max(x + 0.5, m + rr), size - m - rr);
        const cy = Math.min(Math.max(y + 0.5, m + rr), size - m - rr);
        const inside = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= rr * rr ? 1 : 0;
        const mix = (f, b) => Math.round(f * a + b * (1 - a));
        buf[i] = mix(fg[0], bg[0]); buf[i + 1] = mix(fg[1], bg[1]); buf[i + 2] = mix(fg[2], bg[2]);
        buf[i + 3] = inside * 255;
      } else {
        buf[i] = fg[0]; buf[i + 1] = fg[1]; buf[i + 2] = fg[2];
        buf[i + 3] = Math.round(a * 255);
      }
    }
  }
  return png(size, buf);
}

const root = path.join(__dirname, '..');
const out = (rel, data) => {
  const f = path.join(root, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, data);
  console.log('yazıldı:', rel);
};

const GREEN = [18, 140, 106];
out('assets/trayTemplate.png', render(16, { fg: [0, 0, 0] }));        // macOS (şablon: siyah + alfa)
out('assets/trayTemplate@2x.png', render(32, { fg: [0, 0, 0] }));
out('assets/tray.png', render(32, { fg: GREEN }));                    // Windows / Linux
out('build/icon.png', render(512, { fg: [255, 255, 255], bg: GREEN })); // uygulama ikonu (paketleme)
