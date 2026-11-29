import { assert, eq, near, world, ECOL, close, rgbs, endlessPlaying, canvasPixel, isVisible } from './lib256.mjs';
import { wrapGame, targets, glideOnce, KMODE, wrapA, SHAPE, shapeCheck } from './lib3d.mjs';

const camNear = (a, b, tol, what) => { for (const k of ['x', 'y', 'z', 'pitch', 'fov']) near(a[k], b[k], tol, `${what}: ${k}`); near(wrapA(a.yaw - b.yaw), 0, tol, `${what}: yaw`); };
const etarget = (m, px, pz, dir) => m === 'top' ? { x: 13, y: 30, z: pz - 6, yaw: 0, pitch: Math.PI / 2, fov: 50 } : targets(m, px, pz, dir);
const ts = g => g.page.evaluate(() => document.querySelector('#game').width / 27);

export default [
  { id: 'AC-16.1', cls: 'render', title: '2D endless view follows Spark', async run(t) {
    const g = await t.open();
    let s = await g.reset({ mode: 'endless', seed: 2 });
    eq(s.endless.viewTop, -22, 'viewTop at the start');
    await g.page.waitForTimeout(200); let T = await ts(g);
    let px = await canvasPixel(g, '#game', 13.5 * T, 20.5 * T);
    assert(close(px, ECOL.spark), `pixel at Spark's centre is ${rgbs(px)}, expected ${rgbs(ECOL.spark)}`);
    await g.dbg('setPlayer', 13, -60, 'up'); s = await g.state();
    eq(s.endless.viewTop, -80, 'viewTop = player.y - 20');
    await g.page.waitForTimeout(200);
    px = await canvasPixel(g, '#game', 13.5 * T, 20.5 * T);
    assert(close(px, ECOL.spark), `after Spark moved to y = -60 the view must scroll: pixel at Spark's centre is ${rgbs(px)}`);
  } },
  { id: 'AC-16.2', cls: 'render', title: '2D bits and glitch', async run(t) {
    const g = await t.open();
    await g.reset({ mode: 'endless', seed: 2 }); await g.dbg('setGlitch', 1);
    await g.page.waitForTimeout(200); const T = await ts(g);
    for (const [x, y] of [[13, -3], [1, -5], [20, -11]]) {
      const px = await canvasPixel(g, '#game', (x + 0.5) * T, (y + 22 + 0.5) * T);
      assert(close(px, ECOL.bit), `bit at (${x}, ${y}): pixel ${rgbs(px)}, expected ${rgbs(ECOL.bit)}`);
    }
    for (const [x, y] of [[2, 3], [10, 3], [20, 5], [25, 6]]) {
      const px = await canvasPixel(g, '#game', (x + 0.5) * T, (y + 22 + 0.5) * T);
      assert(px[0] >= 150 && px[1] <= 100 && px[2] <= 100, `world (${x}, ${y}) is south of the glitch front (glitchY = 1): pixel ${rgbs(px)} must be red-dominant`);
    }
    const px = await canvasPixel(g, '#game', 13.5 * T, 22.5 * T);
    assert(!(px[0] >= 150 && px[1] <= 100 && px[2] <= 100), `world (13, 0) is north of the glitch: pixel ${rgbs(px)} must not be glitch red`);
  } },
  { id: 'AC-16.3', cls: 'camera', title: '3D camera in the endless game', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d');
    for (const m of ['chase', 'first', 'top']) {
      await v.setCam(m); await g.reset({ mode: 'endless', seed: 2 });
      camNear(await v.cam(), etarget(m, 13, -2, 'up'), 1e-9, `${m}: snap after the endless reset`);
      await g.dbg('setPlayer', 1, -5, 'left'); const c0 = await v.cam(); await g.step(1);
      camNear(await v.cam(), glideOnce(c0, etarget(m, 1, -5, 'left'), KMODE[m]), 1e-9, `${m}: glide for one tick`);
    }
    // Spark is not drawn in first-person mode, even when the gliding camera lags behind it
    for (const [opts, from, to] of [[{}, [13, 22], [11, 22, 'left']], [{ mode: 'endless', seed: 2 }, [13, -2], [13, -4, 'up']]]) {
      await v.setCam('first'); await g.reset(opts); await g.dbg('setPlayer', ...to); await v.render();
      const p = await v.project(to[0], 0.4, to[1]); assert(p && p.depth > 1, 'test premise: Spark is ahead of the camera');
      const px = await v.pixel(p.x, p.y);
      assert(!close(px, ECOL.spark), `${opts.mode || 'classic'}: in first-person mode Spark must not be drawn (pixel ${rgbs(px)})`);
    }
  } },
  { id: 'AC-16.4', cls: 'render', title: '3D endless maze and drone colours', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d'); await v.setCam('top'); await g.reset({ mode: 'endless', seed: 2 });
    await g.dbg('setFlags', { freezeDrones: true }); await g.dbg('clearDrones');
    const w = world(2, 3), walls = [];
    for (let y = -15; y <= -1; y += 2) for (let x = 2; x <= 24; x += 2) if (w.tile(x, y) === '#') walls.push([x, y]);
    for (const [x, y] of walls.filter((_, i) => i % 3 === 0).slice(0, 14)) { await v.render(); await v.expectColour(x, 0.8, y, ECOL.top, `wall top (${x}, ${y})`); }
    const ids = {};
    for (const [type, x] of [['hunter', 3], ['lancer', 7], ['sleeper', 11], ['faller', 15], ['sweeper', 19]]) ids[type] = [await g.dbg('spawnDrone', type, x, -5), x];
    const awake = await g.dbg('spawnDrone', 'sleeper', 23, -5); await g.dbg('setDrone', awake, { state: 'active' });
    await v.render();
    for (const [type, [, x]] of Object.entries(ids)) await v.expectColour(x, 0.4, -5, type === 'sleeper' ? ECOL.asleep : ECOL[type], `${type} sprite`);
    await v.expectColour(23, 0.4, -5, ECOL.sleeper, 'awake sleeper sprite');
  } },
  { id: 'AC-16.5', cls: 'render', title: '3D glitch quad', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d'); await v.setCam('chase'); await g.reset({ mode: 'endless', seed: 2 });
    await g.dbg('clearDrones'); await g.dbg('setPlayer', 13, -2, 'down'); await g.dbg('setGlitch', 1.5);
    await g.step(100); await v.render();
    await v.expectColour(13, 1, 1.5, ECOL.glitch, 'glitch quad seen from the chase camera facing south');
    await v.expectColour(10, 1.5, 1.5, ECOL.glitch, 'glitch quad (off-centre)');
  } },
  { id: 'AC-16.6', cls: 'dom', title: 'chain and distance in the HUD', async run(t) {
    const g = await t.open();
    await g.reset();
    eq([await isVisible(g, '#hud-chain'), await isVisible(g, '#hud-distance')], [false, false], 'hidden in the classic game');
    await endlessPlaying(g, { seed: 2 });
    eq([await isVisible(g, '#hud-chain'), await isVisible(g, '#hud-distance')], [true, true], 'visible in the endless game');
    const s = await g.step(30);
    const text = sel => g.page.evaluate(sel => document.querySelector(sel).textContent.trim(), sel);
    eq([await text('#hud-chain'), await text('#hud-distance')], [String(s.endless.chain), String(s.endless.distance)], 'HUD values after moving north');
    await g.dbg('setChain', 17); await g.step(1);
    eq(await text('#hud-chain'), String((await g.state()).endless.chain), 'HUD chain after setChain');
    await g.reset();
    eq([await isVisible(g, '#hud-chain'), await isVisible(g, '#hud-distance')], [false, false], 'hidden again after returning to the classic game');
  } },
  { id: 'AC-16.7', cls: 'render', title: '3D endless drones are hexagons', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d'); await v.setCam('first'); await g.reset({ mode: 'endless', seed: 2 });   // Spark at (13, -2) facing up, camera snapped
    for (const type of ['lancer', 'sweeper']) {
      await g.dbg('clearDrones'); await g.dbg('spawnDrone', type, 13, -4, 'up'); await v.render();
      await shapeCheck(v, { what: `${type} (a hexagon with a vertex pointing right)`, x: 13, y: 0.4, z: -4, size: 0.35, col: ECOL[type], inside: SHAPE.hexIn, outside: SHAPE.hexOut });
    }
  } },
];
