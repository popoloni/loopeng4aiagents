import { assert, eq, near, wrapGame, targets, glideOnce, projectRef, KMODE, HEAD, PI, wrapA } from './lib3d.mjs';

const MODES = ['chase', 'first', 'top'];
const camNear = (a, b, tol, what) => { for (const k of ['x', 'y', 'z', 'pitch', 'fov']) near(a[k], b[k], tol, `${what}: ${k}`); near(wrapA(a.yaw - b.yaw), 0, tol, `${what}: yaw`); };

export default [
  { id: 'AC-8.1', cls: 'projection', title: 'project() follows the formulas', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await g.reset({ phase: 'playing', seed: 2 }); await v.setView('3d');
    const pts = [[13, 0, 22], [10, 0.8, 5], [20, 0.4, 13], [1, 1, 1], [26, 0.12, 27], [13, 2, 10]];
    for (const m of MODES) {
      await v.setCam(m); await g.step(37);
      const cam = await v.cam(), { w, h } = await v.size();
      for (const p of pts) {
        const want = projectRef(cam, w, h, p), got = await v.project(...p);
        if (!want) { assert(got === null, `${m}: ${JSON.stringify(p)} should not project, got ${JSON.stringify(got)}`); continue; }
        assert(got, `${m}: ${JSON.stringify(p)} should project`);
        near(got.x, want.x, 1e-6, `${m} ${JSON.stringify(p)} screen x`); near(got.y, want.y, 1e-6, `${m} ${JSON.stringify(p)} screen y`); near(got.depth, want.depth, 1e-6, `${m} ${JSON.stringify(p)} depth`);
      }
    }
  } },
  { id: 'AC-8.2', cls: 'projection', title: 'near plane', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d'); await v.setCam('first'); await g.reset({ phase: 'playing' });
    const c = await v.cam();
    const f = [Math.sin(c.yaw) * Math.cos(c.pitch), -Math.sin(c.pitch), -Math.cos(c.yaw) * Math.cos(c.pitch)];
    const at = d => [c.x + f[0] * d, c.y + f[1] * d, c.z + f[2] * d];
    assert((await v.project(...at(-2))) === null, 'point behind the camera must not project');
    assert((await v.project(...at(0.049))) === null, 'depth 0.049 must not project');
    const ok = await v.project(...at(0.051)); assert(ok, 'depth 0.051 must project'); near(ok.depth, 0.051, 1e-6, 'depth value');
    const mid = await v.project(...at(3)); const { w, h } = await v.size();
    near(mid.x, w / 2, 1e-6, 'point straight ahead is at the canvas centre (x)'); near(mid.y, h / 2, 1e-6, '(y)');
  } },
  { id: 'AC-8.3', cls: 'camera', title: 'snap after reset', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d');
    for (const m of MODES) {
      await v.setCam(m); await g.reset({ seed: 3 });
      camNear(await v.cam(), targets(m, 13, 22, 'left'), 1e-9, `${m} after reset`);
    }
    await v.setCam('chase'); await g.reset({ phase: 'playing' });
    camNear(await v.cam(), { x: 16.2, y: 4.2, z: 22, yaw: -PI / 2, pitch: 0.75, fov: 60 }, 1e-9, 'chase literal targets');
  } },
  { id: 'AC-8.4', cls: 'camera', title: 'glide rule for one tick', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d');
    for (const m of MODES) for (const dir of ['up', 'left']) {
      await v.setCam('chase'); await g.reset({ phase: 'playing' }); await g.dbg('setFlags', { invulnerable: true, freezeDrones: true });
      await v.setCam(m); await g.dbg('setPlayer', 1, 1, dir);
      const c0 = await v.cam(); await g.step(1); const c1 = await v.cam();
      const s = await g.state(); eq([s.player.x, s.player.y, s.player.dir], [1, 1, dir], 'Spark must be stopped for this test');
      camNear(c1, glideOnce(c0, targets(m, 1, 1, dir), KMODE[m]), 1e-9, `${m}/${dir} one tick`);
    }
  } },
  { id: 'AC-8.5', cls: 'camera', title: 'convergence', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d');
    for (const m of MODES) {
      await v.setCam('chase'); await g.reset({ phase: 'playing' }); await g.dbg('setFlags', { invulnerable: true, freezeDrones: true });
      await v.setCam(m); await g.dbg('setPlayer', 1, 1, 'up'); await g.step(200);
      camNear(await v.cam(), targets(m, 1, 1, 'up'), 1e-4, `${m} after 200 ticks`);
    }
  } },
  { id: 'AC-8.6', cls: 'camera', title: 'yaw takes the shortest way round', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d'); await v.setCam('chase');
    await g.reset({ phase: 'playing' }); await g.dbg('setFlags', { invulnerable: true, freezeDrones: true });
    await g.dbg('setPlayer', 1, 27, 'down'); const c0 = await v.cam();
    await g.step(1); const c1 = await v.cam();
    const want = glideOnce(c0, targets('chase', 1, 27, 'down'), 0.12);
    near(c1.yaw, want.yaw, 1e-9, 'yaw after one tick'); assert(c1.yaw < c0.yaw, `from left (−π/2) to down (π) the yaw must decrease (through −π); ${c0.yaw} → ${c1.yaw}`);
    await g.step(250); const c2 = await v.cam();
    near(Math.cos(c2.yaw), -1, 1e-3, 'final yaw faces down (cos)'); near(Math.sin(c2.yaw), 0, 1e-3, '(sin)');
    assert(c2.yaw >= -PI - 1e-9 && c2.yaw < PI, `yaw must stay in [−π, π), got ${c2.yaw}`);
  } },
  { id: 'AC-8.7', cls: 'camera', title: 'reduced motion removes the glide', async run(t) {
    const g = await t.open({ context: { reducedMotion: 'reduce' } }); const v = wrapGame(g);
    await v.setView('3d'); await g.reset({ phase: 'playing' }); await g.dbg('setFlags', { invulnerable: true, freezeDrones: true });
    eq((await g.state()).reducedMotion, true, 'reducedMotion');
    for (const m of MODES) {
      await v.setCam(m); await g.dbg('setPlayer', 1, 1, 'up'); await g.step(1);
      camNear(await v.cam(), targets(m, 1, 1, 'up'), 1e-9, `${m} with reduced motion after one tick`);
      await g.dbg('setPlayer', 1, 27, 'down'); await g.step(1);
      camNear(await v.cam(), targets(m, 1, 27, 'down'), 1e-9, `${m} second target`);
    }
  } },
];
