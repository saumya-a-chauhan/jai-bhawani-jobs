import { BIZ } from './config.js';

export const $ = (sel, root = document) => root.querySelector(sel);

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const left = (p) => Math.max(0, p.openings - p.filled);
export const isFilled = (p) => left(p) === 0;

export const waLink = (text, number = BIZ.whatsapp) =>
  `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
export const mailLink = (subject, body) =>
  `mailto:${BIZ.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

// Accepts 98765 43210, +91 98765-43210, 098765 43210. Returns 10 digits, or '' if not valid.
export function cleanPhone(value) {
  const d = String(value).replace(/\D/g, '').replace(/^(?:0|91)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(d) ? d : '';
}

export function timeAgo(iso, lang = 'en', now = 'just now') {
  const hours = Math.floor((Date.now() - new Date(iso)) / 36e5);
  if (hours < 1) return now;
  const f = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  return hours < 24 ? f.format(-hours, 'hour') : f.format(-Math.floor(hours / 24), 'day');
}

export const jobUrl = (p) => new URL(`./#job=${encodeURIComponent(p.id)}`, location.href).href;

const PATHS = {
  wa: '<path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Zm0 18.200a8.200 8.200 0 0 1-4.200-1.150l-.3-.18-3.080.81.820-3-.2-.310A8.200 8.200 0 1 1 12 20.200Zm4.500-6.140c-.25-.12-1.460-.72-1.680-.8-.23-.08-.39-.12-.560.12-.16.25-.63.8-.78.970-.14.16-.28.18-.53.06a6.700 6.700 0 0 1-3.350-2.930c-.25-.43.25-.4.72-1.340.08-.16.04-.3-.02-.42l-.76-1.830c-.2-.48-.4-.41-.56-.42h-.47a.91.91 0 0 0-.66.310 2.770 2.770 0 0 0-.86 2.060c0 1.210.88 2.390 1 2.550.13.16 1.740 2.650 4.200 3.720 1.570.68 2.180.73 2.960.62.480-.07 1.460-.6 1.670-1.170.2-.58.2-1.070.14-1.180-.06-.1-.22-.16-.47-.28Z"/>',
  call: '<path d="M6.600 10.800a15.100 15.100 0 0 0 6.600 6.600l2.200-2.200a1 1 0 0 1 1-.250 11.400 11.400 0 0 0 3.600.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.500a1 1 0 0 1 1 1c0 1.250.2 2.450.57 3.570a1 1 0 0 1-.25 1Z"/>',
  mail: '<path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 4-8 5-8-5V6l8 5 8-5Z"/>',
};
export const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;

// Bottom message with an optional action, such as Undo.
let toastTimer;
export function toast(message, label, action) {
  const el = $('#toast');
  el.replaceChildren(Object.assign(document.createElement('span'), { textContent: message }));
  if (label) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label });
    b.onclick = () => { el.classList.remove('show'); action(); };
    el.append(b);
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), label ? 8000 : 3500);
}
