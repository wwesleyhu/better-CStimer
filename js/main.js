// Startup, modes and keyboard routing. Holds the app's state; the other modules
// draw it or work things out from it.

import { SOLVED, apply } from './cube.js';
import { CASES } from './algs.js';
import { cubeNet } from './draw.js';
import { exportBackup, openSessions, openSettings, openSolve } from './menus.js';
import { ScrambleQueue, prepare } from './scramble.js';
import { SessionStats, formatSolve, formatTime, parseGoal, parseTime, result } from './stats.js';
import * as store from './store.js';
import { Timer, inspectionPenalty, shortcut } from './timer.js';
import { Trainer } from './trainer.js';
import { $, askTwice, byTouch, closeMenu, menuOpen, note, openMenu, svgBox } from './ui.js';
import { SolveList, StatsPanel } from './views.js';

const { body, documentElement: root } = document;

/* ---------- settings ---------- */

const KEY = 'better-cstimer';
const DEFAULTS = {
  theme: null, // null follows the system
  mode: 'timer',
  kind: 'drill',
  set: 'pll',
  cases: CASES.filter((c) => c.set === 'pll').map((c) => c.id),
  showAlg: true,
  inspection: false,
  beep: false,
  holdMs: 300,
  left: true,
  right: true,
  sessionId: null,
  sinceExport: 0, // solves since the last backup
};

/** Keeps only known settings of the right type. */
function cleanSettings(saved) {
  const out = { ...DEFAULTS };
  for (const [key, value] of Object.entries(saved ?? {})) {
    const fallback = DEFAULTS[key];
    if (fallback === undefined) continue;
    if (fallback === null ? typeof value === 'string' : typeof value === typeof fallback) out[key] = value;
  }
  if (!Array.isArray(out.cases)) out.cases = DEFAULTS.cases;
  return out;
}

function readSettings() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
}

const savedSettings = readSettings();
const settings = cleanSettings(savedSettings);

function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private window */ }
}

/* ---------- state ---------- */

const app = {
  settings,
  saveSettings,
  sessions: [],
  session: null,
  solves: [],
  stats: new SessionStats(),
};
let queue = null;

/** Reports a failed save instead of losing it silently. */
app.guard = (promise) => promise.catch(() => {
  if (!store.available()) return; // said once at startup
  note('This couldn’t be saved. Your browser may be blocking storage or out of space.', 'Export what’s saved', () => exportBackup(app));
});

const timer = new Timer({
  change: onPhase,
  solve: ({ ms, penalty }) => {
    if (settings.mode === 'trainer') trainer.finish(ms);
    else addSolve({ ms, penalty, typed: false });
    settleSoon();
  },
  cancel: () => showLast(),
});

const trainer = new Trainer({ ...app, showTime: (text) => showTime(text) });
const panel = new StatsPanel();
const solveActions = { penalty: setPenalty, comment: setComment, retry: retrySolve, remove: removeSolve };
const list = new SolveList({
  open: (solve, button) => openSolve(button, solve, app.solves.indexOf(solve) + 1, solveActions),
  retry: retrySolve,
  remove: removeSolve,
});

/* ---------- time display ---------- */

let frame = 0;

function showTime(text, { pb = false, badge = '' } = {}) {
  const time = $('time');
  time.textContent = text;
  time.classList.toggle('pb', pb);
  $('badge').replaceChildren(pb ? Object.assign(document.createElement('b'), { textContent: 'PB' }) : badge);
}

/** The newest solve stays on screen, so the buttons under it are never ambiguous. */
function showLast() {
  if (settings.mode === 'trainer') {
    trainer.render();
    return;
  }
  const solve = app.solves.at(-1);
  $('actions').hidden = !solve;
  if (!solve) {
    showTime('0.00', { badge: byTouch() ? 'Hold here, then let go to start' : '' });
    return;
  }
  const { pbs } = app.stats;
  const badge = [solve.penalty < 0 && solve.ms > 0 && formatTime(result({ ...solve, penalty: 0 })), solve.retry && 'retry'];
  showTime(formatSolve(solve), {
    pb: pbs.length > 1 && pbs.at(-1).id === solve.id,
    badge: badge.filter(Boolean).join(' · '),
  });
  for (const b of $('actions').querySelectorAll('[data-penalty]')) {
    b.ariaPressed = String(Number(b.dataset.penalty) === solve.penalty);
  }
  $('retry-last').disabled = !solve.scramble;
}

