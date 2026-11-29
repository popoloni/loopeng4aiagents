// Helpers for the OVERFLOW (endless mode) acceptance tests (operator-owned).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, eq, near, Fail } from './lib.mjs';
export { assert, eq, near, Fail };
const here = path.dirname(fileURLToPath(import.meta.url));
export const TPL = JSON.parse(readFileSync(path.join(here, '..', 'spec', 'chunks.json'), 'utf8'));
export const MARKS = { H: 'hunter', L: 'lancer', Z: 'sleeper', F: 'faller', W: 'sweeper' };
export const START_DIR = { hunter: 'left', sleeper: 'left', lancer: 'down', faller: 'down', sweeper: 'right' };
export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
export const ORDER = ['up', 'left', 'down', 'right'];
export const WALK = c => c === '.' || c === 'o' || c === ' ' || c === 'P';
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function chunkSeq(seed, n) { const g = mulberry32(seed + 1000); const o = ['S']; for (let j = 1; j < n; j++) o.push('ABCDEF'[Math.floor(g() * 6)]); return o; }
// expected freshly generated world (before anything is eaten)
export function world(seed, n) {
  const seq = chunkSeq(seed, n);
  const tile = (x, y) => {
    if (y > 0 || x < 0 || x > 26) return null;
    const j = Math.floor(-y / 16); if (j >= n) return null;
    const ch = TPL[seq[j]][y + 16 * j + 15][x];
    return MARKS[ch] ? '.' : ch;
  };
  const markers = [], picks = [];
  for (let j = 0; j < n; j++) { let k = 0; for (let i = 0; i < 16; i++) for (let x = 0; x < 27; x++) { const ch = TPL[seq[j]][i][x], y = -16 * j - 15 + i; if (MARKS[ch]) markers.push({ type: MARKS[ch], x, y }); if (ch === 'P') picks.push({ x, y, j, k: k++ }); } }
  return { seq, tile, markers, picks };
}
export const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const close = (a, b, tol = 3) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
export const rgbs = a => `rgb(${a.join(',')})`;
export const ECOL = { hunter: hex('#facc15'), lancer: hex('#fb7185'), sleeper: hex('#94a3b8'), asleep: hex('#475569'), faller: hex('#fb923c'), sweeper: hex('#4ade80'),
  laser: hex('#f43f5e'), freeze: hex('#67e8f9'), bomb: hex('#e5e7eb'), stealth: hex('#71717a'), fire: hex('#f97316'), magnet: hex('#60a5fa'),
  glitch: hex('#ef4444'), top: hex('#166534'), spark: hex('#7dd3fc'), bit: hex('#86efac') };
export const tileAt = (g, x, y) => g.page.evaluate(([x, y]) => window.SparkRun.endless.tileAt(x, y), [x, y]);
export const tilesAt = (g, list) => g.page.evaluate(list => list.map(([x, y]) => window.SparkRun.endless.tileAt(x, y)), list);
// endless game in `playing`, drones cleared, Spark safe from drones, glitch frozen unless told otherwise
export async function endlessPlaying(g, opts = {}, flags = { invulnerable: true, freezeGlitch: true }, clear = true) {
  await g.reset({ mode: 'endless', phase: 'playing', ...opts });
  if (flags) await g.dbg('setFlags', flags);
  if (clear) await g.dbg('clearDrones');
  return g.state();
}
export const lastEvents = (s, type) => s.events.filter(e => e.type === type);
export const canvasPixel = (g, sel, x, y) => g.page.evaluate(([sel, x, y]) => { const c = document.querySelector(sel); const d = c.getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1).data; return [d[0], d[1], d[2]]; }, [sel, x, y]);
export const isVisible = (g, sel) => g.page.evaluate(sel => { const e = document.querySelector(sel); if (!e) return null; const cs = getComputedStyle(e), r = e.getBoundingClientRect(); return !e.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; }, sel);
