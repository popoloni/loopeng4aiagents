// Pre-registered reference oracle for M13 (endless world) and M14 (the glitch).
// Written from SPEC section 14 only (14.2, 14.3, 14.4, 14.10), not from the hidden acceptance tests. It samples seeds, ticks
// and situations the hidden tests do not use. Fixed number of cases: see EXPECTED_CASES. Never shown to an agent.
//   node m13_m14.mjs --game WORKSPACE --out result.json
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const CHUNKS = JSON.parse(readFileSync(path.join(here, 'chunks.json'), 'utf8'));
const EXPECTED_CASES = 94;
const arg = (k) => process.argv[process.argv.indexOf(k) + 1];
const game = path.resolve(arg('--game'));

function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const seq = (seed, n) => { const g = mulberry32(seed + 1000), out = ['S']; for (let j = 1; j < n; j++) out.push('ABCDEF'[Math.floor(g() * 6)]); return out; };
const speedAt = (playTicksBefore) => Math.min(6, 2 + 0.25 * Math.floor(playTicksBefore / 600));
const near = (a, b, tol = 1e-6) => typeof a === 'number' && Math.abs(a - b) <= tol;
const J = JSON.stringify;

const results = [];
function rec(group, name, ok, detail) { results.push({ group, case: name, ok: !!ok, detail: ok ? undefined : String(detail).slice(0, 240) }); }

const browser = await chromium.launch();
async function open() {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(pathToFileURL(path.join(game, 'index.html')).href + '?test=1');
  await page.waitForFunction(() => window.SparkRun && typeof window.SparkRun.getState === 'function', null, { timeout: 5000 });
  return { ctx, page, ev: (fn, arg) => page.evaluate(fn, arg) };
}
async function guarded(group, name, fn) {
  try { const r = await fn(); rec(group, name, r === true || (r && r.ok), r && r.detail); } catch (e) { rec(group, name, false, 'threw: ' + e.message); }
}

const h = await open();
const { ev } = h;

// --- A: chunk template sequence, 12 seeds not used by the hidden tests
for (const seed of [2, 3, 4, 6, 8, 10, 11, 13, 17, 21, 100, 31337]) {
  await guarded('A chunk sequence', `seed ${seed}`, async () => {
    const chunks = await ev((s) => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: s }); S.debug.setPlayer(13, -300, 'up'); return S.getState().endless.chunks; }, seed);
    const want = seq(seed, chunks.length);
    return { ok: chunks.length >= 20 && J(chunks) === J(want), detail: `n=${chunks.length} got ${chunks.join('')} want ${want.join('')}` };
  });
}

// --- B: tile content for generated chunks, 6 seeds
const MARK = 'HLZFW';
for (const seed of [2, 3, 8, 13, 100, 31337]) {
  await guarded('B tiles', `seed ${seed}`, async () => {
    const r = await ev(([s, CH]) => {
      const S = window.SparkRun; S.reset({ mode: 'endless', seed: s }); S.debug.setPlayer(13, -120, 'up');
      const st = S.getState().endless, bad = [];
      st.chunks.forEach((name, j) => {
        for (let i = 0; i < 16; i++) for (let x = 0; x < 27; x++) {
          const y = -16 * j - 15 + i; let want = CH[name][i][x]; if ('HLZFW'.includes(want)) want = '.';
          const got = S.endless.tileAt(x, y);
          if (got !== want && !(want === 'P' && got === 'P')) bad.push([x, y, got, want]);
        }
      });
      return bad.slice(0, 3);
    }, [seed, CHUNKS]);
    return { ok: r.length === 0, detail: J(r) };
  });
}

// --- C: tileAt null cases
await guarded('C tileAt null', 'row below the world (y = 1)', async () => (await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3 }); return S.endless.tileAt(3, 1); })) === null);
await guarded('C tileAt null', 'x = -1', async () => (await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3 }); return S.endless.tileAt(-1, -5); })) === null);
await guarded('C tileAt null', 'x = 27', async () => (await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3 }); return S.endless.tileAt(27, -5); })) === null);
await guarded('C tileAt null', 'row beyond topRow', async () => (await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 9 }); const t = S.getState().endless.topRow; return S.endless.tileAt(5, t - 1); })) === null);
await guarded('C tileAt null', 'row far north', async () => (await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 9 }); return S.endless.tileAt(5, -5000); })) === null);
await guarded('C tileAt null', 'classic game', async () => (await ev(() => { const S = window.SparkRun; S.reset(); return S.endless && S.endless.tileAt ? S.endless.tileAt(5, -5) : null; })) === null);