function onPhase(phase) {
  const wasBusy = body.dataset.phase !== 'idle';
  body.dataset.phase = phase;
  cancelAnimationFrame(frame);
  keepAwake(phase !== 'idle');
  if (phase === 'arming' || phase === 'inspecting') {
    closeMenu();
    delete body.dataset.back;
    document.activeElement?.blur();
  }
  if (phase === 'ready' || (phase === 'arming' && timer.inspectedAt === null)) showTime('0.00');
  if (phase === 'running') tick(performance.now());
  // Arming from inspection keeps the count going, since the 15 seconds still are.
  if (timer.inspectedAt !== null && (phase === 'inspecting' || phase === 'arming')) countInspection(performance.now());
  if (phase === 'idle' && wasBusy) {
    body.dataset.back = '';
    setTimeout(() => { delete body.dataset.back; }, 150);
    if (timer.startedAt === null) showLast();
    timer.startedAt = null;
  }
}

function tick(now) {
  $('time').textContent = formatTime(Math.floor(Math.max(0, now - timer.startedAt) / 10));
  frame = requestAnimationFrame(tick);
}

let alerted = 0;

function countInspection(now) {
  const elapsed = Math.max(0, now - timer.inspectedAt);
  const penalty = inspectionPenalty(elapsed);
  const alert = elapsed >= 12000 ? 12 : elapsed >= 8000 ? 8 : 0;
  const time = $('time');
  const text = penalty < 0 ? 'DNF' : penalty ? '+2' : String(Math.floor(elapsed / 1000));
  if (time.textContent !== text) showTime(text);
  if (time.dataset.alert !== String(alert)) {
    time.dataset.alert = alert;
    if (alert > alerted && settings.beep) beep(alert === 12 ? 2 : 1);
    alerted = alert;
  }
  frame = requestAnimationFrame(countInspection);
}

let audio;

function beep(times) {
  audio ??= new AudioContext();
  for (let i = 0; i < times; i++) {
    const at = audio.currentTime + i * 0.18;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.15, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.12);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 0.12);
  }
}

let awake = null; // a promise for the lock while it's held or on its way

/** Phones dim after about 30 seconds without a touch, which is shorter than many solves. */
function keepAwake(on) {
  if (on) {
    awake ??= navigator.wakeLock?.request('screen').catch(() => { awake = null; });
  } else {
    awake?.then((lock) => lock?.release());
    awake = null;
  }
}

/* ---------- solves ---------- */

function addSolve({ ms, penalty, typed }) {
  const solve = {
    id: store.newId('s'),
    sessionId: app.session.id,
    ms,
    penalty,
    scramble: queue.current,
    comment: '',
    at: Date.now(),
    retry: queue.isRetry,
    typed,
  };
  app.guard(store.put('solves', solve));
  app.solves.push(solve);
  app.stats.push(solve);
  showLast();
  queue.advance();
  showScramble();
  settings.sinceExport++;
  added = true;
}

let added = false; // a solve is waiting to be drawn in the list

/** Everything that can wait until the final time is on screen. */
function settleSoon() {
  requestAnimationFrame(() => setTimeout(settle));
}

function settle() {
  if (settings.mode === 'trainer') {
    trainer.render();
    trainer.prepare();
  }
  if (!added) return;
  added = false;
  list.added();
  showStats();
  showNet();
  queue.refill();
  saveSettings();
  if (settings.sinceExport % 200 === 0) {
    note(`${settings.sinceExport.toLocaleString()} solves since your last backup.`, 'Export', () => exportBackup(app));
  }
  if (app.solves.length === 1) navigator.storage?.persist?.();
}

