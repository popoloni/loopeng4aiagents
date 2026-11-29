#!/usr/bin/env node
'use strict';
/*
 * SPARK RUN playtest (M21, SPEC section 15).
 * Usage: node playtest/play.js --out <dir>      (without --out: writes into playtest/)
 *
 * Plays the real page from file:// (never with ?test=1) in two sessions:
 *   desktop  1440x900, keyboard only
 *   phone     390x844, taps only (touch emulation)
 * Writes <dir>/report.json ({ sessions: [desktop, phone] }) and <dir>/shots/<device>-<moment>.png.
 * It never calls SparkRun.reset, step, input, key or any debug function.
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const INDEX_URL = pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href;

const SPECS = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, touch: false },
  { name: 'phone', viewport: { width: 390, height: 844 }, touch: true }
];

// Keyboard key and tap target for each action (9.3 on-screen controls for taps).
const ACTIONS = {
  classic: { key: 'Enter', tap: '#start-classic' },
  endless: { key: 'KeyE', tap: '#start-endless' },
  continue: { key: 'Enter', tap: '#continue' },
  pause: { key: 'KeyP', tap: '#pause' },
  view: { key: 'KeyV', tap: '#view-toggle' },
  camera: { key: 'KeyC', tap: '#camera-cycle' },
  up: { key: 'ArrowUp', tap: '[data-dir="up"]' },
  right: { key: 'ArrowRight', tap: '[data-dir="right"]' },
  down: { key: 'ArrowDown', tap: '[data-dir="down"]' },
  left: { key: 'ArrowLeft', tap: '[data-dir="left"]' }
};

const DIRS = [
  { name: 'up', dx: 0, dy: -1 },
  { name: 'right', dx: 1, dy: 0 },
  { name: 'down', dx: 0, dy: 1 },
  { name: 'left', dx: -1, dy: 0 }
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Runs in the page: counts oscillators started (Web Audio sounds).
function initOscCounter() {
  window.__oscStarts = 0;
  try {
    const original = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function () {
      window.__oscStarts++;
      return original.apply(this, arguments);
    };
  } catch (e) { /* no Web Audio: nothing to count */ }
}

// Runs in the page: keeps a running tally of what this page has shown.
function installTally() {
  const R = window.SparkRun;
  const t = {
    phases: [], classicMax: 0, classicViews: [],
    endlessMax: 0, endlessGameOver: false, endlessBackToTitle: false
  };
  window.__tally = t;
  let endedEndless = false;
  setInterval(function () {
    const s = R.getState();
    const view = R.view3d.getView();
    if (t.phases.indexOf(s.phase) < 0) t.phases.push(s.phase);
    if (s.gameMode === 'classic') {
      if (s.score > t.classicMax) t.classicMax = s.score;
      if (s.phase === 'playing' && t.classicViews.indexOf(view) < 0) t.classicViews.push(view);
    }
    if (s.gameMode === 'endless' && s.endless) {
      if (s.endless.distance > t.endlessMax) t.endlessMax = s.endless.distance;
      if (s.phase === 'gameOver') { endedEndless = true; t.endlessGameOver = true; }
    }
    if (endedEndless && s.phase === 'title') t.endlessBackToTitle = true;
  }, 50);
}

// Runs in the page: the state a screenshot is checked against.
function snapState() {
  const R = window.SparkRun;
  const s = R.getState();
  return {
    phase: s.phase,
    gameMode: s.gameMode,
    view: R.view3d.getView(),
    camera: R.view3d.getCameraMode(),
    score: s.score,
    distance: s.endless ? s.endless.distance : null
  };
}

// Runs in the page: what the steering needs (classic maze tiles and Spark's tile).
function steerInfo() {
  const s = window.SparkRun.getState();
  return {
    phase: s.phase,
    tiles: s.maze && s.maze.tiles ? s.maze.tiles : [],
    player: s.player ? { x: s.player.x, y: s.player.y } : null
  };
}

// Node side: the first direction on a shortest path from Spark to the nearest bit or core.
function firstStepToBit(info) {
  const rows = info.tiles;
  if (!info.player || rows.length === 0) return null;
  const H = rows.length;
  const W = rows[0].length;
  const sx = Math.round(info.player.x);
  const sy = Math.round(info.player.y);
  const prev = new Map();
  const key = (x, y) => y * W + x;
  const queue = [[sx, sy]];
  prev.set(key(sx, sy), null);
  let goal = null;
  for (let qi = 0; qi < queue.length && !goal; qi++) {
    const [x, y] = queue[qi];
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const k = key(nx, ny);
      if (prev.has(k)) continue;
      const ch = rows[ny][nx];
      if (ch === '#' || ch === undefined) continue;
      prev.set(k, { from: key(x, y), dir: d });
      if (ch === '.' || ch === 'o') { goal = k; break; }
      queue.push([nx, ny]);
    }
  }
  if (goal === null) return null;
  let k = goal;
  let step = null;
  while (prev.get(k)) {
    step = prev.get(k).dir;
    k = prev.get(k).from;
  }
  return step ? step.name : null;
}

