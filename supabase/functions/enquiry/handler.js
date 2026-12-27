// Receives the website forms: check, save to the database, then email the office.
// Settings (Supabase > Edge Functions > Secrets):
//   SITE_ORIGIN    the website address, e.g. https://jaibhawanijobs.in (comma-separate several)
//   RESEND_API_KEY key from resend.com, used to send the email alert
//   ALERT_TO       office email address
//   ALERT_FROM     sender, e.g. "Website <onboarding@resend.dev>"
// SUPABASE_URL and the database keys are filled in by Supabase.

const MAX_PER_PHONE_PER_DAY = 5;
const MAX_PER_HOUR = 40; // protects the daily email limit from a flood of fake forms

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const oneLine = (v) => v.replace(/[\r\n]+/g, ' ');

export function check(body) {
  const e = {
    kind: body.kind, name: text(body.name, 80), phone: text(body.phone, 16), email: text(body.email, 120),
    role: text(body.role, 80), count: Number(body.count ?? 1), city: text(body.city, 80),
    pay: text(body.pay, 60), notes: text(body.notes, 500),
  };
  const ok = ['staff', 'job'].includes(e.kind) && e.name && e.role && /^[6-9]\d{9}$/.test(e.phone)
    && Number.isInteger(e.count) && e.count >= 1 && e.count <= 999
    && (!e.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email));
  return ok ? e : null;
}

export function alertEmail(e) {
  const staff = e.kind === 'staff';
  return {
    subject: oneLine(staff ? `Staff needed: ${e.role} x ${e.count}, ${e.city}` : `Wants work: ${e.role}, ${e.name}`),
    text: [
      staff ? 'Someone asked for staff on the website.' : 'Someone asked for a call back about work.', '',
      `Name: ${e.name}`, `Mobile: ${e.phone}`, e.email && `Email: ${e.email}`, `Role: ${e.role}`,
      staff && `How many: ${e.count}`, e.city && `Place: ${e.city}`, e.pay && `Pay: ${e.pay}`, e.notes && `Notes: ${e.notes}`, '',
      `WhatsApp: https://wa.me/91${e.phone}`,
    ].filter((l, i, all) => l || (l === '' && all[i - 1])).join('\n'),
  };
}

// New projects list their secret keys as JSON. Older ones have a single service_role key, sent twice.
export function dbKeys(env) {
  try {
    const keys = JSON.parse(env.SUPABASE_SECRET_KEYS);
    const key = keys.default ?? Object.values(keys)[0];
    if (typeof key === 'string' && key) return { apikey: key };
  } catch { /* not a new project */ }
  return { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
}

export async function handle(req, env, fetcher = fetch) {
  const allowed = (env.SITE_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
  const origin = req.headers.get('origin') || '';
  const headers = {
    'content-type': 'application/json', vary: 'Origin',
    'access-control-allow-origin': allowed.includes(origin) ? origin : allowed[0] || '',
    'access-control-allow-headers': 'content-type, apikey, authorization',
    'access-control-allow-methods': 'POST',
  };
  const reply = (status, data) => new Response(JSON.stringify(data), { status, headers });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  if (!allowed.includes(origin)) return reply(403, { error: 'origin' });

  let body;
  try {
    const raw = await req.text();
    if (raw.length > 5000) return reply(413, { error: 'size' });
    body = JSON.parse(raw);
  } catch { return reply(400, { error: 'invalid' }); }
  if (!body || typeof body !== 'object') return reply(400, { error: 'invalid' });
  // "website" is a field people cannot see. Only bots fill it in.
  if (body.website) return reply(200, { ok: true });

  const e = check(body);
  if (!e) return reply(400, { error: 'invalid' });

  const db = (path, init = {}) => fetcher(`${env.SUPABASE_URL}/rest/v1/enquiries${path}`, {
    ...init,
    headers: { ...dbKeys(env), 'content-type': 'application/json', prefer: 'return=minimal' },
  });
  const recent = async (ms, extra, limit) => {
    const since = encodeURIComponent(new Date(Date.now() - ms).toISOString());
    const res = await db(`?select=id&created_at=gte.${since}${extra}&limit=${limit}`);
    if (!res.ok) throw new Error(`count ${res.status}`);
    return (await res.json()).length;
  };

  try {
    const [byPhone, all] = await Promise.all([
      recent(864e5, `&phone=eq.${e.phone}`, MAX_PER_PHONE_PER_DAY), recent(36e5, '', MAX_PER_HOUR),
    ]);
    if (byPhone >= MAX_PER_PHONE_PER_DAY || all >= MAX_PER_HOUR) return reply(429, { error: 'too-many' });
    const saved = await db('', { method: 'POST', body: JSON.stringify(e) });
    if (!saved.ok) throw new Error(`save ${saved.status}`);
  } catch (err) {
    console.error('enquiry not saved:', err.message);
    return reply(500, { error: 'save' });
  }

  // The enquiry is safe now. A failed email must not make the visitor think it was lost.
  if (env.RESEND_API_KEY && env.ALERT_TO) {
    try {
      const sent = await fetcher('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${env.RESEND_API_KEY.trim()}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: env.ALERT_FROM || 'Website <onboarding@resend.dev>', to: [env.ALERT_TO], ...(e.email && { reply_to: e.email }), ...alertEmail(e) }),
      });
      if (!sent.ok) {
        const why = await sent.json().catch(() => ({}));
        console.error('email alert failed:', sent.status, why.name ?? '', why.message ?? '');
      }
    } catch (err) { console.error('email alert failed:', err.message); }
  }
  return reply(200, { ok: true });
}
