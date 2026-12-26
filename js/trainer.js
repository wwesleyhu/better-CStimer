// Trainer mode: drilling cases against the timer, and recognising them on sight.

import { CASES, caseById } from './algs.js';
import { caseState, checkAlg } from './cube.js';
import { caseDiagram } from './draw.js';
import { setupScramble } from './scramble.js';
import { average, formatTime } from './stats.js';
import * as store from './store.js';
import { $, byTouch, el, svgBox } from './ui.js';

/* ---------- rules, free of the DOM ---------- */

/** A random case from the pool, never the last one unless it's the only one. */
export function pickCase(pool, lastId, random = Math.random) {
  const options = pool.length > 1 ? pool.filter((c) => c.id !== lastId) : pool;
  return options[Math.floor(random() * options.length)] ?? null;
}

/** The right case and three others from its set, shuffled. */
export function choicesFor(answer, random = Math.random) {
  const others = CASES.filter((c) => c.set === answer.set && c !== answer);
  const chosen = [answer];
  while (chosen.length < 4) chosen.push(...others.splice(Math.floor(random() * others.length), 1));
  for (let i = 3; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
  }
  return chosen;
}

const hundredths = (attempt) => Math.floor(attempt.ms / 10);

/** Drill times and recognition results for one case, kept apart. */
export function caseStats(attempts) {
  const times = attempts.filter((a) => a.kind === 'drill').map(hundredths);
  const answers = attempts.filter((a) => a.kind === 'recognition');
  return {
    count: times.length,
    best: times.length ? times.reduce((a, b) => Math.min(a, b)) : null,
    mean: times.length ? Math.round(times.reduce((a, b) => a + b) / times.length) : null,
    ao12: times.length < 12 ? null : average(times.slice(-12)),
    accuracy: answers.length ? answers.filter((a) => a.correct).length / answers.length : null,
    lastFive: times.slice(-5),
  };
}

/* ---------- screen ---------- */

// How long the colours stay up. A miss stays longer, to take in the right answer.
const HOLD = { right: 500, wrong: 1400 };

const COLUMNS = [['name', 'Case'], ['count', 'Count'], ['mean', 'Mean'], ['ao12', 'ao12'], ['accuracy', 'Right']];
const percent = (n) => (n === null ? '–' : `${Math.round(n * 100)}%`);

export class Trainer {
  /** @param app { settings, saveSettings(), showTime(text), guard(promise) } */
  constructor(app) {
    this.app = app;
    this.attempts = new Map(CASES.map((c) => [c.id, []]));
    this.custom = new Map();
    this.sort = { by: 'mean', down: true };
    this.current = null; // { case, scramble }
    this.last = null; // the attempt the Delete button removes
    this.question = null; // { case, choices, shownAt, chosen once answered }
    this.answered = null; // { case, chosen, ms }
    this.#listen();
  }

  get recognition() { return this.app.settings.kind === 'recognition'; }
  get pool() { return CASES.filter((c) => this.app.settings.cases.includes(c.id)); }
  algOf(c) { return this.custom.get(c.id) ?? c.alg; }

  /** Reads saved attempts and algs. Also used after an import. */
  async load() {
    const [attempts, algs] = await Promise.all([store.all('attempts'), store.all('customAlgs')]);
    for (const list of this.attempts.values()) list.length = 0;
    for (const a of attempts) this.attempts.get(a.caseId)?.push(a);
    this.custom = new Map(algs.map((a) => [a.caseId, a.alg]));
  }

  enter() {
    this.last = null;
    this.question = null;
    if (!this.current || !this.pool.includes(this.current.case)) this.#deal();
    this.render();
  }

  leave() { this.question = null; }

  render() {
    for (const b of $('sets').children) b.ariaPressed = String(b.dataset.set === this.app.settings.set);
    this.#picker();
    if (this.recognition) this.#recognition();
    else this.#drill();
    this.#side();
  }

