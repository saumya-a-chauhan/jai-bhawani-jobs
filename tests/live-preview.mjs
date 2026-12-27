// Runs the site in LIVE mode against the local stand-in database. For testing only.
// Admin: admin@test, password pw. Open http://localhost:4174
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './fake-supabase.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
const db = await start({ port: 4175, siteOrigin: 'http://localhost:4174' });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png' };
http.createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = normalize(path.endsWith('/') ? `${path}index.html` : path);
  if (file.includes('..')) { res.writeHead(400); res.end(); return; }
  try {
    let body = await readFile(join(root, file));
    if (path === '/assets/config.js') {
      // Never let this test page reach the real database.
      body = String(body).replace(/BACKEND = [^;]+;/, `BACKEND = { url: '${db.base}', key: 'pub' };`);
      if (!body.includes(db.base) || body.includes('sb_publishable')) throw new Error('could not swap in the test database');
    }
    res.writeHead(200, { 'content-type': types[extname(file)] || 'text/plain', 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(4174, '127.0.0.1', () => console.log('live preview on http://localhost:4174'));
