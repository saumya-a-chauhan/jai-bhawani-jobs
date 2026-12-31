// The only file that reads or writes data. Pages call `store` and do not know
// whether they are talking to the live database or to demo data in the browser.
import { BACKEND } from './config.js';

const newestFirst = (a, b) => (a.created_at < b.created_at ? 1 : -1);

/* ---------- Demo: data in this browser ---------- */

function demoStore() {
  const KEY = 'jb-demo-v2';
  const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();

  const seed = () => {
    const job = (id, title, organisation, category, city, mode, openings, filled, pay, shift, needs, notes, days, urgent = false) =>
      ({ id, title, organisation, category, city, mode, openings, filled, pay, shift, needs, notes, urgent, hidden: false, sample: true, created_at: ago(days) });
    const ask = (id, kind, name, role, count, city, pay, notes, status, days) =>
      ({ id, kind, name, phone: '', email: '', role, count, city, pay, notes, status, sample: true, created_at: ago(days) });
    return {
      jobs: [
        job('s1', 'Security Guard', 'Sample Office Park', 'security', 'Dehradun', 'onsite', 3, 2, '₹14,000 a month', '12-hour shift, day or night', '10th pass, age 21 to 45', 'Gate duty at an office building.', 1, true),
        job('s2', 'Data Entry Operator', 'Sample Services', 'it', 'Dehradun', 'remote', 4, 1, '₹13,000 a month', '10 am to 6 pm', '12th pass, own laptop, Hindi and English typing', 'Work from home, with training in the first week.', 2),
        job('s3', 'Ward Boy', 'Sample Hospital', 'health', 'Jaspur', 'onsite', 5, 3, '₹12,500 a month', 'Rotating shifts', '10th pass', 'Patient support in a private hospital.', 3),
        job('s4', 'Electrician', 'Sample Industries', 'technical', 'Moradabad', 'onsite', 1, 0, '₹18,000 a month', '9 am to 6 pm', 'ITI, 2 years of experience', 'Building maintenance work.', 4),
        job('s5', 'Housekeeping Staff', 'Sample School', 'housekeeping', 'Dehradun', 'onsite', 8, 5, '₹11,500 a month', 'Morning or evening shift', 'No qualification needed', 'Cleaning team for a school campus.', 5),
        job('s6', 'Accountant', 'Sample Traders', 'accounts', 'Haridwar', 'hybrid', 2, 0, '₹20,000 a month', '10 am to 6 pm', 'B.Com, Tally and GST', 'Three days in the office, the rest from home.', 6),
        job('s7', 'Cook', 'Sample Hotel', 'housekeeping', 'Mussoorie', 'onsite', 2, 1, '₹17,000 a month', 'Food and stay included', '2 years of experience', 'North Indian kitchen.', 7),
        job('s8', 'Driver (LMV)', 'Sample Travels', 'driving', 'Dehradun', 'onsite', 2, 2, '₹16,000 a month', '8 am to 7 pm', 'Valid LMV licence, 3 years of experience', 'Staff car driver.', 9),
      ],
      enquiries: [
        ask('r1', 'staff', 'Sample Hotel', 'Cook', 2, 'Mussoorie Road, Dehradun', '₹18,000 a month', 'Need by the first week of next month.', 'new', 0.1),
        ask('r2', 'job', 'Sample Person', 'Security Guard', 1, 'Dehradun', '', '', 'new', 0.4),
        ask('r3', 'staff', 'Sample School', 'Lady Security Guard', 1, 'Raipur, Dehradun', '', 'Day shift only.', 'contacted', 3),
      ],
    };
  };

  let memory = null; // used when the browser blocks storage
  const persist = (data) => {
    memory = data;
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* keep the in-memory copy */ }
  };
  const load = () => {
    try {
      const data = JSON.parse(localStorage.getItem(KEY));
      if (Array.isArray(data?.jobs) && Array.isArray(data?.enquiries)) return data;
    } catch { /* blocked or damaged storage: use sample data */ }
    if (!memory) persist(seed());
    return memory;
  };
  const save = (list, item) => {
    const data = load();
    const row = item.id ? item : { ...item, id: crypto.randomUUID?.() ?? String(Date.now()), created_at: new Date().toISOString() };
    const i = data[list].findIndex((x) => x.id === row.id);
    if (i >= 0) data[list][i] = row; else data[list].push(row);
    persist(data);
    return row;
  };
  const remove = (list, id) => { const data = load(); data[list] = data[list].filter((x) => x.id !== id); persist(data); };

  return {
    demo: true,
    async jobs() { return [...load().jobs].sort(newestFirst); },
    async saveJob(j) { return save('jobs', j); },
    async deleteJob(id) { remove('jobs', id); },
    async restoreJob(j) { return save('jobs', j); },
    async enquiries() { return [...load().enquiries].sort(newestFirst); },
    async saveEnquiry(e) { return save('enquiries', e); },
    async deleteEnquiry(id) { remove('enquiries', id); },
    async restoreEnquiry(e) { return save('enquiries', e); },
    async sendEnquiry(e) { const { website, ...row } = e; if (!website) save('enquiries', { ...row, status: 'new' }); },
    async reset() { persist(seed()); },
    signedIn() { try { return sessionStorage.getItem('jb-in') === '1'; } catch { return false; } },
    async signIn() { try { sessionStorage.setItem('jb-in', '1'); } catch { /* storage blocked */ } },
    async signOut() { try { sessionStorage.removeItem('jb-in'); } catch { /* storage blocked */ } },
    onChange(fn) { addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) fn(); }); },
  };
}