// Pixel colours the pictures must show (SPEC 4, 13.5, 14.8).
async function countPixels(probe, buffer) {
  return probe.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const want = { spark: [125, 211, 252], wall: [34, 197, 94], top: [22, 101, 52] };
    const n = { spark: 0, wall: 0, top: 0 };
    for (let i = 0; i < d.length; i += 4) {
      for (const k in want) {
        const w = want[k];
        if (d[i] === w[0] && d[i + 1] === w[1] && d[i + 2] === w[2]) n[k]++;
      }
    }
    return { width: img.width, height: img.height, spark: n.spark, wall: n.wall, top: n.top };
  }, buffer.toString('base64'));
}

function sameMoment(a, b) {
  return a.phase === b.phase && a.gameMode === b.gameMode && a.view === b.view && a.camera === b.camera;
}

async function waitState(page, predicate, timeoutMs, label) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < timeoutMs) {
    last = await page.evaluate(snapState);
    if (predicate(last)) return last;
    await sleep(100);
  }
  throw new Error('timeout waiting for ' + label + ' (last state ' + JSON.stringify(last) + ')');
}

async function harvest(page, agg) {
  const h = await page.evaluate(() => ({ t: window.__tally || null, osc: window.__oscStarts || 0 })).catch(() => null);
  if (!h) return;
  if (h.t) {
    for (const p of h.t.phases) if (agg.phases.indexOf(p) < 0) agg.phases.push(p);
    if (h.t.classicMax > agg.classicMax) agg.classicMax = h.t.classicMax;
    for (const v of h.t.classicViews) if (agg.classicViews.indexOf(v) < 0) agg.classicViews.push(v);
    if (h.t.endlessMax > agg.endlessMax) agg.endlessMax = h.t.endlessMax;
    if (h.t.endlessGameOver) agg.endlessGameOver = true;
    if (h.t.endlessBackToTitle) agg.endlessBackToTitle = true;
  }
  agg.soundsStarted += h.osc;
}

