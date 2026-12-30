import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const files = readdirSync(new URL('src/', root), { recursive: true })
  .map((name) => `src/${name.replaceAll('\\', '/')}`)
  .filter((name) => name.endsWith('.js'));

/** Mỗi thư mục được import từ đâu, ngoài chính nó. */
const ALLOWED = {
  rules: ['src/config.js', 'src/format.js', 'src/catalog/'],
  store: ['src/config.js', 'src/rules/'],
  features: ['src/config.js', 'src/format.js', 'src/rules/'],
};

test('cấu trúc: luật không đụng dữ liệu, giao diện chỉ gọi dữ liệu qua store được truyền vào', () => {
  for (const [folder, allowed] of Object.entries(ALLOWED)) {
    const own = files.filter((name) => name.startsWith(`src/${folder}/`));
    assert.ok(own.length > 0, folder);
    for (const file of own) {
      const text = readFileSync(new URL(file, root), 'utf8');
      for (const [, target] of text.matchAll(/^(?:import|\}|export)[^'\n]*from '([^']+)'/gm)) {
        if (target === 'node:crypto') continue;
        // Bản Cloudflare dùng chung các thư mục này nên không được cần discord.js hay API khác của Node.
        assert.ok(target.startsWith('.'), `${file} không được import ${target}`);
        const path = posix.join(posix.dirname(file), target);
        assert.ok([`src/${folder}/`, ...allowed].some((prefix) => path.startsWith(prefix)), `${file} không được import ${path}`);
      }
      if (folder !== 'store') assert.doesNotMatch(text, /\bsql\(|\.prepare\(/, `${file}: câu SQL phải nằm trong src/store`);
    }
  }
});