function showStats() {
  const average = (n) => {
    const span = document.createElement('span');
    span.append(`ao${n} `, Object.assign(document.createElement('b'), { textContent: formatTime(app.stats.ao(n).current) }));
    return span;
  };
  // An empty session on a phone shows how to start instead.
  $('averages').replaceChildren(...(app.solves.length || !byTouch() ? [average(5), average(12)] : []));
  panel.render(app.stats, app.session);
}

/** Redraws after an edit. Only the edited row changes unless solves were removed. */
function recount(changed) {
  app.stats = new SessionStats(app.solves);
  if (changed) list.changed(changed);
  else list.render(app.solves, true);
  showLast();
  showStats();
}

function setPenalty(solve, penalty) {
  if (!solve || solve.penalty === penalty) return;
  solve.penalty = penalty;
  app.guard(store.put('solves', solve));
  recount(solve);
}

function setComment(solve, comment) {
  solve.comment = comment;
  app.guard(store.put('solves', solve));
}

function removeSolve(solve) {
  app.solves.splice(app.solves.indexOf(solve), 1);
  app.guard(store.remove('solves', solve.id));
  recount();
}

function retrySolve(solve) {
  closePanels();
  queue.retry(solve.scramble);
  showScramble();
  showNet();
}

/* ---------- scramble ---------- */

function showScramble() {
  if (settings.mode === 'trainer' || !queue) return;
  $('scramble').textContent = queue.current;
  $('retry-note').hidden = !queue.isRetry;
}

function net() {
  // Imported solves can hold scrambles for other puzzles or in other notations.
  try { return cubeNet(apply(SOLVED, queue.current)); } catch { return 'No preview for this scramble.'; }
}

function showNet() { $('net').innerHTML = net(); }

/* ---------- sessions ---------- */

app.open = async (id) => {
  app.session = app.sessions.find((s) => s.id === id) ?? app.sessions[0];
  settings.sessionId = app.session.id;
  saveSettings();
  app.solves = await store.solvesOf(app.session.id);
  app.stats = new SessionStats(app.solves);
  $('session-name').textContent = app.session.name;
  showGoals();
  list.render(app.solves);
  showLast();
  showStats();
};

app.create = async () => {
  const order = Math.max(0, ...app.sessions.map((s) => s.order)) + 1;
  const session = { id: store.newId('n'), name: `Session ${app.sessions.length + 1}`, order, targetMs: null, subXMs: null };
  app.sessions.push(session);
  app.guard(store.put('sessions', session));
  await app.open(session.id);
};

app.rename = (session, name) => {
  session.name = name;
  app.guard(store.put('sessions', session));
  $('session-name').textContent = app.session.name;
};

app.remove = async (session) => {
  app.sessions.splice(app.sessions.indexOf(session), 1);
  await app.guard(store.removeSession(session.id));
  if (!app.sessions.length) await app.create();
  else if (session === app.session) await app.open(app.sessions[0].id);
};

/** Reads everything again after an import. Restores settings only on a fresh browser. */
app.reload = async (sessionId, importedSettings) => {
  if (importedSettings && !savedSettings && settings.sinceExport === 0) {
    const { mode, sinceExport, sessionId: _, ...rest } = cleanSettings(importedSettings);
    Object.assign(settings, rest);
    app.applySettings();
    applyTheme();
    applySidebars();
    setKind(settings.kind);
  }
  await loadSessions();
  await trainer.load();
  await app.open(sessionId ?? settings.sessionId);
};

app.exported = () => {
  settings.sinceExport = 0;
  saveSettings();
};

app.applySettings = () => {
  timer.inspection = settings.inspection && settings.mode === 'timer';
  timer.holdMs = settings.holdMs;
  saveSettings();
};

async function loadSessions() {
  app.sessions = (await store.all('sessions')).sort((a, b) => a.order - b.order);
}

/* ---------- goals ---------- */

const showGoal = (field, ms) => { field.value = ms === null ? '' : formatTime(ms / 10); };

function showGoals() {
  showGoal($('target'), app.session.targetMs);
  showGoal($('subx'), app.session.subXMs);
}

