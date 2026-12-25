import test from 'node:test';
import assert from 'node:assert/strict';
import min2phase from '../vendor/min2phase.js';
import { SOLVED, apply, caseState, checkAlg, f2lSolved } from '../js/cube.js';
import { CASES } from '../js/algs.js';
import { ScrambleQueue, prepare, randomScramble, setupScramble } from '../js/scramble.js';

prepare();

test('1,000 scrambles applied in cube.js match the library', () => {
  for (let i = 0; i < 1000; i++) {
    const scramble = randomScramble();
    assert.match(scramble, /^[URFDLB][2']?( [URFDLB][2']?){10,20}$/);
    assert.equal(apply(SOLVED, scramble).join(''), min2phase.fromScramble(scramble));
  }
});

const counter = () => { let n = 0; return () => `s${++n}`; };

test('the next scramble is ready before it is needed', () => {
  let made = 0;
  const q = new ScrambleQueue(() => `s${++made}`);
  assert.equal(q.current, 's1');
  assert.equal(made, 2);
  q.advance();
  assert.equal(q.current, 's2');
  assert.equal(made, 2); // nothing generated on the hot path
  q.refill();
  q.refill();
  assert.equal(made, 3);
});

test('a retry borrows the screen and the waiting scramble returns', () => {
  const q = new ScrambleQueue(counter());
  q.advance();
  q.retry('old one');
  assert.ok(q.isRetry);
  q.retry('another old one');
  assert.equal(q.current, 'another old one');
  q.advance();
  assert.equal(q.current, 's2');
  assert.ok(!q.isRetry);
  q.retry('old one');
  q.endRetry();
  assert.equal(q.current, 's2');
  q.advance();
  assert.equal(q.current, 's3');
});

test('each setup scramble plus its alg solves the case', () => {
  for (const c of CASES) {
    for (let i = 0; i < 5; i++) {
      const state = apply(SOLVED, setupScramble(c));
      assert.ok(f2lSolved(state), `${c.id} keeps the first two layers`);
      assert.equal(checkAlg(c.alg, state, c.set), '', c.id);
    }
  }
});

test('setups vary: PLL by top-layer turn, OLL by the PLL underneath', () => {
  const sample = (id) => {
    const c = CASES.find((x) => x.id === id);
    return new Set(Array.from({ length: 80 }, () => apply(SOLVED, setupScramble(c)).join('')));
  };
  assert.equal(sample('pll-t').size, 4);
  assert.ok(sample('oll-27').size > 20);
});

test('setups show the case the way its diagram does', () => {
  const top = (s) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 18, 19, 20, 36, 37, 38, 45, 46, 47].map((i) => s[i] === 'U').join();
  for (const c of CASES.filter((x) => x.set === 'oll')) {
    assert.equal(top(apply(SOLVED, setupScramble(c))), top(caseState(c.alg)), c.id);
  }
});
