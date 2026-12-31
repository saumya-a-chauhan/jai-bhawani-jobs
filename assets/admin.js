import { BIZ } from './config.js';
import { ROLE_NAMES, categoryOf } from './roles.js';
import { CATEGORIES } from './text.js';
import { store } from './store.js';
import { $, esc, left, isFilled, waLink, timeAgo, jobUrl, icon, toast } from './common.js';

const MODES = { onsite: 'On site', remote: 'Remote', hybrid: 'Part remote' };
let view = 'jobs';
let jobs = [];
let enquiries = [];
let editing = null; // the job being edited, or null for a new one
let fromEnquiry = null; // the enquiry a new job is made from

const shareLink = (j) => `https://wa.me/?text=${encodeURIComponent([
  `*${j.title}*${j.urgent ? ' (urgent)' : ''}`, j.organisation, `Place: ${j.city} (${MODES[j.mode]})`, `Places left: ${left(j)}`,
  j.pay && `Pay: ${j.pay}`, j.shift && `Timing: ${j.shift}`, j.needs && `Needed: ${j.needs}`, `Details and contact: ${jobUrl(j)}`].filter(Boolean).join('\n'))}`;

// Runs an action. If it fails, says so and shows the true saved state again.
async function attempt(fn) {
  try { return await fn(); } catch (e) {
    if (!store.signedIn()) { showGate('Please sign in again.'); return undefined; }
    toast(e.code === 'save' ? 'That was not saved. Please try again.' : 'No connection. Check the internet and try again.');
    return undefined;
  }
}

/* ---------- Lists ---------- */

const btn = (act, label, cls = 'line') => `<button class="btn ${cls}" type="button" data-do="${act}">${label}</button>`;

function jobRow(j) {
  const st = j.hidden ? 'hidden' : isFilled(j) ? 'filled' : 'open';
  const label = { hidden: 'Hidden from website', filled: 'Filled', open: `Open, ${left(j)} left` }[st];
  return `<article class="row${st === 'open' ? '' : ' off'}" data-id="${esc(j.id)}">
    <div><p class="state st-${st}">${label}${j.urgent && st === 'open' ? ', urgent' : ''}</p><h3>${esc(j.title)}</h3>
      <p>${esc([j.organisation, j.city, MODES[j.mode], j.pay].filter(Boolean).join(', '))}</p><p class="small">Posted ${timeAgo(j.created_at)}${j.sample ? '. Sample' : ''}</p></div>
    <div class="step"><button type="button" data-do="minus" aria-label="One less filled for ${esc(j.title)}"${j.filled <= 0 ? ' disabled' : ''}>−</button>
      <div><b>${j.filled} of ${j.openings}</b><span>filled</span></div>
      <button type="button" data-do="plus" aria-label="One more filled for ${esc(j.title)}"${isFilled(j) ? ' disabled' : ''}>+</button></div>
    <div class="tools">${st === 'open' ? `<a class="btn wa" href="${esc(shareLink(j))}" target="_blank" rel="noopener">${icon('wa')}Share</a>${btn('fill', 'Mark all filled')}` : ''}
      ${btn('edit', 'Edit')}${btn('hide', j.hidden ? 'Show on website' : 'Hide')}${btn('delete', 'Delete', 'line del')}</div></article>`;
}

function enquiryRow(e) {
  const staff = e.kind === 'staff';
  const label = { new: 'New', contacted: 'Contacted', closed: 'Closed' }[e.status];
  const hello = staff ? `Hello ${e.name}, this is Jai Bhawani Enterprises about your request for ${e.role} × ${e.count}${e.city ? ` in ${e.city}` : ''}.`
    : `Hello ${e.name}, this is Jai Bhawani Enterprises. You asked us to call about ${e.role} work.`;
  const mail = `mailto:${encodeURIComponent(e.email)}?subject=${encodeURIComponent(`Quotation: ${e.role} × ${e.count}`)}&body=${encodeURIComponent(`${hello}\n\n\n${BIZ.name}\n${BIZ.phone}`)}`;
  return `<article class="row${e.status === 'closed' ? ' off' : ''}" data-id="${esc(e.id)}">
    <div><p class="state st-${esc(e.status)}">${label}, ${staff ? 'needs staff' : 'wants work'}</p><h3>${esc(e.role)}${staff ? ` × ${esc(e.count)}` : ''}</h3>
      <p>${esc([e.name, e.phone, e.email].filter(Boolean).join(', '))}</p>
      ${e.city || e.pay ? `<p>${esc([e.city, e.pay].filter(Boolean).join(', '))}</p>` : ''}${e.notes ? `<p>${esc(e.notes)}</p>` : ''}
      <p class="small">${timeAgo(e.created_at)}${e.sample ? '. Sample, so no phone number' : ''}</p></div>
    <div class="tools">${e.phone ? `<a class="btn wa" data-do="contact" href="${esc(waLink(hello, `91${e.phone}`))}" target="_blank" rel="noopener">${icon('wa')}WhatsApp</a>
      <a class="btn line" data-do="contact" href="tel:+91${esc(e.phone)}">${icon('call')}Call</a>` : ''}
      ${e.email ? `<a class="btn line" data-do="contact" href="${esc(mail)}">${icon('mail')}Email</a>` : ''}
      ${staff && e.status !== 'closed' ? btn('convert', 'Post as a job', 'neel') : ''}${e.status === 'new' ? btn('contacted', 'Mark contacted') : ''}
      ${e.status === 'closed' ? btn('reopen', 'Reopen') : btn('close', 'Close')}${btn('delete', 'Delete', 'line del')}</div></article>`;
}

