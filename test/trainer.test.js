import test from 'node:test';
import assert from 'node:assert/strict';

// ui.js listens for clicks and resizes when it loads.
globalThis.document = { addEventListener() {} };
globalThis.addEventListener = () => {};
const { algWarning, caseStats, choicesFor, pickCase } = await import('../js/trainer.js');
const { CASES, caseById } = await import('../js/algs.js');

test('the same case never comes twice in a row, unless it is the only one', () => {
  const pool = CASES.slice(0, 3);
  let last = null;
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const c = pickCase(pool, last);
    assert.notEqual(c.id, last);
    seen.add(c.id);
    last = c.id;
  }
  assert.equal(seen.size, 3);
  assert.equal(pickCase([CASES[0]], CASES[0].id), CASES[0]);
  assert.equal(pickCase([], null), null);
});

test('four different choices from one set, with the answer anywhere', () => {
  const places = new Set();
  for (let i = 0; i < 300; i++) {
    const answer = CASES[i % CASES.length];
    const choices = choicesFor(answer);
    assert.equal(new Set(choices).size, 4);
    assert.ok(choices.every((c) => c.set === answer.set));
    places.add(choices.indexOf(answer));
  }
  assert.deepEqual([...places].sort(), [0, 1, 2, 3]);
});

test('drill times and recognition results stay apart', () => {
  const drill = (ms) => ({ kind: 'drill', ms, correct: true });
  const seen = (correct) => ({ kind: 'recognition', ms: 100, correct });
  const s = caseStats([drill(1239), seen(true), drill(2000), seen(false), seen(true), seen(true)]);
  assert.deepEqual([s.count, s.best, s.mean, s.ao12, s.accuracy], [2, 123, 162, null, 0.75]);
  assert.equal(caseStats([]).mean, null);
  const twelve = caseStats([900, ...Array(10).fill(1000), 9000].map(drill));
  assert.equal(twelve.ao12, 100);
  assert.deepEqual(twelve.lastFive, [100, 100, 100, 100, 900]);
});

test('edited algs are checked against the case', () => {
  const t = caseById.get('pll-t');
  assert.deepEqual(algWarning(`${t.alg} U2`, t), {});
  assert.match(algWarning(`y ${t.alg}`, t).text, /another angle/);
  assert.match(algWarning("R U R' U'", t).text, /doesn’t solve T perm/);
  assert.ok(algWarning('R U Q', t).fatal);
  assert.ok(algWarning('', t).fatal);
});
