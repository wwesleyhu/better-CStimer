// The solve list and the stats panel.

import { TREND, distribution, trendGraph } from './draw.js';
import {
  MILESTONES, countLately, currentLevel, nextMilestone, nextPb, nextSolve, timeToTarget,
} from './forecast.js';
import { SIZES, formatSolve, formatTime, histogram } from './stats.js';
import { $, askTwice, el, formatDate, plural, tip } from './ui.js';

const PAGE = 200;

/** Newest solves first, 200 at a time. */
export class SolveList {
  /** @param on { open(solve, button), retry(solve), remove(solve) } */
  constructor(on) {
    this.list = $('solves');
    this.solves = [];
    this.shown = 0; // rows drawn
    this.newest = 0; // solves up to here have been drawn or are waiting further down
    this.list.addEventListener('scroll', () => {
      const { scrollTop, clientHeight, scrollHeight } = this.list;
      if (scrollTop + clientHeight > scrollHeight - 600) this.#more();
    });
    this.list.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      const solve = button && this.solves.find((s) => s.id === button.closest('li').dataset.id);
      if (!solve) return;
      if (button.dataset.act === 'remove') askTwice(button, 'Delete?', () => on.remove(solve));
      else on[button.dataset.act](solve, button);
    });
  }

  #row(index) {
    const solve = this.solves[index];
    return el('li', { 'data-id': solve.id },
      el('button', { class: 'open', 'data-act': 'open' },
        el('span', { class: 'n' }, String(index + 1)),
        el('span', {}, formatSolve(solve)),
        solve.retry && el('small', {}, 'retry')),
      solve.scramble && el('button', { class: 'icon', 'data-act': 'retry', title: 'Retry this scramble', 'aria-label': 'Retry this scramble' }, '↻'),
      el('button', { class: 'icon', 'data-act': 'remove', title: 'Delete', 'aria-label': 'Delete' }, '×'));
  }

  #more() {
    const until = Math.min(this.newest, this.shown + PAGE);
    const rows = [];
    for (; this.shown < until; this.shown++) rows.push(this.#row(this.newest - 1 - this.shown));
    this.list.append(...rows);
  }

  #hint() { $('no-solves').hidden = this.solves.length > 0; }

  /** Draws the whole list again, keeping the scroll position if asked. */
  render(solves, keepScroll = false) {
    const { scrollTop } = this.list;
    const pages = keepScroll ? Math.max(1, Math.ceil(this.shown / PAGE)) : 1;
    this.solves = solves;
    this.shown = 0;
    this.newest = solves.length;
    this.list.replaceChildren();
    for (let i = 0; i < pages; i++) this.#more();
    this.list.scrollTop = keepScroll ? scrollTop : 0;
    this.#hint();
  }

  /** Adds every solve made since the last draw on top. */
  added() {
    for (; this.newest < this.solves.length; this.newest++, this.shown++) {
      this.list.prepend(this.#row(this.newest));
    }
    this.list.scrollTop = 0;
    this.#hint();
  }

  /** Redraws one solve's row. */
  changed(solve) {
    const index = this.solves.indexOf(solve);
    this.list.children[this.newest - 1 - index]?.replaceWith(this.#row(index));
  }
}

/* ---------- stats panel ---------- */

const twoDigits = (n) => Math.round(Number(Math.max(1, n).toPrecision(2)));
const rounded = (n) => twoDigits(n).toLocaleString();
const span = (low, high) => (high === null ? `${rounded(low)}, or much longer` : `${rounded(low)}–${rounded(high)}`);

/** 1000 → "sub-10", 9000 → "sub-1:30", 1150 → "sub-11.50" */
const sub = (t, capital) => `${capital ? 'S' : 's'}ub-${formatTime(t).replace(/\.00$/, '')}`;

const percent = (p) => (p > 0 && p < 0.001 ? 'under 0.1%' : `${(p * 100).toFixed(p < 0.095 && p > 0 ? 1 : 0)}%`);

const MESSAGES = {
  reached: 'Target reached',
  few: 'Not enough data yet',
  dnf: 'The current ao100 is a DNF',
  flat: 'No clear improvement right now',
  far: 'Too far ahead to predict',
};

/** A timeToTarget result in words. */
function describe(r) {
  if (MESSAGES[r.status]) return [MESSAGES[r.status]];
  const lines = [`About ${rounded(r.solves)} more solves (${span(r.fast, r.slow)})`];
  if (r.status === 'ok') {
    const days = (n) => (n === null ? null : n / r.perDay);
    lines.push(`About ${rounded(days(r.solves))} days at your recent pace (${span(days(r.fast), days(r.slow))})`);
  }
  return lines;
}

/** The stats column. With large set it fills the window and shows more. */
export class StatsPanel {
  large = false;

  constructor() {
    this.trend = $('trend');
    this.trend.addEventListener('pointermove', (e) => this.#hoverTrend(e));
    this.trend.addEventListener('pointerleave', (e) => this.#hoverTrend(e, true));
    $('distribution').addEventListener('pointermove', (e) => this.#hoverBar(e));
    $('distribution').addEventListener('pointerleave', (e) => tip(e));
    // A finger shows values as soon as it lands, and can slide along to others.
    for (const [id, show] of [['trend', (e) => this.#hoverTrend(e)], ['distribution', (e) => this.#hoverBar(e)]]) {
      $(id).addEventListener('pointerdown', (e) => {
        if (e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
        show(e);
      });
    }
  }

  render(stats, session) {
    this.stats = stats;
    this.lately = countLately(stats.solves);
    this.level = currentLevel(stats);
    this.auto = this.level === null ? null : nextMilestone(this.level);
    this.#bests();
    this.#target(session);
    this.#graphs();
    this.#next(session);
    this.#nextPb();
    this.#milestones();
    $('pb-box').hidden = !stats.pbs.length;
    $('pbs').tBodies[0].replaceChildren(...stats.pbs.toReversed().map((pb) => el('tr', {},
      el('td', {}, formatDate(pb.at)),
      el('td', {}, formatTime(pb.time)),
      el('td', { class: 'muted' }, pb.gain === null ? '' : `−${formatTime(pb.gain)}`))));
  }

  #bests() {
    const { stats } = this;
    const rows = [['single', stats.current, stats.best],
      ...SIZES.map((n) => [`ao${n}`, stats.ao(n).current, stats.ao(n).best])];
    $('bests').tBodies[0].replaceChildren(...rows.map((row) => el('tr', {},
      row.map((cell, i) => el('td', {}, i ? formatTime(cell) : cell)))));
    const { deviation } = stats;
    fill($('summary'), [
      ['Solves', stats.count.toLocaleString()],
      ['Mean', formatTime(stats.mean)],
      ['Standard deviation', deviation === null ? '–' : (deviation / 100).toFixed(2)],
    ]);
  }

  #target({ targetMs }) {
    const { stats, auto } = this;
    const automatic = targetMs === null;
    const target = automatic ? auto : targetMs / 10;
    $('target').placeholder = auto === null ? 'Auto' : formatTime(auto);
    $('target-auto').hidden = automatic || auto === null;
    $('target-auto').textContent = auto === null ? '' : `Use ${sub(auto)}`;
    const averages = stats.ao(100);
    const { current } = averages;
    const known = Number.isFinite(current) && target !== null;
    $('progress').hidden = !known;
    if (known) {
      const first = averages.values.find(Number.isFinite);
      const done = current < target ? 1 : first > current ? (first - current) / (first - target) : 0;
      $('progress').title = `Started at ${formatTime(first)}`;
      $('progress').firstElementChild.style.width = `${done * 100}%`;
    }
    const lines = [];
    if (target === null) {
      lines.push(this.level === null ? 'A target appears once you have an ao5.' : 'Past every milestone. Set your own target.');
    } else {
      const r = timeToTarget(stats.times, current, target, this.lately);
      lines.push(sub(target, true) + (known && r.status !== 'reached' ? `: ${formatTime(current - target)} to go` : ''));
      lines.push(...describe(r));
    }
    $('estimate').replaceChildren(...lines.map((line, i) => el('p', { class: i > 0 && 'muted' }, line)));
  }

  /** Barriers crossed since the first ao100, and the next three with estimates. */
  #milestones() {
    const { stats, large } = this;
    const { values, current } = stats.ao(100);
    const first = values.find(Number.isFinite);
    const known = large && Number.isFinite(current);
    const rows = [];
    let ahead = 0;
    for (const m of known ? MILESTONES : []) {
      if (m > first) continue;
      const crossed = values.findIndex((v) => v !== null && v < m);
      if (crossed < 0 && ++ahead > 3) break;
      let when = `reached ${crossed < 0 ? '' : formatDate(stats.solves[crossed].at)}`;
      if (crossed < 0) {
        const r = timeToTarget(stats.times, current, m, this.lately);
        when = r.solves ? `about ${rounded(r.solves)} solves` : ahead === 1 ? MESSAGES[r.status] : '–';
      }
      rows.push(el('tr', {}, el('td', {}, sub(m, true)), el('td', { class: crossed < 0 && 'muted' }, when)));
    }
    $('milestones-box').hidden = !rows.length;
    $('milestones').tBodies[0].replaceChildren(...rows);
  }

  #graphs() {
    const { stats, large } = this;
    // Shown first, so a large graph can be drawn at the size it will have.
    $('trend-box').hidden = $('distribution-box').hidden = stats.finished < 2;
    const width = (box) => (large && box.clientWidth) || 288;
    const plot = width(this.trend);
    this.size = [plot, !large ? 152 : plot < 600 ? 240 : 320];
    this.trend.innerHTML = trendGraph(stats, ...this.size) ?? '';
    this.hist = histogram(stats.times, large ? 20 : 14);
    $('distribution').innerHTML = this.hist
      ? distribution(this.hist, width($('distribution')), large ? 200 : 112) : '';
  }

  #next({ subXMs }) {
    const goal = subXMs === null ? this.auto : subXMs / 10;
    const next = nextSolve(this.stats.times, goal);
    $('subx').placeholder = this.auto === null ? 'Auto' : formatTime(this.auto);
    fill($('next'), next ? [
      ['Next solve', `about ${formatTime(next.middle)}`],
      ['Likely range', `${formatTime(next.low)}–${formatTime(next.high)}`],
    ] : [['Next solve', 'After 10 solves']]);
    $('chance').textContent = next && next.chance !== null ? percent(next.chance) : '';
  }

  #nextPb() {
    const { stats } = this;
    const pb = nextPb(stats.times, stats.best);
    const pairs = [];
    if (!pb) {
      pairs.push(['Next PB', stats.count < 100 ? 'After 100 solves' : 'Not enough data yet']);
    } else if (pb.solves === null) {
      pairs.push(['Next PB', 'Too far ahead to predict']);
    } else {
      pairs.push(['Next PB', `about ${formatTime(pb.time)}`],
        ['Even odds within', plural(twoDigits(pb.solves), 'solve')],
        ['Likely between', span(pb.fast, pb.slow)]);
      if (this.lately) pairs.push(['At your recent pace', plural(twoDigits(pb.solves * 14 / this.lately), 'day')]);
    }
    if (pb) pairs.push(['Chance next solve is a PB', percent(pb.chance)]);
    fill($('next-pb'), pairs);
  }

  #hoverTrend(e, leave) {
    const cross = this.trend.querySelector('.cross');
    if (!cross) return;
    if (leave) {
      cross.setAttribute('d', '');
      tip(e);
      return;
    }
    const { stats } = this;
    const [width, height] = this.size;
    const { left, right, top, bottom, most } = TREND;
    const shown = Math.min(stats.count, most);
    const box = this.trend.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * width;
    const plot = width - left - right;
    const i = Math.max(0, Math.min(shown - 1, Math.round(((x - left) / plot) * (shown - 1))));
    const index = stats.count - shown + i;
    cross.setAttribute('d', `M${left + (i * plot) / (shown - 1)} ${top}V${height - bottom}`);
    const row = (value, name) => value !== null && [formatTime(value), name, name === 'single' ? 'dot' : name];
    tip(e, `Solve ${(index + 1).toLocaleString()}`, [
      row(stats.times[index], 'single'),
      row(stats.ao(12).values[index], 'ao12'),
      row(stats.ao(100).values[index], 'ao100'),
    ].filter(Boolean));
  }

  #hoverBar(e) {
    const i = Number(e.target.closest('[data-i]')?.dataset.i ?? NaN);
    if (Number.isNaN(i)) {
      tip(e);
      return;
    }
    const { start, width, bins, overflow } = this.hist;
    const from = start + i * width;
    const open = overflow && i === bins.length - 1;
    tip(e, open ? `${formatTime(from)} and up` : `${formatTime(from)}–${formatTime(from + width - 1)}`,
      [[plural(bins[i], 'solve'), '']]);
  }
}

function fill(dl, pairs) {
  dl.replaceChildren(...pairs.flatMap(([name, value]) => [el('dt', {}, name), el('dd', {}, value)]));
}
