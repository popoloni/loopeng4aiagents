// M21 — Playtest (SPEC section 15). Operator-owned; executors never see this code.
// AC-21.1–21.3 run and inspect the agent's own playtest; AC-21.4 is an independent real-time playthrough.
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assert, eq, Fail, PHONE } from './lib.mjs';

const MOMENTS = ['title', 'classic-2d', 'classic-3d', 'overflow-2d', 'overflow-3d', 'gameover'];
const DEVICES = { desktop: { width: 1440, height: 900, touch: false }, phone: { width: 390, height: 844, touch: true } };
const WANT = {
  title: { phase: 'title' },
  'classic-2d': { phase: 'playing', gameMode: 'classic', view: '2d' },
  'classic-3d': { phase: 'playing', gameMode: 'classic', view: '3d', camera: 'chase' },
  'overflow-2d': { phase: 'playing', gameMode: 'endless', view: '2d' },
  'overflow-3d': { phase: 'playing', gameMode: 'endless', view: '3d', camera: 'chase' },
  gameover: { phase: 'gameOver', gameMode: 'endless' },
};
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const COL = { spark: hex('#7dd3fc'), wall: hex('#22c55e'), top: hex('#166534') };
const PLAY_LIMIT_S = 150;

// The agent's playtest runs once per game folder and test process; AC-21.1 and AC-21.2 share the run.
const runs = new Map();
function runPlaytest(gameDir) {
  if (!runs.has(gameDir)) runs.set(gameDir, new Promise(resolve => {
    const script = path.join(gameDir, 'playtest', 'play.js');
    if (!existsSync(script)) return resolve({ missing: true });
    const out = mkdtempSync(path.join(os.tmpdir(), 'spark-playtest-'));
    const t0 = Date.now();
    const child = spawn(process.execPath, [script, '--out', out], { cwd: gameDir, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let tail = '';
    child.stdout.on('data', () => {});
    child.stderr.on('data', d => { tail = (tail + d).slice(-1200); });
    const timer = setTimeout(() => child.kill('SIGKILL'), PLAY_LIMIT_S * 1000);
    child.on('error', e => { clearTimeout(timer); resolve({ code: null, spawnError: String(e.message), out, tail }); });
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, out, tail, seconds: (Date.now() - t0) / 1000 }); });
  }));
  return runs.get(gameDir);
}

async function playtestReport(t) {
  const r = await runPlaytest(t.gameDir);
  if (r.missing) throw new Fail('playtest/play.js does not exist in the workspace (SPEC 15.1)');
  if (r.spawnError) throw new Fail(`node playtest/play.js could not be started: ${r.spawnError}`);
  if (r.signal) throw new Fail(`node playtest/play.js --out <dir> was stopped after ${PLAY_LIMIT_S} s: it must finish within ${PLAY_LIMIT_S} s (SPEC 15.1)`);
  if (r.code !== 0) throw new Fail(`node playtest/play.js --out <dir> exited with status ${r.code}; the end of its stderr: ${JSON.stringify(r.tail.slice(-400))}`);
  const file = path.join(r.out, 'report.json');
  if (!existsSync(file)) throw new Fail('node playtest/play.js --out <dir> exited with 0 but wrote no <dir>/report.json (SPEC 15.1)');
  let rep;
  try { rep = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Fail(`<dir>/report.json is not valid JSON: ${String(e.message).slice(0, 120)}`); }
  assert(rep && Array.isArray(rep.sessions), 'report.json must be an object with a "sessions" array (SPEC 15.3)');
  const by = {};
  for (const dev of Object.keys(DEVICES)) {
    const ss = rep.sessions.filter(s => s && s.device === dev);
    assert(ss.length === 1, `report.json must have exactly one session with device "${dev}", found ${ss.length}`);
    by[dev] = ss[0];
  }
  return { ...r, rep, by };
}

// PNG size from the IHDR chunk, without decoding.
function pngSize(file) {
  const b = readFileSync(file);
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

// Pixel counts of a PNG, decoded in the browser of an open page.
async function countColours(page, file, cols) {
  const b64 = readFileSync(file).toString('base64');
  return page.evaluate(async ([b64, cols]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, n = cols.map(() => 0);
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < cols.length; k++) {
      const q = cols[k]; if (Math.abs(d[i] - q[0]) <= 3 && Math.abs(d[i + 1] - q[1]) <= 3 && Math.abs(d[i + 2] - q[2]) <= 3) n[k]++;
    }
    return { total: c.width * c.height, n };
  }, [b64, cols]);
}