function draw() {
  const fresh = enquiries.filter((e) => e.status === 'new').length;
  $('#newCount').hidden = !fresh;
  $('#newCount').textContent = fresh;
  $('#newCount').setAttribute('aria-label', `${fresh} new`);
  document.title = `${fresh ? `(${fresh}) ` : ''}Admin: Jai Bhawani jobs`;
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === view);
  const q = $('#find').value.trim().toLowerCase();
  const isJobs = view === 'jobs';
  const list = (isJobs ? jobs : enquiries).filter((x) => !q || [x.title, x.organisation, x.role, x.name, x.phone, x.city].join(' ').toLowerCase().includes(q));
  const open = jobs.filter((j) => !j.hidden && !isFilled(j));
  $('#sum').textContent = isJobs ? `Open jobs: ${open.length}. Places left to fill: ${open.reduce((n, j) => n + left(j), 0)}.`
    : fresh ? `Waiting for your reply: ${fresh}.` : 'Nobody is waiting for a reply.';
  $('#rows').innerHTML = list.map(isJobs ? jobRow : enquiryRow).join('') || `<p class="empty">${q ? 'Nothing matches. Clear the search to see everything.'
    : isJobs ? 'No jobs yet. Choose "Post a new job" to add the first one.' : 'No enquiries yet. When someone fills in a form on the website, it appears here.'}</p>`;
}

async function refresh() {
  await attempt(async () => { [jobs, enquiries] = await Promise.all([store.jobs(), store.enquiries()]); draw(); });
}

/* ---------- Actions ---------- */

