// Super Queens: puzzle generation and rule checking. Pure functions, no DOM,
// shared by the page (app.js), the background worker (worker.js) and the tests.
//
// A puzzle: N×N cells, k = row*N + col. reg[k] is the cell's region (0..N-1),
// or -1 for a blocked (caged) cell. sol[row] is the solution cell in each row.

export function rng(seed) {
  let s = seed >>> 0 || 0x9e3779b9;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

const shuffle = (a, r) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Kings and Queens zones. The king sits in the central 2×2 (even N) or 3×3 (odd N);
// the rook on an edge cell that isn't a corner. The two zones never overlap for N >= 5.
export function centreRange(N) {
  return N % 2 ? [(N - 3) / 2, (N + 1) / 2] : [N / 2 - 1, N / 2];
}
export function inCentre(N, k) {
  const r = (k / N) | 0, c = k % N, [lo, hi] = centreRange(N);
  return r >= lo && r <= hi && c >= lo && c <= hi;
}
export function onRookEdge(N, k) {
  const r = (k / N) | 0, c = k % N;
  const rEdge = r === 0 || r === N - 1, cEdge = c === 0 || c === N - 1;
  return (rEdge || cEdge) && !(rEdge && cEdge);
}

function orth(N, k) {
  const r = (k / N) | 0, c = k % N, o = [];
  if (r) o.push(k - N);
  if (r < N - 1) o.push(k + N);
  if (c) o.push(k - 1);
  if (c < N - 1) o.push(k + 1);
  return o;
}

// 1. The solution: one per row and column, neighbouring rows at least 2 columns
//    apart, which is all the no-touching rule needs.
function placeSolution(N, r, kings) {
  for (let tries = 0; tries < 1000; tries++) {
    const col = [], used = new Uint8Array(N);
    const go = i => {
      if (i === N) return true;
      for (const c of shuffle([...Array(N).keys()], r)) {
        if (used[c] || (i && Math.abs(c - col[i - 1]) < 2)) continue;
        used[c] = 1; col[i] = c;
        if (go(i + 1)) return true;
        used[c] = 0;
      }
      return false;
    };
    if (!go(0)) return null; // only N = 2 or 3
    const cells = col.map((c, i) => i * N + c);
    if (!kings || (cells.some(k => inCentre(N, k)) && cells.some(k => onRookEdge(N, k)))) return cells;
  }
  return null;
}

// 2. Regions grown from each solution cell. irregularity 0 = compact blobs, 1 = snaking.
function growRegions(N, sol, blocked, irregularity, r) {
  const reg = new Array(N * N).fill(-2); // -2 unassigned, -1 blocked
  for (const k of blocked) reg[k] = -1;
  const cells = sol.map((k, g) => { reg[k] = g; return [k]; });
  let left = reg.filter(v => v === -2).length;
  let stuck = 0;
  while (left > 0) {
    const g = Math.floor(r() * N);
    const cand = [];
    for (const k of cells[g]) for (const n of orth(N, k)) if (reg[n] === -2) cand.push(n);
    if (!cand.length) {
      if (++stuck > N * 8) {
        // every region may be walled in: check properly before giving up
        if (!cells.some(cs => cs.some(k => orth(N, k).some(n => reg[n] === -2)))) return null;
        stuck = 0;
      }
      continue;
    }
    stuck = 0;
    const snake = r() < irregularity;
    let best = snake ? 9 : -1, pick = [];
    for (const c of cand) {
      const s = orth(N, c).filter(n => reg[n] === g).length;
      if (snake ? s < best : s > best) { best = s; pick = [c]; }
      else if (s === best) pick.push(c);
    }
    const k = pick[Math.floor(r() * pick.length)];
    reg[k] = g; cells[g].push(k); left--;
  }
  return reg;
}

// 3. The solver. Places one piece per region, always in the region with the fewest
//    open cells, and prunes when any open row, column or region has no cell left.
//    Returns up to `limit` solutions (each a list of cells sorted by row).
export function solve(N, reg, limit = 2, kings = false) {
  const R = N, sols = [];
  const rowUsed = new Uint8Array(N), colUsed = new Uint8Array(N), regDone = new Uint8Array(R);
  const near = new Uint8Array(N * N); // how many placed pieces touch this cell
  const regCells = Array.from({ length: R }, () => []);
  for (let k = 0; k < N * N; k++) if (reg[k] >= 0) regCells[reg[k]].push(k);
  const placed = [];
  const free = k => !near[k] && !rowUsed[(k / N) | 0] && !colUsed[k % N];
  const mark = (k, d) => {
    const r0 = (k / N) | 0, c0 = k % N;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r0 + dr, cc = c0 + dc;
      if (rr >= 0 && rr < N && cc >= 0 && cc < N) near[rr * N + cc] += d;
    }
  };
  const rowHas = new Uint8Array(N), colHas = new Uint8Array(N);
  const go = depth => {
    if (depth === R) {
      if (!kings || (placed.some(k => inCentre(N, k)) && placed.some(k => onRookEdge(N, k)))) {
        sols.push([...placed].sort((a, b) => a - b));
      }
      return sols.length >= limit;
    }
    rowHas.fill(0); colHas.fill(0);
    let bestG = -1, bestN = 1e9;
    for (let g = 0; g < R; g++) {
      if (regDone[g]) continue;
      let n = 0;
      for (const k of regCells[g]) if (free(k)) { n++; rowHas[(k / N) | 0] = 1; colHas[k % N] = 1; }
      if (!n) return false;
      if (n < bestN) { bestN = n; bestG = g; }
    }
    for (let i = 0; i < N; i++) if ((!rowUsed[i] && !rowHas[i]) || (!colUsed[i] && !colHas[i])) return false;
    regDone[bestG] = 1;
    for (const k of regCells[bestG]) {
      if (!free(k)) continue;
      const rr = (k / N) | 0, cc = k % N;
      rowUsed[rr] = colUsed[cc] = 1; mark(k, 1); placed.push(k);
      const stop = go(depth + 1);
      placed.pop(); mark(k, -1); rowUsed[rr] = colUsed[cc] = 0;
      if (stop) { regDone[bestG] = 0; return true; }
    }
    regDone[bestG] = 0;
    return false;
  };
  go(0);
  return sols;
}

