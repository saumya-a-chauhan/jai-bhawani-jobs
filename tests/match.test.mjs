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
