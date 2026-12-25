// Random-state scrambles, the queue that keeps one ready, and trainer setups.

import min2phase from '../vendor/min2phase.js';
import { SOLVED, apply, caseState } from './cube.js';
import { CASES } from './algs.js';

const search = new min2phase.Search();
const pick = (list, random) => list[Math.floor(random() * list.length)];

/** Moves that take a solved cube to this state. */
function movesTo(state) {
  const moves = search.solution(state.join(''), 21, 1e9, 0, min2phase.INVERSE_SOLUTION);
  return moves.trim().replace(/\s+/g, ' ');
}

/** Builds the solver's tables. Takes about 140 ms, once. */
export const prepare = () => min2phase.initFull();

export const randomScramble = () => movesTo([...min2phase.randomCube()]);

/** The scramble on screen, the one after it, and any scramble a retry pushed aside. */
export class ScrambleQueue {
  #next;
  #waiting = null;

  constructor(generate = randomScramble) {
    this.generate = generate;
    this.current = generate();
    this.#next = generate();
  }

  get isRetry() { return this.#waiting !== null; }

  /** Moves on after a saved solve. Call refill() once there's time to spare. */
  advance() {
    if (this.isRetry) {
      this.endRetry();
      return;
    }
    this.current = this.#next ?? this.generate();
    this.#next = null;
  }

  refill() { this.#next ??= this.generate(); }

  retry(scramble) {
    this.#waiting ??= this.current;
    this.current = scramble;
  }

  /** Puts back the scramble that was waiting. */
  endRetry() {
    if (!this.isRetry) return;
    this.current = this.#waiting;
    this.#waiting = null;
  }
}

/**
 * A scramble that sets up a case, so that the case's alg solves it up to a last
 * top-layer turn. OLL cases get a random PLL underneath.
 */
export function setupScramble({ set, alg }, random = Math.random) {
  const turn = () => [['U', Math.floor(random() * 4)]];
  let after = apply(SOLVED, turn());
  if (set === 'oll') {
    const under = pick([null, ...CASES.filter((c) => c.set === 'pll')], random);
    if (under) after = apply(caseState(under.alg, after), turn());
  }
  return movesTo(caseState(alg, after));
}
