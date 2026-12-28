// Chuyển file logo thành icon Discord: PNG 128×128, nền trong suốt.
// Dùng: node assets/icons/convert-logo.mjs <file-logo> <tên>   (cần npm install trong cloudflare/)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const sharp = createRequire(new URL('../../cloudflare/package.json', import.meta.url))('sharp');
const [input, name] = process.argv.slice(2);
if (!input || !/^\w{2,32}$/.test(name ?? '')) {
  console.error('Dùng: node assets/icons/convert-logo.mjs <file-logo> <tên (chữ, số, _)>');
  process.exit(1);
}

const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const at = (x, y) => (y * info.width + x) * 4;
const corners = [at(0, 0), at(info.width - 1, 0), at(0, info.height - 1), at(info.width - 1, info.height - 1)];
const whiteBackground = corners.every((i) => data[i + 3] === 255 && Math.min(data[i], data[i + 1], data[i + 2]) > 245);

// Nền trắng đặc: tách nền cho logo MỘT MÀU. Lấy màu phổ biến nhất làm màu logo, độ trắng thành độ trong suốt.
if (whiteBackground) {
  const counts = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (Math.min(data[i], data[i + 1], data[i + 2]) > 200) continue;
    const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (!counts.size) throw new Error('Không tìm thấy hình logo trên nền trắng.');
  const [key] = [...counts].reduce((best, item) => (item[1] > best[1] ? item : best));
  const color = [key >> 16, (key >> 8) & 255, key & 255];
  const channel = color.indexOf(Math.min(...color)); // kênh khác màu trắng nhất
  for (let i = 0; i < data.length; i += 4) {
    const alpha = (255 - data[i + channel]) / (255 - color[channel]);
    data[i + 3] = alpha < 0.08 ? 0 : alpha > 0.92 ? 255 : Math.round(alpha * 255); // bỏ nhiễu JPEG
    for (let c = 0; c < 3; c++) data[i + c] = color[c];
  }
}

const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
const trimmed = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
  .trim({ background: transparent, threshold: 1 }).png().toBuffer();
const output = fileURLToPath(new URL(`./logo/${name}.png`, import.meta.url));
const result = await sharp(trimmed)
  .resize(120, 120, { fit: 'contain', background: transparent })
  .extend({ top: 4, bottom: 4, left: 4, right: 4, background: transparent })
  .png().toFile(output);
console.log(`${name}: ${result.width}x${result.height}, ${result.size} byte, nền trắng gốc: ${whiteBackground ? 'đã bỏ' : 'không có'}`);