for (const [id, key] of [['target', 'targetMs'], ['subx', 'subXMs']]) {
  $(id).onchange = (e) => {
    const goal = parseGoal(e.target.value);
    if (goal === null && e.target.value.trim()) note('Type a goal such as 11 or 11.50.');
    else app.session[key] = goal === null ? null : goal * 10;
    showGoals();
    app.guard(store.put('sessions', app.session));
    showStats();
  };
  $(id).onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); };
}

// An empty goal follows the next milestone.
$('target-auto').onclick = () => {
  app.session.targetMs = null;
  showGoals();
  app.guard(store.put('sessions', app.session));
  showStats();
};

/* ---------- typed times ---------- */

const typed = $('typed');

function openTyped() {
  closeMenu();
  typed.value = '';
  typed.removeAttribute('aria-invalid');
  $('time').hidden = true;
  typed.hidden = false;
  body.dataset.typing = '';
  typed.focus();
}

function closeTyped() {
  if (typed.hidden) return;
  typed.hidden = true; // before showing the time, since hiding a focused field blurs it
  delete body.dataset.typing;
  $('time').hidden = false;
  typed.blur(); // Safari lets go late, and the hidden field would take the next Space
}

function saveTyped() {
  const time = parseTime(typed.value);
  if (time) addSolve({ ...time, typed: true });
  if (time || !typed.value.trim()) closeTyped();
  else typed.setAttribute('aria-invalid', 'true');
  if (time) settleSoon();
}

typed.onkeydown = (e) => {
  if (e.key !== 'Enter' || e.repeat) return;
  e.stopPropagation();
  saveTyped();
};
typed.oninput = () => typed.removeAttribute('aria-invalid');
// Phone keyboards have a Done key that only hides them, so there Save and Cancel decide.
typed.onblur = () => { if (!byTouch()) closeTyped(); };
$('type-save').onclick = saveTyped;
$('type-cancel').onclick = closeTyped;

/* ---------- modes, theme, sidebars ---------- */

function setMode(mode) {
  closeMenu();
  closeTyped();
  closePanels();
  settings.mode = mode;
  showView(mode);
  app.applySettings();
  if (mode === 'trainer') {
    $('retry-note').hidden = true;
    trainer.enter();
    setTimeout(() => trainer.prepare());
  } else {
    trainer.leave();
    showScramble();
    showLast();
  }
}

/** What fills the window: a mode, or stats over whichever mode was in use. */
function showView(view) {
  body.dataset.mode = view;
  for (const b of $('modes').children) b.ariaPressed = String(b.dataset.mode === view);
  const large = view === 'stats';
  if (panel.large === large) return;
  panel.large = large;
  panel.render(app.stats, app.session);
  $('stats').scrollTop = 0;
}

const statsOpen = () => panel.large;

function openStats() {
  closeMenu();
  closeTyped();
  closePanels();
  trainer.pause();
  showView('stats');
  $('stats').focus(); // so Space and the arrow keys scroll
}

function closeStats() {
  closeMenu();
  document.activeElement?.blur();
  showView(settings.mode);
}

function setKind(kind) {
  settings.kind = kind;
  body.dataset.kind = kind;
  for (const b of $('kinds').children) b.ariaPressed = String(b.dataset.kind === kind);
  saveSettings();
  if (settings.mode === 'trainer') trainer.enter();
}

const systemDark = matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  root.dataset.theme = settings.theme ?? (systemDark.matches ? 'dark' : 'light');
}

function toggleTheme() {
  settings.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  saveSettings();
  applyTheme();
}
app.toggleTheme = toggleTheme;

// Wide windows remember each sidebar. Narrow ones start hidden and forget.
const SIDES = {
  left: { fits: matchMedia('(min-width: 1100px) and (min-height: 501px)'), open: false },
  right: { fits: matchMedia('(min-width: 800px) and (min-height: 501px)'), open: false },
};
const roomForBoth = matchMedia('(min-width: 1000px) and (min-height: 501px)');
// A phone, upright or on its side. Sidebars cover the timer there. style.css uses the same sizes.
const phone = matchMedia('(max-width: 640px), (max-height: 500px)');

/** On a phone, goes back to what the sidebar was covering. */
function closePanels() {
  if (!phone.matches) return;
  SIDES.left.open = SIDES.right.open = false;
  applySidebars();
}