function connected(N, reg, g) {
  let start = -1, total = 0;
  for (let k = 0; k < N * N; k++) if (reg[k] === g) { total++; if (start < 0) start = k; }
  if (start < 0) return false;
  const seen = new Uint8Array(N * N), st = [start];
  seen[start] = 1;
  let n = 1;
  while (st.length) {
    const k = st.pop();
    for (const m of orth(N, k)) if (!seen[m] && reg[m] === g) { seen[m] = 1; n++; st.push(m); }
  }
  return n === total;
}

// Move cell k into neighbouring region g if its own region stays in one piece.
function tryFlip(N, reg, k, g) {
  const old = reg[k];
  reg[k] = g;
  if (connected(N, reg, old)) return old;
  reg[k] = old;
  return null;
}

// Move cell k into region g even if that splits its old region: any piece cut off
// from the old region's solution cell joins g (it touched k, so g stays in one piece).
function flipMerge(N, reg, k, g, sol) {
  const old = reg[k];
  reg[k] = g;
  const seen = new Uint8Array(N * N), st = [sol[old]];
  seen[sol[old]] = 1;
  while (st.length) {
    const c = st.pop();
    for (const m of orth(N, c)) if (!seen[m] && reg[m] === old) { seen[m] = 1; st.push(m); }
  }
  for (let c = 0; c < N * N; c++) if (reg[c] === old && !seen[c]) reg[c] = g;
}

// 4. Repair: while a second solution exists, move one of its cells (never one of
//    ours) into a neighbouring region, which rules that solution out.
//    sol[g] is region g's solution cell.
function repair(N, reg, sol, solSet, kings, r) {
  for (let step = 0; step < N * N * 6; step++) {
    const sols = solve(N, reg, 2, kings);
    if (sols.length === 1) return true;
    if (!sols.length) return false;
    const alt = sols.find(s => s.some(k => !solSet.has(k)));
    const size = new Array(N).fill(0);
    for (const g of reg) if (g >= 0) size[g]++;
    let cands = [];
    for (const k of alt) {
      if (solSet.has(k)) continue;
      for (const n of orth(N, k)) if (reg[n] >= 0 && reg[n] !== reg[k]) cands.push([k, reg[n]]);
    }
    if (!cands.length) return false;
    // prefer moves that leave the old region at least 2 cells: one-cell regions give a piece away
    const roomy = cands.filter(([k]) => size[reg[k]] > 2);
    if (roomy.length) cands = roomy;
    shuffle(cands, r);
    if (!cands.some(([k, g]) => tryFlip(N, reg, k, g) !== null)) flipMerge(N, reg, cands[0][0], cands[0][1], sol);
  }
  return false;
}

