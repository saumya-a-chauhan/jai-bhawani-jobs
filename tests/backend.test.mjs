import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './fake-supabase.mjs';
import { liveStore } from '../assets/store.js';

let s; const open = () => liveStore({ url: s.base, key: 'pub' });
const job = { title: 'Cook', organisation: 'Hotel', category: 'housekeeping', city: 'Dehradun', mode: 'onsite', openings: 3, filled: 1, pay: '', shift: '', needs: '', notes: '', urgent: false, hidden: false };
const ask = { kind: 'staff', name: 'Asha', phone: '9876543210', email: 'asha@example.com', role: 'Cook', count: 2, city: 'Dehradun', pay: '', notes: 'Soon' };
const post = (body, origin = 'http://site.test') => fetch(`${s.base}/functions/v1/enquiry`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const count = async () => (await s.pg.query('select count(*)::int n from public.enquiries')).rows[0].n;

before(async () => { s = await start(); });
after(() => s.stop());

test('admin adds, edits, hides, deletes and restores a job; visitors see only visible ones', async () => {
  const admin = open(); const visitor = open();
  await assert.rejects(admin.signIn('admin@test', 'wrong'), { code: 'login' });
  await admin.signIn('admin@test', 'pw');
  const j = await admin.saveJob(job);
  assert.equal((await visitor.jobs()).length, 1);
  assert.equal((await admin.saveJob({ ...j, filled: 3 })).filled, 3);
  await assert.rejects(admin.saveJob({ ...j, filled: 4 }));
  await admin.saveJob({ ...j, hidden: true });
  assert.equal((await visitor.jobs()).length, 0);
  assert.equal((await admin.jobs()).length, 1);
  await admin.deleteJob(j.id);
  assert.equal((await admin.jobs()).length, 0);
  await admin.restoreJob(j);
  assert.equal((await admin.jobs())[0].id, j.id);
});

test('visitors and signed-in people who are not admins cannot change or read private data', async () => {
  const admin = open(); await admin.signIn('admin@test', 'pw');
  const j = await admin.saveJob(job);
  const hidden = await admin.saveJob({ ...job, title: 'Secret', hidden: true });
  const outsider = open(); await outsider.signIn('outsider@test', 'pw');
  for (const who of [open(), outsider]) {
    await assert.rejects(who.saveJob(job));
    await assert.rejects(who.saveJob({ ...j, title: 'Hacked' }));
    await assert.rejects(who.deleteJob(j.id));
    assert.ok(!(await who.jobs()).some((x) => x.id === hidden.id));
    const seen = await who.enquiries().catch(() => []);
    assert.equal(seen.length, 0);
    const res = await fetch(`${s.base}/rest/v1/admins`); assert.equal(res.status, 404);
  }
  for (const role of ['anon', 'authenticated']) {
    await assert.rejects(s.pg.transaction(async (t) => { await t.exec(`set local role ${role}`); await t.query('select * from public.admins'); }));
    await assert.rejects(s.pg.transaction(async (t) => { await t.exec(`set local role ${role}`); await t.query(`insert into public.enquiries (kind,name,phone,role) values ('job','x','9876543210','x')`); }));
  }
});

test('an enquiry is saved, emailed, and visible to the admin only', async () => {
  const before = await count();
  assert.equal((await post(ask)).status, 200);
  assert.equal(await count(), before + 1);
  const m = s.mails.at(-1);
  assert.match(m.subject, /Cook x 2, Dehradun/); assert.match(m.text, /9876543210/); assert.equal(m.reply_to, 'asha@example.com');
  const admin = open(); await admin.signIn('admin@test', 'pw');
  const [e] = await admin.enquiries();
  assert.equal(e.status, 'new');
  assert.equal((await admin.saveEnquiry({ ...e, status: 'contacted' })).status, 'contacted');
  // A signed-in person who is not an admin still sees nothing, now that a row exists.
  const outsider = open(); await outsider.signIn('outsider@test', 'pw');
  assert.equal((await outsider.enquiries()).length, 0);
});

test('bad, bot, oversized and foreign-site enquiries are not saved', async () => {
  const before = await count();
  for (const patch of [{ phone: '12345' }, { name: ' ' }, { count: 0 }, { count: 1.5 }, { kind: 'x' }, { email: 'nope' }]) assert.equal((await post({ ...ask, ...patch })).status, 400);
  assert.equal((await post({ ...ask, website: 'http://spam' })).status, 200);
  assert.equal((await post({ ...ask, notes: 'x'.repeat(6000) })).status, 413);
  assert.equal((await post(ask, 'http://evil.test')).status, 403);
  assert.equal((await post(null)).status, 400);
  assert.equal(await count(), before);
});

test('the same number is stopped after 5 enquiries in a day', async () => {
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await post({ ...ask, phone: '9000000001' })).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
});

