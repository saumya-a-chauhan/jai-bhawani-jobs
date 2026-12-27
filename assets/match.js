// Job search. Understands other words for the same work (watchman = security guard),
// spelling mistakes, and Indian-language words, and finds similar jobs when there is no exact match.
import { ROLES } from './roles.js';

// Each line is one kind of work: its category, then the words people use for it.
const KINDS = [
  ['security', 'guard security watchman chowkidar chaukidar gatekeeper bouncer gunman bodyguard patrolling गार्ड सिक्योरिटी सुरक्षा चौकीदार पहरेदार ਗਾਰਡ ਸੁਰੱਖਿਆ ਚੌਕੀਦਾਰ গার্ড নিরাপত্তা দারোয়ান सेक्युरिटी पाले'],
  ['security', 'fire fireman safety फायरमैन'],
  ['it', 'computer data entry typing typist dtp कंप्यूटर टाइपिंग टाइपिस्ट डाटा ਕੰਪਿਊਟਰ ਟਾਈਪਿੰਗ কম্পিউটার টাইপিং ডেটা कम्प्युटर'],
  ['it', 'developer website software programmer coding hardware network'],
  ['office', 'clerk receptionist reception stenographer secretary admin क्लर्क रिसेप्शनिस्ट ਕਲਰਕ কেরানি ক্লার্ক'],
  ['accounts', 'accountant accounts tally billing cashier munshi gst अकाउंटेंट मुनीम कैशियर ਅਕਾਊਂਟੈਂਟ হিসাবরক্ষক लेखापाल'],
  ['accounts', 'store storekeeper inventory purchase स्टोर'],
  ['health', 'nurse nursing anm gnm नर्स ਨਰਸ নার্স'],
  ['health', 'ward attendant patient aaya ayah caretaker hospital वार्ड आया अस्पताल मरीज ਹਸਪਤਾਲ হাসপাতাল अस्पताल'],
  ['health', 'lab pathology xray radiographer pharmacist pharmacy medical लैब फार्मासिस्ट'],
  ['technical', 'electrician wireman lineman bijli electrical इलेक्ट्रीशियन बिजली ਇਲੈਕਟ੍ਰੀਸ਼ਨ ਬਿਜਲੀ ইলেকট্রিশিয়ান বিদ্যুৎ इलेक्ट्रिसियन'],
  ['technical', 'plumber plumbing pipe प्लंबर नलसाज ਪਲੰਬਰ প্লাম্বার'],
  ['technical', 'mechanic fitter welder turner machinist cnc machine मैकेनिक फिटर वेल्डर मशीन ਮਕੈਨਿਕ মেকানিক'],
  ['technical', 'carpenter mason painter mistri mistry barhai कारपेंटर बढ़ई मिस्त्री राजमिस्त्री पेंटर ਮਿਸਤਰੀ মিস্ত্রি'],
  ['driving', 'driver driving chauffeur lmv hmv truck bus ड्राइवर चालक गाड़ी ਡਰਾਈਵਰ ড্রাইভার চালক चालक'],
  ['driving', 'loader unloader warehouse packing delivery labour labourer majdoor mazdoor helper मजदूर मज़दूर हेल्पर गोदाम डिलीवरी ਮਜ਼ਦੂਰ শ্রমিক कामदार'],
  ['housekeeping', 'housekeeping cleaner cleaning sweeper safai sanitation sweeping सफाई हाउसकीपिंग स्वीपर ਸਫ਼ਾਈ সাফাই পরিষ্কার सरसफाइ'],
  ['housekeeping', 'cook chef kitchen bawarchi rasoiya halwai waiter pantry रसोइया बावर्ची कुक हलवाई वेटर ਰਸੋਈਆ ਕੁੱਕ রাঁধুনি কুক भान्से'],
  ['housekeeping', 'peon mts chaprasi office-boy चपरासी ਚਪੜਾਸੀ পিয়ন'],
  ['housekeeping', 'gardener mali garden माली ਮਾਲੀ মালি'],
  ['education', 'teacher tutor teaching school principal शिक्षक टीचर अध्यापक स्कूल ਅਧਿਆਪਕ ਟੀਚਰ শিক্ষক টিচার विद्यालय'],
].map(([category, words]) => ({ category, words: words.normalize('NFC').split(' ') }));

