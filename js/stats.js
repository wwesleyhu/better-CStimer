// Averages, PBs and time formatting. Times here are whole hundredths of a second
// and DNF is Infinity, so it sorts last and spreads through any sum.

export const SIZES = [5, 12, 50, 100];
const DNF = Infinity;

/** A solve's result in hundredths, penalty included. */
export const result = (solve) =>
  (solve.penalty < 0 ? DNF : Math.floor((solve.ms + solve.penalty) / 10));

/** Solves dropped from each end of an average. */
export const trim = (size) => Math.ceil(size * 0.05);

/** Average of a full list of results, by the ao5/ao12/ao50/ao100 rules. */
export function average(times) {
  const cut = trim(times.length);
  const kept = times.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0)).slice(cut, times.length - cut);
  return Math.round(kept.reduce((sum, t) => sum + t, 0) / kept.length);
}

/** Position of the first item in a sorted list that is not below the value. */
function lowerBound(sorted, value) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < value) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/** An average over the last `size` results, updated one result at a time. */
class Rolling {
  constructor(size) {
    this.size = size;
    this.sorted = [];
    this.values = []; // the average after each result, or null before there are enough
    this.best = null;
  }

  push(times) {
    const { size, sorted } = this;
    const t = times[times.length - 1];
    if (sorted.length === size) sorted.splice(lowerBound(sorted, times[times.length - 1 - size]), 1);
    sorted.splice(lowerBound(sorted, t), 0, t);
    if (sorted.length < size) {
      this.values.push(null);
      return;
    }
    const cut = trim(size);
    let sum = 0;
    for (let i = cut; i < size - cut; i++) sum += sorted[i];
    const value = Math.round(sum / (size - 2 * cut));
    this.values.push(value);
    if (this.best === null || value < this.best) this.best = value;
  }

  get current() { return this.values.at(-1) ?? null; }
}

/**
 * Everything the panel shows about one session. Retries are left out entirely.
 * push() adds one solve without revisiting the rest; edits rebuild the object.
 */
export class SessionStats {
  constructor(solves = []) {
    this.solves = []; // counted solves
    this.times = []; // their results
    this.averages = SIZES.map((size) => new Rolling(size));
    this.pbs = []; // { id, at, time, gain }
    this.best = null;
    this.finished = 0; // solves that aren't DNFs
    this.sum = 0;
    this.squares = 0;
    for (const solve of solves) this.push(solve);
  }

  /** Adds a solve. Returns true if it beat an earlier best single. */
  push(solve) {
    if (solve.retry) return false;
    const t = result(solve);
    this.solves.push(solve);
    this.times.push(t);
    for (const avg of this.averages) avg.push(this.times);
    if (t === DNF) {
      this.best ??= DNF;
      return false;
    }
    this.finished++;
    this.sum += t;
    this.squares += t * t;
    if (this.best !== null && t >= this.best) return false;
    const last = this.pbs.at(-1);
    this.pbs.push({ id: solve.id, at: solve.at, time: t, gain: last ? last.time - t : null });
    this.best = t;
    return Boolean(last);
  }

  get count() { return this.times.length; }
  get current() { return this.times.at(-1) ?? null; }

  ao(size) { return this.averages[SIZES.indexOf(size)]; }

  get mean() { return this.finished ? Math.round(this.sum / this.finished) : null; }

  /** Sample standard deviation, in hundredths. */
  get deviation() {
    const n = this.finished;
    if (n < 2) return null;
    return Math.sqrt(Math.max(0, this.squares - (this.sum * this.sum) / n) / (n - 1));
  }
}

/** Equal-width bins over the finished times, at a round width. */
export function histogram(times, target = 14) {
  const finished = Float64Array.from(times.filter((t) => t !== DNF)).sort();
  if (finished.length < 2) return null;
  // A few very slow solves would squash the shape, so the top 1% share the last bin.
  const low = finished[0];
  const high = finished[Math.ceil(finished.length * 0.99) - 1];
  const steps = [5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000, 3000, 6000, 12000, 30000, 60000];
  const width = steps.find((s) => (high - low) / s <= target) ?? (Math.ceil((high - low) / target / 60000) * 60000);
  const start = Math.floor(low / width) * width;
  const bins = Array(Math.floor((high - start) / width) + 1).fill(0);
  for (const t of finished) bins[Math.min(bins.length - 1, Math.floor((t - start) / width))]++;
  return { start, width, bins, overflow: finished.at(-1) >= start + width * bins.length };
}

/** 1234 → "12.34", 6532 → "1:05.32", Infinity → "DNF", null → "–" */
export function formatTime(t) {
  if (t === null || t === undefined) return '–';
  if (t === DNF) return 'DNF';
  const pad = (n) => String(n).padStart(2, '0');
  const seconds = Math.floor(t / 100);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const tail = `${seconds % 60 < 10 && minutes ? '0' : ''}${seconds % 60}.${pad(t % 100)}`;
  if (hours) return `${hours}:${pad(minutes % 60)}:${tail}`;
  return minutes ? `${minutes}:${tail}` : tail;
}

/** A solve's result as shown in lists, such as "14.34+" or "DNF". */
export const formatSolve = (solve) => formatTime(result(solve)) + (solve.penalty > 0 ? '+' : '');

/**
 * Reads a typed time. Returns { ms, penalty }, or null if it isn't one.
 * Plain digits fill from the right: 1234 is 12.34 and 10532 is 1:05.32.
 */
export function parseTime(text) {
  const clean = text.trim().toUpperCase().replace(',', '.');
  if (clean === 'DNF') return { ms: 0, penalty: -1 };
  const wrapped = /^DNF\((.+)\)$/.exec(clean);
  if (wrapped) {
    const inner = parseTime(wrapped[1]);
    return inner && inner.penalty === 0 ? { ms: inner.ms, penalty: -1 } : null;
  }
  const penalty = clean.endsWith('+') ? 2000 : 0;
  const body = penalty ? clean.slice(0, -1).trim() : clean;
  let ms;
  if (/^\d{1,8}$/.test(body)) {
    const n = Number(body);
    const [hours, minutes, rest] = [Math.floor(n / 1e6), Math.floor(n / 1e4) % 100, n % 1e4];
    ms = hours * 3600000 + minutes * 60000 + rest * 10;
  } else {
    const m = /^(?:(?:(\d{1,2}):)?(\d{1,2}):)?(\d*)(?:\.(\d{1,3}))?$/.exec(body);
    if (!m || (!m[3] && !m[4])) return null;
    if (m[2] !== undefined && Number(m[3]) >= 60) return null;
    ms = Number(m[1] ?? 0) * 3600000 + Number(m[2] ?? 0) * 60000
      + Number(m[3]) * 1000 + Number((m[4] ?? '').padEnd(3, '0'));
  }
  return ms > 0 ? { ms, penalty } : null;
}

/** Reads a goal such as "11" or "11.00" as hundredths, or null. Here whole numbers are seconds. */
export function parseGoal(text) {
  const parsed = parseTime(/^\s*\d+\s*$/.test(text) ? `${text.trim()}.0` : text);
  return parsed && parsed.penalty === 0 ? Math.floor(parsed.ms / 10) : null;
}