async function runSession(browser, probe, spec, outDir) {
  const shotDir = path.join(outDir, 'shots');
  fs.mkdirSync(shotDir, { recursive: true });
  const startedAt = Date.now();
  const errors = [];
  const agg = {
    phases: [], classicMax: 0, classicViews: [],
    endlessMax: 0, endlessGameOver: false, endlessBackToTitle: false, soundsStarted: 0
  };
  const shots = {};
  const states = {};
  const pixels = {};

  const ctx = await browser.newContext({
    viewport: spec.viewport,
    deviceScaleFactor: 1,
    isMobile: spec.touch,
    hasTouch: spec.touch
  });
  await ctx.addInitScript(initOscCounter);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  const press = async (action) => {
    const a = ACTIONS[action];
    if (spec.touch) await page.tap(a.tap);
    else await page.keyboard.press(a.key);
  };

  // Takes a screenshot only when the state before and after it matches the moment (15.2).
  const shoot = async (moment, expect) => {
    let last = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      const before = await page.evaluate(snapState);
      const buffer = await page.screenshot({ type: 'png' });
      const after = await page.evaluate(snapState);
      if (sameMoment(before, after) && expect(before)) {
        const file = spec.name + '-' + moment + '.png';
        fs.writeFileSync(path.join(shotDir, file), buffer);
        const px = await countPixels(probe, buffer);
        shots[moment] = file;
        states[moment] = { phase: before.phase, gameMode: before.gameMode, view: before.view, camera: before.camera };
        pixels[moment] = { width: px.width, height: px.height, spark: px.spark, wall: px.wall, top: px.top };
        return true;
      }
      last = { before, after };
      await sleep(100);
    }
    errors.push('screenshot ' + moment + ' did not match its moment: ' + JSON.stringify(last));
    return false;
  };

  // Steers Spark towards the nearest bit in the classic game for ms of real time.
  const steer = async (ms) => {
    const t0 = Date.now();
    let i = 0;
    while (Date.now() - t0 < ms) {
      const info = await page.evaluate(steerInfo);
      if (info.phase === 'playing') {
        const dir = firstStepToBit(info) || DIRS[i % 4].name;
        await press(dir);
      }
      i++;
      await sleep(150);
    }
  };

  const reloadToTitle = async () => {
    await harvest(page, agg);
    await page.reload();
    await waitState(page, (s) => s.phase === 'title', 10000, 'title after reload');
    await page.evaluate(installTally);
  };

  try {
    await page.goto(INDEX_URL);
    await waitState(page, (s) => s.phase === 'title', 10000, 'title');
    await page.evaluate(installTally);
    await shoot('title', (s) => s.phase === 'title');

    // 1. Classic game: at least 8 s of real time, steering towards bits.
    await press('classic');
    await waitState(page, (s) => s.phase === 'playing' && s.gameMode === 'classic', 10000, 'classic playing');
    await steer(8000);
    await shoot('classic-2d', (s) => s.gameMode === 'classic' && s.phase === 'playing' && s.view === '2d');

    // 2. 3D view with the chase camera, play on, then back to 2D.
    await press('view');
    await waitState(page, (s) => s.view === '3d', 5000, '3D view');
    if ((await page.evaluate(snapState)).camera !== 'chase') await press('camera');
    await waitState(page, (s) => s.view === '3d' && s.camera === 'chase', 5000, 'chase camera');
    await steer(3000);
    await shoot('classic-3d', (s) => s.gameMode === 'classic' && s.phase === 'playing' && s.view === '3d' && s.camera === 'chase');
    await press('view');
    await waitState(page, (s) => s.view === '2d', 5000, '2D view again');

    // 3. Pause and resume.
    await press('pause');
    await waitState(page, (s) => s.phase === 'paused', 5000, 'paused');
    await sleep(300);
    await press('pause');
    await waitState(page, (s) => s.phase === 'playing', 5000, 'resumed');

    // 4. Reload as a player opening the game again; OVERFLOW from the title.
    //    If Spark dies before both OVERFLOW pictures are taken, reload and start a new game.
    for (let attempt = 1; attempt <= 3; attempt++) {
      await reloadToTitle();
      await press('endless');
      await waitState(page, (s) => s.gameMode === 'endless' && s.phase === 'playing', 10000, 'endless playing');
      const t0 = Date.now();
      let switched = false;
      let shot2d = false;
      let shot3d = false;
      while (Date.now() - t0 < 5000) {
        const s = await page.evaluate(snapState);
        if (s.phase === 'gameOver') break;
        if (s.phase === 'playing') await press('up');
        if (!shot2d && s.phase === 'playing' && s.view === '2d' && s.distance >= 1) {
          shot2d = await shoot('overflow-2d', (x) => x.gameMode === 'endless' && x.phase === 'playing' && x.view === '2d');
        }
        if (shot2d && !switched) { await press('view'); switched = true; }
        if (switched && !shot3d && s.view === '3d' && s.phase === 'playing') {
          shot3d = await shoot('overflow-3d', (x) => x.gameMode === 'endless' && x.phase === 'playing' && x.view === '3d' && x.camera === 'chase');
        }
        await sleep(120);
      }
      // 5. Stop steering until the glitch ends the game, then return to the title.
      await waitState(page, (s) => s.phase === 'gameOver', 60000, 'endless game over');
      await sleep(200);
      await shoot('gameover', (s) => s.gameMode === 'endless' && s.phase === 'gameOver');
      await press('continue');
      await waitState(page, (s) => s.phase === 'title', 5000, 'title after endless');
      if (shot2d && shot3d) break;
    }
  } catch (e) {
    errors.push('flow: ' + e.message);
  }

  await sleep(200);
  await harvest(page, agg);
  await ctx.close();

  return {
    device: spec.name,
    viewport: { width: spec.viewport.width, height: spec.viewport.height },
    touch: spec.touch,
    input: spec.touch ? 'taps' : 'keyboard',
    seconds: Math.round((Date.now() - startedAt) / 100) / 10,
    classic: { maxScore: agg.classicMax, views: agg.classicViews },
    endless: { maxDistance: agg.endlessMax, gameOver: agg.endlessGameOver, backToTitle: agg.endlessBackToTitle },
    phases: agg.phases,
    soundsStarted: agg.soundsStarted,
    errors,
    shots,
    states,
    pixels
  };
}

async function main() {
  const flag = process.argv.indexOf('--out');
  const outDir = flag >= 0 && process.argv[flag + 1]
    ? path.resolve(process.argv[flag + 1])
    : __dirname;
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required']
  });
  let sessions = [];
  try {
    const probeCtx = await browser.newContext();
    const probe = await probeCtx.newPage();
    await probe.goto('about:blank');
    sessions = await Promise.all(SPECS.map((spec) => runSession(browser, probe, spec, outDir)));
    await probeCtx.close();
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify({ sessions }, null, 2) + '\n');
  const problems = sessions.reduce((n, s) => n + s.errors.length, 0);
  console.log('playtest finished: ' + path.join(outDir, 'report.json') + (problems ? ' (' + problems + ' errors recorded)' : ''));
  process.exitCode = 0;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
