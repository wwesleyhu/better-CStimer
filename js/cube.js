// 54-sticker cube. A state is an array of 54 face letters in URFDLB order, each
// face read row by row: the same layout min2phase uses for its facelet strings.
// Every move is a fixed permutation, derived once from 3D sticker positions.

const FACES = 'URFDLB';

// Position (x right, y up, z towards you) and outward normal of every sticker.
const STICKERS = [];
const LAYOUT = {
  U: (r, c) => [c - 1, 1, r - 1, 0, 1, 0],
  R: (r, c) => [1, 1 - r, 1 - c, 1, 0, 0],
  F: (r, c) => [c - 1, 1 - r, 1, 0, 0, 1],
  D: (r, c) => [c - 1, -1, 1 - r, 0, -1, 0],
  L: (r, c) => [-1, 1 - r, c - 1, -1, 0, 0],
  B: (r, c) => [1 - c, 1 - r, -1, 0, 0, -1],
};
for (const face of FACES) {
  for (let i = 0; i < 9; i++) STICKERS.push(LAYOUT[face](Math.floor(i / 3), i % 3));
}
const INDEX = new Map(STICKERS.map((s, i) => [s.join(), i]));

// Quarter turns, clockwise seen from the positive end of each axis.
const TURN = {
  x: ([x, y, z]) => [x, z, -y],
  y: ([x, y, z]) => [-z, y, x],
  z: ([x, y, z]) => [y, -x, z],
};

// Move letter: [axis, layers it moves, quarter turns]
const MOVES = {
  U: ['y', [1], 1], D: ['y', [-1], 3], E: ['y', [0], 3],
  R: ['x', [1], 1], L: ['x', [-1], 3], M: ['x', [0], 3],
  F: ['z', [1], 1], B: ['z', [-1], 3], S: ['z', [0], 1],
  u: ['y', [0, 1], 1], d: ['y', [-1, 0], 3],
  r: ['x', [0, 1], 1], l: ['x', [-1, 0], 3],
  f: ['z', [0, 1], 1], b: ['z', [-1, 0], 3],
  x: ['x', [-1, 0, 1], 1], y: ['y', [-1, 0, 1], 1], z: ['z', [-1, 0, 1], 1],
};

const compose = (first, second) => second.map((i) => first[i]);

// PERMS[letter][quarter turns]: for each position, where its new sticker comes from.
const PERMS = {};
for (const [name, [axis, layers, turns]] of Object.entries(MOVES)) {
  const at = 'xyz'.indexOf(axis);
  const quarter = STICKERS.map((_, i) => i);
  STICKERS.forEach((s, from) => {
    if (!layers.includes(s[at])) return;
    const to = [...TURN[axis](s.slice(0, 3)), ...TURN[axis](s.slice(3))].map((n) => n + 0);
    quarter[INDEX.get(to.join())] = from;
  });
  const powers = [STICKERS.map((_, i) => i)];
  for (let i = 1; i < 4; i++) powers.push(compose(powers[i - 1], quarter));
  PERMS[name] = [0, 1, 2, 3].map((n) => powers[(n * turns) % 4]);
}

export const SOLVED = Object.freeze([...FACES].flatMap((f) => Array(9).fill(f)));

