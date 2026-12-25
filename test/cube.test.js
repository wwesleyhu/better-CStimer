import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOLVED, apply, caseState, checkAlg, f2lSolved, formatAlg, invert, parseAlg, pllArrows, upright,
} from '../js/cube.js';

const solved = (state) => state.join('') === SOLVED.join('');

test('every move has order four and undoes itself', () => {
  for (const m of 'URFDLBurfdlbMESxyz') {
    assert.ok(!solved(apply(SOLVED, m)), m);
    assert.ok(solved(apply(SOLVED, `${m} ${m}2 ${m}`)), m);
    assert.ok(solved(apply(SOLVED, `${m} ${m}'`)), m);
  }
});

test('wide moves, slices and rotations agree with face turns', () => {
  const same = (a, b) => assert.deepEqual(apply(SOLVED, a), apply(SOLVED, b), `${a} = ${b}`);
  same('r', "R M'"); same('l', 'L M'); same('u', "U E'"); same('d', 'D E');
  same('f', 'F S'); same('b', "B S'"); same('Rw', 'r');
  same('x', "R M' L'"); same('y', "U E' D'"); same('z', "F S B'");
  same("(R U R' U')", "R U R’ U’");
  same("R2'", 'R2');
});

test('sexy move has order six', () => {
  let s = SOLVED;
  for (let i = 1; i <= 6; i++) {
    s = apply(s, "R U R' U'");
    assert.equal(solved(s), i === 6);
  }
});

test('unreadable algs are refused', () => {
  assert.throws(() => parseAlg('R U Q'), /Q/);
  assert.throws(() => parseAlg('R4'), /4/);
  assert.throws(() => parseAlg("(R U)3"), /3/);
  assert.deepEqual(parseAlg(''), []);
  assert.equal(formatAlg(invert(parseAlg("RUR'U2"))), "U2 R U' R'");
});

test('algs that end rotated still count', () => {
  assert.ok(solved(upright(apply(SOLVED, "x y'"))));
  const v = "R' U R' U' y R' F' R2 U' R' U R' F R F";
  assert.equal(checkAlg(v, caseState(v), 'pll'), '');
});

test('alg check: solves, solves from another angle, or does not', () => {
  const sune = caseState("R U R' U R U2 R'");
  assert.ok(f2lSolved(sune));
  assert.equal(checkAlg("R U R' U R U2 R' U2", sune, 'oll'), '');
  assert.equal(checkAlg("y' R U R' U R U2 R'", sune, 'oll'), 'y');
  assert.equal(checkAlg("R U2 R' U' R U' R'", sune, 'oll'), null);
  assert.equal(checkAlg('', sune, 'oll'), null);
  // An OLL alg that breaks the first two layers is not a solution.
  assert.equal(checkAlg("R U R' U R U2 R' D", sune, 'oll'), null);
});

test('PLL arrows match the way each perm is drawn', () => {
  assert.equal(pllArrows(caseState('M2 U M2 U2 M2 U M2')).length, 4); // H: two edge swaps
  assert.equal(pllArrows(caseState("M2 U M U2 M' U M2")).length, 3); // Ua: one edge cycle
  const t = pllArrows(caseState("R U R' U' R' F R2 U' R' U' R U R' F'"));
  assert.deepEqual(t.map((a) => a.join('')).sort(), ['28', '35', '53', '82']); // T: 2 swaps
  const ga = pllArrows(caseState("R2 U R' U R' U' R U' R2 U' D R' U R D'"));
  assert.equal(ga.length, 6); // G: a corner cycle and an edge cycle, no swaps
  assert.ok(!ga.some(([a, b]) => ga.some(([c, d]) => a === d && b === c)));
});