const PLACES = {
  dehradun: 'doon dehradoon देहरादून ਦੇਹਰਾਦੂਨ দেরাদুন দেহরাদুন', jaspur: 'जसपुर', moradabad: 'muradabad मुरादाबाद ਮੁਰਾਦਾਬਾਦ মোরাদাবাদ',
  haridwar: 'hardwar हरिद्वार ਹਰਿਦੁਆਰ হরিদ্বার', mussoorie: 'मसूरी ਮਸੂਰੀ মুসৌরি', rishikesh: 'ऋषिकेश', delhi: 'दिल्ली ਦਿੱਲੀ দিল্লি', remote: 'wfh घर',
};
const PLACE_OF = new Map(Object.entries(PLACES).flatMap(([p, names]) => names.normalize('NFC').split(' ').map((n) => [n, p])));

const SKIP = new Set(('job jobs work vacancy in at near the for a an of and or need needed want naukri nokri kaam ka ki ke me mein chahiye wala ' +
  'नौकरी काम में का की के को चाहिए ਨੌਕਰੀ ਕੰਮ ਵਿੱਚ ਦੀ ਦਾ চাকরি কাজ জাগির जागिर काममा मा').normalize('NFC').split(' '));

export const words = (s) => String(s ?? '').normalize('NFC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

// Number of single-letter changes between two words, giving up beyond `max`.
function typos(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}

function same(token, word) {
  if (token === word) return true;
  if (token.length >= 3 && word.startsWith(token)) return true;
  const max = token.length >= 8 ? 2 : token.length >= 5 ? 1 : 0;
  return max > 0 && typos(token, word, max) <= max;
}

const kindsOf = (list) => KINDS.filter((k) => list.some((t) => k.words.some((w) => same(t, w))));
const LOOSE = new Set(['staff', 'assistant', 'operator', 'technician', 'supervisor', 'officer', 'executive', 'manager', 'senior', 'junior', 'service', 'worker']);
const roleCategory = (token) => LOOSE.has(token) ? undefined
  : Object.keys(ROLES).find((c) => ROLES[c].some((r) => words(r).some((w) => same(token, w))));

export function parse(query) {
  const tokens = words(query).filter((w) => !SKIP.has(w)).map((w) => PLACE_OF.get(w) ?? w);
  const kinds = kindsOf(tokens);
  const categories = new Set([...kinds.map((k) => k.category), ...tokens.map(roleCategory).filter(Boolean)]);
  return { tokens, kinds, categories };
}

const isOpen = (j) => j.filled < j.openings;

/** Returns { found, similar }. `filters` may hold category, city, mode and filled (include filled jobs). */
export function search(jobs, query, filters = {}) {
  const q = parse(query);
  const cats = new Set(filters.category ? [filters.category] : q.categories);
  const scored = jobs.map((job) => {
    const title = words(job.title);
    const text = [...title, ...words(job.city), ...words(job.organisation), ...words(job.mode), ...words(job.needs), ...words(job.notes)];
    const jobKinds = kindsOf(title);
    const hit = q.tokens.map((t) => text.some((w) => same(t, w))
      || q.kinds.some((k) => jobKinds.includes(k) && k.words.some((w) => same(t, w))));
    const fits = (!filters.category || job.category === filters.category) && (!filters.city || job.city === filters.city)
      && (!filters.mode || job.mode === filters.mode) && (filters.filled || isOpen(job));
    const score = hit.filter(Boolean).length * 2 + (cats.has(job.category) ? 3 : 0)
      + (filters.city && job.city === filters.city ? 1 : 0) + (filters.mode && job.mode === filters.mode ? 1 : 0)
      + (q.tokens.some((t) => title.some((w) => same(t, w))) ? 1 : 0);
    return { job, score, found: fits && hit.every(Boolean) };
  });
  const order = (a, b) => isOpen(b.job) - isOpen(a.job) || b.score - a.score || b.job.urgent - a.job.urgent || (a.job.created_at < b.job.created_at ? 1 : -1);
  const narrowed = q.tokens.length || filters.category || filters.city || filters.mode;
  return {
    found: scored.filter((s) => s.found).sort(order).map((s) => s.job),
    similar: narrowed ? scored.filter((s) => !s.found && s.score > 0 && isOpen(s.job)).sort(order).slice(0, 3).map((s) => s.job) : [],
  };
}

/** Other open jobs like this one: same kind of work first, then same category, then same place. */
export function similarTo(job, jobs) {
  const kinds = kindsOf(words(job.title));
  return jobs.filter((j) => j.id !== job.id && isOpen(j))
    .map((j) => ({ j, s: (kindsOf(words(j.title)).some((k) => kinds.includes(k)) ? 4 : 0) + (j.category === job.category ? 3 : 0) + (j.city === job.city ? 1 : 0) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 3).map((x) => x.j);
}
