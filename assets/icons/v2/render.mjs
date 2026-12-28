// Xuất PNG từ SVG: node assets/icons/v2/render.mjs (cần npm install trong cloudflare/)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const sharp = createRequire(new URL('../../../cloudflare/package.json', import.meta.url))('sharp');
const dir = new URL('./', import.meta.url);
for (const name of ['valorian', 'lolian', 'tftian']) {
  const info = await sharp(fileURLToPath(new URL(`${name}.svg`, dir)), { density: 288 })
    .resize(128, 128).png().toFile(fileURLToPath(new URL(`${name}.png`, dir)));
  console.log(name, info.width, info.height, info.hasAlpha ?? info.channels, info.size + 'B');
}
