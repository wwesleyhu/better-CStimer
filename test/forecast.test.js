import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countLately, currentLevel, fit, nextMilestone, nextPb, nextSolve, timeToTarget,
} from '../js/forecast.js';
import { SessionStats } from '../js/stats.js';

function noise(seed) {
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
}
const curve = (n, alpha, beta, spread = 0, seed = 11) => {
  const next = noise(seed);
  return Array.from({ length: n }, (_, i) => alpha + beta * Math.log(i + 1) + spread * next());
};

test('recovers a known slope exactly, and DNFs and pops do not disturb it', () => {
  const times = curve(1000, 3000, -200);
  assert.ok(Math.abs(fit(times).beta + 200) < 1e-6);
  times[700] = Infinity;
  times[800] = 9000;
  const { beta, se } = fit(times);
  assert.ok(Math.abs(beta + 200) < 1e-6);
  assert.ok(se < 1e-6);
});

test('the 80% range holds the true slope about 80% of the time', () => {
  let hits = 0;
  for (let i = 1; i <= 400; i++) {
    const { beta, se } = fit(curve(1000, 3000, -200, 150, i * 7919));
    if (Math.abs(beta + 200) <= 1.28 * se) hits++;
  }
  assert.ok(hits > 296 && hits < 344, `${hits} of 400`);
});

test('uses only the most recent max(500, N/2) solves', () => {
  const times = [...Array(2000).fill(5000), ...curve(4000, 3000, -200).slice(2000)];
  assert.ok(Math.abs(fit(times).beta + 200) < 1e-6);
});

test('estimate follows n* = N · exp((target − ao100) / β)', () => {
  const r = timeToTarget(curve(1000, 3000, -200), 1500, 1450, 140);
  assert.equal(r.status, 'ok');
  assert.ok(Math.abs(r.solves - 1000 * (Math.exp(0.25) - 1)) < 1e-3);
  assert.equal(r.perDay, 10);
});

test('every message in section 7.3', () => {
  const times = curve(1000, 3000, -200, 100);
  const status = (...args) => timeToTarget(...args).status;
  assert.equal(status(times, 1499, 1500, 50), 'reached');
  assert.notEqual(status(times, 1500, 1500, 50), 'reached', 'sub-15 means under 15.00');
  assert.equal(status(times.slice(0, 199), 1500, 1400, 50), 'few');
  assert.equal(status(times.slice(0, 50), null, 1400, 50), 'few');
  assert.equal(status(curve(1000, 1500, 0, 100), 1500, 1400, 50), 'flat');
  assert.equal(status(curve(1000, 1500, 50), 1500, 1400, 50), 'flat');
  assert.equal(status(times, 1500, 900, 50), 'far'); // e^3 ≈ 20 × N
  assert.equal(status(times, 1500, 1450, 0), 'undated');
  assert.equal(status(times, Infinity, 1450, 50), 'dnf');
});

test('a slow end past 10 × N is "or much longer"', () => {
  const times = curve(500, 2000, -100, 150, 5);
  const { beta, se } = fit(times);
  // Halfway between the gaps where the slow end and the estimate itself pass 10 × N.
  const gap = -(beta + 1.28 * se / 2) * Math.log(11);
  const r = timeToTarget(times, 1400, 1400 - gap, 50);
  assert.equal(r.status, 'ok');
  assert.equal(r.slow, null);
  assert.ok(r.fast < r.solves);
});

test('next solve range and chance come from the last 100', () => {
  const times = [...Array(50).fill(1), ...Array.from({ length: 100 }, (_, i) => 1001 + i)];
  assert.deepEqual(nextSolve(times, 1021), { low: 1010, middle: 1050, high: 1090, chance: 0.2 });
  assert.equal(nextSolve([1, 2, 3], 5), null);
  assert.equal(nextSolve([...Array(8).fill(1000), Infinity, Infinity], 1100).chance, 0.8);
});

test('recent solves are counted over 14 days', () => {
  const day = 86400000;
  assert.equal(countLately([{ at: 0 }, { at: 90 * day }, { at: 99 * day }], 100 * day), 2);
});

test('the automatic target is the next sub-X barrier', () => {
  const cases = [[1200, 1000], [1800, 1500], [1000, 1000], [999, 900], [2400, 2000], [3500, 3000], [7000, 6000], [301, 300], [299, null]];
  for (const [level, target] of cases) assert.equal(nextMilestone(level), target, `averaging ${level}`);
});

test('the level comes from the longest finite average', () => {
  const stats = (...seconds) => new SessionStats(seconds.map((s, id) => ({ id, ms: s * 1000, penalty: 0, at: id })));
  assert.equal(currentLevel(stats(12, 12, 12, 12)), null);
  assert.equal(currentLevel(stats(12, 12, 12, 12, 12)), 1200);
  assert.equal(currentLevel(stats(...Array(12).fill(20), ...Array(5).fill(10))), 1600);
});

/** Log-normal times, which is what the PB prediction assumes. */
const steady = (n, seed, spread = 0.12) => {
  const next = noise(seed);
  return Array.from({ length: n }, () => Math.round(1500 * Math.exp(spread * next())));
};

test('PB chances match how often PBs come', () => {
  let [expected, actual] = [0, 0];
  for (let seed = 1; seed <= 60; seed++) {
    const times = steady(400, seed * 7919);
    for (let i = 100; i < 400; i++) {
      const best = Math.min(...times.slice(0, i));
      expected += nextPb(times.slice(0, i), best).chance;
      actual += times[i] < best;
    }
  }
  assert.ok(actual > 50);
  assert.ok(expected / actual > 0.7 && expected / actual < 1.4, `${expected.toFixed(1)} expected, ${actual} came`);
});

test('PB prediction: faster than the best, in order, and honest about its limits', () => {
  const times = steady(1000, 4242);
  const best = Math.min(...times.slice(-300));
  const pb = nextPb(times, best);
  assert.ok(pb.time < best && pb.time > best * 0.8);
  assert.ok(pb.fast <= pb.solves && pb.solves < pb.slow);
  assert.ok(Math.abs((1 - pb.chance) ** pb.solves - 0.5) < 0.02);
  assert.equal(nextPb(times.slice(0, 99), best), null);
  assert.equal(nextPb(Array(200).fill(1500), 1500), null, 'no spread');
  assert.equal(nextPb(Array(200).fill(Infinity), null), null);
  const far = nextPb(times, 500);
  assert.equal(far.solves, null);
  assert.equal(far.time, null);
  // DNFs can't be PBs: with every other solve a DNF, the chance halves.
  const half = times.slice(-50);
  const ratio = nextPb([...half, ...Array(50).fill(Infinity)], best).chance / nextPb([...half, ...half], best).chance;
  assert.ok(ratio > 0.45 && ratio < 0.56, String(ratio));
});