  /* ---------- drill ---------- */

  #make() {
    const c = pickCase(this.pool, this.current?.case.id);
    return c && { case: c, scramble: setupScramble(c) };
  }

  /** Puts the next case on screen. The one after it is made later, by prepare(). */
  #deal() {
    this.current = this.upcoming ?? this.#make();
    this.upcoming = null;
  }

  prepare() { this.upcoming ??= this.#make(); }

  get ready() { return this.current !== null; }

  finish(ms) {
    const { case: c } = this.current;
    this.last = this.#record(c, 'drill', ms, true);
    this.#deal();
    this.#drill();
  }

  #record(c, kind, ms, correct) {
    const attempt = { id: store.newId('a'), caseId: c.id, kind, ms: Math.round(ms), correct, at: Date.now() };
    this.attempts.get(c.id).push(attempt);
    this.app.guard(store.put('attempts', attempt));
    return attempt;
  }

  removeLast() {
    const { last } = this;
    if (!last) return;
    const list = this.attempts.get(last.caseId);
    list.splice(list.indexOf(last), 1);
    this.app.guard(store.remove('attempts', last.id));
    this.last = null;
    this.render();
  }

  #drill() {
    $('scramble').textContent = this.current?.scramble ?? 'Choose at least one case.';
    $('setup-note').hidden = !this.current;
    $('actions').hidden = !this.last;
    this.app.showTime(formatTime(this.last ? hundredths(this.last) : 0));
    const line = $('last-five');
    line.replaceChildren();
    if (!this.current) return;
    const { lastFive } = caseStats(this.attempts.get(this.current.case.id));
    line.append(`${this.current.case.name}  `, el('b', {}, lastFive.map(formatTime).join('  ') || 'no times yet'));
  }

  /* ---------- recognition ---------- */

  /** Space or a tap: shows a question, if one isn't up already. */
  begin() {
    if (this.question || !this.pool.length) return;
    this.#ask();
  }

  /** Looking away makes the response time meaningless, so the question is dropped. */
  pause() {
    if (!this.question) return;
    this.question = null;
    this.#recognition();
  }

  #ask() {
    const c = pickCase(this.pool, this.answered?.case.id);
    if (!c) return;
    const question = { case: c, choices: choicesFor(c), shownAt: performance.now() };
    this.question = question;
    this.#recognition();
    requestAnimationFrame((now) => { question.shownAt = now; });
  }

  answer(index, at) {
    const { question } = this;
    if (!question || question.chosen || !question.choices[index]) return;
    const chosen = question.choices[index];
    const ms = Math.max(0, at - question.shownAt);
    this.#record(question.case, 'recognition', ms, chosen === question.case);
    this.answered = { case: question.case, chosen, ms };
    question.chosen = chosen;
    this.#recognition();
    this.#side();
    setTimeout(() => {
      if (this.question === question) this.#ask(); // unless it was dropped meanwhile
    }, chosen === question.case ? HOLD.right : HOLD.wrong);
  }

  #recognition() {
    const { question, answered } = this;
    const box = $('recognition');
    const parts = [];
    if (question) {
      parts.push(
        svgBox('diagram', caseDiagram(question.case, false)),
        el('div', { class: 'choices' }, question.choices.map((c, i) => {
          // Once answered: a tick on the right one, a cross on a wrong pick.
          const mark = question.chosen && (c === question.case ? 'right' : c === question.chosen && 'wrong');
          return el('button', {
            class: question.chosen && (mark || 'other'),
            onclick: (e) => this.answer(i, e.timeStamp),
          }, el('small', {}, String(i + 1)), c.name, mark && el('span', {
            class: 'mark', role: 'img', 'aria-label': mark,
          }, mark === 'right' ? '✓' : '✗'));
        })),
      );
    } else {
      parts.push(el('div', { class: 'prompt' }, !this.pool.length ? 'Choose at least one case.' : byTouch() ? 'Tap to start' : 'Press Space to start'));
    }
    const line = el('p', { class: 'answer', role: 'status' });
    if (answered) {
      const right = answered.chosen === answered.case;
      line.append(right ? 'Right: ' : `Not ${answered.chosen.name}: `, el('b', {}, answered.case.name),
        ` in ${formatTime(Math.floor(answered.ms / 10))}`);
    }
    box.replaceChildren(...parts, line);
  }

  /* ---------- left sidebar ---------- */

  #select(ids, on) {
    const chosen = new Set(this.app.settings.cases);
    for (const id of ids) chosen[on ? 'add' : 'delete'](id);
    this.app.settings.cases = [...chosen];
    this.app.saveSettings();
    if (!chosen.has(this.upcoming?.case.id)) this.upcoming = null;
    if (!chosen.has(this.current?.case.id)) this.#deal();
    if (this.question && !chosen.has(this.question.case.id)) this.question = null;
    this.render();
  }

  #picker() {
    const { set, cases } = this.app.settings;
    const chosen = new Set(cases);
    const picker = $('picker');
    const { scrollTop } = picker;
    const box = (label, list, cls) => {
      const count = list.filter((c) => chosen.has(c.id)).length;
      return el('label', { class: cls }, el('input', {
        type: 'checkbox',
        checked: count === list.length,
        indeterminate: count > 0 && count < list.length,
        onchange: (e) => this.#select(list.map((c) => c.id), e.target.checked),
      }), label);
    };
    const all = CASES.filter((c) => c.set === set);
    picker.replaceChildren(box(`All ${all.length}`, all, ''));
    for (const [group, list] of Map.groupBy(all, (c) => c.group)) {
      picker.append(box(group, list, 'group'), el('div', { class: 'tiles' }, list.map((c) => el('button', {
        ariaPressed: String(chosen.has(c.id)),
        innerHTML: this.#thumb(c),
        onclick: () => this.#select([c.id], !chosen.has(c.id)),
      }, c.name))));
    }
    picker.scrollTop = scrollTop;
  }

  #thumbs = new Map();

  #thumb(c) {
    if (!this.#thumbs.has(c.id)) this.#thumbs.set(c.id, caseDiagram(c, false));
    return this.#thumbs.get(c.id);
  }

  /* ---------- right sidebar ---------- */

  /** In recognition this follows the last answer, so it never gives one away. */
  #side() {
    const c = this.recognition ? this.answered?.case : this.current?.case;
    this.#caseStats(c);
    this.#caseView(c);
  }

  #caseStats(current) {
    const box = $('case-stats');
    const { scrollTop } = box;
    const sections = [];
    if (current) {
      const s = caseStats(this.attempts.get(current.id));
      const pairs = [['Count', String(s.count)], ['Best', formatTime(s.best)], ['Mean', formatTime(s.mean)],
        ['Last 12 average', formatTime(s.ao12)], ['Recognition', percent(s.accuracy)]];
      sections.push(el('section', {}, el('h2', {}, current.name),
        el('dl', {}, pairs.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]))));
    }
    const { by, down } = this.sort;
    const rows = CASES.map((c, i) => ({ c, i, ...caseStats(this.attempts.get(c.id)) }));
    rows.sort((a, b) => {
      if (by === 'name') return down ? b.i - a.i : a.i - b.i;
      if (a[by] === null || b[by] === null) return (a[by] === null) - (b[by] === null) || a.i - b.i;
      return (down ? b[by] - a[by] : a[by] - b[by]) || a.i - b.i;
    });
    const head = COLUMNS.map(([key, label]) => el('th', { ariaSort: key !== by ? null : down ? 'descending' : 'ascending' },
      el('button', {
        ariaPressed: String(key === by),
        onclick: () => {
          this.sort = { by: key, down: key === by ? !down : key !== 'name' };
          this.#side();
        },
      }, label + (key !== by ? '' : down ? ' ↓' : ' ↑'))));
    sections.push(el('section', {}, el('h2', {}, 'All cases'), el('table', {},
      el('thead', {}, el('tr', {}, head)),
      el('tbody', {}, rows.map((r) => el('tr', { class: r.c === current && 'now' },
        [r.c.name, String(r.count), formatTime(r.mean), formatTime(r.ao12), percent(r.accuracy)]
          .map((t) => el('td', {}, t))))))));
    box.replaceChildren(...sections);
    box.scrollTop = scrollTop;
  }

  #caseView(c) {
    const box = $('case-view');
    if (!c) {
      box.replaceChildren(el('p', { class: 'muted' }, this.recognition ? 'Each case shows up here once you’ve answered.' : ''));
      return;
    }
    const { settings } = this.app;
    const toggle = el('button', {
      class: 'link',
      onclick: () => {
        settings.showAlg = !settings.showAlg;
        this.app.saveSettings();
        this.#caseView(c);
      },
    }, settings.showAlg ? 'Hide alg' : 'Show alg');
    box.replaceChildren(
      el('header', {}, el('h2', {}, c.name), toggle),
      svgBox('diagram', caseDiagram(c)),
      ...(settings.showAlg ? [
        el('p', { class: 'alg' }, this.algOf(c)),
        el('div', { class: 'controls' }, el('button', { onclick: () => this.#editAlg(c) }, 'Edit alg')),
      ] : []),
    );
  }

  #editAlg(c) {
    const field = el('textarea', { rows: 2, value: this.algOf(c), spellcheck: 'false', 'aria-label': `Alg for ${c.name}` });
    const message = el('p', { class: 'muted', role: 'status' });
    const save = el('button', {}, 'Save');
    let warned = null;
    const keep = (alg) => {
      if (alg === c.alg) {
        this.custom.delete(c.id);
        this.app.guard(store.remove('customAlgs', c.id));
      } else {
        this.custom.set(c.id, alg);
        this.app.guard(store.put('customAlgs', { caseId: c.id, alg }));
      }
      this.#caseView(c);
    };
    save.onclick = () => {
      const alg = field.value.trim().replace(/\s+/g, ' ');
      const warning = algWarning(alg, c);
      if (!warning.text || warned === alg) {
        keep(alg);
        return;
      }
      message.textContent = warning.text;
      if (warning.fatal) return;
      warned = alg;
      save.textContent = 'Save anyway';
    };
    field.oninput = () => { warned = null; message.textContent = ''; save.textContent = 'Save'; };
    field.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); save.click(); }
      if (e.key === 'Escape') this.#caseView(c);
    };
    $('case-view').replaceChildren(
      el('h2', {}, c.name), svgBox('diagram', caseDiagram(c)), field, message,
      el('div', { class: 'controls' }, save,
        el('button', { onclick: () => this.#caseView(c) }, 'Cancel'),
        this.custom.has(c.id) && el('button', { onclick: () => keep(c.alg) }, 'Use default')),
    );
    field.focus();
  }

  #listen() {
    $('sets').onclick = (e) => {
      const { set } = e.target.dataset;
      if (!set) return;
      this.app.settings.set = set;
      this.app.saveSettings();
      $('picker').scrollTop = 0;
      this.render();
    };
  }
}

/** What's wrong with an alg for a case, if anything. Fatal ones can't be saved. */
export function algWarning(alg, c) {
  if (!alg) return { text: 'Type an alg first.', fatal: true };
  try {
    const angle = checkAlg(alg, caseState(caseById.get(c.id).alg), c.set);
    if (angle === '') return {};
    if (angle === null) return { text: `This doesn’t solve ${c.name}.` };
    return { text: `This solves ${c.name} from another angle. Start it with ${angle} to match the diagram.` };
  } catch (error) {
    return { text: `${error.message}.`, fatal: true };
  }
}
