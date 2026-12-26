import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { DNF, PLUS2, Timer, inspectionPenalty, shortcut } from '../js/timer.js';

mock.timers.enable({ apis: ['setTimeout'] });

const key = (k, timeStamp = 0, extra = {}) => ({
  key: k, code: k === ' ' ? 'Space' : /^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : k, timeStamp, ...extra,
});
const SHIFT_R = { shiftKey: true };

function setup(options = {}) {
  const log = { solves: [], cancels: 0, states: [] };
  const timer = new Timer({
    solve: (s) => log.solves.push(s),
    cancel: () => log.cancels++,
    change: (s) => log.states.push(s),
  });
  Object.assign(timer, options);
  return { timer, log };
}

/** Holds Space from t for long enough, then releases it. Returns the release time. */
function start(timer, t = 1000) {
  timer.keydown(key(' ', t));
  mock.timers.tick(300);
  timer.keyup(key(' ', t + 400));
  assert.equal(timer.state, 'running');
  return t + 400;
}

test('hold, release, any key: saved from the event timestamps', () => {
  const { timer, log } = setup();
  const t = start(timer);
  assert.ok(timer.keydown(key('j', t + 12345.4)));
  assert.deepEqual(log.solves, [{ ms: 12345, penalty: 0 }]);
  assert.deepEqual(log.states, ['arming', 'ready', 'running', 'idle']);
});

test('releasing early goes back one step', () => {
  const { timer, log } = setup();
  timer.keydown(key(' ', 0));
  mock.timers.tick(200);
  timer.keyup(key(' ', 200));
  assert.equal(timer.state, 'idle');
  mock.timers.tick(1000);
  assert.deepEqual(log.states, ['arming', 'idle']);
});

test('a late ready callback does not cost a start', () => {
  const { timer } = setup();
  timer.keydown(key(' ', 0));
  timer.keyup(key(' ', 301)); // callback never ran
  assert.equal(timer.state, 'running');
});

test('plain R stops and saves; Shift alone does nothing', () => {
  const { timer, log } = setup();
  const t = start(timer);
  timer.keydown(key('Shift', t + 100, { shiftKey: true }));
  assert.equal(timer.state, 'running');
  timer.keydown(key('r', t + 5000));
  assert.equal(log.solves[0].ms, 5000);
  assert.equal(log.cancels, 0);
});

test('caps lock R is still plain R', () => {
  const { timer, log } = setup();
  const t = start(timer);
  timer.keydown(key('R', t + 5000));
  assert.equal(log.solves.length, 1);
});

test('Shift+R cancels from every active state and saves nothing', () => {
  for (const reach of [
    (t) => { t.inspection = true; t.keydown(key(' ')); },
    (t) => t.keydown(key(' ')),
    (t) => { t.keydown(key(' ')); mock.timers.tick(300); },
    (t) => start(t),
  ]) {
    const { timer, log } = setup();
    reach(timer);
    assert.notEqual(timer.state, 'idle');
    timer.keydown(key('R', 9000, SHIFT_R));
    assert.equal(timer.state, 'idle');
    assert.deepEqual([log.solves.length, log.cancels], [0, 1]);
  }
});

test('Shift+R does nothing once a solve is finished', () => {
  const { timer, log } = setup();
  timer.keydown(key('x', start(timer) + 900));
  assert.equal(timer.keydown(key('R', 9000, SHIFT_R)), false);
  assert.deepEqual([log.solves.length, log.cancels], [1, 0]);
});

test('releasing Space after a cancel does not start', () => {
  const { timer } = setup();
  timer.keydown(key(' ', 0));
  mock.timers.tick(300);
  timer.keydown(key('R', 400, SHIFT_R));
  timer.keyup(key(' ', 500));
  mock.timers.tick(1000);
  assert.equal(timer.state, 'idle');
});

test('Space used to stop must be released before it arms again', () => {
  const { timer, log } = setup();
  const t = start(timer);
  timer.keydown(key(' ', t + 1000));
  assert.equal(log.solves.length, 1);
  timer.keydown(key(' ', t + 1500, { repeat: true }));
  assert.equal(timer.state, 'idle');
  timer.keyup(key(' ', t + 1600));
  assert.equal(timer.state, 'idle');
  timer.keydown(key(' ', t + 1700));
  assert.equal(timer.state, 'arming');
});

test('key repeat never stops a solve', () => {
  const { timer } = setup();
  const t = start(timer);
  timer.keydown(key('j', t + 100, { repeat: true }));
  assert.equal(timer.state, 'running');
});

test('losing focus disarms but does not stop a solve', () => {
  const { timer, log } = setup();
  timer.keydown(key(' ', 0));
  mock.timers.tick(300);
  timer.blur();
  assert.equal(timer.state, 'idle');
  timer.keyup(key(' ', 900));
  assert.equal(timer.state, 'idle');
  const t = start(timer);
  timer.blur();
  timer.keydown(key('j', t + 60000));
  assert.equal(log.solves[0].ms, 60000);
});

