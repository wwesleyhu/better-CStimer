// Targets, time to target, and predictions for the next solve and next PB.

const DAY = 86400000;
const Z80 = 1.28; // 80% interval
const MIN_SOLVES = 200;
const HORIZON = 10; // don't predict further than 10 × the solves so far

/** Least-squares fit of time against ln(solve number). Returns { beta, se }. */
export function fit(times) {
  const total = times.length;
  const recent = Math.min(total, Math.max(500, Math.floor(total / 2)));
  const points = [];
  for (let i = total - recent; i < total; i++) {
    if (Number.isFinite(times[i])) points.push([Math.log(i + 1), times[i]]);
  }
  const sorted = Float64Array.from(points, (p) => p[1]).sort();
  const limit = 2 * sorted[Math.floor(sorted.length / 2)];
  const kept = points.filter((p) => p[1] <= limit);

  const n = kept.length;
  const meanX = kept.reduce((s, p) => s + p[0], 0) / n;
  const meanY = kept.reduce((s, p) => s + p[1], 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const [x, y] of kept) {
    sxx += (x - meanX) ** 2;
    sxy += (x - meanX) * (y - meanY);
  }
  const beta = sxy / sxx;
  const residuals = kept.reduce((s, [x, y]) => s + (y - meanY - beta * (x - meanX)) ** 2, 0);
  return { beta, se: Math.sqrt(residuals / (n - 2) / sxx) };
}

/**
 * How far off a target ao100 is.
 * @param {number[]} times counted results in order; DNFs are Infinity
 * @param {number|null} ao100 current ao100, same unit as times
 * @param {number} target
 * @param {number} lately counted solves in the last 14 days
 * @returns {{ status: string, solves?: number, fast?: number, slow?: number|null, perDay?: number }}
 *   slow is null when the slow end of the range is too far away to name
 */
export function timeToTarget(times, ao100, target, lately) {
  const n = times.length;
  if (ao100 !== null && ao100 < target) return { status: 'reached' };
  if (n < MIN_SOLVES) return { status: 'few' };
  if (!Number.isFinite(ao100)) return { status: 'dnf' };
  const { beta, se } = fit(times);
  if (!(beta + Z80 * se < 0)) return { status: 'flat' };
  const left = (slope) => n * Math.exp((target - ao100) / slope) - n;
  const solves = left(beta);
  if (solves > HORIZON * n) return { status: 'far' };
  const slow = left(beta + Z80 * se);
  return {
    status: lately > 0 ? 'ok' : 'undated',
    solves,
    fast: left(beta - Z80 * se),
    slow: slow > HORIZON * n ? null : slow,
    perDay: lately / 14,
  };
}

/** Solves among these made in the last 14 days. */
export function countLately(solves, now = Date.now()) {
  return solves.reduce((n, s) => n + (s.at > now - 14 * DAY && s.at <= now), 0);
}

/** Middle and 10th–90th percentile of the last 100 results, and the share under a goal. */
export function nextSolve(times, goal) {
  const recent = times.slice(-100).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (recent.length < 10) return null;
  const at = (p) => recent[Math.ceil(p * recent.length) - 1];
  return {
    low: at(0.1),
    middle: at(0.5),
    high: at(0.9),
    chance: goal === null ? null : recent.filter((t) => t < goal).length / recent.length,
  };
}

/* ---------- targets ---------- */

// The sub-X barriers people aim for, in hundredths: 5:00 down to 3 seconds.
export const MILESTONES = [300, 240, 180, 120, 90, 60, 45, 30, 25, 20, 15, 10, 9, 8, 7, 6, 5, 4, 3]
  .map((seconds) => seconds * 100);

/** The next barrier for someone averaging this: 12.00 → 10.00, 18.00 → 15.00. */
export const nextMilestone = (level) => MILESTONES.find((m) => m <= level) ?? null;

/** The longest average available, so a target appears within the first five solves. */
export function currentLevel(stats) {
  return [100, 50, 12, 5].map((n) => stats.ao(n).current).find(Number.isFinite) ?? null;
}

/* ---------- next PB ---------- */

const PB_WINDOW = 100;

/** Standard normal CDF (Abramowitz and Stegun 7.1.26, accurate to about 1e-7). */
function normalCdf(z) {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const tail = 0.5 * t * Math.exp(-x * x) * (0.254829592 + t * (-0.284496736
    + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return z < 0 ? tail : 1 - tail;
}

function normalQuantile(p) {
  let [low, high] = [-10, 10];
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (normalCdf(mid) < p) low = mid; else high = mid;
  }
  return (low + high) / 2;
}

/**
 * The next PB single, if form stays as it is now.
 *
 * Solve times have a long slow tail and a short fast one, so the last 100 are
 * treated as log-normal. Backtested on 27,779 WCA solves by 22 people, that
 * predicted 132 PBs where 124 happened; a plain normal curve predicted 381. It
 * runs low with less history, so it needs 100 solves.
 *
 * Returns null without enough data, else { chance, time, solves, fast, slow }:
 * chance for the next solve, the likely new PB, and the solves by which it's
 * 50%, 10% and 90% likely to have come. solves is null if that's too far away.
 */
export function nextPb(times, best) {
  if (times.length < PB_WINDOW || !Number.isFinite(best)) return null;
  const recent = times.slice(-PB_WINDOW);
  const finished = Float64Array.from(recent.filter(Number.isFinite)).sort();
  const pop = 2 * finished[finished.length >> 1];
  const logs = Array.from(finished.filter((t) => t > 0 && t <= pop), Math.log);
  if (logs.length < PB_WINDOW / 2) return null;
  const mean = logs.reduce((a, b) => a + b) / logs.length;
  const spread = Math.sqrt(logs.reduce((s, x) => s + (x - mean) ** 2, 0) / (logs.length - 1));
  if (!(spread > 1e-9)) return null; // identical times, give or take rounding

  const share = normalCdf((Math.log(best) - mean) / spread);
  const chance = share * (finished.length / recent.length); // a DNF can't be a PB
  const within = (odds) => Math.ceil(Math.log(1 - odds) / Math.log1p(-chance));
  const near = chance > 0 && within(0.5) <= HORIZON * times.length;
  return {
    chance,
    time: near ? Math.min(best - 1, Math.floor(Math.exp(mean + spread * normalQuantile(share / 2)))) : null,
    solves: near ? within(0.5) : null,
    fast: near ? within(0.1) : null,
    slow: near ? within(0.9) : null,
  };
}
