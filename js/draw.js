// SVG for the graphs, cube net and case diagrams. Every function returns markup
// built only from numbers and fixed names, so none of it needs escaping.

import { caseState, pllArrows } from './cube.js';
import { formatTime } from './stats.js';

const round = (n) => Math.round(n * 10) / 10;
const svg = (w, h, body, label) => `<svg viewBox="0 0 ${w} ${h}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${body}</svg>`;
const sticker = (x, y, w, h, color) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" class="st ${color}"/>`;

/* ---------- cube ---------- */

const NET = { U: [3, 0], L: [0, 3], F: [3, 3], R: [6, 3], B: [9, 3], D: [3, 6] };

/** Unfolded cube, white on top and green in front. */
export function cubeNet(state) {
  let body = '';
  [...'URFDLB'].forEach((face, f) => {
    const [col, row] = NET[face];
    for (let i = 0; i < 9; i++) {
      const x = (col + (i % 3)) * 11 + col;
      const y = (row + Math.floor(i / 3)) * 11 + row;
      body += sticker(x, y, 10, 10, `c-${state[f * 9 + i]}`);
    }
  });
  return svg(141, 107, body, 'Scrambled cube, unfolded');
}

// Cases are drawn with yellow on top, so the cube is flipped left to right.
const FLIPPED = { U: 'D', D: 'U', L: 'R', R: 'L', F: 'F', B: 'B' };
const CELL = 22;
const RIM = 8; // space for the side stickers
const SIDES = [
  [47, 0, -1], [46, 1, -1], [45, 2, -1], [9, 3, 0], [10, 3, 1], [11, 3, 2],
  [18, 0, 3], [19, 1, 3], [20, 2, 3], [36, -1, 0], [37, -1, 1], [38, -1, 2],
];

/** Last layer from above: top-color stickers for OLL, side colors for PLL. */
export function caseDiagram({ set, alg }, arrows = true) {
  const state = caseState(alg);
  const size = RIM * 2 + CELL * 3;
  const color = (i) => (set === 'pll' || state[i] === 'U' ? `c-${FLIPPED[state[i]]}` : 'off');
  const at = (n) => RIM + n * CELL;
  let body = '';
  for (let i = 0; i < 9; i++) {
    body += sticker(at(i % 3) + 1, at(Math.floor(i / 3)) + 1, CELL - 2, CELL - 2, color(i));
  }
  for (const [i, col, row] of SIDES) {
    if (set === 'oll' && state[i] !== 'U') continue;
    const flat = row === -1 || row === 3;
    const x = flat ? at(col) + 1 : col < 0 ? 1 : size - RIM + 1;
    const y = flat ? (row < 0 ? 1 : size - RIM + 1) : at(row) + 1;
    body += sticker(x, y, flat ? CELL - 2 : RIM - 2, flat ? RIM - 2 : CELL - 2, color(i));
  }
  if (set === 'pll' && arrows) body += arrowMarks(pllArrows(state), (n) => at(n) + CELL / 2);
  return svg(size, size, body);
}

function arrowMarks(moves, center) {
  const all = new Set(moves.map((m) => m.join()));
  let lines = '';
  let heads = '';
  for (const [from, to] of moves) {
    const swap = all.has(`${to},${from}`);
    const [x1, y1, x2, y2] = [from % 3, Math.floor(from / 3), to % 3, Math.floor(to / 3)].map(center);
    const length = Math.hypot(x2 - x1, y2 - y1);
    const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
    const inset = 4;
    const [tx, ty] = [x2 - ux * inset, y2 - uy * inset];
    const [bx, by] = [tx - ux * 7, ty - uy * 7];
    heads += `M${round(tx)} ${round(ty)}L${round(bx - uy * 3.5)} ${round(by + ux * 3.5)}L${round(bx + uy * 3.5)} ${round(by - ux * 3.5)}Z`;
    const back = swap ? inset + 6 : inset;
    lines += `M${round(x1 + ux * back)} ${round(y1 + uy * back)}L${round(bx)} ${round(by)}`;
  }
  return `<path class="arrow" d="${lines}"/><path class="head" d="${heads}"/>`;
}

/* ---------- graphs ---------- */