let busy = false;
$('#rows').addEventListener('click', async (event) => {
  const el = event.target.closest('[data-do]');
  if (!el || busy) return;
  const id = el.closest('[data-id]').dataset.id;
  const act = el.dataset.do;
  const isJob = view === 'jobs';
  const item = (isJob ? jobs : enquiries).find((x) => x.id === id);
  if (!item) return;
  const save = isJob ? store.saveJob : store.saveEnquiry;

  const run = async (fn) => { busy = true; try { return await attempt(async () => { await fn(); return true; }); } finally { busy = false; await refresh(); } };
  const change = async (patch, message) => {
    const ok = await run(() => save({ ...item, ...patch }));
    // Redrawing drops keyboard focus, so put it back on the same button.
    const row = [...document.querySelectorAll('[data-id]')].find((x) => x.dataset.id === id);
    const same = row?.querySelector(`[data-do="${act}"]`);
    (same && !same.disabled ? same : row?.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
    if (ok && message) toast(message, 'Undo', () => run(() => save(item)));
  };

  if (act === 'plus') {
    const filled = Math.min(item.openings, item.filled + 1);
    await change({ filled }, filled === item.openings ? `${item.title} is now fully filled` : '');
  } else if (act === 'minus') await change({ filled: Math.max(0, item.filled - 1) });
  else if (act === 'fill') await change({ filled: item.openings }, `${item.title} marked as filled`);
  else if (act === 'hide') await change({ hidden: !item.hidden }, item.hidden ? 'Shown on the website' : 'Hidden from the website');
  else if (act === 'edit') openEditor(item);
  else if (act === 'convert') openEditor(null, item);
  else if (act === 'contact') { if (item.status === 'new') await change({ status: 'contacted' }); }
  else if (act === 'contacted') await change({ status: 'contacted' }, 'Marked as contacted');
  else if (act === 'close') await change({ status: 'closed' }, 'Enquiry closed');
  else if (act === 'reopen') await change({ status: 'contacted' }, 'Enquiry reopened');
  else if (act === 'delete') {
    const ok = await run(() => (isJob ? store.deleteJob(id) : store.deleteEnquiry(id)));
    if (ok) toast(isJob ? 'Job deleted' : 'Enquiry deleted', 'Undo', () => run(() => (isJob ? store.restoreJob(item) : store.restoreEnquiry(item))));
  }
});

/* ---------- Add and edit ---------- */

const dlg = $('#editor');
const form = $('#jobForm');
const FIELDS = ['title', 'openings', 'filled', 'organisation', 'city', 'mode', 'pay', 'category', 'shift', 'needs', 'notes'];

function openEditor(job, enquiry = null) {
  editing = job;
  fromEnquiry = enquiry;
  const v = job || { openings: 1, filled: 0, mode: 'onsite', category: 'security',
    ...(enquiry && { title: enquiry.role, openings: enquiry.count, organisation: enquiry.name, city: enquiry.city, pay: enquiry.pay, notes: enquiry.notes, category: categoryOf(enquiry.role) || 'other' }) };
  for (const n of FIELDS) form.elements[n].value = v[n] ?? '';
  form.elements.urgent.checked = Boolean(v.urgent);
  $('#edTitle').textContent = job ? 'Edit job' : 'Post a new job';
  $('#save').textContent = job ? 'Save changes' : 'Post job';
  $('#jobMsg').textContent = '';
  for (const f of form.querySelectorAll('[aria-invalid]')) f.removeAttribute('aria-invalid');
  $('#cityList').innerHTML = [...new Set(jobs.map((j) => j.city))].map((c) => `<option value="${esc(c)}">`).join('');
  dlg.showModal();
  dlg.scrollTop = 0;
  form.elements.title.focus();
}

form.elements.title.addEventListener('change', (e) => { const c = categoryOf(e.target.value); if (c) form.elements.category.value = c; });

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if ($('#save').disabled) return;
  const v = Object.fromEntries(FIELDS.map((n) => [n, form.elements[n].value.trim()]));
  const whole = (s) => (/^\d+$/.test(s) ? Number(s) : NaN);
  v.openings = whole(v.openings); v.filled = whole(v.filled); v.urgent = form.elements.urgent.checked;
  const bad = !v.title ? ['title', 'Write the job title.']
    : !(v.openings >= 1 && v.openings <= 999) ? ['openings', 'People needed must be from 1 to 999.']
      : !(v.filled >= 0 && v.filled <= v.openings) ? ['filled', `Already filled must be from 0 to ${v.openings}.`]
        : !v.city ? ['city', 'Write the place. For remote work, write the city of the organisation.'] : null;
  for (const f of form.querySelectorAll('[aria-invalid]')) f.removeAttribute('aria-invalid');
  $('#jobMsg').textContent = bad ? bad[1] : '';
  if (bad) { form.elements[bad[0]].setAttribute('aria-invalid', 'true'); form.elements[bad[0]].focus(); return; }

  const isNew = !editing;
  $('#save').disabled = true;
  let saved;
  try {
    saved = await store.saveJob({ ...(editing || { hidden: false }), ...v });
  } catch {
    // Keep the form open so nothing typed is lost.
    $('#jobMsg').textContent = store.signedIn() ? 'Not saved. Check the internet and try again.' : 'Your sign-in has ended. Copy what you need, then reload and sign in.';
    return;
  } finally { $('#save').disabled = false; }
  if (fromEnquiry?.status === 'new') await attempt(() => store.saveEnquiry({ ...fromEnquiry, status: 'contacted' }));
  dlg.close();
  view = 'jobs';
  $('#find').value = '';
  await refresh();
  if (isNew) scrollTo({ top: 0 });
  toast(isNew ? 'Job posted' : 'Changes saved', 'Share on WhatsApp', () => window.open(shareLink(saved), '_blank', 'noopener'));
});
dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) dlg.close(); });

/* ---------- Sign in and start-up ---------- */

const pwDlg = $('#pwDialog');
const GATES = { loginForm: 'Manage your jobs', forgotForm: 'Forgot password', resetForm: 'Set a new password' };
function gateForm(id, message = '', good = false) {
  for (const f of Object.keys(GATES)) $(`#${f}`).hidden = f !== id;
  $('#gateTitle').textContent = GATES[id];
  $(`#${id} .msg`).textContent = message;
  $(`#${id} .msg`).classList.toggle('good', good);
}
function showGate(message = '', id = 'loginForm') {
  for (const d of [dlg, pwDlg]) if (d.open) d.close();
  $('#panel').hidden = $('#signOut').hidden = true;
  $('#gate').hidden = false;
  $('#demoGate').hidden = !store.demo;
  if (!store.demo) gateForm(id, message);
}
function showPanel() { $('#gate').hidden = true; $('#panel').hidden = $('#signOut').hidden = false; return refresh(); }