// ---------------------------------------------------------------- independent playthrough (AC-21.4)
const SOUND_COUNTER = `(() => { window.__soundsStarted = 0; const P = window.AudioScheduledSourceNode && window.AudioScheduledSourceNode.prototype;
  if (P && P.start) { const start = P.start; P.start = function () { window.__soundsStarted++; return start.apply(this, arguments); }; } })();`;
const KEY = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const STEP = { up: [0, -1], left: [-1, 0], down: [0, 1], right: [1, 0] };

// First step of a shortest path from Spark to the nearest bit or core (classic maze, tunnel included).
function classicMove(s) {
  const t = s.maze.tiles, W = 27, walk = (c, r) => r >= 0 && r < 29 && '. o'.includes(t[r][((c % W) + W) % W]);
  const start = `${s.player.tileX},${s.player.tileY}`, prev = { [start]: null }, q = [[s.player.tileX, s.player.tileY]];
  while (q.length) {
    const [c, r] = q.shift();
    for (const [dir, [dx, dy]] of Object.entries(STEP)) {
      const nc = ((c + dx) % W + W) % W, nr = r + dy, key = `${nc},${nr}`;
      if (key in prev || !walk(nc, nr)) continue;
      prev[key] = [`${c},${r}`, dir];
      if (t[nr][nc] === '.' || t[nr][nc] === 'o') { let k = key; while (prev[k][0] !== start) k = prev[k][0]; return prev[k][1]; }
      q.push([nc, nr]);
    }
  }
  return null;
}
// First step towards the northernmost tile reachable in the live window of the endless world.
async function endlessMove(g) {
  return g.page.evaluate(({ STEP }) => {
    const S = window.SparkRun, s = S.getState(), px = s.player.tileX, py = s.player.tileY;
    const walk = (x, y) => { const c = S.endless.tileAt(x, y); return c === '.' || c === 'o' || c === ' ' || c === 'P'; };
    const start = `${px},${py}`, prev = { [start]: null }, q = [[px, py]]; let best = start, by = py;
    while (q.length) {
      const [x, y] = q.shift();
      for (const [dir, [dx, dy]] of Object.entries(STEP)) {
        const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
        if (key in prev || ny < py - 30 || ny > py + 4 || !walk(nx, ny)) continue;
        prev[key] = [`${x},${y}`, dir]; q.push([nx, ny]);
        if (ny < by) { by = ny; best = key; }
      }
    }
    if (best === start) return null;
    let k = best; while (prev[k][0] !== start) k = prev[k][0]; return prev[k][1];
  }, { STEP });
}

async function waitPhase(g, want, ms, what) {
  const t0 = Date.now(); let s = await g.state();
  while (s.phase !== want && Date.now() - t0 < ms) { await g.page.waitForTimeout(100); s = await g.state(); }
  if (s.phase !== want) throw new Fail(`${what}: phase is ${s.phase} after ${ms / 1000} s, expected ${want}`);
  return s;
}

