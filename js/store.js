// IndexedDB storage, backup files and csTimer import.
//
// Solve ids sort in solve order, so reading a session by index returns it sorted:
// imported ids start with "c" and a zero-padded position, native ones with "s"
// and a zero-padded time.

const NAME = 'better-cstimer';
const STORES = ['sessions', 'solves', 'attempts', 'customAlgs'];
const KEYS = { sessions: 'id', solves: 'id', attempts: 'id', customAlgs: 'caseId' };

let db = null;

const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const finished = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Storage failed'));
});

const write = (stores) => {
  if (!db) throw new Error('Storage is unavailable');
  return db.transaction(stores, 'readwrite', { durability: 'strict' });
};
const read = (store) => db.transaction(store).objectStore(store);

export async function open() {
  const request = indexedDB.open(NAME, 1);
  request.onupgradeneeded = () => {
    for (const name of STORES) request.result.createObjectStore(name, { keyPath: KEYS[name] });
    request.transaction.objectStore('solves').createIndex('sessionId', 'sessionId');
  };
  db = await done(request);
  db.onversionchange = () => { db.close(); db = null; };
}

export const available = () => db !== null;

export const all = async (store) => (db ? done(read(store).getAll()) : []);

export const solvesOf = async (sessionId) =>
  (db ? done(read('solves').index('sessionId').getAll(sessionId)) : []);

export const countSolves = async (sessionId) =>
  (db ? done(read('solves').index('sessionId').count(sessionId)) : 0);

export async function put(store, record) {
  const tx = write([store]);
  tx.objectStore(store).put(record);
  return finished(tx);
}

export async function remove(store, key) {
  const tx = write([store]);
  tx.objectStore(store).delete(key);
  return finished(tx);
}

export async function removeSession(id) {
  const tx = write(['sessions', 'solves']);
  tx.objectStore('sessions').delete(id);
  const solves = tx.objectStore('solves');
  solves.index('sessionId').getAllKeys(id).onsuccess = (e) => {
    for (const key of e.target.result) solves.delete(key);
  };
  return finished(tx);
}

/** Adds the records whose keys aren't stored yet. Returns how many of each were added. */
export async function addMissing(data) {
  const tx = write(STORES);
  const added = {};
  let sessions;
  for (const name of STORES) {
    const store = tx.objectStore(name);
    const known = new Set(await done(store.getAllKeys()));
    if (name === 'sessions') sessions = known;
    added[name] = 0;
    for (const record of data[name] ?? []) {
      const key = record[KEYS[name]];
      if (known.has(key)) continue;
      if (name === 'solves' && !sessions.has(record.sessionId)) continue; // nowhere to show it
      known.add(key);
      store.put(record);
      added[name]++;
    }
  }
  await finished(tx);
  return added;
}

/* ---------- ids ---------- */

let lastAt = 0;

/** An id that sorts after every id made before it on this page. */
export function newId(prefix, now = Date.now()) {
  lastAt = Math.max(now, lastAt + 1);
  const random = Math.floor(Math.random() * 36 ** 5).toString(36).padStart(5, '0');
  return `${prefix}${lastAt.toString(36).padStart(9, '0')}${random}`;
}

/* ---------- backup ---------- */

export async function makeBackup(settings) {
  const data = { app: NAME, version: 1, exportedAt: Date.now(), settings };
  for (const name of STORES) data[name] = await all(name);
  return JSON.stringify(data);
}

const isId = (v) => typeof v === 'string' && v.length > 0;
const isTime = (v) => Number.isFinite(v) && v >= 0;
const text = (v) => (typeof v === 'string' ? v : '');
const goal = (v) => (Number.isFinite(v) && v > 0 ? v : null);

// Files can be edited or damaged, so each record is rebuilt from the fields we know.
const CLEAN = {
  sessions: (r) => isId(r.id) && {
    id: r.id, name: text(r.name) || 'Session', order: Number(r.order) || 0,
    targetMs: goal(r.targetMs), subXMs: goal(r.subXMs),
  },
  solves: (r) => isId(r.id) && isId(r.sessionId) && isTime(r.ms) && [0, 2000, -1].includes(r.penalty) && {
    id: r.id, sessionId: r.sessionId, ms: Math.round(r.ms), penalty: r.penalty,
    scramble: text(r.scramble), comment: text(r.comment), at: isTime(r.at) ? r.at : 0,
    retry: r.retry === true, typed: r.typed === true,
  },
  attempts: (r) => isId(r.id) && isId(r.caseId) && isTime(r.ms) && ['drill', 'recognition'].includes(r.kind) && {
    id: r.id, caseId: r.caseId, kind: r.kind, ms: Math.round(r.ms), correct: r.correct !== false,
    at: isTime(r.at) ? r.at : 0,
  },
  customAlgs: (r) => isId(r.caseId) && isId(r.alg) && { caseId: r.caseId, alg: r.alg },
};

