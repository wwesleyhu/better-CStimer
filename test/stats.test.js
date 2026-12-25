import test from 'node:test';
import assert from 'node:assert/strict';
import { SIZES, SessionStats, average, formatSolve, formatTime, histogram, parseGoal, parseTime, result, trim } from '../js/stats.js';

const solve = (seconds, penalty = 0, extra = {}) => (
  { ms: Math.round(seconds * 1000), penalty, at: 0, retry: false, ...extra });
const stats = (...list) => new SessionStats(list.map((s) => (typeof s === 'number' ? solve(s) : s)));
const DNF = (s = 10) => solve(s, -1);

test('results are truncated to hundredths, penalty included', () => {
  assert.equal(result({ ms: 12349, penalty: 0 }), 1234);
  assert.equal(result({ ms: 12349, penalty: 2000 }), 1434);
  assert.equal(result({ ms: 12349, penalty: -1 }), Infinity);
});

test('trims 1, 1, 3 and 5 from each side', () => {
  assert.deepEqual(SIZES.map(trim), [1, 1, 3, 5]);
});

test('hand-checked ao5', () => {
  // Drop 9.80 and 13.02: (11.84 + 12.40 + 11.97) / 3 = 12.07
  assert.equal(stats(11.84, 12.4, 13.02, 9.8, 11.97).ao(5).current, 1207);
  // A +2 counts with its penalty: 10.40+2 = 12.40
  assert.equal(stats(11.84, solve(10.4, 2000), 13.02, 9.8, 11.97).ao(5).current, 1207);
  // One DNF is the dropped worst: (11.84 + 12.40 + 13.02) / 3 = 12.42
  assert.equal(stats(11.84, 12.4, 13.02, 9.8, DNF()).ao(5).current, 1242);
  assert.equal(stats(11.84, DNF(), 13.02, 9.8, DNF()).ao(5).current, Infinity);
  // Rounds to nearest: (10.00 + 10.00 + 10.02) / 3 = 10.0067; with 10.03 it's 10.01
  assert.equal(stats(9, 10, 10, 10.02, 20).ao(5).current, 1001);
  assert.equal(stats(9, 10, 10, 10.01, 20).ao(5).current, 1000);
});

test('hand-checked ao12, ao50 and ao100', () => {
  const list = Array.from({ length: 100 }, (_, i) => i + 1); // 1 s … 100 s
  const s = stats(...list);
  assert.equal(s.ao(100).current, 5050);
  assert.equal(s.ao(50).current, 7550);
  assert.equal(s.ao(12).current, 9450);
  assert.equal(stats(...list.slice(0, 95), ...Array(5).fill(DNF())).ao(100).current, 5050);
  assert.equal(stats(...list.slice(0, 94), ...Array(6).fill(DNF())).ao(100).current, Infinity);
  assert.equal(stats(...list.slice(0, 47), ...Array(3).fill(DNF())).ao(50).current, 2550);
  assert.equal(stats(...list.slice(0, 46), ...Array(4).fill(DNF())).ao(50).current, Infinity);
});

test('averages need enough solves', () => {
  assert.equal(stats(1, 2, 3, 4).ao(5).current, null);
  assert.equal(new SessionStats().current, null);
  assert.equal(new SessionStats().mean, null);
});

test('rolling averages equal averages worked out from scratch', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const list = Array.from({ length: 600 }, () => solve(8 + random() * 6, random() < 0.04 ? -1 : random() < 0.1 ? 2000 : 0));
  const s = new SessionStats(list);
  const times = list.map(result);
  for (const size of SIZES) {
    const plain = times.map((_, i) => (i + 1 < size ? null : average(times.slice(i + 1 - size, i + 1))));
    assert.deepEqual(s.ao(size).values, plain);
    assert.equal(s.ao(size).best, Math.min(...plain.filter((x) => x !== null)));
  }
});

test('mean and deviation skip DNFs', () => {
  const s = stats(10, 12, DNF(), 14);
  assert.equal(s.mean, 1200);
  assert.equal(s.deviation, 200);
  assert.equal(s.count, 4);
});

test('retries are left out of everything', () => {
  const s = stats(12, 11);
  const same = JSON.stringify(s);
  assert.equal(s.push(solve(5, 0, { retry: true })), false);
  assert.equal(JSON.stringify(s), same);
});

test('PB history holds each improvement; the first solve is not a "new PB"', () => {
  const s = new SessionStats();
  assert.equal(s.push(DNF()), false);
  assert.equal(s.push(solve(12)), false);
  assert.equal(s.push(solve(12)), false);
  assert.equal(s.push(solve(11.5)), true);
  assert.equal(s.push(solve(10, 2000)), false);
  assert.deepEqual(s.pbs.map((p) => [p.time, p.gain]), [[1200, null], [1150, 50]]);
});

test('time formatting truncates nothing it is given', () => {
  assert.deepEqual(
    [0, 5, 1234, 6000, 6532, 360000, 366105, Infinity, null].map(formatTime),
    ['0.00', '0.05', '12.34', '1:00.00', '1:05.32', '1:00:00.00', '1:01:01.05', 'DNF', '–'],
  );
  assert.equal(formatSolve(solve(12.4, 2000)), '14.40+');
});

test('typed times', () => {
  const cases = {
    '12.34': [12340, 0], '1234': [12340, 0], '1:05.32': [65320, 0], '12.34+': [12340, 2000],
    DNF: [0, -1], dnf: [0, -1], '10532': [65320, 0], '9.5': [9500, 0], ' 12,34 ': [12340, 0],
    '12.345': [12345, 0], 'DNF(12.34)': [12340, -1], '1:02:03.04': [3723040, 0], '.98': [980, 0],
  };
  for (const [text, [ms, penalty]] of Object.entries(cases)) {
    assert.deepEqual(parseTime(text), { ms, penalty }, text);
  }
  for (const bad of ['', 'abc', '1:75.00', '0', '12.3456', '1.2.3', '-5', '+', '1:', '12:34:56:78']) {
    assert.equal(parseTime(bad), null, bad);
  }
});

test('goals read whole numbers as seconds', () => {
  assert.equal(parseGoal('11'), 1100);
  assert.equal(parseGoal('11.5'), 1150);
  assert.equal(parseGoal('1:00'), 6000);
  assert.equal(parseGoal('x'), null);
  assert.equal(parseGoal(''), null);
});

test('histogram keeps every finished solve', () => {
  const h = histogram([1000, 1050, 1100, 1200, 1250, Infinity]);
  assert.equal(h.bins.reduce((a, b) => a + b), 5);
  assert.equal(histogram([1000, Infinity]), null);
  const slow = histogram([...Array.from({ length: 300 }, (_, i) => 1000 + i), 90000]);
  assert.ok(slow.overflow);
  assert.equal(slow.bins.reduce((a, b) => a + b), 301);
  assert.equal(histogram([500, 500]).bins.length, 1);
});
