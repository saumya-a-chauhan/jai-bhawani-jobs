import { BIZ } from './config.js';
import { SERVICES, ALL_ROLES, ROLE_NAMES } from './roles.js';
import { T, CATEGORIES, SERVICE_TEXT, LANGS } from './text.js';
import { store } from './store.js';
import { search, similarTo } from './match.js';
import { $, esc, left, isFilled, waLink, mailLink, cleanPhone, timeAgo, jobUrl, icon, toast } from './common.js';

let jobs = [];
let loadFailed = false;
let tile = 'security';
let lang = 0; // position in LANGS
{
  let want;
  try { want = localStorage.getItem('jb-lang'); } catch { /* storage blocked */ }
  want ??= (navigator.language || 'en').slice(0, 2);
  lang = Math.max(0, LANGS.findIndex((l) => l.id === want));
}

const t = (key, vars = {}) => T[key][lang].replace(/\{(\w+)\}/g, (_, k) => vars[k]);
const cat = (id) => (CATEGORIES[id] || CATEGORIES.other)[lang];
const mode = (m) => t(['remote', 'hybrid'].includes(m) ? m : 'onsite');

/* ---------- Job cards ---------- */

const applyText = (j) => t('applyMsg', { title: j.title, city: j.city, url: jobUrl(j) });
const applyMail = (j) => mailLink(t('applySubject', { title: j.title, city: j.city }), applyText(j));

// One marigold per place. Above 10 places, 10 flowers show the proportion.
function garland(j) {
  const n = Math.min(j.openings, 10);
  let full = Math.round((j.filled / j.openings) * n);
  if (!isFilled(j)) full = Math.min(full, n - 1);
  if (j.filled > 0) full = Math.max(full, 1);
  return `<div class="mala" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<svg><use href="#${i < full ? 'genda' : 'kali'}"/></svg>`).join('')}</div>`;
}

const places = (j) => isFilled(j) ? t('allFilled', { n: j.openings })
  : j.filled ? t('someFilled', { f: j.filled, n: j.openings, l: left(j) }) : t('noneFilled', { n: j.openings });

const contactButtons = (j, wa) => `<a class="btn wa" href="${esc(waLink(applyText(j)))}" target="_blank" rel="noopener">${icon('wa')}${wa}</a>
  <a class="btn line" href="tel:+91${BIZ.phone}">${icon('call')}${t('call')}</a>
  <a class="btn line" href="${esc(applyMail(j))}">${icon('mail')}${t('email')}</a>`;

const card = (j) => `<article class="card c-${esc(j.category)}${isFilled(j) ? ' is-filled' : ''}">${garland(j)}
  <p class="tags"><span>${esc(cat(j.category))}</span>${j.urgent && !isFilled(j) ? `<span class="urgent">${t('urgent')}</span>` : ''}${j.sample ? `<span class="sample">${t('sample')}</span>` : ''}</p>
  <h3><button type="button" data-open="${esc(j.id)}">${esc(j.title)}</button></h3>
  ${j.organisation ? `<p class="org">${esc(j.organisation)}</p>` : ''}
  <p class="where"><span>${esc(j.city)}</span><span class="mode">${mode(j.mode)}</span></p>
  ${j.pay ? `<p class="pay">${esc(j.pay)}</p>` : ''}
  <p class="places">${places(j)}</p>
  ${isFilled(j) ? '' : `<div class="acts">${contactButtons(j, 'WhatsApp')}</div>`}
