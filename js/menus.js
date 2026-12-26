// Popovers: sessions, settings, one solve's details, and choosing csTimer sessions.

import { result, formatTime, formatSolve } from './stats.js';
import * as store from './store.js';
import { $, askTwice, closeMenu, el, formatDate, note, openMenu, plural } from './ui.js';

/* ---------- sessions ---------- */

/** @param app { sessions, session, open(id), create(), rename(session, name), remove(session) } */
export async function openSessions(app) {
  const button = $('session-button');
  const counts = await Promise.all(app.sessions.map((s) => store.countSolves(s.id)));
  const rows = app.sessions.map((session, i) => {
    const current = session === app.session;
    const row = el('div', { class: 'row' });
    const show = () => row.replaceChildren(
      el('button', {
        class: 'grow', ariaPressed: String(current), onclick: () => { closeMenu(); app.open(session.id); },
      }, session.name),
      el('span', { class: 'muted' }, counts[i].toLocaleString()),
      el('button', { class: 'link', onclick: rename }, 'Rename'),
      el('button', {
        class: 'link',
        onclick: (e) => askTwice(e.target, `Delete ${plural(counts[i], 'solve')}?`, () => { closeMenu(); app.remove(session); }),
      }, 'Delete'),
    );
    const rename = () => {
      const field = el('input', { type: 'text', class: 'grow', value: session.name, 'aria-label': 'Session name', maxLength: 60 });
      field.onchange = () => { if (field.value.trim()) app.rename(session, field.value.trim()); };
      field.onblur = show;
      field.onkeydown = (e) => { if (e.key === 'Enter') field.blur(); };
      row.replaceChildren(field);
      field.select();
    };
    show();
    return row;
  });
  openMenu(button, 'Sessions', el('h2', {}, 'Sessions'), el('div', { class: 'scroll' }, rows),
    el('button', { onclick: () => { closeMenu(); app.create(); } }, 'New session'));
}

/* ---------- one solve ---------- */

const PENALTIES = [[0, 'OK'], [2000, '+2'], [-1, 'DNF']];

/** @param on { penalty(solve, value), comment(solve, text), retry(solve), remove(solve) } */
export function openSolve(button, solve, number, on) {
  const heading = el('h2');
  const choices = PENALTIES.map(([value, label]) => el('button', { onclick: () => { on.penalty(solve, value); show(); } }, label));
  const show = () => {
    const raw = solve.penalty ? ` (${formatTime(result({ ...solve, penalty: 0 }))})` : '';
    heading.textContent = `${number}. ${formatSolve(solve)}${solve.ms || solve.penalty >= 0 ? raw : ''}`;
    choices.forEach((b, i) => { b.ariaPressed = String(PENALTIES[i][0] === solve.penalty); });
  };
  show();
  openMenu(button, 'Solve details',
    heading,
    el('p', { class: 'muted' }, [formatDate(solve.at, true), solve.typed && 'typed', solve.retry && 'retry, not counted'].filter(Boolean).join(' · ')),
    el('p', { class: 'scramble' }, solve.scramble || 'No scramble'),
    el('div', { class: 'controls' }, choices),
    el('textarea', {
      rows: 2, value: solve.comment, placeholder: 'Comment', 'aria-label': 'Comment',
      onchange: (e) => on.comment(solve, e.target.value.trim()),
    }),
    el('div', { class: 'controls' },
      solve.scramble && el('button', { onclick: () => { closeMenu(); on.retry(solve); } }, 'Retry'),
      el('button', { onclick: (e) => askTwice(e.target, 'Delete?', () => { closeMenu(); on.remove(solve); }) }, 'Delete')));
}

/* ---------- settings ---------- */