export function cleanBackup(data) {
  const out = { settings: data.settings && typeof data.settings === 'object' ? data.settings : {} };
  for (const name of STORES) {
    const list = Array.isArray(data[name]) ? data[name] : [];
    out[name] = list.map((r) => r && typeof r === 'object' && CLEAN[name](r)).filter(Boolean);
  }
  return out;
}

/* ---------- csTimer import ---------- */

// Scramble types that are one ordinary 3x3 solve: random state, random move,
// for noobs, one-handed, blindfolded, fewest moves and feet.
const TYPES_3X3 = new Set(['333', '333o', '333noob', '333oh', '333ni', '333fm', '333ft']);

const parsed = (value, fallback) => {
  if (typeof value !== 'string') return value ?? fallback;
  try { return JSON.parse(value) ?? fallback; } catch { return fallback; }
};

function readSolve(entry, sessionId, position) {
  if (!Array.isArray(entry) || !Array.isArray(entry[0])) return null;
  const [[penalty, ms], scramble, comment, date] = entry;
  if (!isTime(ms) || !Number.isFinite(penalty)) return null;
  const seconds = isTime(date) ? date : 0;
  return {
    id: `c${sessionId}-${String(position).padStart(7, '0')}-${seconds}-${Math.round(ms)}`,
    sessionId,
    ms: Math.round(ms),
    penalty: penalty < 0 ? -1 : penalty > 0 ? 2000 : 0,
    scramble: text(scramble).trim(),
    comment: text(comment),
    at: seconds * 1000,
    retry: false,
    typed: false,
  };
}

/** Reads a csTimer export object into sessions with their solves, skipping empty ones. */
export function readCsTimer(data) {
  const info = parsed(parsed(data.properties, {}).sessionData, {});
  const sessions = [];
  const used = new Set();
  for (const key of Object.keys(data)) {
    const number = /^session(\d+)$/.exec(key)?.[1];
    const list = number && parsed(data[key], []);
    if (!Array.isArray(list) || !list.length) continue;
    const meta = info[number] ?? {};
    // csTimer reuses session numbers after a delete, so the first solve names the session.
    const [first] = list;
    let id = isTime(first?.[3]) ? `cst-${first[3]}-${first[0]?.[1]}` : `cst-n${number}`;
    if (used.has(id)) id += `-${number}`;
    used.add(id);
    const type = meta.opt?.scrType ?? meta.scr ?? '333';
    const solves = list.map((entry, i) => readSolve(entry, id, i)).filter(Boolean);
    sessions.push({
      id,
      // csTimer names a new session after its number.
      name: String(meta.name ?? number) === number ? `Session ${number}` : String(meta.name).trim() || `Session ${number}`,
      rank: Number(meta.rank) || Number(number),
      type,
      is3x3: TYPES_3X3.has(type),
      solves,
      skipped: list.length - solves.length,
    });
  }
  return sessions.sort((a, b) => a.rank - b.rank);
}

/**
 * Imported solves that aren't in a session yet. Ids include the position, which
 * shifts if a solve is deleted in csTimer, so solves are matched on what they are.
 */
export function onlyNew(existing, incoming) {
  const print = (s) => `${s.at}|${s.ms}|${s.scramble}`;
  const seen = new Map();
  for (const s of existing) seen.set(print(s), (seen.get(print(s)) ?? 0) + 1);
  return incoming.filter((s) => {
    const left = seen.get(print(s)) ?? 0;
    if (left) seen.set(print(s), left - 1);
    return !left;
  });
}

/** Adds chosen csTimer sessions. Returns { added, known }. */
export async function importCsTimer(chosen, firstOrder) {
  const sessions = chosen.map((s, i) => (
    { id: s.id, name: s.name, order: firstOrder + i, targetMs: null, subXMs: null }));
  const solves = [];
  let total = 0;
  for (const s of chosen) {
    solves.push(...onlyNew(await solvesOf(s.id), s.solves));
    total += s.solves.length;
  }
  const { solves: added } = await addMissing({ sessions, solves });
  return { added, known: total - added };
}

/** Works out what an import file is. Throws if it's neither kind. */
export function readImport(fileText) {
  const data = parsed(fileText, null);
  if (data && typeof data === 'object') {
    if (data.app === NAME) return { kind: 'backup', data: cleanBackup(data) };
    if (Object.keys(data).some((k) => /^session\d+$/.test(k))) {
      return { kind: 'cstimer', sessions: readCsTimer(data) };
    }
  }
  throw new Error("This isn't a backup or a csTimer export.");
}