const wanted = (side) => (SIDES[side].fits.matches ? settings[side] : SIDES[side].open);

function want(side, shown) {
  if (SIDES[side].fits.matches) settings[side] = shown;
  else SIDES[side].open = shown;
}

function applySidebars() {
  const left = wanted('left');
  const right = wanted('right') && (roomForBoth.matches || !left);
  for (const [side, shown] of [['left', left], ['right', right]]) {
    body.toggleAttribute(`data-${side}`, shown);
    $(`${side}-toggle`).ariaExpanded = String(shown);
  }
}

for (const [side, state] of Object.entries(SIDES)) {
  state.fits.onchange = () => { state.open = false; applySidebars(); };
  $(`${side}-toggle`).onclick = () => {
    const show = !body.hasAttribute(`data-${side}`);
    want(side, show);
    if (show && side === 'right' && !roomForBoth.matches) want('left', false);
    saveSettings();
    closeMenu();
    applySidebars();
    if (settings.mode === 'trainer' && phone.matches) trainer.render(); // drops an alg left half edited
  };
}
roomForBoth.onchange = applySidebars;

// Large graphs are drawn to fit, so they need drawing again.
addEventListener('resize', () => { if (statsOpen()) panel.render(app.stats, app.session); });

systemDark.onchange = applyTheme;

/* ---------- keyboard and mouse ---------- */

// Goes by the event, not by focus: a field may have let go of focus while handling it.
const from = (e, selector) => e.target instanceof Element && e.target.matches(selector);
const inField = (e) => from(e, 'input, select, textarea');

const recognising = () => settings.mode === 'trainer' && settings.kind === 'recognition';
const canTime = () => queue !== null && !recognising() && (settings.mode === 'timer' || trainer.ready);

function onKeydown(e) {
  if (e.isComposing) return;
  const reading = statsOpen(); // no timer on screen, so Space only scrolls
  const recognition = !reading && recognising();
  const space = e.code === 'Space' || e.key === ' ';
  const command = e.metaKey || e.ctrlKey || e.altKey;

  if (!(timer.idle && inField(e))) {
    if (recognition && space && !command) {
      e.preventDefault();
      if (e.repeat) return;
      closeMenu();
      trainer.begin();
      return;
    }
    if (((!reading && canTime()) || !timer.idle) && timer.keydown(e)) {
      e.preventDefault();
      return;
    }
  }

  const action = shortcut(e, {
    idle: timer.idle,
    inField: inField(e),
    onControl: from(e, 'button'),
    mode: reading ? 'stats' : settings.mode,
    recognition,
  });
  if (!action) return;
  if (action === 'close') {
    // Closes what's open on top first. With nothing open, it goes home to the timer.
    if (menuOpen() || inField(e)) {
      closeTyped();
      closeMenu();
    } else if (body.dataset.mode !== 'timer') {
      document.activeElement?.blur();
      setMode('timer');
    }
    return;
  }
  e.preventDefault();
  if (action === 'stats') {
    if (reading) closeStats();
    else if (!trainer.question) openStats(); // a question on screen is being timed
  }
  if (action === 'theme') toggleTheme();
  else if (action === 'mode') setMode(settings.mode === 'timer' ? 'trainer' : 'timer');
  else if (action === 'type' && queue) openTyped();
  else if (action.startsWith('answer')) trainer.answer(Number(action.at(-1)) - 1, e.timeStamp);
}

addEventListener('keydown', onKeydown);
addEventListener('keyup', (e) => {
  timer.keyup(e);
  // Firefox clicks a focused button on key up, so stop Space there too.
  if (e.code === 'Space' && !inField(e)) e.preventDefault();
});
addEventListener('blur', () => {
  timer.blur();
  trainer.pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) trainer.pause();
  else if (!timer.idle) { awake = null; keepAwake(true); } // hiding the page let go of it
});

/* ---------- touch ---------- */

// The stage is one big Space bar. While timing, so is the whole screen.
const SLIDE = 80; // px a finger slides to back out of a start
let finger = null; // { id, x, y } of the touch holding the timer
let dismissing = false; // this touch closed a menu, and does nothing else