/** @param app { settings, applySettings(), toggleTheme(), reload(sessionId), exported() } */
export function openSettings(app) {
  const { settings } = app;
  const check = (key, label) => el('label', { class: 'row' }, label, el('input', {
    type: 'checkbox', checked: settings[key], onchange: (e) => { settings[key] = e.target.checked; app.applySettings(); },
  }));
  const file = el('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', hidden: true });
  file.onchange = () => { if (file.files[0]) importFile(file.files[0], app); };
  openMenu($('settings-button'), 'Settings',
    el('h2', {}, 'Settings'),
    // Phones have no room for the toolbar's theme button.
    el('label', { class: 'row only-phone' }, 'Dark theme', el('input', {
      type: 'checkbox', checked: document.documentElement.dataset.theme === 'dark', onchange: app.toggleTheme,
    })),
    check('inspection', '15-second inspection'),
    check('beep', 'Beep at 8 and 12 seconds'),
    el('label', { class: 'row' }, 'Hold time', el('select', {
      onchange: (e) => { settings.holdMs = Number(e.target.value); app.applySettings(); },
    }, [100, 200, 300, 400, 550].map((ms) => el('option', { value: String(ms), selected: ms === settings.holdMs }, `${ms} ms`)))),
    el('h2', {}, 'Your data'),
    el('p', { class: 'muted' }, 'Solves are kept in this browser only. Clearing site data erases them, so keep a backup.'),
    el('div', { class: 'controls' },
      el('button', { onclick: () => { closeMenu(); exportBackup(app); } }, 'Export backup'),
      el('button', { onclick: () => file.click() }, 'Import')),
    el('p', { class: 'muted' }, 'Import reads a backup or a csTimer export.'),
    file);
}

export async function exportBackup(app) {
  try {
    const url = URL.createObjectURL(new Blob([await store.makeBackup(app.settings)], { type: 'application/json' }));
    const day = new Date().toLocaleDateString('sv'); // YYYY-MM-DD
    el('a', { href: url, download: `better-cstimer-${day}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    app.exported();
  } catch (error) {
    note(`The backup failed: ${error.message}`);
  }
}

async function importFile(file, app) {
  try {
    const found = store.readImport(await file.text());
    if (found.kind === 'cstimer') {
      chooseSessions(found.sessions, app);
      return;
    }
    const added = await store.addMissing(found.data);
    closeMenu();
    const total = Object.values(added).reduce((a, b) => a + b);
    await app.reload(null, found.data.settings);
    note(total ? `Added ${plural(added.solves, 'solve')} and ${plural(added.attempts, 'trainer result')}.` : 'Everything in that file is already here.');
  } catch (error) {
    closeMenu();
    note(error.message);
  }
}

function chooseSessions(sessions, app) {
  if (!sessions.length) throw new Error('That csTimer export has no solves.');
  const boxes = sessions.map((s) => el('input', { type: 'checkbox', checked: s.is3x3 }));
  const go = el('button', {}, 'Import');
  const update = () => { go.disabled = !boxes.some((b) => b.checked); };
  update();
  go.onclick = async () => {
    go.disabled = true;
    const chosen = sessions.filter((_, i) => boxes[i].checked);
    try {
      const { added, known } = await store.importCsTimer(chosen, app.sessions.length + 1);
      closeMenu();
      await app.reload(chosen[0].id);
      const skipped = chosen.reduce((n, s) => n + s.skipped, 0);
      note([`Added ${plural(added, 'solve')}.`, known && `${known.toLocaleString()} already here.`,
        skipped && `${plural(skipped, 'entry').replace('entrys', 'entries')} couldn’t be read.`].filter(Boolean).join(' '));
    } catch (error) {
      closeMenu();
      note(`The import failed: ${error.message}`);
    }
  };
  closeMenu();
  openMenu($('settings-button'), 'Import from csTimer',
    el('h2', {}, 'Import from csTimer'),
    el('div', { class: 'scroll', onchange: update }, sessions.map((s, i) => el('label', { class: 'row' },
      boxes[i], el('span', { class: 'grow' }, s.name),
      el('span', { class: 'muted' }, `${s.is3x3 ? '' : `${s.type} · `}${s.solves.length.toLocaleString()}`)))),
    go);
}