test('Cmd shortcuts pass through unless a solve is running', () => {
  const { timer, log } = setup();
  assert.equal(timer.keydown(key(' ', 0, { metaKey: true })), false);
  assert.equal(timer.state, 'idle');
  const t = start(timer);
  assert.equal(timer.keydown(key('Meta', t + 700, { metaKey: true })), true);
  assert.equal(log.solves[0].ms, 700);
});

test('inspection penalties just before and after 15 s and 17 s', () => {
  assert.equal(inspectionPenalty(14999), 0);
  assert.equal(inspectionPenalty(15000), 0);
  assert.equal(inspectionPenalty(15001), PLUS2);
  assert.equal(inspectionPenalty(17000), PLUS2);
  assert.equal(inspectionPenalty(17001), DNF);
});

test('inspection: tap, then hold and release, with the penalty saved', () => {
  for (const [release, penalty] of [[14000, 0], [16000, PLUS2], [18000, DNF]]) {
    const { timer, log } = setup({ inspection: true });
    timer.keydown(key(' ', 0));
    timer.keydown(key(' ', 400, { repeat: true })); // still holding the tap
    timer.keyup(key(' ', 500));
    assert.equal(timer.state, 'inspecting');
    timer.keydown(key(' ', release - 100));
    timer.keyup(key(' ', release - 50));
    assert.equal(timer.state, 'inspecting', 'early release returns to inspection');
    timer.keydown(key(' ', release - 400));
    timer.keyup(key(' ', release));
    timer.keydown(key('j', release + 10000));
    assert.deepEqual(log.solves, [{ ms: 10000, penalty }]);
  }
});

test('a finger takes the same steps as Space', () => {
  const { timer, log } = setup({ inspection: true });
  timer.press(0);
  timer.release(80);
  assert.equal(timer.state, 'inspecting');
  timer.press(1000);
  mock.timers.tick(300);
  timer.press(1350); // a second finger
  assert.equal(timer.state, 'ready');
  timer.release(1400);
  assert.equal(timer.state, 'running');
  timer.press(6400);
  timer.release(6500);
  assert.equal(timer.state, 'idle');
  assert.deepEqual(log.solves, [{ ms: 5000, penalty: 0 }]);
});

test('letting go after sliding away does not start', () => {
  const { timer, log } = setup();
  timer.press(0);
  mock.timers.tick(300);
  timer.cancel();
  timer.release(500);
  assert.equal(timer.state, 'idle');
  assert.deepEqual([log.solves.length, log.cancels], [0, 1]);
});

const ctx = { idle: true, inField: false, onControl: false, mode: 'timer', recognition: false };

test('T and Shift+T act only when idle', () => {
  assert.equal(shortcut(key('t'), ctx), 'theme');
  assert.equal(shortcut(key('T', 0, { shiftKey: true }), ctx), 'mode');
  for (const e of [key('t'), key('T', 0, { shiftKey: true })]) {
    assert.equal(shortcut(e, { ...ctx, idle: false }), null);
    assert.equal(shortcut(e, { ...ctx, inField: true }), null);
  }
  assert.equal(shortcut(key('t', 0, { metaKey: true }), ctx), null);
  assert.equal(shortcut(key('t', 0, { repeat: true }), ctx), null);
  const { timer, log } = setup();
  timer.keydown(key('t', start(timer) + 800));
  assert.equal(log.solves.length, 1);
});

test('S opens stats only when idle, and stops the timer while running', () => {
  assert.equal(shortcut(key('s'), ctx), 'stats');
  assert.equal(shortcut(key('s'), { ...ctx, mode: 'stats' }), 'stats');
  assert.equal(shortcut(key('S', 0, { shiftKey: true }), ctx), null);
  assert.equal(shortcut(key('s', 0, { metaKey: true }), ctx), null);
  assert.equal(shortcut(key('s'), { ...ctx, inField: true }), null);
  assert.equal(shortcut(key('s'), { ...ctx, idle: false }), null);
  const { timer, log } = setup();
  timer.keydown(key('s', start(timer) + 800));
  assert.equal(log.solves[0].ms, 800);
});

test('letters work on non-Latin layouts', () => {
  assert.equal(shortcut({ key: 'е', code: 'KeyT' }, ctx), 'theme');
  // On Dvorak the key that types "t" sits on KeyK.
  assert.equal(shortcut({ key: 't', code: 'KeyK' }, ctx), 'theme');
  assert.equal(shortcut({ key: 'y', code: 'KeyT' }, ctx), null);
});

test('Enter, Esc and answers', () => {
  assert.equal(shortcut(key('Enter'), ctx), 'type');
  assert.equal(shortcut(key('Enter'), { ...ctx, onControl: true }), null);
  assert.equal(shortcut(key('Enter'), { ...ctx, mode: 'trainer' }), null);
  assert.equal(shortcut(key('Escape'), { ...ctx, inField: true }), 'close');
  assert.equal(shortcut(key('3'), { ...ctx, mode: 'trainer', recognition: true }), 'answer3');
  assert.equal(shortcut(key('3'), ctx), null);
  assert.equal(shortcut(key('5'), { ...ctx, recognition: true }), null);
});
