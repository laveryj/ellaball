import { generate, check, centreRange, inCentre, onRookEdge } from './queens.js?v=6';

const $ = id => document.getElementById(id);
const KEY = 'superQueens.v1';

// Password gate. This is obscurity, not security: the hash is right here in the
// source, and anyone who reads it can try words until one matches. It only keeps
// the game from sitting open to casual visitors. The answer is trimmed and
// lower-cased before hashing, so "Butter" and "butter " both work.
const PASS_HASH = 'c9b82b90ae572c840a7698cf0fbbb1d7d554fddcb52266dfc5e84f343e9cddda';

const PAL = ['#ff9e9e', '#ffc285', '#fff09a', '#d2f29b', '#97e6b8', '#94ebe2', '#a3d8ff', '#a7b5ff', '#cfb0ff', '#f7aee8', '#ffc9d9', '#e3c7a3', '#e4e1f2'];
const CONFETTI = ['#ff9e9e', '#ffd23f', '#d2f29b', '#94ebe2', '#a3d8ff', '#cfb0ff', '#f7aee8', '#ffffff'];

const MODES = {
  inf: { name: 'Infinite Queens', desc: 'Complete a 10×10 grid to become a Super Queen.', color: '#f7aee8', icon: 'p-queen', best: v => v ? `${v}×${v}` : '–' },
  cage: { name: 'Caged Queens', desc: 'Navigate no-go zones to avoid being a Caged Queen.', color: '#a3d8ff', icon: 'p-rook', best: v => v ? `L${v}` : '–' },
  kq: { name: 'Kings and Queens', desc: 'Like Chess, but better (because I made it).', color: '#fff09a', icon: 'p-king', best: v => v ? `${v}×${v}` : '–' },
};

// ---------- saved state ----------
const blankStats = () => ({ best: 0, played: 0, levels: 0, fastest: null });
function load() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { s = {}; }
  s.v = 1;
  s.unlocked = !!s.unlocked;
  s.name = typeof s.name === 'string' ? s.name : '';
  s.askedName = !!s.askedName;
  s.stats = s.stats || {};
  s.runs = s.runs || {};
  for (const m of Object.keys(MODES)) s.stats[m] = { ...blankStats(), ...s.stats[m] };
  return s;
}
let S = load();
// Test links: ?lock asks for the password again and keeps everything else;
// ?reset wipes this phone's name, stats and runs, like a first visit.
{
  const q = new URLSearchParams(location.search);
  if (q.has('reset')) { localStorage.removeItem(KEY); S = load(); }
  if (q.has('lock')) { S.unlocked = false; save(); }
  if (q.has('reset') || q.has('lock')) history.replaceState(null, '', location.pathname);
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode or full: play on without saving */ }
}

// ---------- screens ----------
const SCREENS = ['gate', 'name', 'menu', 'game'];
function show(id) {
  for (const s of SCREENS) $(s).hidden = s !== id;
  // the landing page stays plain and white and doesn't name the game
  const gate = id === 'gate';
  document.title = gate ? 'Ella Ball' : 'Super Queens';
  document.documentElement.classList.toggle('plain', gate);
  document.querySelector('meta[name="theme-color"]').content = gate ? '#ffffff' : '#14101f';
  if (id !== 'game') stopTimer();
}
function overlay(id, on) { $(id).hidden = !on; }

const buzz = p => { try { navigator.vibrate?.(p); } catch { /* not supported */ } };
const fmt = ms => {
  const t = Math.floor(ms / 1000), m = Math.floor(t / 60), s = t % 60;
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};