addEventListener('pointerdown', () => { dismissing = menuOpen(); }, true);
addEventListener('click', (e) => {
  const dismissed = dismissing;
  dismissing = false;
  if (!dismissed || !byTouch() || !e.target.closest('#left, #stage')) return;
  e.stopPropagation();
  closeMenu();
}, true);

document.addEventListener('touchstart', (e) => {
  const [touch] = e.changedTouches;
  if (timer.idle) {
    if (dismissing || e.touches.length > 1 || statsOpen() || !typed.hidden) return;
    if (!e.target.closest('#stage') || e.target.closest('button, #scramble, #note')) return;
    if (!recognising() && !canTime()) return;
  }
  // Without this the lifted finger would click whatever comes back under it.
  e.preventDefault();
  if (timer.idle && recognising()) {
    trainer.begin();
    return;
  }
  if (timer.state !== 'arming' && timer.state !== 'ready') finger = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
  timer.press(e.timeStamp);
}, { passive: false });

const held = (e) => finger && [...e.changedTouches].find((t) => t.identifier === finger.id);

document.addEventListener('touchmove', (e) => {
  const touch = held(e);
  if (!touch || (timer.state !== 'arming' && timer.state !== 'ready')) return;
  if (Math.hypot(touch.clientX - finger.x, touch.clientY - finger.y) > SLIDE) timer.cancel();
}, { passive: true });

document.addEventListener('touchend', (e) => {
  if (!held(e)) return;
  finger = null;
  timer.release(e.timeStamp);
  if (timer.idle) return;
  // Browsers only allow these two once a finger lifts.
  keepAwake(true);
  if (settings.beep && timer.inspection) (audio ??= new AudioContext()).resume();
});

document.addEventListener('touchcancel', (e) => {
  if (!held(e)) return;
  finger = null;
  timer.blur();
});

/* ---------- buttons ---------- */

// A clicked button would keep focus and take the next Enter, so let go of it.
document.addEventListener('click', (e) => {
  const { activeElement } = document;
  if (e.detail > 0 && activeElement?.matches('button, input[type="checkbox"]')) activeElement.blur();
});

$('modes').onclick = (e) => {
  const view = e.target.dataset.mode;
  if (view === 'stats') openStats();
  else if (view) setMode(view);
};
$('kinds').onclick = (e) => {
  if (!e.target.dataset.kind) return;
  closePanels();
  setKind(e.target.dataset.kind);
};
$('theme-button').onclick = toggleTheme;
$('settings-button').onclick = () => openSettings(app);
$('session-button').onclick = () => (menuOpen() ? closeMenu() : openSessions(app));
$('type-open').onclick = () => { if (queue) openTyped(); };
$('preview-open').onclick = (e) => { if (queue) openMenu(e.target, 'Scramble preview', svgBox('net', net())); };
$('end-retry').onclick = () => { queue.endRetry(); showScramble(); showNet(); };
$('retry-last').onclick = () => retrySolve(app.solves.at(-1));
$('delete-last').onclick = (e) => askTwice(e.target, 'Delete?', () => {
  if (settings.mode === 'trainer') trainer.removeLast();
  else if (app.solves.length) removeSolve(app.solves.at(-1));
});
for (const b of $('actions').querySelectorAll('[data-penalty]')) {
  b.onclick = () => setPenalty(app.solves.at(-1), Number(b.dataset.penalty));
}

/* ---------- startup ---------- */

if (byTouch()) $('no-solves').textContent = 'Your solves show up here.';

applyTheme();
applySidebars();
setKind(settings.kind);

try {
  await store.open();
  await loadSessions();
} catch {
  note('Storage is unavailable in this window, so solves won’t be kept.');
}
if (app.sessions.length) await app.open(settings.sessionId);
else await app.create();
await trainer.load();
setMode(settings.mode);
if (app.solves.length) navigator.storage?.persist?.();

// Let the page paint before the scramble tables are built.
requestAnimationFrame(() => setTimeout(() => {
  prepare();
  queue = new ScrambleQueue();
  showScramble();
  showNet();
  body.dataset.loaded = '';
}));