const STEPS = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 3000, 6000, 12000, 30000, 60000, 120000, 360000];
const axisLabel = (t) => (t >= 6000 ? formatTime(t).replace(/\.00$/, '') : String(t / 100));

/** Space around the plot, and the most solves drawn. */
export const TREND = { left: 32, right: 4, top: 8, bottom: 18, most: 1000 };

/** Singles as dots with ao12 and ao100 lines, over the last 1,000 solves. */
export function trendGraph(stats, width, height) {
  const from = Math.max(0, stats.count - TREND.most);
  const times = stats.times.slice(from);
  const finished = Float64Array.from(times.filter(Number.isFinite)).sort();
  if (finished.length < 2) return null;
  const { left, right, top, bottom } = TREND;

  // Pops would flatten everything else, so the slowest 2% sit on the top edge.
  const low = finished[0];
  const high = Math.max(finished[Math.ceil(finished.length * 0.98) - 1], low + 20);
  const step = STEPS.find((s) => (high - low) / s <= (height > 200 ? 7 : 4)) ?? high;
  const y0 = Math.floor(low / step) * step;
  const y1 = Math.ceil(high / step) * step;
  const x = (i) => left + (i * (width - left - right)) / (times.length - 1);
  const y = (t) => top + (1 - (Math.min(t, y1) - y0) / (y1 - y0)) * (height - top - bottom);

  let grid = '';
  for (let t = y0; t <= y1; t += step) {
    grid += `<path class="grid" d="M${left} ${round(y(t))}H${width - right}"/><text x="${left - 6}" y="${round(y(t) + 3.5)}" text-anchor="end">${axisLabel(t)}</text>`;
  }
  const dots = times.map((t, i) => (Number.isFinite(t) ? `M${round(x(i))} ${round(y(t))}h0` : '')).join('');
  const line = (values) => {
    let d = '';
    let pen = false;
    for (let i = 0; i < times.length; i++) {
      const v = values[from + i];
      const ok = v !== null && Number.isFinite(v);
      if (ok) d += `${pen ? 'L' : 'M'}${round(x(i))} ${round(y(v))}`;
      pen = ok;
    }
    return d;
  };
  return svg(width, height, `${grid}
    <text x="${left}" y="${height - 3}">${(from + 1).toLocaleString()}</text>
    <text x="${width - right}" y="${height - 3}" text-anchor="end">${stats.count.toLocaleString()}</text>
    <path class="dots${times.length > 300 ? ' small' : ''}" d="${dots}"/>
    <path class="line ao12" d="${line(stats.ao(12).values)}"/>
    <path class="line ao100" d="${line(stats.ao(100).values)}"/>
    <path class="cross" d=""/>`, 'Solve times with ao12 and ao100 lines');
}

/** Histogram columns. Each is a <g data-i> so the pointer can find its bin. */
export function distribution(hist, width, height) {
  const base = height - 18;
  const slot = width / hist.bins.length;
  const bar = Math.min(24, slot - 2);
  const most = Math.max(...hist.bins);
  let body = `<path class="grid" d="M0 ${base + 0.5}H${width}"/>`;
  hist.bins.forEach((count, i) => {
    const h = count ? Math.max(2, (count / most) * (base - 8)) : 0;
    const x = round(i * slot + (slot - bar) / 2);
    const r = Math.min(3, h);
    body += `<g data-i="${i}"><rect x="${round(i * slot)}" width="${round(slot)}" height="${base}" class="hit"/>`
      + (h ? `<path class="bar" d="M${x} ${base}v${round(r - h)}q0 ${-r} ${r} ${-r}h${round(bar - 2 * r)}q${r} 0 ${r} ${r}v${round(h - r)}z"/>` : '') + '</g>';
  });
  const every = Math.max(1, Math.ceil(hist.bins.length / 5));
  for (let i = 0; i < hist.bins.length; i += every) {
    const x = Math.max(1, i * slot);
    body += `<text x="${round(x)}" y="${height - 3}" ${i ? 'text-anchor="middle"' : ''}>${axisLabel(hist.start + i * hist.width)}</text>`;
  }
  return svg(width, height, body, 'How often each time comes up');
}
