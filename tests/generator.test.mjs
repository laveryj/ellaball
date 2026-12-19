// Generator test: node tests/generator.test.mjs [count]
// Makes puzzles at every size and checks each has exactly one solution, using a
// separate brute-force solver (row by row) so a bug in the game's own solver
// can't hide a bad puzzle. Also checks every region is in one piece, holds one
// solution cell, and that caged cells are never solution cells.
import { generate, inCentre, onRookEdge } from '../queens.js';

const COUNT = +process.argv[2] || 200;

function bruteCount(p, limit = 2) {
  const { N, reg, kings } = p;
  let n = 0;
  const col = [], usedC = new Uint8Array(N), usedR = new Uint8Array(N);
  const go = i => {
    if (i === N) {
      if (kings) {
        const cells = col.map((c, r) => r * N + c);
        if (!cells.some(k => inCentre(N, k)) || !cells.some(k => onRookEdge(N, k))) return false;
      }
      return ++n >= limit;
    }
    for (let c = 0; c < N; c++) {
      const g = reg[i * N + c];
      if (g < 0 || usedC[c] || usedR[g] || (i && Math.abs(c - col[i - 1]) < 2)) continue;
      usedC[c] = usedR[g] = 1; col[i] = c;
      if (go(i + 1)) return true;
      usedC[c] = usedR[g] = 0;
    }
    return false;
  };
  go(0);
  return n;
}

function shapeErrors(p) {
  const { N, reg, sol } = p, errs = [];
  for (let g = 0; g < N; g++) {
    const cells = [];
    for (let k = 0; k < N * N; k++) if (reg[k] === g) cells.push(k);
    if (!cells.length) { errs.push(`region ${g} empty`); continue; }
    const seen = new Set([cells[0]]), st = [cells[0]];
    while (st.length) {
      const k = st.pop(), r = (k / N) | 0, c = k % N;
      for (const m of [r ? k - N : -1, r < N - 1 ? k + N : -1, c ? k - 1 : -1, c < N - 1 ? k + 1 : -1]) {
        if (m >= 0 && reg[m] === g && !seen.has(m)) { seen.add(m); st.push(m); }
      }
    }
    if (seen.size !== cells.length) errs.push(`region ${g} split`);
  }
  const regsOfSol = new Set(sol.map(k => reg[k]));
  if (regsOfSol.size !== N || [...regsOfSol].some(g => g < 0)) errs.push('solution not one per region');
  return errs;
}

const plan = [
  ...Array.from({ length: 9 }, (_, i) => ['inf', i + 1]), // 4×4 … 12×12
  ...[1, 3, 5, 7, 9, 11, 13].map(l => ['cage', l]),
  ...[1, 2, 3, 4, 5, 6].map(l => ['kq', l]), // 5×5 … 10×10
];

let failed = 0;
const rows = [];
const started = Date.now();
for (const [mode, level] of plan) {
  // D6: 200 per size; the biggest sizes drop to 50 if the run is getting long
  const n = mode === 'inf' && level >= 8 && Date.now() - started > 5 * 60e3 ? Math.min(50, COUNT) : COUNT;
  const times = [];
  let bad = 0, needRules = 0, N = 0;
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    const p = generate(mode, level, 1000003 * level + i * 7919 + mode.length);
    times.push(performance.now() - t);
    N = p.N;
    const count = bruteCount(p);
    const errs = shapeErrors(p);
    if (count !== 1 || errs.length) {
      bad++;
      if (bad <= 3) console.error(`FAIL ${mode} level ${level} seed #${i}: ${count} solutions ${errs.join(', ')}`);
    }
    if (p.rulesMatter) needRules++;
  }
  times.sort((a, b) => a - b);
  failed += bad;
  rows.push({
    mode, level, size: `${N}×${N}`, puzzles: n, unique: n - bad,
    'median ms': +times[n >> 1].toFixed(1), 'p95 ms': +times[Math.floor(n * 0.95)].toFixed(1), 'max ms': +times[n - 1].toFixed(1),
    ...(mode === 'kq' ? { 'needs K/R rules': needRules } : {}),
  });
  console.log(JSON.stringify(rows.at(-1)));
}
console.table(rows);
console.log(`${failed ? 'FAILED' : 'PASSED'}: ${failed} bad puzzles, ${((Date.now() - started) / 1000).toFixed(0)}s`);
process.exit(failed ? 1 : 0);