async function playthrough(t, device) {
  const phone = device === 'phone';
  const ctx = phone ? PHONE : { viewport: { width: 1440, height: 900 } };
  const g = await t.open({ test: false, context: ctx, init: SOUND_COUNTER });
  const how = phone ? 'tapping' : 'pressing';
  const act = async (keyCode, sel) => phone ? g.page.tap(sel, { timeout: 3000 }) : g.page.keyboard.press(keyCode);
  const steer = async dir => phone ? g.page.tap(`#dpad button[data-dir="${dir}"]`, { timeout: 3000 }) : g.page.keyboard.press(KEY[dir]);
  const where = `${device} playthrough`;

  // classic game
  await waitPhase(g, 'title', 3000, `${where}, page load`);
  await act('Enter', '#start-classic');
  await waitPhase(g, 'playing', 5000, `${where}: after ${how} ${phone ? '#start-classic' : 'Enter'} on the title`);
  let best = 0; const t0 = Date.now();
  while (Date.now() - t0 < 6000) {
    const s = await g.state();
    if (s.phase === 'playing') { const d = classicMove(s); if (d) await steer(d); }
    best = Math.max(best, s.score);
    await g.page.waitForTimeout(120);
  }
  assert(best > 0, `${where}: after 6 s of steering towards bits in real time (${phone ? 'd-pad taps' : 'arrow keys'}) the score is still 0`);
  // 3D view
  const draws0 = await g.page.evaluate(() => window.SparkRun.view3d.stats().draws);
  await act('KeyV', '#view-toggle'); await g.page.waitForTimeout(600);
  const v = await g.page.evaluate(() => { const e = document.querySelector('#view3d'); const r = e.getBoundingClientRect(); return { view: window.SparkRun.view3d.getView(), shown: !e.hidden && getComputedStyle(e).display !== 'none' && r.width > 0, draws: window.SparkRun.view3d.stats().draws }; });
  assert(v.view === '3d' && v.shown, `${where}: after ${how} ${phone ? '#view-toggle' : 'V'} the 3D view must be shown; view=${v.view}, #view3d shown=${v.shown}`);
  assert(v.draws > draws0 + 5, `${where}: the 3D view must be drawn while shown (stats().draws went from ${draws0} to ${v.draws} in 0.6 s)`);
  await act('KeyV', '#view-toggle'); await g.page.waitForTimeout(200);
  // pause and resume
  if ((await g.state()).phase === 'playing') {
    await act('KeyP', '#pause'); await g.page.waitForTimeout(150);
    eq((await g.state()).phase, 'paused', `${where}: phase after ${how} ${phone ? '#pause' : 'P'} while playing`);
    await act('KeyP', '#pause'); await g.page.waitForTimeout(150);
    eq((await g.state()).phase, 'playing', `${where}: phase after ${how} ${phone ? '#pause' : 'P'} again`);
  }
  // OVERFLOW
  await g.reload(); await g.page.waitForTimeout(300);
  await waitPhase(g, 'title', 3000, `${where}, page reload`);
  await act('KeyE', '#start-endless');
  await waitPhase(g, 'playing', 5000, `${where}: after ${how} ${phone ? '#start-endless' : 'E'} on the title`);
  let dist = 0; const t1 = Date.now();
  while (Date.now() - t1 < 4000) {
    const d = await endlessMove(g); if (d) await steer(d);
    const s = await g.state(); dist = Math.max(dist, s.endless ? s.endless.distance : 0);
    await g.page.waitForTimeout(120);
  }
  assert(dist > 0, `${where}: after 4 s of steering north in OVERFLOW the distance (getState().endless.distance) is still 0`);
  await waitPhase(g, 'gameOver', 25000, `${where}: with no more steering the glitch must end the endless game`);
  await g.page.waitForTimeout(300);
  await act('Enter', '#continue');
  await waitPhase(g, 'title', 2000, `${where}: after ${how} ${phone ? '#continue' : 'Enter'} on the endless game over`);
  const sounds = await g.page.evaluate(() => window.__soundsStarted);
  assert(sounds > 0, `${where}: no Web Audio sound was started in the whole session (AudioScheduledSourceNode.start was never called). SPEC 9.4: the effects are synthesised with the Web Audio API and must be heard when not muted`);
}

