// Small DOM helpers: elements, one popover at a time, two-click deletes, notes.

export const $ = (id) => document.getElementById(id);

/** el('button', { class: 'x', onclick }, 'text', child). Text is never parsed as HTML. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key in node && !['type', 'spellcheck'].includes(key)) node[key] = value;
    else node.setAttribute(key === 'class' ? 'class' : key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/** True on phones and tablets, where hints should talk about touch. */
export const byTouch = () => matchMedia('(pointer: coarse)').matches;

/** For markup from draw.js, which holds no user text. */
export const svgBox = (cls, markup) => el('div', { class: cls, innerHTML: markup });

const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const moments = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export const formatDate = (at, withTime = false) => (at ? (withTime ? moments : dates).format(at) : 'No date');

export const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

/* ---------- popover ---------- */

let anchor = null;
let opener = null; // an Enter key press returns focus here on close

export const menuOpen = () => !$('menu').hidden;

export function closeMenu() {
  const menu = $('menu');
  if (menu.hidden) return;
  // Leaving a field saves it, so blur before the field goes away.
  if (menu.contains(document.activeElement)) document.activeElement.blur();
  menu.hidden = true;
  menu.replaceChildren();
  anchor?.setAttribute('aria-expanded', 'false');
  if (opener?.isConnected) opener.focus();
  anchor = opener = null;
}

/** Shows content next to a button. Clicking the same button again closes it. */
export function openMenu(button, label, ...content) {
  const again = anchor === button && menuOpen();
  const keyboard = button.matches(':focus-visible');
  closeMenu();
  if (again) return;
  anchor = button;
  if (keyboard) opener = button;
  button.setAttribute('aria-expanded', 'true');
  const menu = $('menu');
  menu.setAttribute('aria-label', label);
  menu.replaceChildren(...content);
  menu.hidden = false;
  placeMenu();
  if (keyboard) menu.querySelector('button, input, select, textarea')?.focus();
}

function placeMenu() {
  const menu = $('menu');
  const at = anchor.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = menu;
  // Solve rows open to the right, if there's room.
  const beside = anchor.closest('#left') !== null && at.right + w + 16 <= innerWidth;
  const x = beside ? at.right + 8 : at.left + w > innerWidth - 8 ? at.right - w : at.left;
  const y = beside ? at.top : at.bottom + 6;
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, innerHeight - h - 8))}px`;
}

document.addEventListener('pointerdown', (e) => {
  if (menuOpen() && !$('menu').contains(e.target) && !anchor.contains(e.target)) closeMenu();
});
// An on-screen keyboard can change the height alone. That mustn't close the field being typed in.
let lastWidth = globalThis.innerWidth;
addEventListener('resize', () => {
  if (innerWidth !== lastWidth) closeMenu();
  else if (menuOpen()) placeMenu();
  lastWidth = innerWidth;
});

/* ---------- two-click buttons ---------- */

/** Turns a click into a question; the second click within 3 s runs the action. */
export function askTwice(button, question, action) {
  if (button.dataset.sure) {
    settle(button);
    action();
    return;
  }
  button.dataset.sure = button.textContent || ' ';
  button.dataset.title = button.title;
  button.textContent = question;
  button.title = 'Click again to confirm';
  button.timer = setTimeout(() => settle(button), 3000);
}

function settle(button) {
  clearTimeout(button.timer);
  button.textContent = button.dataset.sure.trim();
  button.title = button.dataset.title;
  delete button.dataset.sure;
}

/* ---------- notes ---------- */

let noteTimer;

/** A quiet line at the bottom. Stays until dismissed if it has an action. */
export function note(message, actionLabel, action) {
  clearTimeout(noteTimer);
  const box = $('note');
  const hide = () => { box.hidden = true; };
  box.replaceChildren(
    message,
    action ? el('button', { class: 'link', onclick: () => { hide(); action(); } }, actionLabel) : '',
    el('button', { class: 'icon', 'aria-label': 'Dismiss', onclick: hide }, '×'),
  );
  box.hidden = false;
  if (!action) noteTimer = setTimeout(hide, 8000);
}

/* ---------- graph tooltip ---------- */

/** Shows lines of [value, label] near the pointer; no rows hides it. */
export function tip(e, title, rows) {
  const box = $('tip');
  box.hidden = !rows;
  if (!rows) return;
  box.replaceChildren(el('div', { class: 'muted' }, title), ...rows.map(([value, label, key]) => (
    el('div', {}, key ? el('i', { class: `key ${key}` }) : '', el('b', {}, value), ` ${label}`))));
  const x = Math.min(e.clientX + 12, innerWidth - box.offsetWidth - 8);
  const y = e.clientY - box.offsetHeight - (e.pointerType === 'touch' ? 32 : 10); // clear of the finger
  box.style.left = `${x}px`;
  box.style.top = `${y < 8 ? e.clientY + 16 : y}px`;
}
