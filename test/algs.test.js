import test from 'node:test';
import assert from 'node:assert/strict';
import { CASES } from '../js/algs.js';
import { apply, caseState, checkAlg, f2lSolved } from '../js/cube.js';

const of = (set) => CASES.filter((c) => c.set === set);
const angles = (state) => ['', 'y', 'y2', "y'"].map((r) => apply(state, r));
const RING = 'FRBL';
const SIDES = [18, 19, 20, 9, 10, 11, 45, 46, 47, 36, 37, 38];

/** The same for every angle and top-layer turn of one case, different between cases. */
function fingerprint({ set, alg }) {
  return angles(caseState(alg)).map((s) => {
    if (set === 'oll') return s.map((c) => (c === 'U' ? 1 : 0)).join('');
    const colors = SIDES.map((i) => RING.indexOf(s[i]));
    return colors.map((c) => (c - colors[0] + 4) % 4).join('');
  }).sort()[0];
}

test('there are 21 PLL and 57 OLL cases with unique ids', () => {
  assert.equal(of('pll').length, 21);
  assert.equal(of('oll').length, 57);
  assert.equal(new Set(CASES.map((c) => c.id)).size, 78);
});

test('every alg keeps the first two layers and solves its own case', () => {
  for (const c of CASES) {
    const state = caseState(c.alg);
    assert.ok(f2lSolved(state), c.id);
    assert.equal(checkAlg(c.alg, state, c.set), '', c.id);
  }
});

test('PLLs only permute; OLLs are never already oriented', () => {
  const oriented = (c) => caseState(c.alg).slice(0, 9).every((x) => x === 'U');
  assert.ok(of('pll').every(oriented));
  assert.ok(!of('oll').some(oriented));
});

test('all cases are distinct', () => {
  assert.equal(new Set(of('pll').map(fingerprint)).size, 21);
  assert.equal(new Set(of('oll').map(fingerprint)).size, 57);
});

