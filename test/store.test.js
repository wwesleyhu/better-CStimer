import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanBackup, newId, onlyNew, readCsTimer, readImport } from '../js/store.js';
import { SIZES, SessionStats, formatTime } from '../js/stats.js';

const sample = () => ({
  session1: [
    [[0, 12345], "R U R' U'", '', 1700000000],
    [[2000, 11000], 'F2 D', 'pop, almost', 1700000060],
    [[-1, 9000], 'L2 B', '', 1700000120],
    [[0, 15000, 9000, 4000], 'U2 F', '', 1700000180, ['extra']],
  ],
  session2: JSON.stringify([[[0, 60000], 'Rw2 Fw', '', 1700001000]]),
  session3: [],
  session4: [[[0, 10000], 'R2', '']],
  properties: {
    sessionData: JSON.stringify({
      1: { name: 'Main', opt: {}, rank: 2 },
      2: { name: '4x4', opt: { scrType: '444wca' }, rank: 1 },
      3: { name: 3, opt: {}, rank: 3 },
      4: { name: 4, opt: { scrType: '333oh' }, rank: 4 },
    }),
  },
});

test('csTimer fields map across', () => {
  const [four, main, oh] = readCsTimer(sample());
  assert.deepEqual([four.name, main.name, oh.name], ['4x4', 'Main', 'Session 4']);
  assert.deepEqual([four.is3x3, main.is3x3, oh.is3x3], [false, true, true]);
  assert.deepEqual(main.solves.map((s) => [s.ms, s.penalty]), [[12345, 0], [11000, 2000], [9000, -1], [15000, 0]]);
  assert.equal(main.solves[1].comment, 'pop, almost');
  assert.equal(main.solves[0].at, 1700000000000);
  assert.equal(oh.solves[0].at, 0); // very old solves have no date
});

// A file downloaded from cstimer.net on 2026-12-25 holding made-up times, and what
// csTimer itself showed for that session.
const real = () => readImport(readFileSync(new URL('fixtures/cstimer-export.txt', import.meta.url), 'utf8')).sessions;

test('a real csTimer export: counts, types and averages match csTimer', () => {
  const [main, big] = real();
  assert.deepEqual([main.name, main.solves.length, main.skipped, main.is3x3], ['Session 1', 450, 0, true]);
  assert.deepEqual([big.solves.length, big.type, big.is3x3], [7, '444wca', false]);
  const s = new SessionStats(main.solves);
  assert.equal(s.finished, 439);
  assert.equal(formatTime(s.current), '8.87');
  assert.equal(formatTime(s.best), '6.91');
  assert.equal(formatTime(s.mean), '11.43');
  const shown = (pick) => SIZES.map((n) => formatTime(s.ao(n)[pick]));
  assert.deepEqual(shown('current'), ['9.76', '10.40', '10.71', '10.63']);
  assert.deepEqual(shown('best'), ['9.02', '9.82', '10.41', '10.55']);
});

test('a real csTimer export imported twice adds nothing', () => {
  const [first] = real();
  assert.equal(new Set(first.solves.map((s) => s.id)).size, 450);
  assert.equal(onlyNew(first.solves, real()[0].solves).length, 0);
});

test('missing or damaged session data still imports', () => {
  assert.equal(readCsTimer({ session1: sample().session1 })[0].name, 'Session 1');
  assert.equal(readCsTimer({ session1: sample().session1 })[0].is3x3, true);
  assert.equal(readCsTimer({ session1: sample().session1, properties: { sessionData: '{oops' } }).length, 1);
  const [bad] = readCsTimer({ session1: [[[0, 1000], 'R', '', 5], null, [[0, 'x']], 7] });
  assert.deepEqual([bad.solves.length, bad.skipped], [1, 3]);
});

test('importing twice adds nothing, even after a delete in csTimer', () => {
  const first = readCsTimer(sample())[1];
  const again = readCsTimer(sample())[1];
  assert.deepEqual(again.solves.map((s) => s.id), first.solves.map((s) => s.id));
  assert.equal(onlyNew(first.solves, again.solves).length, 0);

  const edited = sample();
  edited.session1.splice(1, 1); // every later position shifts by one
  edited.session1.push([[0, 8000], 'D', '', 1700000240]);
  const fresh = onlyNew(first.solves, readCsTimer(edited)[1].solves);
  assert.deepEqual(fresh.map((s) => s.ms), [8000]);
});

test('identical solves are kept as many times as they appear', () => {
  const twin = [[0, 1000], 'R', '', 5];
  const [s] = readCsTimer({ session1: [twin, twin, twin] });
  assert.equal(new Set(s.solves.map((x) => x.id)).size, 3);
  assert.equal(onlyNew(s.solves.slice(0, 2), s.solves).length, 1);
});

test('a reused session number is not mistaken for the old session', () => {
  const data = sample();
  const before = readCsTimer(data).find((s) => s.name === 'Main').id;
  const moved = { session1: JSON.parse(data.session2) };
  assert.notEqual(readCsTimer(moved)[0].id, before);
});

test('ids sort in solve order, imported ones first', () => {
  const data = { session1: Array.from({ length: 12 }, (_, i) => [[0, 1000 + i], '', '', 1700000000 - i]) };
  const ids = readCsTimer(data)[0].solves.map((s) => s.id);
  assert.deepEqual(ids.toSorted(), ids);
  const native = Array.from({ length: 50 }, () => newId('s', 1700000000000));
  assert.deepEqual([...ids, ...native].toSorted(), [...ids, ...native]);
});

test('files are recognised, and anything else is refused', () => {
  assert.equal(readImport(JSON.stringify(sample())).kind, 'cstimer');
  assert.equal(readImport('{"app":"better-cstimer","version":1}').kind, 'backup');
  for (const bad of ['', 'nope', '[]', '{}', 'null', '3']) assert.throws(() => readImport(bad));
});

test('backups are rebuilt field by field', () => {
  const good = { id: 'a', sessionId: 's', ms: 1000, penalty: 0, scramble: '', comment: '', at: 5, retry: true, typed: false };
  const data = cleanBackup({
    sessions: [{ id: 's', name: 'Main', order: 1, targetMs: 11000, subXMs: null, junk: 1 }, 'x', null],
    solves: [good, { ...good, id: 'b', penalty: 7 }, { ...good, id: 'c', ms: 'NaN' }, { ...good, id: '' }],
    attempts: { not: 'a list' },
  });
  assert.deepEqual(data.solves, [good]);
  assert.deepEqual(data.sessions, [{ id: 's', name: 'Main', order: 1, targetMs: 11000, subXMs: null }]);
  assert.deepEqual([data.attempts, data.customAlgs], [[], []]);
});