</article>`;

function drawBoard() {
  if (loadFailed) { $('#count').textContent = t('loadFail'); return; }
  const f = $('#filters').elements;
  const { found, similar } = search(jobs, f.q.value, { category: f.category.value, city: f.city.value, mode: f.mode.value, filled: f.filled.checked });
  const open = jobs.filter((j) => !isFilled(j));
  // Never a dead end: exact matches, else the closest jobs, else everything open.
  const main = found.length ? found : similar.length ? similar : open;
  $('#count').textContent = found.length ? t('count', { jobs: found.length, places: found.reduce((n, j) => n + left(j), 0) })
    : similar.length ? t('noneSimilar') : open.length ? t('noneAll') : t('noneOpen');
  $('#found').innerHTML = main.map(card).join('');
  $('#similarBox').hidden = !(found.length && similar.length);
  $('#similar').innerHTML = found.length ? similar.map(card).join('') : '';
}

function fillFilters() {
  const f = $('#filters').elements;
  const set = (el, options) => {
    const keep = el.value;
    el.innerHTML = `<option value="">${t('all')}</option>${options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}`;
    if (options.some(([v]) => v === keep)) el.value = keep;
  };
  const used = new Set(jobs.map((j) => j.category));
  set(f.category, Object.keys(CATEGORIES).filter((c) => used.has(c)).map((c) => [c, cat(c)]));
  set(f.city, [...new Set(jobs.map((j) => j.city))].sort().map((c) => [c, c]));
  set(f.mode, ['onsite', 'remote', 'hybrid'].map((m) => [m, t(m)]));
}

/* ---------- Job details, each with its own link: #job=ID ---------- */

const dlg = $('#job');

function openFromHash() {
  if (!location.hash.startsWith('#job=')) { if (dlg.open) dlg.close(); return; }
  let id = location.hash.slice(5);
  try { id = decodeURIComponent(id); } catch { /* keep the raw id */ }
  const j = jobs.find((x) => x.id === id);
  if (!j) {
    if (dlg.open) dlg.close();
    history.replaceState(null, '', '#jobs');
    if (!loadFailed) toast(t('gone'));
    return;
  }
  const row = (k, v) => v ? `<div><dt>${t(k)}</dt><dd>${esc(v)}</dd></div>` : '';
  const like = similarTo(j, jobs);
  const shareUrl = `https://wa.me/?text=${encodeURIComponent(t('shareMsg', { title: j.title, city: j.city, url: jobUrl(j) }))}`;
  dlg.innerHTML = `<button class="x" type="button" data-close aria-label="${t('close')}">×</button>
    <h2 id="jobTitle">${esc(j.title)}</h2><p class="places">${places(j)}</p>
    <dl>${row('dOrg', j.organisation)}${row('fCity', j.city)}${row('dMode', mode(j.mode))}${row('dPay', j.pay)}${row('dShift', j.shift)}${row('dNeeds', j.needs)}${row('dNotes', j.notes)}${row('dPosted', timeAgo(j.created_at, LANGS[lang].id, t('justNow')))}</dl>
    <div class="acts">${isFilled(j) ? '' : contactButtons(j, t('askWa'))}<a class="btn line" href="${esc(shareUrl)}" target="_blank" rel="noopener">${t('share')}</a></div>
    ${like.length ? `<div class="like"><h3>${t('similar')}</h3>${like.map((x) => `<button type="button" data-open="${esc(x.id)}">${esc(x.title)}<span>${esc(x.city)}${x.pay ? `, ${esc(x.pay)}` : ''}</span></button>`).join('')}</div>` : ''}`;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}

dlg.addEventListener('close', () => { if (location.hash.startsWith('#job=')) history.replaceState(null, '', location.pathname + location.search); });
dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
addEventListener('hashchange', openFromHash);

/* ---------- Forms ---------- */

const reqForm = $('#reqForm');
const cbForm = $('#cbForm');

// Checks the fields in order. Returns the cleaned values, or null after pointing at the first problem.
function readForm(form, rules) {
  const values = {};
  const msg = $('.msg', form);
  msg.className = msg.className.replace(' good', '');
  msg.textContent = '';
  for (const el of form.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
  for (const el of form.elements) if (el.name) values[el.name] = el.value.trim();
  for (const [name, error, clean] of rules) {
    const v = clean(values[name]);
    if (!v) {
      form.elements[name].setAttribute('aria-invalid', 'true');
      form.elements[name].focus();
      msg.textContent = t(error);
      return null;
    }
    values[name] = v === true ? values[name] : v;
  }
  return values;
}
const has = (v) => Boolean(v);
const phoneRule = ['phone', 'ePhone', cleanPhone];

async function sendForm(form, enquiry) {
  const btn = $('button[type=submit]', form);
  if (btn.disabled) return false;
  btn.disabled = true;
  btn.textContent = t('sending');
  try { await store.sendEnquiry(enquiry); return true; } catch (e) {
    $('.msg', form).textContent = t(e.code === 'too-many' ? 'eMany' : 'eSend');
    return false;
  } finally { btn.disabled = false; btn.textContent = t(btn.dataset.t); }
}

let lastPhone = '';
reqForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = readForm(reqForm, [
    ['role', 'eRole', has], ['count', 'eCount', (n) => (/^\d+$/.test(n) && +n >= 1 && +n <= 999 ? +n : 0)], ['city', 'eCity', has], ['name', 'eName', has],
    phoneRule, ['email', 'eEmail', (m) => !m || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)],
  ]);
  if (!v || !(await sendForm(reqForm, { kind: 'staff', ...v }))) return;
  lastPhone = v.phone;
  $('#doneWa').href = waLink([t('reqMsg'), `${v.role} × ${v.count}`, `${t('fCity')}: ${v.city}`, v.pay && `${t('dPay')}: ${v.pay}`,
    v.notes && `${t('dNotes')}: ${v.notes}`, `${v.name}, ${v.phone}`].filter(Boolean).join('\n'));
  $('#doneText').textContent = t('doneText', { phone: lastPhone });
  reqForm.reset();
  reqForm.hidden = true;
  $('#reqDone').hidden = false;
  $('#reqDone').focus({ preventScroll: true });
});
const showForm = () => { reqForm.hidden = false; $('#reqDone').hidden = true; };
$('#reqMore').onclick = () => { showForm(); reqForm.elements.role.focus(); };

cbForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = readForm(cbForm, [['role', 'eRole', has], ['name', 'eName', has], phoneRule]);
  if (!v || !(await sendForm(cbForm, { kind: 'job', ...v }))) return;
  cbForm.reset();
  const msg = $('.msg', cbForm);
  msg.classList.add('good');
  msg.textContent = t('cbDone') + (store.demo ? ` ${t('doneDemo')}` : '');
});

