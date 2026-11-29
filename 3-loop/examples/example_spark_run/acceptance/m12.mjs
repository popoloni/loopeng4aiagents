import { assert, eq, near, wrapGame } from './lib3d.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export default [
  { id: 'AC-12.1', cls: 'quality', title: 'render() speed', async run(t) {
    const g = await t.open({ context: { viewport: { width: 1100, height: 1300 } } }); const v = wrapGame(g);
    await v.setView('3d'); await g.reset({ seed: 4, phase: 'playing' }); await g.step(300); await g.page.waitForTimeout(200);
    const { w, h } = await v.size(); assert(w >= 900, `test premise: the 3D canvas backing store is ${w}×${h}, expected about 1000 px wide at this viewport`);
    for (const m of ['chase', 'first', 'top']) {
      await v.setCam(m); await g.step(60);
      const ms = await g.page.evaluate(() => { SparkRun.view3d.render(); const t0 = performance.now(); for (let i = 0; i < 20; i++) SparkRun.view3d.render(); return (performance.now() - t0) / 20; });
      assert(ms < 60, `render() averages ${ms.toFixed(1)} ms in ${m} mode at ${w}×${h}; the limit is 60 ms`);
    }
  } },
  { id: 'AC-12.2', cls: 'quality', title: 'step(3600) in 3D view', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    for (const m of ['chase', 'first']) {
      await v.setView('3d'); await v.setCam(m); await g.reset({ phase: 'playing', seed: 9 }); await g.dbg('setFlags', { invulnerable: true });
      const ms = await g.page.evaluate(() => { const t0 = performance.now(); SparkRun.step(3600); return performance.now() - t0; });
      assert(ms < 1500, `step(3600) took ${Math.round(ms)} ms in 3D view (${m}); the limit is 1500 ms`);
    }
  } },
  { id: 'AC-12.3', cls: 'quality', title: 'soak with view switching', async run(t) {
    const g = await t.open();
    await g.playing({ seed: 12 }, { invulnerable: true }); await g.page.evaluate(() => SparkRun.view3d.setView('3d'));
    const bad = await g.loop(20000, `
      if (i % 12 === 0) S.input(['up','left','down','right'][((i / 12) * 2654435761 >>> 0) % 4]);
      if (i % 2500 === 2000) S.debug.eatBits(240);
      if (i % 700 === 350) S.key('KeyV');
      if (i % 450 === 100) S.key('KeyC');
      const s = S.step(1);
      if (i === 19999) { out.push({ final: true, level: s.level }); return; }
      if (i % 400 === 0) S.view3d.render();
      if (i % 5) return;
      const tiles = s.maze.tiles, ch = (x, y) => (tiles[y] || '')[x], v = [];
      const n = tiles.join('').split('').filter(c => c === '.' || c === 'o').length;
      if (n !== s.bitsRemaining) v.push('bitsRemaining ' + s.bitsRemaining + ' vs ' + n);
      const p = s.player, pc = ch(p.tileX, p.tileY);
      if (!(pc === '.' || pc === 'o' || pc === ' ')) v.push('Spark on ' + JSON.stringify(pc));
      for (const e of [p, ...s.drones]) if (!(e.x >= -0.5 && e.x < 27 && e.y >= 0 && e.y <= 28)) v.push('position out of range');
      const c = S.view3d.getCamera(); for (const k in c) if (!Number.isFinite(c[k])) v.push('camera ' + k + ' is ' + c[k]);
      if (v.length && out.length < 5) out.push({ tick: s.tick, v });`);
    const fin = bad.find(x => x.final); bad.splice(bad.indexOf(fin), fin ? 1 : 0);
    assert(!bad.length, 'invariant violations: ' + JSON.stringify(bad));
    assert(fin && fin.level >= 4, `the soak run should pass through several levels, reached ${fin && fin.level}`);
  } },
  { id: 'AC-12.4', cls: 'timing', title: 'determinism including the camera', async run(t) {
    const run = async () => { const g = await t.open(); return g.page.evaluate(() => {
      const S = SparkRun, V = S.view3d; V.setView('3d'); V.setCameraMode('chase'); S.reset({ seed: 7, phase: 'playing' }); const out = [];
      for (let i = 0; i < 1500; i++) {
        if (i % 31 === 0) S.input(['up', 'left', 'down', 'right'][((i / 31) * 7 >>> 0) % 4]);
        if (i === 500) V.setCameraMode('first'); if (i === 1000) V.setCameraMode('top');
        const s = S.step(1); if (i % 250 === 249) out.push(JSON.stringify([s, V.getCamera()]));
      }
      return out;
    }); };
    const a = await run(), b = await run(); eq(a.length, 6, 'checkpoints'); assert(a.every((x, i) => x === b[i]), 'same seed and inputs must give identical getState() and getCamera()');
  } },
  { id: 'AC-12.5', cls: 'quality', title: 'static rules and requests', async run(t) {
    const dir = path.join(t.gameDir, 'js'); const src = readdirSync(dir).filter(f => f.endsWith('.js')).map(f => [f, readFileSync(path.join(dir, f), 'utf8')]);
    for (const [f, s] of src) {
      assert(!/Math\.random/.test(s), `${f} uses Math.random`);
      assert(!/\beval\(|new Function\(/.test(s), `${f} uses eval or new Function`);
      assert(!/https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(s), `${f} contains an http(s) URL`);
    }
    assert(src.some(([f, s]) => /getContext\(\s*['"]2d['"]/.test(s)), 'the 3D view must use the Canvas 2D API'); assert(!src.some(([f, s]) => /webgl/i.test(s)), 'no WebGL allowed');
    const g = await t.open({ test: false, init: "try{localStorage.setItem('sparkrun.view','3d')}catch(e){}" }); await g.page.waitForTimeout(1500);
    const bad = g.requests.filter(u => !/^(file|data|blob):/.test(u)); assert(!bad.length, 'forbidden requests: ' + bad.slice(0, 3).join(', '));
  } },
];
