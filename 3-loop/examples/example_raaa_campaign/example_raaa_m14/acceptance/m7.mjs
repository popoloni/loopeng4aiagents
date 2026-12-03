import { assert, eq, near, wrapGame } from './lib3d.mjs';

const vis = (g, sel) => g.page.evaluate(sel => {
  const e = document.querySelector(sel); if (!e) return null;
  const cs = getComputedStyle(e), r = e.getBoundingClientRect();
  return !e.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
}, sel);
const attr = (g, sel, a) => g.page.evaluate(([s, a]) => document.querySelector(s)?.getAttribute(a), [sel, a]);

export default [
  { id: 'AC-7.1', cls: 'hook-contract', title: 'view3d hook members', async run(t) {
    const g = await t.open();
    const r = await g.page.evaluate(() => {
      const V = window.SparkRun.view3d; if (!V) return { missing: 'SparkRun.view3d' };
      const names = ['getView', 'setView', 'getCameraMode', 'setCameraMode', 'getCamera', 'project', 'render', 'pixel', 'stats'];
      const missing = names.filter(n => typeof V[n] !== 'function');
      return { missing: missing.join(', '), view: V.getView(), mode: V.getCameraMode(), cam: V.getCamera(), stats: V.stats() };
    });
    assert(!r.missing, `view3d members missing: ${r.missing}`);
    eq(r.view, '2d', 'initial view'); eq(r.mode, 'chase', 'initial camera mode');
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'fov']) assert(typeof r.cam[k] === 'number' && Number.isFinite(r.cam[k]), `getCamera().${k} must be a finite number, got ${JSON.stringify(r.cam[k])}`);
    assert(r.stats && typeof r.stats.draws === 'number', 'stats().draws must be a number');
  } },
  { id: 'AC-7.2', cls: 'dom', title: 'new DOM elements', async run(t) {
    const g = await t.open();
    const c = await g.page.evaluate(() => { const e = document.querySelector('#view3d'); return e && { tag: e.tagName, role: e.getAttribute('role'), label: e.getAttribute('aria-label') }; });
    assert(c, '#view3d missing'); eq(c.tag, 'CANVAS', '#view3d tag'); eq(c.role, 'img', '#view3d role');
    assert(/^SPARK RUN 3D view/.test(c.label || ''), `#view3d aria-label must start with "SPARK RUN 3D view", got ${JSON.stringify(c.label)}`);
    eq(await g.page.evaluate(() => document.querySelector('#view-toggle')?.tagName), 'BUTTON', '#view-toggle');
    eq(await attr(g, '#view-toggle', 'aria-pressed'), 'false', '#view-toggle aria-pressed');
    eq(await g.page.evaluate(() => document.querySelector('#camera-cycle')?.tagName), 'BUTTON', '#camera-cycle');
    eq(await attr(g, '#camera-cycle', 'data-camera'), 'chase', '#camera-cycle data-camera');
    eq(await vis(g, '#game'), true, '#game visible initially'); eq(await vis(g, '#view3d'), false, '#view3d hidden initially');
  } },
  { id: 'AC-7.3', cls: 'dom', title: 'switching the view', async run(t) {
    const g = await t.open();
    await g.page.evaluate(() => SparkRun.view3d.setView('3d'));
    eq(await vis(g, '#view3d'), true, '#view3d visible in 3d'); eq(await vis(g, '#game'), false, '#game hidden in 3d');
    eq(await attr(g, '#view-toggle', 'aria-pressed'), 'true', 'aria-pressed in 3d');
    await g.page.evaluate(() => SparkRun.view3d.setView('2d'));
    eq(await vis(g, '#view3d'), false, '#view3d hidden in 2d'); eq(await vis(g, '#game'), true, '#game visible in 2d');
    eq(await attr(g, '#view-toggle', 'aria-pressed'), 'false', 'aria-pressed in 2d');
    await g.page.click('#view-toggle');
    eq(await g.page.evaluate(() => SparkRun.view3d.getView()), '3d', 'click toggles to 3d');
    eq(await vis(g, '#view3d'), true, '#view3d visible after click');
    await g.page.click('#view-toggle');
    eq(await g.page.evaluate(() => SparkRun.view3d.getView()), '2d', 'click toggles back');
  } },
  { id: 'AC-7.4', cls: 'input', title: 'KeyV, KeyC and the buttons', async run(t) {
    const g = await t.open();
    const view = () => g.page.evaluate(() => SparkRun.view3d.getView()), mode = () => g.page.evaluate(() => SparkRun.view3d.getCameraMode());
    await g.page.keyboard.press('KeyV'); eq(await view(), '3d', 'real KeyV'); await g.page.keyboard.press('KeyV'); eq(await view(), '2d', 'real KeyV again');
    await g.key('KeyV'); eq(await view(), '3d', 'SparkRun.key KeyV'); await g.key('KeyV');
    const order = ['first', 'top', 'chase'];
    for (const [i, want] of order.entries()) {
      await (i % 2 ? g.key('KeyC') : g.page.keyboard.press('KeyC'));
      eq(await mode(), want, `KeyC #${i + 1}`);
      eq(await attr(g, '#camera-cycle', 'data-camera'), want, `#camera-cycle data-camera after KeyC #${i + 1}`);
    }
    await g.page.click('#camera-cycle'); eq(await mode(), 'first', 'button cycles');
    eq(await attr(g, '#camera-cycle', 'data-camera'), 'first', 'data-camera after click');
  } },
  { id: 'AC-7.5', cls: 'persistence', title: 'view and camera persist', async run(t) {
    const g = await t.open();
    await g.page.evaluate(() => { SparkRun.view3d.setView('3d'); SparkRun.view3d.setCameraMode('top'); });
    const ls = await g.page.evaluate(() => [localStorage.getItem('sparkrun.view'), localStorage.getItem('sparkrun.camera')]);
    eq(ls, ['3d', 'top'], 'localStorage values');
    await g.reload();
    eq(await g.page.evaluate(() => [SparkRun.view3d.getView(), SparkRun.view3d.getCameraMode()]), ['3d', 'top'], 'restored after reload');
    eq(await g.page.evaluate(() => { const e = document.querySelector('#view3d'); return !e.hidden && getComputedStyle(e).display !== 'none'; }), true, '#view3d visible after reload');
    const g2 = await t.open({ init: "try{localStorage.setItem('sparkrun.view','bogus');localStorage.setItem('sparkrun.camera','sideways')}catch(e){}" });
    eq(await g2.page.evaluate(() => [SparkRun.view3d.getView(), SparkRun.view3d.getCameraMode()]), ['2d', 'chase'], 'invalid stored values fall back to defaults');
  } },
  { id: 'AC-7.6', cls: 'quality', title: 'view changes do not touch the game', async run(t) {
    const g = await t.open();
    await g.reset({ seed: 5, phase: 'playing' }); await g.step(137);
    const before = await g.state();
    await g.page.evaluate(() => { const V = SparkRun.view3d; V.setView('3d'); V.setCameraMode('first'); V.setCameraMode('top'); SparkRun.key('KeyV'); SparkRun.key('KeyC'); SparkRun.key('KeyV'); V.setView('3d'); V.setView('2d'); });
    await g.page.keyboard.press('KeyC'); await g.page.keyboard.press('KeyV');
    eq(await g.state(), before, 'getState() after view/camera changes');
    await g.page.evaluate(() => { SparkRun.view3d.setView('3d'); SparkRun.view3d.setCameraMode('first'); });
    await g.reset({ seed: 6 });
    eq(await g.page.evaluate(() => [SparkRun.view3d.getView(), SparkRun.view3d.getCameraMode()]), ['3d', 'first'], 'reset() keeps the view and camera mode');
    const s = await g.state(); eq(s.phase, 'ready', 'phase after reset');
  } },
  { id: 'AC-7.7', cls: 'dom', title: 'canvas size and scaling', async run(t) {
    const g = await t.open({ context: { viewport: { width: 800, height: 900 }, deviceScaleFactor: 2 } });
    const read = () => g.page.evaluate(() => { const r = e => { const b = document.querySelector(e).getBoundingClientRect(); const c = document.querySelector(e); return { w: b.width, h: b.height, bw: c.width, bh: c.height }; }; return { game: r('#game'), v3: r('#view3d') }; });
    for (const size of [{ width: 800, height: 900 }, { width: 520, height: 700 }]) {
      await g.page.setViewportSize(size); await g.page.waitForTimeout(250);
      await g.page.evaluate(() => SparkRun.view3d.setView('2d'));
      const a = (await read()).game;
      await g.page.evaluate(() => SparkRun.view3d.setView('3d')); await g.page.waitForTimeout(100);
      const b = (await read()).v3;
      near(b.w, a.w, 1.5, `#view3d CSS width vs #game at ${size.width}x${size.height}`); near(b.h, a.h, 1.5, 'CSS height');
      near(b.bw, b.w * 2, 2, `backing width at dpr 2 (${size.width}x${size.height})`); near(b.bh, b.h * 2, 2, 'backing height at dpr 2');
    }
  } },
];