/* ---------- Live: Supabase ---------- */

export function liveStore({ url, key }) {
  const SESSION = 'jb-session';
  let session = null;
  try { session = JSON.parse(localStorage.getItem(SESSION)); } catch { /* none saved */ }
  const keep = (s) => {
    session = s;
    try { if (s) localStorage.setItem(SESSION, JSON.stringify(s)); else localStorage.removeItem(SESSION); } catch { /* stays in memory */ }
  };
  const fail = (code) => Object.assign(new Error(code), { code });

  async function token(grant, body) {
    const res = await fetch(`${url}/auth/v1/token?grant_type=${grant}`, {
      method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!res.ok) throw fail(res.status < 500 ? 'login' : 'network');
    const s = await res.json();
    keep({ access: s.access_token, refresh: s.refresh_token });
  }

  let refreshing = null;
  async function call(path, init = {}, retried = false) {
    const res = await fetch(`${url}/${path}`, {
      ...init,
      headers: { apikey: key, 'content-type': 'application/json', prefer: 'return=representation', ...(session && { authorization: `Bearer ${session.access}` }) },
    });
    if (res.status === 401 && session && !retried) {
      // One refresh at a time: a refresh token works only once.
      refreshing ??= token('refresh_token', { refresh_token: session.refresh })
        .catch((e) => { if (e.code === 'login') keep(null); throw e; }).finally(() => { refreshing = null; });
      await refreshing;
      return call(path, init, true);
    }
    if (!res.ok) {
      const { error_code } = await res.json().catch(() => ({}));
      throw fail({ weak_password: 'weak', same_password: 'same' }[error_code] ?? 'save');
    }
    return res.json();
  }
  const rest = (path, init) => call(`rest/v1/${path}`, init);
  const logout = (scope) => fetch(`${url}/auth/v1/logout?scope=${scope}`, { method: 'POST', headers: { apikey: key, authorization: `Bearer ${session.access}` } }).catch(() => {});
  // Saves the new password, then signs out every other phone and computer.
  async function setPassword(password) {
    await call('auth/v1/user', { method: 'PUT', body: JSON.stringify({ password }) });
    keep(session);
    await logout('others');
  }
  // The database only returns rows it let us change, so an empty answer means "not allowed".
  const write = async (path, method, row) => {
    const rows = await rest(path, { method, ...(row && { body: JSON.stringify(row) }) });
    if (!rows.length) throw fail('save');
    return rows[0];
  };
  const one = (table, id) => `${table}?id=eq.${encodeURIComponent(id)}`;
  const save = (table, { id, created_at, ...row }) => (id ? write(one(table, id), 'PATCH', row) : write(table, 'POST', row));

  return {
    demo: false,
    jobs: () => rest('jobs?select=*&order=created_at.desc'),
    saveJob: (j) => save('jobs', j),
    deleteJob: (id) => write(one('jobs', id), 'DELETE'),
    restoreJob: (j) => write('jobs', 'POST', j),
    enquiries: () => rest('enquiries?select=*&order=created_at.desc&limit=500'),
    saveEnquiry: (e) => save('enquiries', e),
    deleteEnquiry: (id) => write(one('enquiries', id), 'DELETE'),
    restoreEnquiry: (e) => write('enquiries', 'POST', e),
    async sendEnquiry(e) {
      const res = await fetch(`${url}/functions/v1/enquiry`, {
        method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify(e),
      });
      if (!res.ok) throw fail(res.status === 429 ? 'too-many' : 'save');
    },
    signedIn: () => Boolean(session),
    signIn: (email, password) => token('password', { email, password }),
    async signOut() {
      const done = session && logout('global');
      keep(null);
      await done;
    },
    async changePassword(current, next) {
      const { email } = await call('auth/v1/user');
      await token('password', { email, password: current }); // proves the person knows the current one
      await setPassword(next);
    },
    setPassword,
    async sendReset(email) {
      const res = await fetch(`${url}/auth/v1/recover`, {
        method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify({ email }),
      });
      if (!res.ok) throw fail(res.status === 429 ? 'too-many' : 'save');
    },
    // Opened from the link in a reset email? Returns 'ready', 'expired' or ''.
    // The sign-in from the link is not stored until the new password is saved.
    fromResetLink(hash) {
      const p = new URLSearchParams(hash.slice(1));
      if (p.get('type') === 'recovery' && p.get('access_token')) {
        session = { access: p.get('access_token'), refresh: p.get('refresh_token') };
        return 'ready';
      }
      return p.has('error') ? 'expired' : '';
    },
    // Runs when the person returns to the page. With `poll`, also every minute (admin panel).
    onChange(fn, { poll = false } = {}) {
      if (poll) setInterval(() => { if (!document.hidden) fn(); }, 60000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) fn(); });
    },
  };
}

export const store = BACKEND ? liveStore(BACKEND) : demoStore();