// Other algs for the same names, from the CubeSkills sheets (Zemdegs and Klise)
// and SpeedCubeDB. They catch a case filed under the wrong name, which the
// tests above can't.
const PUBLISHED = {
  'pll-ua': "R U' R U R U R U' R' U' R2",
  'pll-ub': "R2 U R U R' U' R' U' R' U R'",
  'pll-h': "M2 U' M2 U2 M2 U' M2",
  'pll-z': "M2 U M2 U M' U2 M2 U2 M' U2",
  'pll-aa': "y x' R2 D2 R' U' R D2 R' U R' x",
  'pll-ab': "y x' R U' R D2 R' U R D2 R2 x",
  'pll-e': "y R' U' R' D' R U' R' D R U R' D' R U R' D R2",
  'pll-f': "y R' U2 R' U' y R' F' R2 U' R' U R' F R U' F",
  'pll-ja': "y' L' U' L F L' U' L U L F' L2 U L U",
  'pll-jb': "R U2 R' U' R U2 L' U R' U' L",
  'pll-ra': "y' L U2 L' U2 L F' L' U' L U L F L2 U",
  'pll-rb': "R' U2 R' D' R U' R' D R U R U' R' U' R U'",
  'pll-t': "l b d' L' U' F U2 L' U' L' U L U' f' S M r u E U' R'",
  'pll-na': "z U R' D R2 U' R D' U R' D R2 U' R D' R' z'",
  'pll-nb': "R' U L' U2 R U' L R' U L' U2 R U' L U",
  'pll-v': "R' U R' U' R D' R' D R' U D' R2 U' R2 D R2",
  'pll-y': "F R' F R2 U' R' U' R U R' F' R U R' U' F'",
  'pll-ga': "R2 U R' U R' U' R U' R2 D U' R' U R D' U",
  'pll-gb': "F' U' F R2 u R' U R U' R u' R2",
  'pll-gc': "R2 U' R U' R U R' U R2 D' U R U' R' D U'",
  'pll-gd': "D' R U R' U' D R2 U' R U' R' U R' U R2 U",
  'oll-21': "y R U R' U R U' R' U R U2 R'",
  'oll-22': "f R U R' U' S' R U R' U' F'",
  'oll-23': "y2 R2 D' R U2 R' D R U2 R",
  'oll-24': "y R U R D R' U' R D' R2",
  'oll-25': "x R' U R D' R' U' R D x'",
  'oll-26': "y' R' U' R U' R' U2 R",
  'oll-27': "y' R' U2 R U R' U R",
  'oll-28': "r U R' U' r' R U R U' R'",
  'oll-57': "y R U' R' S' R U R' S",
  'oll-33': "y2 L' U' L U L F' L' F",
  'oll-45': "y R' F' U' F U R",
  'oll-5': "y2 l' U2 L U L' U l",
  'oll-6': "F U' R2 D R' U' R D' R2 U F'",
  'oll-34': "y f R f' U' r' U' R U M'",
  'oll-46': "R' F' U' F R U' R' U2 R",
  'oll-36': "R' U' R U' R' U R U l U' R' U x",
  'oll-38': "y F R U' R' S U' R U R' f'",
  'oll-31': "y S R U R' U' f' U' F",
  'oll-32': "R U B' U' R' U R B R'",
  'oll-43': "y R' U' F' U F R",
  'oll-44': "y2 F U R U' R' F'",
  'oll-51': "y2 F U R U' R' U R U' R' F'",
  'oll-52': "R' U' R U' R' U y' R' U R B",
  'oll-55': "y R' F U R U' R2 F' R2 U R' U' R",
  'oll-56': "r U r' U R U' R' U R U' R' r U' r'",
  'oll-9': "R' U' R y r U' r' U r U r'",
  'oll-10': "R U R' y R' F R U' R' F' R",
  'oll-35': "f R U R' U' f' R U R' U R U2 R'",
  'oll-37': "F R' F' R U R U' R'",
  'oll-13': "r U' r' U' r U r' y' R' U R",
  'oll-14': "r U R' U' r' F R2 U R' U' F'",
  'oll-15': "y2 l' U' l L' U' L U l' U l",
  'oll-16': "r U M U R' U' r U' r'",
  'oll-29': "y R U R' U' R U' R' F' U' F R U R'",
  'oll-30': "y' F U R U2 R' U' R U2 R' U' F'",
  'oll-41': "y2 F U R2 D R' U' R D' R2 F'",
  'oll-42': "y R' F R F' R' F R F' R U R' U' R U R'",
  'oll-47': "R' U' R' F R F' R' F R F' U R",
  'oll-48': "y2 f U R U' R' U R U' R' f'",
  'oll-49': "l U' l2 U l2 U l2 U' l",
  'oll-50': "y' R U2 R' U' R U' R' F R U R' U' F'",
  'oll-53': "y r' U2 R U R' U' R U R' U r",
  'oll-54': "y' r U2 R' U' R U R' U' R U' r'",
  'oll-7': "S' R U R' U R U2 R' U S",
  'oll-8': "y2 l' U' L U' L' U2 l",
  'oll-11': "r' R2 U R' U R U2 R' U M'",
  'oll-12': "y F R U R' U' F' U F R U R' U' F'",
  'oll-39': "F R U R' U' F' R' U' R U' R' U2 R",
  'oll-40': "y' f R' F' R U R U' R' S'",
  'oll-1': "y R U' R2 D' r U' r' D R2 U R'",
  'oll-2': "y r U r' U2 R U2 R' U2 r U' r'",
  'oll-3': "y R' F2 R2 U2 R' F R U2 R2 F2 R",
  'oll-4': "y' R' F2 R2 U2 R' F' R U2 R2 F2 R",
  'oll-17': "y2 F R' F' R U S' R U' R' S",
  'oll-18': "y R U2 R2 F R F' U2 M' U R U' r'",
  'oll-19': "y S' R U R' S U' R' F R F'",
  'oll-20': "r U R' U' M2 U R U' R' U' M'",
};

test('names match the published sheets', () => {
  assert.equal(Object.keys(PUBLISHED).length, 78);
  for (const c of CASES) {
    assert.equal(fingerprint({ set: c.set, alg: PUBLISHED[c.id] }), fingerprint(c), c.id);
  }
});