/* ---------- Services and roles ---------- */

const TILE_ICONS = {
  security: '<path d="M12 3 4 6v6c0 5 3.500 8 8 9 4.500-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  office: '<path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/>',
  education: '<path d="M2 9l10-5 10 5-10 5zM6 11.500V17c3 2.500 9 2.500 12 0v-5.500M22 9v6"/>',
  it: '<path d="M3 5h18v11H3zM9 20h6M12 16v4"/>',
  health: '<path d="M4 4h16v16H4zM12 8v8M8 12h8"/>',
  technical: '<path d="M14 7a4 4 0 0 1 5-4l-2.500 3 1.500 2 3-1a4 4 0 0 1-5.500 4L8 19l-3-3 7.500-7A4 4 0 0 1 14 7z"/>',
  skilled: '<path d="M2 6h12v10H2zM14 10h4l4 3v3h-8zM6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17.500 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/>',
  housekeeping: '<path d="M12 3v9M8 12h8l2 9H6zM10 16v5M14 16v5"/>',
  special: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"/>',
};

const roleButton = (r) => `<button type="button" data-role="${esc(r)}">${esc(r)}</button>`;

function drawServices() {
  $('#tiles').innerHTML = Object.keys(SERVICES).map((c) => `<button type="button" class="tile t-${c}" data-tile="${c}" aria-pressed="${c === tile}" aria-controls="roles">
    <svg viewBox="0 0 24 24" aria-hidden="true">${TILE_ICONS[c]}</svg><b>${esc(SERVICE_TEXT[c][0][lang])}</b><span>${esc(SERVICE_TEXT[c][1][lang])}</span></button>`).join('');
  $('#roles').innerHTML = `<h3>${esc(SERVICE_TEXT[tile][0][lang])}</h3>${SERVICES[tile].map(roleButton).join('')}`;
  $('#allRoles').innerHTML = ALL_ROLES.map((r) => `<li>${roleButton(r)}</li>`).join('');
}

document.addEventListener('click', (e) => {
  const hit = (name) => e.target.closest(`[data-${name}]`)?.dataset[name];
  if (hit('open')) location.hash = `job=${encodeURIComponent(hit('open'))}`;
  if (hit('tile')) { tile = hit('tile'); drawServices(); $(`[data-tile="${tile}"]`).focus({ preventScroll: true }); $('#roles').scrollIntoView({ block: 'nearest' }); }
  if (hit('role')) {
    showForm();
    reqForm.elements.role.value = hit('role');
    $('#staff').scrollIntoView();
    reqForm.elements.count.focus({ preventScroll: true });
  }
});

/* ---------- Page text and start-up ---------- */

function drawText() {
  const l = LANGS[lang];
  document.documentElement.lang = l.id;
  if (l.font && !document.getElementById(`font-${l.id}`)) {
    document.head.append(Object.assign(document.createElement('link'), { id: `font-${l.id}`, rel: 'stylesheet',
      href: `https://fonts.googleapis.com/css2?family=${l.font.replace(/ /g, '+')}:wdth,wght@75..125,400..800&display=swap` }));
  }
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  $('#heroQ').placeholder = t('heroHint');
  const label = (id, ic, text) => { $(id).innerHTML = icon(ic) + text; };
  label('#staffWa', 'wa', 'WhatsApp'); label('#dockWa', 'wa', 'WhatsApp'); label('#doneWa', 'wa', t('sendWa'));
  label('#staffCall', 'call', t('call')); label('#dockCall', 'call', t('call'));
  $('#dockWa').href = waLink(t('helloMsg'));
  $('#staffWa').href = waLink(t('reqMsg'));
  $('#doneText').textContent = t('doneText', { phone: lastPhone });
}

function draw() { fillFilters(); drawBoard(); }

async function refresh() {
  try {
    jobs = (await store.jobs()).filter((j) => !j.hidden);
    loadFailed = false;
  } catch { loadFailed = !jobs.length; }
  draw();
}

$('#lang').innerHTML = LANGS.map((l, i) => `<option value="${i}" lang="${l.id}">${l.name}</option>`).join('');
$('#lang').value = lang;
$('#lang').onchange = (e) => {
  lang = Number(e.target.value);
  try { localStorage.setItem('jb-lang', LANGS[lang].id); } catch { /* storage blocked */ }
  drawText(); drawServices(); draw();
};
$('#heroFind').addEventListener('submit', (e) => {
  e.preventDefault();
  $('#filters').reset();
  $('#filters').elements.q.value = $('#heroQ').value;
  drawBoard();
  $('#jobs').scrollIntoView();
});
$('#filters').addEventListener('input', drawBoard);
$('#filters').addEventListener('submit', (e) => e.preventDefault());
$('#roleList').innerHTML = ROLE_NAMES.map((r) => `<option value="${esc(r)}">`).join('');
$('#year').textContent = new Date().getFullYear();
$('#demoBar').hidden = $('#doneDemo').hidden = !store.demo;

drawText();
drawServices();
await refresh();
openFromHash();
store.onChange(refresh);
addEventListener('pageshow', (e) => { if (e.persisted) refresh(); });
