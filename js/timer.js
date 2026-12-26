// Timer state machine and keyboard routing. No DOM: main.js passes keys and touches in
// and draws whatever state comes out, so all timing rules can be tested in Node.
//
// All times are event timestamps, which share a clock with performance.now().

export const DNF = -1;
export const PLUS2 = 2000;

const INSPECTION_LIMIT = 15000;
const INSPECTION_DNF = 17000;

/** Penalty for starting this many ms into inspection. */
export function inspectionPenalty(elapsed) {
  if (elapsed > INSPECTION_DNF) return DNF;
  return elapsed > INSPECTION_LIMIT ? PLUS2 : 0;
}

/** The letter a key event stands for, even on non-Latin layouts. */
function letter(e) {
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase();
  return /^[\x00-\x7f]*$/.test(e.key) ? '' : (/^Key([A-Z])$/.exec(e.code)?.[1] ?? '').toLowerCase();
}

const isSpace = (e) => e.key === ' ' || e.code === 'Space';
const hasCommand = (e) => e.metaKey || e.ctrlKey || e.altKey;

export class Timer {
  /**
   * @param {object} on callbacks:
   *   change(state)                 every state change
   *   solve({ ms, penalty })        the timer stopped
   *   cancel()                      Shift+R, or a finger slid away
   */
  constructor(on) {
    this.on = on;
    this.state = 'idle'; // idle | inspecting | arming | ready | running
    this.holdMs = 300;
    this.inspection = false;
    this.inspectedAt = null; // when inspection began
    this.startedAt = null; // when the solve began
    this.penalty = 0;
  }

  get idle() { return this.state === 'idle'; }

  #set(state) {
    clearTimeout(this.armTimer);
    this.state = state;
    if (state === 'idle') this.inspectedAt = null;
    this.on.change?.(state);
  }

  /** Handles a key press. Returns true if the timer used it. */
  keydown(e) {
    if (e.repeat) return !this.idle || isSpace(e);
    if (this.state === 'running') {
      if (e.key === 'Shift') return true;
      if (e.shiftKey && letter(e) === 'r' && !hasCommand(e)) this.cancel();
      else this.#stop(e.timeStamp);
      return true;
    }
    if (hasCommand(e)) return false;
    if (!this.idle && e.shiftKey && letter(e) === 'r') {
      this.cancel();
      return true;
    }
    if (!isSpace(e)) return false;
    this.press(e.timeStamp);
    return true;
  }

  keyup(e) {
    if (isSpace(e)) this.release(e.timeStamp);
  }

  /** Space or a finger went down. */
  press(at) {
    if (this.state === 'running') {
      this.#stop(at);
    } else if (this.idle && this.inspection) {
      this.inspectedAt = at;
      this.#set('inspecting');
    } else if (this.idle || this.state === 'inspecting') {
      this.armedAt = at;
      this.#set('arming');
      this.armTimer = setTimeout(() => this.#set('ready'), this.holdMs);
    }
  }

  /** Space or the finger came up. */
  release(at) {
    if (this.state !== 'arming' && this.state !== 'ready') return;
    // The event's own timestamps decide, in case the ready callback ran late.
    if (this.state === 'ready' || at - this.armedAt >= this.holdMs) {
      this.penalty = this.inspectedAt === null ? 0 : inspectionPenalty(at - this.inspectedAt);
      this.startedAt = at;
      this.#set('running');
    } else {
      this.#disarm();
    }
  }

  /** The window lost focus. A running solve keeps going. */
  blur() {
    if (this.state === 'arming' || this.state === 'ready') this.#disarm();
  }

  cancel() {
    if (this.idle) return;
    this.#set('idle');
    this.on.cancel?.();
  }

  #disarm() {
    this.#set(this.inspectedAt === null ? 'idle' : 'inspecting');
  }

  #stop(at) {
    const ms = Math.max(0, Math.round(at - this.startedAt));
    const { penalty } = this;
    this.#set('idle');
    this.on.solve?.({ ms, penalty });
  }
}

/**
 * What a key press means outside the timer itself, or null for nothing.
 * @param {{ idle: boolean, inField: boolean, onControl: boolean,
 *   mode: 'timer'|'trainer'|'stats', recognition: boolean }} ctx
 */
export function shortcut(e, ctx) {
  if (!ctx.idle || e.repeat || hasCommand(e)) return null;
  if (e.key === 'Escape') return 'close';
  if (ctx.inField) return null;
  if (letter(e) === 's' && !e.shiftKey) return 'stats';
  if (letter(e) === 't') return e.shiftKey ? 'mode' : 'theme';
  if (e.key === 'Enter') return ctx.mode === 'timer' && !ctx.onControl ? 'type' : null;
  if (ctx.recognition && /^[1-4]$/.test(e.key)) return `answer${e.key}`;
  return null;
}