// ---------- gate ----------
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
$('gateForm').addEventListener('submit', async e => {
  e.preventDefault();
  const guess = $('pw').value.trim().toLowerCase();
  let ok = false;
  try { ok = guess && (await sha256(guess)) === PASS_HASH; } catch { $('pwMsg').textContent = 'This page needs a secure connection.'; return; }
  if (ok) {
    S.unlocked = true; save();
    $('pw').value = '';
    afterUnlock();
  } else {
    $('pwMsg').textContent = 'Try again!';
    const f = $('gateForm'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
    buzz(60);
  }
});
$('hintBtn').addEventListener('click', () => { $('hint').hidden = false; $('hintBtn').hidden = true; });

function afterUnlock() {
  if (!S.askedName) { $('nameIn').value = S.name; show('name'); setTimeout(() => $('nameIn').focus(), 50); }
  else showMenu();
}

// ---------- name ----------
$('nameForm').addEventListener('submit', e => {
  e.preventDefault();
  S.name = $('nameIn').value.trim().slice(0, 20);
  S.askedName = true; save();
  $('nameIn').blur();
  showMenu();
});
$('nameSkip').addEventListener('click', () => { S.askedName = true; save(); showMenu(); });
$('hello').addEventListener('click', () => {
  if (S.name) return;
  $('nameIn').value = S.name; show('name'); });

// ---------- menu ----------
function showMenu() {
  $('hello').innerHTML = '';
  $('hello').append(S.name ? `Hi ${S.name}! Choose a game` : 'Choose a game');
  // no way to change a name once set; only an "add" link while there's none
  $('hello').disabled = !!S.name;
  if (!S.name) {
    const edit = document.createElement('span');
    edit.textContent = '· add your name';
    $('hello').append(edit);
  }
  $('modes').innerHTML = Object.entries(MODES).map(([m, M]) => {
    const st = S.stats[m], run = S.runs[m];
    const cells = [[M.best(st.best), 'Best'], [st.played, 'Played'], [st.levels, 'Levels'], [st.fastest == null ? '–' : fmt(st.fastest), 'Fastest']];
    const resume = run ? `<span class="resume">In progress: level ${run.level} · ${run.p.N}×${run.p.N}</span>` : '';
    return `<button class="mode" type="button" data-m="${m}"><span class="ic" style="background:${M.color}"><svg viewBox="0 0 24 24"><use href="#${M.icon}"/></svg></span><b>${M.name}</b><span class="d">${M.desc}</span><span class="stats">${cells.map(([v, l]) => `<div><strong>${v}</strong><small>${l}</small></div>`).join('')}</span>${resume}</button>`;
  }).join('');
  show('menu');
}
let sheetMode = null;
$('modes').addEventListener('click', e => {
  const b = e.target.closest('.mode');
  if (!b) return;
  const m = b.dataset.m, run = S.runs[m];
  if (!run) return newRun(m);
  sheetMode = m;
  $('shTitle').textContent = MODES[m].name;
  $('shContinue').textContent = `Continue: level ${run.level} · ${run.p.N}×${run.p.N}`;
  overlay('sheet', true);
});
$('shContinue').addEventListener('click', () => { overlay('sheet', false); openRun(sheetMode); });
$('shNew').addEventListener('click', () => { overlay('sheet', false); newRun(sheetMode); });
$('shCancel').addEventListener('click', () => overlay('sheet', false));
$('resetBtn').addEventListener('click', () => overlay('confirm', true));
$('cfNo').addEventListener('click', () => overlay('confirm', false));
$('cfYes').addEventListener('click', () => {
  for (const m of Object.keys(MODES)) S.stats[m] = blankStats();
  save(); overlay('confirm', false); showMenu();
});

// ---------- puzzle making (background worker, with a main-thread fallback) ----------
let worker = null, seq = 0;
const pending = new Map();
try {
  worker = new Worker('worker.js?v=6', { type: 'module' });
  worker.onmessage = e => {
    const job = pending.get(e.data.id);
    if (!job) return;
    pending.delete(e.data.id);
    if (e.data.puzzle) job.resolve(e.data.puzzle);
    else job.resolve(generate(job.mode, job.level));
  };
  worker.onerror = () => {
    worker = null;
    for (const [id, job] of pending) { pending.delete(id); job.resolve(generate(job.mode, job.level)); }
  };
} catch { worker = null; }

const inflight = new Map(); // "mode:level" -> promise
function makePuzzle(mode, level) {
  const key = mode + ':' + level;
  if (inflight.has(key)) return inflight.get(key);
  const pr = new Promise(resolve => {
    if (worker) {
      const id = ++seq;
      pending.set(id, { resolve, mode, level });
      worker.postMessage({ id, mode, level });
    } else setTimeout(() => resolve(generate(mode, level)), 30);
  }).finally(() => inflight.delete(key));
  inflight.set(key, pr);
  return pr;
}

// Build the following level while this one is played, and keep it with the run.
function pregen(mode) {
  const run = S.runs[mode];
  if (!run || (run.next && run.next.level === run.level + 1)) return;
  const want = run.level + 1;
  makePuzzle(mode, want).then(p => {
    const r = S.runs[mode];
    if (r && r.level + 1 === want) { r.next = p; save(); }
  });
}

// ---------- runs ----------
let run = null, mode = null;
let piece = 2;

async function newRun(m) {
  S.stats[m].played++;
  S.runs[m] = null; save();
  mode = m; run = null;
  enterGame(m);
  setLoading(true, 1, m);
  const p = await makePuzzle(m, 1);
  if (mode !== m) return;
  S.runs[m] = { level: 1, p, board: new Array(p.N * p.N).fill(0), elapsed: 0, next: null, superShown: false, undo: [], hints: 0, hintsLeft: MAX_HINTS };
  save();
  openRun(m);
}

function openRun(m) {
  mode = m; run = S.runs[m];
  enterGame(m);
  if (run.done) return nextLevel(); // saved right after a win: go straight on
  setLoading(false);
  buildBoard();
  startTimer();
  pregen(m);
}

function enterGame(m) {
  $('gTitle').textContent = MODES[m].name;
  $('gSub').textContent = '';
  $('timer').textContent = '0:00';
  $('board').innerHTML = '';
  $('dots').innerHTML = '';
  $('legend').hidden = $('picker').hidden = m !== 'kq';
  piece = 2; syncPicker();
  show('game');
}

function setLoading(on, level, m) {
  $('loading').hidden = !on;
  $('board').style.visibility = on ? 'hidden' : '';
  if (on) {
    const N = m === 'cage' ? Math.min(10, 5 + Math.floor((level - 1) / 2)) : m === 'kq' ? 4 + level : 3 + level;
    $('loadTxt').textContent = `Making a ${N}×${N} puzzle…`;
  }
}

// ---------- board ----------
let cells = [], colours = [], lastBad = new Set();

// How different two colours look (OKLab distance), so neighbouring regions get
// colours that are far apart to the eye, not just far apart in the list.
function oklab(hex) {
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const r = lin(parseInt(hex.slice(1, 3), 16)), g = lin(parseInt(hex.slice(3, 5), 16)), b = lin(parseInt(hex.slice(5, 7), 16));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const LAB = PAL.map(oklab);
const DIST = LAB.map(a => LAB.map(b => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));

// Neighbouring regions get the most different-looking colours available. Past 13
// regions colours repeat, never next to each other, and the repeat gets a faint dot pattern.
function assignColours(p) {
  const { N, reg } = p;
  const adj = Array.from({ length: N }, () => new Set());
  for (let k = 0; k < N * N; k++) {
    const g = reg[k];
    if (g < 0) continue;
    for (const n of [k % N < N - 1 ? k + 1 : -1, k + N < N * N ? k + N : -1]) {
      if (n >= 0 && reg[n] >= 0 && reg[n] !== g) { adj[g].add(reg[n]); adj[reg[n]].add(g); }
    }
  }
  const P = PAL.length, slot = [], uses = new Array(P).fill(0), alt = [];
  const order = [...Array(N).keys()].sort((a, b) => adj[b].size - adj[a].size);
  for (const g of order) {
    let best = 0, bestScore = -1e9;
    for (let s = 0; s < P; s++) {
      let near = 1, clash = false;
      for (const n of adj[g]) if (slot[n] !== undefined) {
        if (slot[n] === s) clash = true;
        near = Math.min(near, DIST[s][slot[n]]);
      }
      const score = (clash ? -1000 : 0) - uses[s] * 100 + near * 10;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    slot[g] = best; alt[g] = uses[best] > 0; uses[best]++;
  }
  // Tidy up (13 regions or fewer, one colour each): move or swap colours while
  // that makes neighbours look more different. Close pairs cost the most.
  if (N <= P) {
    const cost = (g, s) => { let c = 0; for (const n of adj[g]) c += slot[n] === s ? 100 : 1 / (DIST[s][slot[n]] + 0.03); return c; };
    for (let round = 0; round < 4; round++) {
      let better = false;
      for (let g = 0; g < N; g++) for (let s = 0; s < P; s++) {
        if (s === slot[g]) continue;
        const h = slot.indexOf(s), mine = slot[g];
        if (h < 0) {
          if (cost(g, s) < cost(g, mine) - 1e-9) { slot[g] = s; better = true; }
        } else {
          const before = cost(g, mine) + cost(h, s);
          slot[g] = s; slot[h] = mine;
          if (cost(g, s) + cost(h, mine) < before - 1e-9) better = true;
          else { slot[g] = mine; slot[h] = s; }
        }
      }
      if (!better) break;
    }
  }
  return slot.map((s, g) => ({ c: PAL[s], alt: alt[g] }));
}

function buildBoard() {
  const p = run.p, N = p.N, b = $('board');
  colours = assignColours(p);
  b.className = 'board';
  b.style.gridTemplateColumns = b.style.gridTemplateRows = `repeat(${N}, 1fr)`;
  b.innerHTML = p.reg.map((g, k) => g < 0
    ? `<div class="c blk" data-k="${k}" role="gridcell" aria-label="caged"></div>`
    : `<div class="c${colours[g].alt ? ' alt' : ''}" data-k="${k}" role="gridcell" style="background:${colours[g].c}"></div>`).join('');
  cells = [...b.children];
  if (p.kings) {
    const z = document.createElement('div');
    z.className = 'zone'; z.id = 'zone';
    b.append(z);
  }
  $('gSub').textContent = `Level ${run.level} · ${N}×${N}` + (p.blocked ? ` · ${p.blocked} caged` : '');
  if (mode === 'inf' && N <= 10) {
    $('dots').innerHTML = Array.from({ length: 7 }, (_, i) => `<i class="${i < N - 4 ? 'on' : ''}"></i>`).join('');
  } else $('dots').innerHTML = '';
  layout();
  lastBad = new Set();
  clearTimeout(hintTimer); $('toast').hidden = true;
  syncHints();
  paint(true);
}

function layout() {
  if (!run || $('game').hidden) return;
  const st = $('stage'), b = $('board'), N = run.p.N;
  const size = Math.floor(Math.min(st.clientWidth, st.clientHeight));
  if (size <= 0) return;
  const gap = N <= 8 ? 4 : N <= 12 ? 3 : 2;
  const pad = N <= 12 ? 6 : 4;
  const cell = (size - pad * 2 - gap * (N - 1)) / N;
  b.style.width = b.style.height = size + 'px';
  b.style.gap = gap + 'px';
  b.style.padding = pad + 'px';
  b.style.borderRadius = Math.max(6, Math.min(10, cell * 0.25)) + 'px';
  const rad = Math.max(2, Math.round(cell * 0.07)) + 'px';
  for (const c of cells) c.style.borderRadius = rad;
  if (run.p.kings) {
    const [lo, hi] = centreRange(N), a = cells[lo * N + lo], z = cells[hi * N + hi], zone = $('zone');
    zone.style.left = a.offsetLeft - 3 + 'px';
    zone.style.top = a.offsetTop - 3 + 'px';
    zone.style.width = z.offsetLeft + z.offsetWidth - a.offsetLeft + 6 + 'px';
    zone.style.height = z.offsetTop + z.offsetHeight - a.offsetTop + 6 + 'px';
  }
}
const ro = new ResizeObserver(() => layout());
ro.observe($('stage'));

const PIECE_ID = { 2: 'p-queen', 3: 'p-king', 4: 'p-rook' };
function paint(all, popK = -1) {
  const p = run.p, bd = run.board;
  const { bad, solved } = check(p, bd);
  for (let k = 0; k < cells.length; k++) {
    const v = bd[k], el = cells[k];
    if (p.reg[k] < 0) continue;
    const want = v >= 2 ? `pc:${v}` : v === 1 ? 'x' : '';
    if (all || el.dataset.v !== want) {
      el.dataset.v = want;
      el.innerHTML = v >= 2 ? `<svg class="pc" viewBox="0 0 24 24"><use href="#${PIECE_ID[v]}"/></svg>` : v === 1 ? '<svg class="x" viewBox="0 0 10 10"><use href="#p-x"/></svg>' : '';
    }
    el.classList.toggle('bad', bad.has(k));
    el.classList.toggle('pop', k === popK);
  }
  lastBad = bad;
  return solved;
}

// ---------- input: tap to cycle, drag to paint ✕ ----------
let drag = null;
const cellAt = (x, y) => {
  const el = document.elementFromPoint(x, y)?.closest?.('.c');
  return el && el.parentNode === $('board') ? +el.dataset.k : -1;
};
const playable = k => k >= 0 && run && run.p.reg[k] >= 0 && !run.done;

$('board').addEventListener('pointerdown', e => {
  const k = cellAt(e.clientX, e.clientY);
  if (!playable(k)) return;
  e.preventDefault();
  try { $('board').setPointerCapture(e.pointerId); } catch { /* fine */ }
  drag = { start: k, last: k, moved: false, erase: run.board[k] === 1, batch: [] };
});
$('board').addEventListener('pointermove', e => {
  if (!drag) return;
  const k = cellAt(e.clientX, e.clientY);
  if (k < 0 || k === drag.last) return;
  if (!drag.moved) { drag.moved = true; paintX(drag.start); }
  // fill any cells skipped by a fast swipe
  const N = run.p.N, r0 = (drag.last / N) | 0, c0 = drag.last % N, r1 = (k / N) | 0, c1 = k % N;
  const steps = Math.max(Math.abs(r1 - r0), Math.abs(c1 - c0));
  for (let i = 1; i <= steps; i++) paintX(Math.round(r0 + ((r1 - r0) * i) / steps) * N + Math.round(c0 + ((c1 - c0) * i) / steps));
  drag.last = k;
  paint(false);
});
function paintX(k) {
  if (!playable(k)) return;
  const v = run.board[k];
  if (drag.erase ? v === 1 : v === 0) set(k, drag.erase ? 0 : 1, drag.batch);
}
const endDrag = e => {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (!d.moved && e.type === 'pointerup') tap(d.start);
  else if (d.batch.length) commit(d.batch);
};
$('board').addEventListener('pointerup', endDrag);
$('board').addEventListener('pointercancel', endDrag);

function set(k, v, batch) {
  batch.push([k, run.board[k], v]);
  run.board[k] = v;
}
function tap(k) {
  const v = run.board[k];
  const nv = v === 0 ? 1 : v === 1 ? (run.p.kings ? piece : 2) : 0;
  const batch = [];
  set(k, nv, batch);
  if (nv >= 2) buzz(12);
  commit(batch, nv >= 2 ? k : -1);
}
function commit(batch, popK = -1) {
  run.undo.push(batch);
  if (run.undo.length > 300) run.undo.shift();
  afterChange(popK);
}
function afterChange(popK = -1) {
  const solved = paint(false, popK);
  save();
  if (solved) win();
}

$('undo').addEventListener('click', () => {
  if (!run || run.done || !run.undo.length) return;
  const batch = run.undo.pop();
  for (let i = batch.length - 1; i >= 0; i--) run.board[batch[i][0]] = batch[i][1];
  afterChange();
});
$('clear').addEventListener('click', () => {
  if (!run || run.done) return;
  const batch = [];
  run.board.forEach((v, k) => { if (v) set(k, 0, batch); });
  if (batch.length) commit(batch);
});

// ---------- hints ----------
// The right piece for each solution cell. In Kings and Queens a king the player
// has already put on a valid solution cell is kept; otherwise the first fitting cell.
function answer() {
  const p = run.p, bd = run.board, want = new Map(p.sol.map(k => [k, 2]));
  if (p.kings) {
    const pick = (t, ok) => p.sol.find(k => want.get(k) === 2 && ok(k) && bd[k] === t) ?? p.sol.find(k => want.get(k) === 2 && ok(k));
    const kc = pick(3, k => inCentre(p.N, k)); want.set(kc, 3);
    const rc = pick(4, k => onRookEdge(p.N, k)); want.set(rc, 4);
  }
  return want;
}
let hintTimer = null;
function showHint(k, text) {
  clearTimeout(hintTimer);
  cells.forEach(c => c.classList.remove('hinted'));
  if (k >= 0) { const c = cells[k]; void c.offsetWidth; c.classList.add('hinted'); }
  $('toast').textContent = text; $('toast').hidden = false;
  hintTimer = setTimeout(() => { $('toast').hidden = true; cells.forEach(c => c.classList.remove('hinted')); }, 3200);
}
// Check is free: it only points at a mistake already on the board.
// Reveal places a correct piece and uses one of the run's hints (3 at most).
// Solving a level without a reveal earns one back.
const MAX_HINTS = 3, NAME = { 2: 'queen', 3: 'king', 4: 'rook' };
const hintsLeft = () => run.hintsLeft ?? MAX_HINTS;
function syncHints() {
  if (!run) return;
  const n = hintsLeft();
  $('revealN').textContent = n;
  $('reveal').classList.toggle('empty', n === 0);
  $('reveal').setAttribute('aria-label', `Reveal a piece, ${n} hint${n === 1 ? '' : 's'} left`);
}
function findMistake() {
  const bd = run.board, want = answer();
  for (let k = 0; k < bd.length; k++) {
    if (bd[k] >= 2 && !want.has(k)) return [k, `This ${NAME[bd[k]]} can't be right.`];
    if (bd[k] >= 2 && want.get(k) !== bd[k]) return [k, `Right square, but it should be a ${NAME[want.get(k)]}.`];
    if (bd[k] === 1 && want.has(k)) return [k, 'A piece belongs under this ✕.'];
  }
  return null;
}
$('check').addEventListener('click', () => {
  if (!run || run.done) return;
  const m = findMistake();
  if (m) showHint(...m); else showHint(-1, 'No mistakes so far ✓');
});
$('reveal').addEventListener('click', () => {
  if (!run || run.done) return;
  // a mistake has to go first, and pointing it out is free
  const m = findMistake();
  if (m) return showHint(m[0], m[1] + ' Fix it first.');
  if (hintsLeft() === 0) return showHint(-1, 'No hints left. Solve a level without one to earn one back.');
  const bd = run.board, want = answer();
  const empty = run.p.sol.filter(k => bd[k] !== want.get(k));
  if (!empty.length) return;
  // the smallest region still empty
  const size = g => run.p.reg.filter(x => x === g).length;
  empty.sort((a, b) => size(run.p.reg[a]) - size(run.p.reg[b]));
  const k = empty[0], batch = [];
  set(k, want.get(k), batch);
  run.hints = (run.hints || 0) + 1;
  run.hintsLeft = hintsLeft() - 1;
  syncHints();
  buzz(12);
  commit(batch, k);
  if (!run.done) showHint(k, `Here's a ${NAME[want.get(k)]}. ${run.hintsLeft} hint${run.hintsLeft === 1 ? '' : 's'} left.`);
});

function syncPicker() {
  for (const b of $('picker').querySelectorAll('button')) b.setAttribute('aria-checked', String(+b.dataset.p === piece));
}
$('picker').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  piece = +b.dataset.p; syncPicker();
});

// ---------- timer ----------
let tStart = 0, tick = null;
const elapsed = () => run.elapsed + (tStart ? Date.now() - tStart : 0);
function startTimer() {
  stopTimer();
  if (!run || run.done) { $('timer').textContent = fmt(run ? run.elapsed : 0); return; }
  tStart = Date.now();
  $('timer').textContent = fmt(elapsed());
  tick = setInterval(() => { $('timer').textContent = fmt(elapsed()); }, 250);
}
function stopTimer() {
  if (tick) clearInterval(tick);
  tick = null;
  if (run && tStart) { run.elapsed += Date.now() - tStart; save(); }
  tStart = 0;
}
document.addEventListener('visibilitychange', () => {
  if ($('game').hidden || !run) return;
  if (document.hidden) stopTimer(); else if (!run.done) startTimer();
});

// ---------- winning ----------
function win() {
  stopTimer();
  run.done = true;
  const t = run.elapsed, st = S.stats[mode], N = run.p.N;
  st.levels++;
  const fastest = st.fastest == null || t < st.fastest;
  if (fastest) st.fastest = t;
  const earned = !run.hints && hintsLeft() < MAX_HINTS;
  if (earned) run.hintsLeft = hintsLeft() + 1;
  st.best = Math.max(st.best, mode === 'cage' ? run.level : N);
  save();
  buzz([30, 50, 80]);
  $('timer').textContent = fmt(t);
  $('board').classList.add('won');
  cells.forEach((c, k) => { c.style.animationDelay = (((k / N) | 0) + (k % N)) * 35 + 'ms'; });
  burst();
  const superTime = mode === 'inf' && N === 10 && !run.superShown;
  setTimeout(() => {
    if (superTime) {
      run.superShown = true; save();
      $('superTime').textContent = `10×10 solved in ${fmt(t)}`;
      $('keepGoing').textContent = 'Keep going: 11×11';
      confetti(true);
      overlay('super', true);
    } else {
      const nextN = run.next ? run.next.N : null;
      $('sTitle').textContent = `${N}×${N} solved!`;
      $('sTime').textContent = `Level ${run.level} in ${fmt(t)}` + (run.hints ? ` · ${run.hints} hint${run.hints > 1 ? 's' : ''}` : '');
      $('sEarn').hidden = !earned;
      $('sBest').hidden = !fastest || st.levels <= 1;
      $('next').textContent = nextN ? `Next: level ${run.level + 1} · ${nextN}×${nextN}` : `Next: level ${run.level + 1}`;
      overlay('solved', true);
    }
  }, 900);
}

async function nextLevel() {
  overlay('solved', false); overlay('super', false); confetti(false);
  const m = mode, r = S.runs[m], want = r.level + 1;
  let p = r.next && r.next.level === want ? r.next : null;
  if (!p) {
    setLoading(true, want, m);
    $('board').innerHTML = '';
    p = await makePuzzle(m, want);
    if (mode !== m || S.runs[m] !== r) return;
  }
  Object.assign(r, { level: want, p, board: new Array(p.N * p.N).fill(0), elapsed: 0, next: null, done: false, undo: [], hints: 0 });
  save();
  openRun(m);
}
$('next').addEventListener('click', nextLevel);
$('keepGoing').addEventListener('click', nextLevel);
const toMenu = () => {
  overlay('solved', false); overlay('super', false); confetti(false);
  // a solved level is saved as finished: Continue picks up at the next level
  if (run && run.done) { advanceSaved(); }
  showMenu();
};
function advanceSaved() {
  const r = S.runs[mode];
  if (!r || !r.done) return;
  if (r.next && r.next.level === r.level + 1) {
    const p = r.next;
    Object.assign(r, { level: r.level + 1, p, board: new Array(p.N * p.N).fill(0), elapsed: 0, next: null, done: false, undo: [], hints: 0 });
  } else r.pendingNext = true;
  save();
}
$('sMenu').addEventListener('click', toMenu);
$('superMenu').addEventListener('click', toMenu);
$('back').addEventListener('click', () => { stopTimer(); if (run && run.done) advanceSaved(); showMenu(); });

// ---------- celebration ----------
function burst() {
  const box = document.createElement('div');
  box.className = 'burst';
  const rect = $('board').getBoundingClientRect(), app = $('app').getBoundingClientRect();
  const cx = rect.left - app.left + rect.width / 2, cy = rect.top - app.top + rect.height / 2;
  box.innerHTML = Array.from({ length: 36 }, (_, i) => {
    const a = (i / 36) * Math.PI * 2, d = 120 + Math.random() * 120;
    return `<i style="left:${cx}px;top:${cy}px;background:${CONFETTI[i % CONFETTI.length]};--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px"></i>`;
  }).join('');
  $('app').append(box);
  setTimeout(() => box.remove(), 1200);
}
function confetti(on) {
  const box = $('confetti');
  if (!on) { box.innerHTML = ''; return; }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.innerHTML = Array.from({ length: 70 }, (_, i) =>
    `<i style="left:${Math.random() * 100}%;${still ? `top:${Math.random() * 100}%;` : ''}background:${CONFETTI[i % CONFETTI.length]};animation-duration:${2.5 + Math.random() * 3}s;animation-delay:${-Math.random() * 5}s;transform:rotate(${Math.random() * 360}deg)"></i>`).join('');
}

// ---------- start ----------
// A run saved just after a level was solved, before the next puzzle was ready.
for (const m of Object.keys(MODES)) {
  const r = S.runs[m];
  if (r && (r.done || r.pendingNext)) {
    if (r.next && r.next.level === r.level + 1) {
      const p = r.next;
      Object.assign(r, { level: r.level + 1, p, board: new Array(p.N * p.N).fill(0), elapsed: 0, next: null, done: false, undo: [], hints: 0 });
    } else {
      // make the next level now; the menu shows the solved level until it's ready
      const lvl = r.level + 1;
      makePuzzle(m, lvl).then(p => {
        if (S.runs[m] !== r) return;
        Object.assign(r, { level: lvl, p, board: new Array(p.N * p.N).fill(0), elapsed: 0, next: null, done: false, undo: [], hints: 0 });
        delete r.pendingNext;
        save();
        if (!$('menu').hidden) showMenu();
      });
    }
    save();
  }
}

document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

if (S.unlocked) afterUnlock(); else show('gate');

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is a bonus */ });
}