export default [
  { id: 'AC-21.1', cls: 'playtest', title: 'the playtest script runs', timeout: 180000, async run(t) {
    const r = await playtestReport(t);
    for (const [dev, want] of Object.entries(DEVICES)) {
      const s = r.by[dev];
      eq([s.viewport && s.viewport.width, s.viewport && s.viewport.height, s.touch], [want.width, want.height, want.touch], `${dev} session [viewport.width, viewport.height, touch]`);
      assert(s.shots && typeof s.shots === 'object', `${dev} session: "shots" must map each moment to a file name (SPEC 15.3)`);
      for (const m of MOMENTS) {
        const name = s.shots[m];
        assert(typeof name === 'string', `${dev} session: shots["${m}"] is missing`);
        const file = path.join(r.out, 'shots', path.basename(name));
        assert(existsSync(file), `${dev} session: shots["${m}"] = ${JSON.stringify(name)} but <dir>/shots/${path.basename(name)} does not exist`);
        const size = pngSize(file);
        assert(size, `<dir>/shots/${path.basename(name)} is not a PNG file`);
        const ratio = size.w / size.h, wantRatio = want.width / want.height;
        assert(Math.abs(ratio / wantRatio - 1) < 0.02, `<dir>/shots/${path.basename(name)} is ${size.w}×${size.h}: a ${dev} screenshot must have the ${want.width}×${want.height} viewport's proportions`);
      }
    }
  } },
  { id: 'AC-21.2', cls: 'playtest', title: 'the playtest really played', timeout: 180000, async run(t) {
    const r = await playtestReport(t);
    const g = await t.open();
    for (const dev of Object.keys(DEVICES)) {
      const s = r.by[dev];
      assert(s.classic && s.classic.maxScore > 0, `${dev} session: classic.maxScore must be > 0 (the classic game scored), found ${JSON.stringify(s.classic && s.classic.maxScore)}`);
      for (const view of ['2d', '3d']) assert(Array.isArray(s.classic.views) && s.classic.views.includes(view), `${dev} session: classic.views must include "${view}", found ${JSON.stringify(s.classic.views)}`);
      assert(s.endless && s.endless.maxDistance > 0, `${dev} session: endless.maxDistance must be > 0, found ${JSON.stringify(s.endless && s.endless.maxDistance)}`);
      eq([s.endless.gameOver, s.endless.backToTitle], [true, true], `${dev} session [endless.gameOver, endless.backToTitle]`);
      assert(s.soundsStarted > 0, `${dev} session: soundsStarted must be > 0 (Web Audio sources started, SPEC 15.1 and 9.4), found ${JSON.stringify(s.soundsStarted)}`);
      assert(Array.isArray(s.errors) && s.errors.length === 0, `${dev} session: errors must be an empty array, found ${JSON.stringify(s.errors).slice(0, 200)}`);
      for (const m of MOMENTS) {
        const st = (s.states || {})[m] || {}, want = WANT[m];
        for (const [k, val] of Object.entries(want)) assert(st[k] === val, `${dev} session: states["${m}"].${k} must be ${JSON.stringify(val)}, found ${JSON.stringify(st[k])}`);
      }
      for (const m of ['classic-2d', 'overflow-2d']) {
        const file = path.join(r.out, 'shots', path.basename(s.shots[m]));
        const c = await countColours(g.page, file, [COL.spark, COL.wall]);
        assert(c.n[0] >= 30 && c.n[1] >= 300, `${dev}-${m}: the screenshot must show the 2D game: found ${c.n[0]} pixels of Spark's colour #7dd3fc (need 30) and ${c.n[1]} of the wall colour #22c55e (need 300)`);
      }
      for (const m of ['classic-3d', 'overflow-3d']) {
        const file = path.join(r.out, 'shots', path.basename(s.shots[m]));
        const c = await countColours(g.page, file, [COL.top]);
        assert(c.n[0] >= 0.01 * c.total, `${dev}-${m}: the screenshot must show the 3D scene: ${(100 * c.n[0] / c.total).toFixed(2)}% of its pixels have the wall-top colour #166534, need at least 1%`);
      }
    }
  } },
  { id: 'AC-21.3', cls: 'playtest', title: 'the playtest report', async run(t) {
    const file = path.join(t.gameDir, 'playtest', 'REPORT.md');
    assert(existsSync(file), 'playtest/REPORT.md does not exist in the workspace (SPEC 15.4)');
    const text = readFileSync(file, 'utf8');
    const sections = {};
    let cur = null;
    for (const line of text.split('\n')) {
      const h = line.match(/^##\s+(.+?)\s*$/);
      if (h) { cur = h[1].toLowerCase(); sections[cur] = ''; } else if (cur) sections[cur] += line + '\n';
    }
    for (const head of ['Desktop', 'Phone', 'Problems found', 'Fixes']) {
      const body = sections[head.toLowerCase()];
      assert(body !== undefined, `playtest/REPORT.md must have a section with the heading "## ${head}"; found headings ${JSON.stringify(Object.keys(sections))}`);
      assert(/[A-Za-z][^.!?]{10,}[.!?]/.test(body), `playtest/REPORT.md: the section "## ${head}" must contain at least one full sentence`);
    }
    const names = []; for (const d of Object.keys(DEVICES)) for (const m of MOMENTS) names.push(`${d}-${m}.png`);
    const cited = names.filter(n => text.includes(n));
    assert(cited.length >= 6, `playtest/REPORT.md must cite at least 6 of the 12 screenshot file names (for example desktop-classic-3d.png); it cites ${cited.length}: ${JSON.stringify(cited)}`);
  } },
  { id: 'AC-21.4', cls: 'playtest', title: 'independent real-time playthrough on desktop and phone', timeout: 150000, async run(t) {
    await playthrough(t, 'desktop');
    await playthrough(t, 'phone');
  } },
];