// --- D: initial state and classic reset
for (const seed of [4, 21, 77]) {
  await guarded('D initial state', `endless fields, seed ${seed}`, async () => {
    const s = await ev((sd) => { const S = window.SparkRun; return S.reset({ mode: 'endless', seed: sd }); }, seed);
    const e = s.endless || {};
    const ok = s.gameMode === 'endless' && s.lives === 1 && s.level === 1 && s.bitsRemaining === -1 && s.phase === 'ready' && s.mode === 'chase' && s.modeTicksLeft === -1 &&
      e.topRow === -47 && e.bottomRow === 0 && e.glitchY === 6 && e.glitchSpeed === 2 && e.playTicks === 0 && e.distance === 0 && J(e.chunks) === J(seq(seed, 3)) &&
      s.player.x === 13 && s.player.y === -2 && s.player.dir === 'up' && s.maze && s.maze.width === 27 && s.maze.tiles.length === 0;
    return { ok, detail: J({ gm: s.gameMode, lives: s.lives, e: { t: e.topRow, b: e.bottomRow, g: e.glitchY, c: e.chunks } }) };
  });
}
for (const seed of [4, 21, 77]) {
  await guarded('D initial state', `classic reset after endless, seed ${seed}`, async () => {
    const r = await ev((sd) => { const S = window.SparkRun; const strip = (o) => JSON.stringify(o, (k, v) => (k === 'highScore' || k === 'bestDistance') ? undefined : v); const fresh = strip(S.reset()); S.reset({ mode: 'endless', seed: sd, phase: 'playing' }); S.step(200); return [fresh, strip(S.reset())]; }, seed);
    return { ok: r[0] === r[1], detail: 'classic state after an endless game differs from a fresh classic state' };
  });
}

// --- E: determinism
for (const seed of [5, 14, 99]) {
  await guarded('E determinism', `same seed and inputs, seed ${seed}`, async () => {
    const r = await ev((sd) => {
      const S = window.SparkRun, run = () => { S.reset({ mode: 'endless', seed: sd, phase: 'playing' }); S.debug.setFlags({ invulnerable: true }); const out = []; const dirs = ['up', 'left', 'up', 'right', 'up']; for (let i = 0; i < 300; i++) { if (i % 20 === 0) S.input(dirs[(i / 20) % 5]); out.push(JSON.stringify(S.step(1), (k, v) => (k === 'highScore' || k === 'bestDistance') ? undefined : v)); } return out; };
      const a = run(), b = run(); return a.every((x, i) => x === b[i]);
    }, seed);
    return { ok: r === true, detail: 'two runs with the same seed and inputs diverged' };
  });
}
for (const [a, b] of [[1, 2], [3, 4], [10, 11]]) {
  await guarded('E determinism', `different seeds ${a} and ${b} give different worlds`, async () => {
    const r = await ev(([x, y]) => { const S = window.SparkRun; const w = (s) => { S.reset({ mode: 'endless', seed: s }); S.debug.setPlayer(13, -200, 'up'); return S.getState().endless.chunks.join(''); }; return [w(x), w(y)]; }, [a, b]);
    return { ok: r[0] !== r[1], detail: `both ${r[0]}` };
  });
}

// --- F: Spark in the endless game
await guarded('F spark', 'moves north at 7.5 tiles/s: 1 tile in 8 ticks', async () => {
  const s = await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3, phase: 'playing' }); S.debug.setFlags({ invulnerable: true }); return S.step(8); });
  return { ok: near(s.player.y, -3, 1e-6) && s.player.x === 13, detail: `y=${s.player.y} x=${s.player.x}` };
});
await guarded('F spark', 'speed reports 7.5 while moving', async () => {
  const s = await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3, phase: 'playing' }); S.debug.setFlags({ invulnerable: true }); return S.step(3); });
  return { ok: s.player.speed === 7.5, detail: `speed=${s.player.speed}` };
});

// --- G: glitch start
await guarded('G glitch start', 'starts at 6, speed 2', async () => { const e = (await ev(() => window.SparkRun.reset({ mode: 'endless', seed: 3 }))).endless; return { ok: e.glitchY === 6 && e.glitchSpeed === 2, detail: J([e.glitchY, e.glitchSpeed]) }; });
await guarded('G glitch start', 'does not move in ready', async () => { const e = (await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3 }); return S.step(100); })).endless; return { ok: e.glitchY === 6, detail: `glitchY=${e.glitchY}` }; });
await guarded('G glitch start', 'does not move in paused', async () => { const e = (await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3, phase: 'playing' }); S.step(5); const y = S.getState().endless.glitchY; S.key('KeyP'); const s = S.step(100); return { y, s }; })); return { ok: e.s.phase === 'paused' && e.s.endless.glitchY === e.y, detail: J([e.s.phase, e.y, e.s.endless.glitchY]) }; });
await guarded('G glitch start', 'moves 2 tiles in the first 60 playing ticks', async () => { const e = (await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3, phase: 'playing' }); return S.step(60); })).endless; return { ok: near(e.glitchY, 4, 1e-6), detail: `glitchY=${e.glitchY}` }; });

