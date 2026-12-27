import { test } from 'node:test';
import assert from 'node:assert/strict';
import { search, similarTo } from '../assets/match.js';

const j = (id, title, category, city, extra = {}) => ({ id, title, category, city, organisation: 'Org', mode: 'onsite', openings: 2, filled: 0, needs: '', notes: '', urgent: false, created_at: '2026-12-01', ...extra });
const jobs = [
  j('guard', 'Security Guard', 'security', 'Dehradun'), j('data', 'Data Entry Operator', 'it', 'Dehradun', { mode: 'remote' }),
  j('ward', 'Ward Boy', 'health', 'Jaspur'), j('elec', 'Electrician', 'technical', 'Moradabad'),
  j('clean', 'Housekeeping Staff', 'housekeeping', 'Dehradun'), j('cook', 'Cook', 'housekeeping', 'Mussoorie'),
  j('driver', 'Driver (LMV)', 'driving', 'Dehradun', { filled: 2 }),
];
const found = (q, f) => search(jobs, q, f).found.map((x) => x.id);
const similar = (q, f) => search(jobs, q, f).similar.map((x) => x.id);

test('finds the job by other names, spelling mistakes and languages', () => {
  for (const [q, id] of [['guard', 'guard'], ['watchman', 'guard'], ['chowkidar job', 'guard'], ['चौकीदार', 'guard'], ['ਗਾਰਡ', 'guard'], ['দারোয়ান', 'guard'],
    ['electrision', 'elec'], ['bijli', 'elec'], ['बिजली', 'elec'], ['typing', 'data'], ['bawarchi', 'cook'], ['रसोइया', 'cook'], ['safai', 'clean'], ['sweeper', 'clean'], ['remote', 'data']])
    assert.deepEqual(found(q), [id], q);
});
test('understands place together with work', () => {
  assert.deepEqual(found('guard in dehradun'), ['guard']);
  assert.deepEqual(found('देहरादून में गार्ड'), ['guard']);
  assert.deepEqual(found('guard jaspur'), []);
  assert.ok(similar('guard jaspur').includes('guard') && similar('guard jaspur').includes('ward'));
});
test('offers similar jobs when there is no exact match', () => {
  assert.deepEqual(found('welder'), []); assert.equal(similar('welder')[0], 'elec');
  assert.equal(similar('nurse')[0], 'ward');
  assert.deepEqual(found('driver'), []); assert.deepEqual(found('driver', { filled: true }), ['driver']);
  assert.ok(!similar('driver').includes('driver'));
  assert.deepEqual(similar('zzzzqq'), []);
});
test('empty search shows all open jobs and no "similar" list', () => {
  assert.equal(found('').length, 6); assert.deepEqual(similar(''), []); assert.equal(found('job in').length, 6);
});
test('filters work and similar jobs come from outside the filter', () => {
  assert.deepEqual(found('', { mode: 'remote' }), ['data']);
  assert.deepEqual(found('', { category: 'health', city: 'Dehradun' }), []);
  assert.equal(similar('', { category: 'health', city: 'Dehradun' })[0], 'ward');
});
test('similar to a job', () => {
  assert.equal(similarTo(jobs[4], jobs)[0].id, 'cook');
  assert.ok(similarTo(jobs[0], jobs).every((x) => x.id !== 'guard' && x.id !== 'driver'));
});
test('every category in the roles, search and database agrees, and all 150 posts are listed', async () => {
  const { ROLES, SERVICES, ALL_ROLES, categoryOf } = await import('../assets/roles.js');
  const { CATEGORIES, SERVICE_TEXT, LANGS } = await import('../assets/text.js');
  const { readFile } = await import('node:fs/promises');
  const sql = await readFile(new URL('../supabase/migrations/0001_init.sql', import.meta.url), 'utf8');
  const inDb = sql.match(/category in \(([^)]+)\)/)[1].replace(/'/g, '').split(',').sort();
  assert.deepEqual(Object.keys(CATEGORIES).sort(), inDb);
  assert.ok(Object.keys(ROLES).every((c) => inDb.includes(c)) && inDb.includes(categoryOf('Teacher')));
  assert.equal(new Set(ALL_ROLES).size, 150);
  assert.equal(Object.keys(SERVICES).length, 9);
  for (const k of Object.keys(SERVICES)) for (const part of SERVICE_TEXT[k]) assert.equal(part.filter(Boolean).length, LANGS.length);
  assert.deepEqual(search([j('t', 'Teacher', 'education', 'Dehradun')], 'शिक्षक').found.map((x) => x.id), ['t']);
});