$('#demoGate').onsubmit = async (e) => { e.preventDefault(); await store.signIn(); showPanel(); };
// Runs a sign-in or password form: one send at a time, and a clear message if it fails.
const PROBLEMS = {
  login: 'Wrong email or password.', weak: 'That password is too easy to guess. Try a longer one.', same: 'That is already your password. Choose a different one.',
  'too-many': 'Too many tries. Wait an hour, then try again.', save: 'That did not work. Please try again.',
};
function onForm(id, send, problems = {}) {
  const el = $(`#${id}`);
  const msg = el.querySelector('.msg');
  const b = el.querySelector('[type=submit]');
  el.onsubmit = async (e) => {
    e.preventDefault();
    const f = el.elements;
    msg.textContent = '';
    msg.classList.remove('good');
    if (f.again && f.again.value !== f.next.value) { msg.textContent = 'The two new passwords are not the same.'; f.again.focus(); return; }
    b.disabled = true;
    try { await send(f); el.reset(); } catch (err) {
      msg.textContent = { ...PROBLEMS, ...problems }[err.code] ?? 'No connection. Check the internet and try again.';
    } finally { b.disabled = false; }
  };
}
onForm('loginForm', async (f) => { await store.signIn(f.email.value.trim(), f.password.value); await showPanel(); });
onForm('forgotForm', async (f) => {
  await store.sendReset(f.email.value.trim());
  gateForm('loginForm', 'If that is the admin email, a link is on its way. Check the inbox and Spam.', true);
});
onForm('resetForm', async (f) => { await store.setPassword(f.next.value); await showPanel(); toast('New password saved'); },
  { login: 'This link has expired. Reload the page and ask for a new one.' });
onForm('pwForm', async (f) => { await store.changePassword(f.current.value, f.next.value); pwDlg.close(); toast('Password changed. Other devices are signed out.'); },
  { login: 'The current password is wrong.' });
$('#forgot').onclick = () => { $('#forgotForm').elements.email.value = $('#loginForm').elements.email.value; gateForm('forgotForm'); };
$('[data-login]').onclick = () => gateForm('loginForm');
$('#changePw').hidden = store.demo;
$('#changePw').onclick = () => { $('#pwForm').reset(); $('#pwForm .msg').textContent = ''; pwDlg.showModal(); };
pwDlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) pwDlg.close(); });
$('#signOut').onclick = async () => { await store.signOut(); jobs = []; enquiries = []; $('#rows').replaceChildren(); showGate(); };
$('#add').onclick = () => openEditor(null);
$('#find').oninput = draw;
// Saves both lists as spreadsheet files, for a backup.
$('#download').onclick = () => {
  // A cell starting with = + - @ could run as a formula in Excel, so it is marked as text.
  const cell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
  const day = new Date().toISOString().slice(0, 10);
  const files = {
    jobs: [jobs, ['title', 'organisation', 'category', 'city', 'mode', 'openings', 'filled', 'pay', 'shift', 'needs', 'notes', 'urgent', 'hidden', 'created_at']],
    enquiries: [enquiries, ['kind', 'name', 'phone', 'email', 'role', 'count', 'city', 'pay', 'notes', 'status', 'created_at']],
  };
  for (const [name, [rows, cols]] of Object.entries(files)) {
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n');
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv' })), download: `jai-bhawani-${name}-${day}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  toast('Two files saved: jobs and enquiries');
};
$('#reset').onclick = async () => {
  if (!confirm('Bring back the sample data? Jobs and enquiries you added on this device will be removed.')) return;
  await store.reset();
  refresh();
};
for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => { view = b.dataset.view; $('#find').value = ''; draw(); };
form.elements.category.innerHTML = Object.entries(CATEGORIES).map(([id, names]) => `<option value="${id}">${esc(names[0])}</option>`).join('');
$('#roleList').innerHTML = ROLE_NAMES.map((r) => `<option value="${esc(r)}">`).join('');
$('#demoFoot').hidden = !store.demo;
store.onChange(() => { if (!$('#panel').hidden && !busy) refresh(); }, { poll: true });
const link = store.demo ? '' : store.fromResetLink(location.hash);
if (link) history.replaceState(null, '', location.pathname); // the link holds a sign-in, so take it out of the address bar
if (link === 'ready') showGate('', 'resetForm');
else if (link === 'expired') showGate('That link has expired or was already used. Ask for a new one.', 'forgotForm');
else if (store.signedIn()) showPanel(); else showGate();