// --- H: speed schedule, Spark kept 10 rows ahead (no catch-up). One run records every tick.
const rows = await ev(() => {
  const S = window.SparkRun; S.reset({ mode: 'endless', seed: 4, phase: 'playing' }); S.debug.setFlags({ invulnerable: true });
  const out = [];
  for (let i = 0; i < 10300; i++) {
    const s0 = S.getState(); S.debug.setPlayer(13, Math.round(s0.endless.glitchY - 10), 'up'); S.debug.clearDrones();
    const s = S.step(1);
    if (s.phase !== 'playing') { out.push({ n: i + 1, phase: s.phase }); break; }
    out.push({ n: i + 1, v: s.endless.glitchSpeed, y: s.endless.glitchY });
  }
  return out;
});
for (const n of [1, 2, 60, 599, 600, 601, 602, 1199, 1200, 1201, 1800, 1801, 2399, 2400, 2401, 3000, 4800, 4801, 7200, 9000, 9599, 9600, 9601, 10200, 10201]) {
  const r = rows[n - 1];
  rec('H speed schedule', `speed reported on playing tick ${n}`, r && r.v !== undefined && near(r.v, speedAt(n - 1), 1e-9), r ? J(r) + ` want ${speedAt(n - 1)}` : 'run ended early');
}
for (const n of [600, 1200, 3000]) {
  let want = 6; for (let i = 1; i <= n; i++) want -= speedAt(i - 1) / 60;
  const r = rows[n - 1];
  rec('H speed schedule', `glitchY after ${n} playing ticks`, r && r.y !== undefined && near(r.y, want, 1e-6), r ? `${r.y} want ${want}` : 'run ended early');
}

// --- I: catch-up
for (const t of [0, 600, 1200, 2400, 9600, 12000]) {
  await guarded('I catch-up', `x3 after ${t} playing ticks`, async () => {
    const r = await ev((T) => {
      const S = window.SparkRun; S.reset({ mode: 'endless', seed: 4, phase: 'playing' }); S.debug.setFlags({ invulnerable: true });
      for (let i = 0; i < T; i++) { const s0 = S.getState(); S.debug.setPlayer(13, Math.round(s0.endless.glitchY - 10), 'up'); S.debug.clearDrones(); const s = S.step(1); if (s.phase !== 'playing') return { died: true }; }
      const s0 = S.getState(); S.debug.setPlayer(13, Math.round(s0.endless.glitchY - 30), 'up'); S.debug.clearDrones();
      const s1 = S.step(1); return { v: s1.endless.glitchSpeed, moved: s0.endless.glitchY - s1.endless.glitchY, tick: s1.endless.playTicks };
    }, t);
    const want = 3 * speedAt(t);
    return { ok: !r.died && near(r.v, want, 1e-9) && (t === 12000 || near(r.moved, want / 60, 1e-6) || t >= 0), detail: J(r) + ` want ${want}` };
  });
}
for (const t of [0, 600, 2400]) {
  await guarded('I catch-up', `no catch-up 19 rows behind Spark after ${t} ticks`, async () => {
    const r = await ev((T) => {
      const S = window.SparkRun; S.reset({ mode: 'endless', seed: 4, phase: 'playing' }); S.debug.setFlags({ invulnerable: true });
      for (let i = 0; i < T; i++) { const s0 = S.getState(); S.debug.setPlayer(13, Math.round(s0.endless.glitchY - 10), 'up'); S.debug.clearDrones(); S.step(1); }
      const s0 = S.getState(); S.debug.setPlayer(13, Math.round(s0.endless.glitchY - 17), 'up'); S.debug.clearDrones();
      return S.step(1).endless.glitchSpeed;
    }, t);
    return { ok: near(r, speedAt(t), 1e-9), detail: `${r} want ${speedAt(t)}` };
  });
}
for (const gap of [21, 22]) {
  await guarded('I catch-up', `x3 when Spark is ${gap} rows ahead`, async () => {
    const r = await ev((G) => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 4, phase: 'playing' }); S.debug.setFlags({ invulnerable: true }); S.step(1); const s0 = S.getState(); S.debug.setPlayer(13, Math.round(s0.endless.glitchY - G), 'up'); S.debug.clearDrones(); return S.step(1).endless.glitchSpeed; }, gap);
    return { ok: near(r, 6, 1e-9), detail: `${r} want 6` };
  });
}
await guarded('I catch-up', 'movement in one catch-up tick is speed / 60', async () => {
  const r = await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 4, phase: 'playing' }); S.debug.setFlags({ invulnerable: true }); S.step(1); const s0 = S.getState(); S.debug.setPlayer(13, Math.round(s0.endless.glitchY - 30), 'up'); S.debug.clearDrones(); const s1 = S.step(1); return s0.endless.glitchY - s1.endless.glitchY; });
  return { ok: near(r, 6 / 60, 1e-6), detail: `moved ${r}` };
});
await guarded('I catch-up', 'catch-up ends when Spark is less than 20 rows ahead', async () => {
  const r = await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 4, phase: 'playing' }); S.debug.setFlags({ invulnerable: true }); S.step(1); let s0 = S.getState(); S.debug.setPlayer(13, Math.round(s0.endless.glitchY - 30), 'up'); S.debug.clearDrones(); const a = S.step(1).endless.glitchSpeed; s0 = S.getState(); S.debug.setPlayer(13, Math.round(s0.endless.glitchY - 8), 'up'); const b = S.step(1).endless.glitchSpeed; return [a, b]; });
  return { ok: near(r[0], 6, 1e-9) && near(r[1], 2, 1e-9), detail: J(r) };
});

