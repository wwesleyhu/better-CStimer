// The 21 PLL and 57 OLL cases with a common alg for each. OLL numbers and
// groups follow the standard numbering used by published alg sheets.
// Algs end without the last top-layer turn, since that turn depends on the solve.

const entry = (set, key, name, group, alg) =>
  ({ id: `${set}-${key.toLowerCase()}`, set, name, group, alg });

const pll = (group, cases) =>
  Object.entries(cases).map(([key, alg]) => entry('pll', key, `${key} perm`, group, alg));

const oll = (group, cases) =>
  Object.entries(cases).map(([n, alg]) => entry('oll', n, `OLL ${n}`, group, alg));

export const CASES = Object.freeze([
  ...pll('Edges only', {
    Ua: "M2 U M U2 M' U M2",
    Ub: "M2 U' M U2 M' U' M2",
    H: 'M2 U M2 U2 M2 U M2',
    Z: "M' U M2 U M2 U M' U2 M2",
  }),
  ...pll('Corners only', {
    Aa: "x R' U R' D2 R U' R' D2 R2 x'",
    Ab: "x R2 D2 R U R' D2 R U' R x'",
    E: "x' R U' R' D R U R' D' R U R' D R U' R' D' x",
  }),
  ...pll('Adjacent corners', {
    F: "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R",
    Ja: "R' U L' U2 R U' R' U2 R L",
    Jb: "R U R' F' R U R' U' R' F R2 U' R'",
    Ra: "R U' R' U' R U R D R' U' R D' R' U2 R'",
    Rb: "R' U2 R U2 R' F R U R' U' R' F' R2",
    T: "R U R' U' R' F R2 U' R' U' R U R' F'",
  }),
  ...pll('Diagonal corners', {
    Na: "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'",
    Nb: "R' U R U' R' F' U' F R U R' F R' F' R U' R",
    V: "R' U R' U' y R' F' R2 U' R' U R' F R F",
    Y: "F R U' R' U' R U R' F' R U R' U' R' F R F'",
  }),
  ...pll('G perms', {
    Ga: "R2 U R' U R' U' R U' R2 U' D R' U R D'",
    Gb: "R' U' R U D' R2 U R' U R U' R U' R2 D",
    Gc: "R2 U' R U' R U R' U R2 U D' R U' R' D",
    Gd: "R U R' U' D R2 U' R U' R' U R' U R2 D'",
  }),

  ...oll('Edges solved', {
    21: "R U2 R' U' R U R' U' R U' R'",
    22: "R U2 R2 U' R2 U' R2 U2 R",
    23: "R2 D R' U2 R D' R' U2 R'",
    24: "r U R' U' r' F R F'",
    25: "F' r U R' U' r' F R",
    26: "R U2 R' U' R U' R'",
    27: "R U R' U R U2 R'",
  }),
  ...oll('Corners solved', {
    28: "r U R' U' M U R U' R'",
    57: "R U R' U' M' U R U' r'",
  }),
  ...oll('T shapes', {
    33: "R U R' U' R' F R F'",
    45: "F R U R' U' F'",
  }),
  ...oll('Squares', {
    5: "r' U2 R U R' U r",
    6: "r U2 R' U' R U' r'",
  }),
  ...oll('C shapes', {
    34: "R U R2 U' R' F R U R U' F'",
    46: "R' U' R' F R F' U R",
  }),
  ...oll('W shapes', {
    36: "L' U' L U' L' U L U L F' L' F",
    38: "R U R' U R U' R' U' R' F R F'",
  }),
  ...oll('P shapes', {
    31: "R' U' F U R U' R' F' R",
    32: "S R U R' U' R' F R f'",
    43: "f' L' U' L U f",
    44: "f R U R' U' f'",
  }),
  ...oll('Lines', {
    51: "f R U R' U' R U R' U' f'",
    52: "R U R' U R U' B U' B' R'",
    55: "R' F R U R U' R2 F' R2 U' R' U R U R'",
    56: "r' U' r U' R' U R U' R' U R r' U r",
  }),
  ...oll('Fish', {
    9: "R U R' U' R' F R2 U R' U' F'",
    10: "R U R' U R' F R F' R U2 R'",
    35: "R U2 R2 F R F' R U2 R'",
    37: "F R U' R' U' R U R' F'",
  }),
  ...oll('Knight moves', {
    13: "F U R U' R2 F' R U R U' R'",
    14: "R' F R U R' F' R F U' F'",
    15: "r' U' r R' U' R U r' U r",
    16: "r U r' R U R' U' r U' r'",
  }),
  ...oll('Awkward', {
    29: "M U R U R' U' R' F R F' M'",
    30: "F R' F R2 U' R' U' R U R' F2",
    41: "R U R' U R U2 R' F R U R' U' F'",
    42: "R' U' R U' R' U2 R F R U R' U' F'",
  }),
  ...oll('L shapes', {
    47: "F' L' U' L U L' U' L U F",
    48: "F R U R' U' R U R' U' F'",
    49: "r U' r2 U r2 U r2 U' r",
    50: "r' U r2 U' r2 U' r2 U r'",
    53: "r' U' R U' R' U R U' R' U2 r",
    54: "r U R' U R U' R' U R U2 r'",
  }),
  ...oll('Lightning', {
    7: "r U R' U R U2 r'",
    8: "r' U' R U' R' U2 r",
    11: "r U R' U R' F R F' R U2 r'",
    12: "M' R' U' R U' R' U2 R U' M",
    39: "L F' L' U' L U F U' L'",
    40: "R' F R U R' U' F' U R",
  }),
  ...oll('Dots', {
    1: "R U2 R2 F R F' U2 R' F R F'",
    2: "F R U R' U' F' f R U R' U' f'",
    3: "f R U R' U' f' U' F R U R' U' F'",
    4: "f R U R' U' f' U F R U R' U' F'",
    17: "R U R' U R' F R F' U2 R' F R F'",
    18: "r U R' U R U2 r2 U' R U' R' U2 r",
    19: "M U R U R' U' M' R' F R F'",
    20: "M U R U R' U' M2 U R U' r'",
  }),
]);

export const caseById = new Map(CASES.map((c) => [c.id, c]));