// Kings and Queens: nudge the regions until the colours alone allow more than one
// answer while the king and rook rules still allow exactly one, so those rules are
// needed to solve it. Gives up quietly (the puzzle is still fine) if that's slow.
function needRules(N, reg, solSet, r, budget) {
  for (let i = 0; i < budget; i++) {
    if (solve(N, reg, 2, false).length > 1) return true;
    const k = Math.floor(r() * N * N);
    if (solSet.has(k) || reg[k] < 0) continue;
    const ns = orth(N, k).filter(n => reg[n] >= 0 && reg[n] !== reg[k]);
    if (!ns.length) continue;
    const g = reg[ns[Math.floor(r() * ns.length)]];
    const old = tryFlip(N, reg, k, g);
    if (old === null) continue;
    if (solve(N, reg, 2, true).length !== 1) reg[k] = old;
  }
  return solve(N, reg, 2, false).length > 1;
}

export function makePuzzle(N, { irregularity = 0.5, blocked = 0, kings = false, rulesMatter = false, seed } = {}) {
  const r = rng(seed ?? (Math.random() * 2 ** 32));
  for (;;) {
    const sol = placeSolution(N, r, kings);
    if (!sol) throw new Error(`No valid ${N}×${N} layout`);
    const solSet = new Set(sol);
    for (let attempt = 0; attempt < 20; attempt++) {
      const open = shuffle([...Array(N * N).keys()].filter(k => !solSet.has(k)), r);
      const reg = growRegions(N, sol, open.slice(0, blocked), irregularity, r);
      if (!reg) continue;
      if (!repair(N, reg, sol, solSet, kings, r)) continue;
      // at most one single-cell region (a free piece); none from 8×8 to 12×12, where it would
      // spoil the puzzle; one again from 13×13, where it barely helps and saves seconds
      const size = new Array(N).fill(0);
      for (const g of reg) if (g >= 0) size[g]++;
      if (size.filter(s => s === 1).length > (N < 8 || N > 12 ? 1 : 0)) continue;
      const p = { N, reg, sol };
      if (kings && rulesMatter) p.rulesMatter = needRules(N, reg, solSet, r, N * N * 10);
      return p;
    }
  }
}

// Level → puzzle settings for each mode.
export function levelInfo(mode, level) {
  if (mode === 'cage') {
    const N = Math.min(10, 5 + Math.floor((level - 1) / 2));
    return { N, blocked: Math.min(2 + level - 1, Math.floor((N * N) / 5)), irregularity: Math.min(0.6, 0.2 + (N - 5) * 0.1) };
  }
  if (mode === 'kq') {
    const N = 4 + level;
    return { N, kings: true, rulesMatter: true, irregularity: Math.min(0.75, (N - 4) * 0.1) };
  }
  const N = 3 + level;
  return { N, irregularity: Math.min(0.75, (N - 4) * 0.11) };
}

export function generate(mode, level, seed) {
  const info = levelInfo(mode, level);
  const p = makePuzzle(info.N, { ...info, seed });
  return { ...p, mode, level, blocked: info.blocked || 0, kings: !!info.kings };
}

// Board values: 0 empty, 1 ✕ marker, 2 queen, 3 king, 4 rook.
// Returns the cells breaking a rule, and whether the board is solved.
export function check(p, board) {
  const { N, reg } = p;
  const bad = new Set(), pieces = [];
  for (let k = 0; k < N * N; k++) if (board[k] >= 2) pieces.push(k);
  const groups = new Map();
  const add = (key, k) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push(k); };
  for (const k of pieces) {
    add('r' + ((k / N) | 0), k);
    add('c' + (k % N), k);
    add('g' + reg[k], k);
    if (p.kings && board[k] > 2) add('t' + board[k], k); // one king, one rook
  }
  for (const ks of groups.values()) if (ks.length > 1) ks.forEach(k => bad.add(k));
  for (const a of pieces) for (const b of pieces) {
    if (a < b) {
      const dr = Math.abs(((a / N) | 0) - ((b / N) | 0)), dc = Math.abs((a % N) - (b % N));
      if (dr <= 1 && dc <= 1) { bad.add(a); bad.add(b); }
    }
  }
  let kingsN = 0, rooksN = 0;
  if (p.kings) for (const k of pieces) {
    if (board[k] === 3) { kingsN++; if (!inCentre(N, k)) bad.add(k); }
    if (board[k] === 4) { rooksN++; if (!onRookEdge(N, k)) bad.add(k); }
  }
  const solved = pieces.length === N && !bad.size && (!p.kings || (kingsN === 1 && rooksN === 1));
  return { bad, solved, count: pieces.length };
}