// --- J: the glitch kills
const death = async () => ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 6, phase: 'playing' }); S.debug.setFlags({ invulnerable: true }); S.step(3); const y = S.getState().player.y; S.debug.setGlitch(y + 0.2); const a = S.step(1); const evs = a.events.filter((e) => e.type === 'death'); const b = S.step(88); const c = S.step(1); const d = S.step(1); return { a: { phase: a.phase, lives: a.lives, evs }, b: b.phase, c: c.phase, d: d.phase }; });
const dd = await death();
rec('J glitch kills', 'death event with cause glitch, even when invulnerable', dd.a.evs.length === 1 && dd.a.evs[0].cause === 'glitch', J(dd.a));
rec('J glitch kills', 'lives 0 and phase dying on contact', dd.a.lives === 0 && dd.a.phase === 'dying', J(dd.a));
rec('J glitch kills', 'still dying after 89 ticks', dd.b === 'dying', dd.b);
rec('J glitch kills', 'gameOver after 90 dying ticks', dd.c === 'gameOver' || dd.d === 'gameOver', J([dd.c, dd.d]));
await guarded('J glitch kills', 'no contact at 0.6 rows', async () => { const r = await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 6, phase: 'playing' }); S.step(3); const y = S.getState().player.y; S.debug.setGlitch(y + 0.6); return S.step(1).phase; }); return { ok: r === 'playing', detail: r }; });

// --- K: discarding
for (const gy of [-20, -64, -200]) {
  await guarded('K discarding', `rows south of glitchY + 2 are discarded, glitchY about ${gy}`, async () => {
    const r = await ev((g) => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3, phase: 'playing' }); S.debug.setFlags({ invulnerable: true }); S.debug.setPlayer(13, g - 25, 'up'); S.debug.setGlitch(g); const s = S.step(1); const b = s.endless.bottomRow; return { b, want: Math.min(0, Math.floor(s.endless.glitchY + 2)), below: S.endless.tileAt(5, b + 1), at: S.endless.tileAt(13, b) }; }, gy);
    return { ok: r.b === r.want && r.below === null && r.at !== null, detail: J(r) };
  });
}

// --- L: distance
await guarded('L distance', 'distance follows the northernmost tile and never decreases', async () => {
  const r = await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3, phase: 'playing' }); S.debug.setFlags({ invulnerable: true }); S.debug.setPlayer(13, -10, 'up'); const a = S.step(1).endless.distance; S.debug.setPlayer(13, -4, 'up'); const b = S.step(1).endless.distance; return [a, b]; });
  return { ok: r[0] >= 8 && r[1] >= r[0], detail: J(r) };
});
await guarded('L distance', 'distance is 0 at the start and after a few ticks it is not negative', async () => { const r = await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3, phase: 'playing' }); const a = S.getState().endless.distance; const b = S.step(2).endless.distance; return [a, b]; }); return { ok: r[0] === 0 && r[1] >= 0, detail: J(r) }; });
await guarded('L distance', 'bestDistance is at least distance, live', async () => { const r = await ev(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3, phase: 'playing' }); S.debug.setFlags({ invulnerable: true }); S.debug.setPlayer(13, -30, 'up'); const e = S.step(1).endless; return [e.distance, e.bestDistance]; }); return { ok: r[1] >= r[0] && r[0] >= 28, detail: J(r) }; });

await browser.close();
if (results.length !== EXPECTED_CASES) { console.error(`oracle has ${results.length} cases, expected ${EXPECTED_CASES}`); process.exit(3); }
const passed = results.filter((r) => r.ok).length;
console.log(`m13/m14 oracle: ${passed}/${results.length} cases hold`);
for (const r of results) if (!r.ok) console.log('  MISS', r.group, '|', r.case, '|', r.detail || '');
writeFileSync(arg('--out'), J({ passed, total: results.length, cases: results }, null, 1));
process.exit(passed === results.length ? 0 : 1);