/** Turns alg text into [letter, quarter turns] pairs. Throws on anything unreadable. */
export function parseAlg(text) {
  const clean = text.replace(/[’‘`´′]/g, "'").replace(/[()[\]\s]+/g, ' ').trim();
  const moves = [];
  const token = /\s*(?:([URFDLB])w|([URFDLBurfdlbMESxyz]))([23]?)('?)/y;
  while (token.lastIndex < clean.length) {
    const start = token.lastIndex;
    const m = token.exec(clean);
    if (!m) throw new Error(`Can't read “${clean.slice(start).trim().split(' ')[0]}”`);
    const turns = Number(m[3] || 1);
    moves.push([m[1] ? m[1].toLowerCase() : m[2], m[4] ? 4 - turns : turns]);
  }
  return moves;
}

export const invert = (moves) => moves.map(([m, n]) => [m, 4 - n]).reverse();

export const formatAlg = (moves) => moves.map(([m, n]) => m + ['', '', '2', "'"][n]).join(' ');

/** Applies an alg (text or parsed moves) and returns a new state. */
export function apply(state, alg) {
  const moves = typeof alg === 'string' ? parseAlg(alg) : alg;
  return moves.reduce((s, [m, n]) => PERMS[m][n].map((i) => s[i]), state);
}

const ROTATIONS = ['', 'x', 'x2', "x'", 'z', "z'"]
  .flatMap((a) => ['', 'y', 'y2', "y'"].map((b) => parseAlg(`${a} ${b}`)));

/** Rotates the whole cube so the centers are home. Lets algs end in any orientation. */
export function upright(state) {
  for (const rotation of ROTATIONS) {
    const turned = apply(state, rotation);
    if (turned[4] === 'U' && turned[22] === 'F') return turned;
  }
  throw new Error('Not a cube');
}

/** First two layers solved, for a state that is already upright. */
export const f2lSolved = (state) => state.every((c, i) => {
  const row = Math.floor((i % 9) / 3);
  return i < 9 || (i < 27 || i > 35 ? row === 0 : false) || c === SOLVED[i];
});

const isSolved = (state) => state.every((c, i) => c === SOLVED[i]);

function reached(state, set) {
  const s = upright(state);
  if (set === 'oll') return f2lSolved(s) && s.slice(0, 9).every((c) => c === 'U');
  return [0, 1, 2, 3].some((n) => isSolved(apply(s, [['U', n]])));
}

/**
 * The state an alg turns into `after` (solved by default). Algs may end with the
 * cube rotated, so this finds the starting state whose centers are home.
 */
export function caseState(alg, after = SOLVED) {
  const undo = invert(parseAlg(alg));
  for (const rotation of ROTATIONS) {
    const start = apply(apply(after, rotation), undo);
    if (start[4] === 'U' && start[22] === 'F') return start;
  }
  throw new Error('Not a cube');
}

/**
 * Does an alg solve a case, allowing for a final top-layer turn?
 * Returns '' when it does, a rotation such as "y2" when it only would from
 * another angle, or null when it doesn't.
 */
export function checkAlg(alg, state, set) {
  const moves = parseAlg(alg);
  for (const pre of ['', 'y', 'y2', "y'"]) {
    if (reached(apply(apply(state, pre), moves), set)) return pre;
  }
  return null;
}

// Last-layer pieces: a spot on the top face, then its side stickers.
const LL_PIECES = [
  [0, 36, 47], [1, 46], [2, 45, 11], [5, 10], [8, 9, 20], [7, 19], [6, 18, 38], [3, 37],
];

/**
 * Where last-layer pieces travel, as [from, to] spots on the top face (0–8).
 * A PLL is only defined up to a top-layer turn. Alg sheets draw the turn that
 * leaves the most pieces in place and, for G perms, two cycles of three.
 */
export function pllArrows(state) {
  const colors = (cube, piece) => piece.slice(1).map((i) => cube[i]).sort().join('');
  const home = new Map(LL_PIECES.map((p, i) => [colors(SOLVED, p), i]));
  let best = null;
  for (let turn = 0; turn < 8; turn += 2) {
    const arrows = [];
    LL_PIECES.forEach((piece, i) => {
      const to = (home.get(colors(state, piece)) + turn) % 8;
      if (to !== i) arrows.push([piece[0], LL_PIECES[to][0]]);
    });
    const cost = arrows.length * 10 + longestCycle(arrows);
    if (!best || cost < best.cost) best = { arrows, cost };
  }
  return best.arrows;
}

function longestCycle(arrows) {
  const next = new Map(arrows);
  return Math.max(0, ...arrows.map(([start]) => {
    let length = 1;
    for (let at = next.get(start); at !== start; at = next.get(at)) length++;
    return length;
  }));
}
