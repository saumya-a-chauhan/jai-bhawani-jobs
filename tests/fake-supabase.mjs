// A small local stand-in for Supabase, for tests only. It runs the real migration on a real
// Postgres (PGlite), applies the same roles and row rules, and calls the real enquiry function.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { handle } from '../supabase/functions/enquiry/handler.js';

const SERVICE = 'service-key';

export async function start({ port = 0, siteOrigin = 'http://site.test', mailOk = true } = {}) {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;`);
  await pg.exec(await readFile(new URL('../supabase/migrations/0001_init.sql', import.meta.url), 'utf8'));
  const admin = '00000000-0000-4000-8000-000000000001';
  const outsider = '00000000-0000-4000-8000-000000000002';
  await pg.exec(`insert into auth.users values ('${admin}'), ('${outsider}'); insert into public.admins values ('${admin}');`);
  const people = { 'admin@test': admin, 'outsider@test': outsider };
  const access = new Map(); const refresh = new Map(); const mails = [];
  let n = 0;

  async function rest(method, path, params, token, body) {
    const table = path.replace('/rest/v1/', '');
    if (!['jobs', 'enquiries'].includes(table)) return [404, {}];
    if (token && token !== SERVICE && !access.has(token)) return [401, {}];
    const role = token === SERVICE ? 'service_role' : token ? 'authenticated' : 'anon';
    const args = []; const where = []; const arg = (v) => `$${args.push(v)}`;
    for (const [k, v] of params) {
      if (['select', 'order', 'limit'].includes(k)) continue;
      const [op, ...rest] = v.split('.');
      where.push(`"${k}" ${{ eq: '=', gte: '>=' }[op]} ${arg(rest.join('.'))}`);
    }
    const w = where.length ? ` where ${where.join(' and ')}` : '';
    const cols = Object.keys(body ?? {}); const ret = token === SERVICE ? '' : ' returning *';
    const quoted = cols.map((c) => `"${c.replace(/"/g, '')}"`);
    const sql = {
      GET: () => `select * from public.${table}${w} order by created_at desc limit ${Number(params.get('limit') || 1000)}`,
      POST: () => `insert into public.${table} (${quoted}) values (${cols.map((c) => arg(body[c]))})${ret}`,
      PATCH: () => { const set = cols.map((c, i) => `${quoted[i]} = ${arg(body[c])}`); return `update public.${table} set ${set}${w}${ret}`; },
      DELETE: () => `delete from public.${table}${w}${ret}`,
    }[method]();
    try {
      const rows = await pg.transaction(async (tx) => {
        await tx.query(`select set_config('test.uid', $1, true)`, [access.get(token) ?? '']);
        await tx.exec(`set local role ${role}`);
        return (await tx.query(sql, args)).rows;
      });
      return [200, rows];
    } catch (e) { return [e.code === '42501' ? 403 : 400, { message: e.message }]; }
  }

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' };
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json', ...cors }); res.end(JSON.stringify(data)); };
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (u.pathname === '/functions/v1/enquiry') {
      const out = await handle(new Request(u, { method: req.method, headers: req.headers, ...(raw && { body: raw }) }),
        { SITE_ORIGIN: siteOrigin, SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RESEND_API_KEY: 'k', ALERT_TO: 'office@test' },
        (url, init) => {
          if (!String(url).startsWith('https://api.resend.com')) return fetch(url, init);
          mails.push(JSON.parse(init.body));
          return mailOk ? new Response('{}') : new Response('{}', { status: 500 });
        });
      res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(await out.text()); return;
    }
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    if (u.pathname === '/auth/v1/token') {
      const b = JSON.parse(raw);
      const id = u.searchParams.get('grant_type') === 'password' ? (b.password === 'pw' && people[b.email]) : refresh.get(b.refresh_token);
      refresh.delete(b.refresh_token);
      if (!id) return send(400, {});
      const s = { access_token: `a${++n}`, refresh_token: `r${n}` };
      access.set(s.access_token, id); refresh.set(s.refresh_token, id);
      return send(200, s);
    }
    if (u.pathname === '/auth/v1/logout') return send(200, {});
    if (u.pathname.startsWith('/rest/v1/')) return send(...await rest(req.method, u.pathname, u.searchParams, token, raw ? JSON.parse(raw) : null));
    send(404, {});
  });
  await new Promise((r) => { server.listen(port, '127.0.0.1', r); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, pg, mails, expireLogins: () => access.clear(), stop: () => { server.close(); return pg.close(); } };
}
