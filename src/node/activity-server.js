import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createActivity, demoSnapshot } from '../features/activity.js';
import { openStore } from './db.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const rootDir = fileURLToPath(new URL('../../', import.meta.url));
const builtAssetsDir = join(rootDir, 'cloudflare', '.cloudflare', 'output', 'v1', 'workers', 'default', 'assets');
const publicAssetsDir = join(rootDir, 'cloudflare', 'public');

function json(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch {
        resolve({});
      }
    });
  });
}

/** Khởi chạy máy chủ HTTP cục bộ cho Discord Activity (dùng dữ liệu SQLite của bản Node hoặc chế độ xem trước). */
export function startActivityServer({ store, port = Number(process.env.ACTIVITY_PORT || 8788), host = '127.0.0.1' } = {}) {
  const activity = store ? createActivity({ store }) : null;
  const staticRoot = existsSync(join(builtAssetsDir, 'index.html')) ? builtAssetsDir : publicAssetsDir;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? `${host}:${port}`}`);

    if (url.pathname === '/api/activity/config' && req.method === 'GET') {
      return json(res, { clientId: '', oauthEnabled: false, previewAvailable: true });
    }

    if (url.pathname === '/api/activity/state' && req.method === 'GET') {
      const guildId = url.searchParams.get('guild_id');
      const userId = url.searchParams.get('user_id');
      if (activity && guildId && userId && url.searchParams.get('demo') !== '1') {
        return json(res, activity.snapshot(guildId, userId, Date.now(), { mode: 'live' }));
      }
      return json(res, demoSnapshot(Date.now(), Number(url.searchParams.get('level'))));
    }

    if (url.pathname === '/api/activity/action' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!activity || !body.guildId || !body.userId || !body.action) {
        return json(res, { ok: false, message: 'Chế độ xem trước không lưu thay đổi lên SQLite.' }, 400);
      }
      const result = activity.act(body.guildId, body.userId, body.action, body.payload ?? {}, Date.now(), { mode: 'live' });
      return json(res, result, result.ok ? 200 : 400);
    }

    const rel = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
    const candidates = [join(staticRoot, rel), join(publicAssetsDir, rel), join(staticRoot, 'index.html')];
    for (const file of candidates) {
      if (existsSync(file) && extname(file)) {
        const mime = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime });
        res.end(readFileSync(file));
        return;
      }
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found. Hãy chạy "npm run build" trong thư mục cloudflare/ để đóng gói giao diện Activity.');
  });

  return new Promise((resolve) => {
    server.listen(port, host, () => resolve(server));
  });
}

if (process.argv[1] && normalize(process.argv[1]) === normalize(fileURLToPath(import.meta.url))) {
  const dbFile = process.env.DB_FILE || 'data/bot.db';
  const store = openStore(fileURLToPath(new URL(`../../${dbFile}`, import.meta.url)));
  const port = Number(process.env.ACTIVITY_PORT || 8788);
  await startActivityServer({ store, port });
  console.log(`XianxiaBot Activity đang chạy tại http://127.0.0.1:${port}`);
}