test('an expired login renews itself, even with two calls at once', async () => {
  const admin = open(); await admin.signIn('admin@test', 'pw');
  s.expireLogins();
  await Promise.all([admin.jobs(), admin.enquiries()]);
  assert.ok(admin.signedIn());
});

test('a failed email does not lose the enquiry', async () => {
  const t = await start({ mailOk: false });
  const res = await fetch(`${t.base}/functions/v1/enquiry`, { method: 'POST', headers: { origin: 'http://site.test' }, body: JSON.stringify(ask) });
  assert.equal(res.status, 200);
  assert.equal((await t.pg.query('select count(*)::int n from public.enquiries')).rows[0].n, 1);
  await t.stop();
});

test('the form handler uses new secret keys, and falls back to the old key', async () => {
  const { dbKeys } = await import('../supabase/functions/enquiry/handler.js');
  assert.deepEqual(dbKeys({ SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}', SUPABASE_SERVICE_ROLE_KEY: 'old' }), { apikey: 'sb_secret_x' });
  for (const bad of [undefined, '', '{}', 'oops']) assert.deepEqual(dbKeys({ SUPABASE_SECRET_KEYS: bad, SUPABASE_SERVICE_ROLE_KEY: 'old' }), { apikey: 'old', authorization: 'Bearer old' });
});

test('changing the password needs the current one and signs out other devices', async () => {
  const phone = open(); await phone.signIn('admin@test', 'pw');
  const laptop = open(); await laptop.signIn('admin@test', 'pw');
  await assert.rejects(phone.changePassword('wrong', 'new-password'), { code: 'login' });
  await assert.rejects(phone.changePassword('pw', 'abc'), { code: 'weak' });
  await assert.rejects(phone.changePassword('pw', 'pw'));
  s.expireLogins(); // also works when the sign-in has to renew itself first
  await phone.changePassword('pw', 'new-password');
  await phone.saveJob(job);
  await assert.rejects(laptop.saveJob(job), { code: 'login' });
  assert.equal(laptop.signedIn(), false);
  await assert.rejects(open().signIn('admin@test', 'pw'), { code: 'login' });
  await phone.changePassword('new-password', 'pw-again');
  await assert.rejects(phone.changePassword('pw-again', 'pw-again'), { code: 'same' });
});

test('a reset link lets the admin set a new password without the old one', async () => {
  const p = open();
  await p.sendReset('admin@test');
  assert.deepEqual(s.recovers, ['admin@test']);
  assert.equal(p.fromResetLink(''), '');
  assert.equal(p.fromResetLink('#error=access_denied&error_code=otp_expired'), 'expired');
  assert.equal(p.signedIn(), false);
  assert.equal(p.fromResetLink(s.resetLink('admin@test')), 'ready');
  await p.setPassword('from-the-link');
  await p.saveJob(job);
  const next = open(); await next.signIn('admin@test', 'from-the-link');
  await next.changePassword('from-the-link', 'pw-final');
});
