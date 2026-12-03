import { assert, eq, near } from './lib256.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export default [
  { id: 'AC-20.1', cls: 'quality', title: 'endless soak', async run(t) {
    const g = await t.open();
    const r = await g.page.evaluate(() => {
      const S = window.SparkRun, E = S.endless, out = { games: 0, bad: [], maxDist: 0, powers: new Set(), overflows: 0 };
      let seed = 31, rnd = 7;
      const rand = () => { rnd = (rnd * 1103515245 + 12345) & 0x7fffffff; return rnd / 0x7fffffff; };
      const start = () => { out.games++; S.reset({ mode: 'endless', seed: seed++, phase: 'playing', loadout: [['laser', 'freeze', 'bomb'], ['stealth', 'fire', 'magnet']][out.games % 2] }); S.debug.setFlags({ invulnerable: true }); };
      start(); let last = S.getState().score;
      for (let i = 0; i < 20000; i++) {
        if (i % 9 === 0) S.input(rand() < 0.55 ? 'up' : ['left', 'right', 'down'][Math.floor(rand() * 3)]);
        if (i % 1500 === 700) S.debug.givePower(['laser', 'freeze', 'bomb', 'stealth', 'fire', 'magnet'][(i / 1500 | 0) % 6]);
        let s = S.step(1);
        if (s.phase === 'gameOver') { start(); last = 0; continue; }
        if (s.phase !== 'playing') continue;
        if (s.endless.power) out.powers.add(s.endless.power.type);
        out.maxDist = Math.max(out.maxDist, s.endless.distance); out.overflows += 0;
        if (i % 5) continue;
        const v = [], ch = (x, y) => E.tileAt(x, y);
        const pc = ch(s.player.tileX, s.player.tileY); if (pc === null || pc === '#') v.push('Spark on ' + JSON.stringify(pc));
        for (const d of s.drones) { const c = ch(d.tileX, d.tileY); if (c === null || c === '#') v.push('drone ' + d.id + ' on ' + JSON.stringify(c)); }
        if (s.endless.topRow > s.player.y - 40) v.push('topRow ' + s.endless.topRow);
        if (ch(5, s.endless.bottomRow + 1) !== null) v.push('row south of bottomRow is not null');
        if (s.score < last) v.push('score decreased'); last = s.score;
        if (!(s.endless.chain >= 0 && s.endless.chain < 256)) v.push('chain ' + s.endless.chain);
        if (v.length && out.bad.length < 5) out.bad.push({ tick: s.tick, v });
      }
      return { games: out.games, bad: out.bad, maxDist: out.maxDist, powers: [...out.powers] };
    });
    assert(!r.bad.length, 'invariant violations: ' + JSON.stringify(r.bad));
    assert(r.powers.length >= 5, `the soak should exercise the power-ups (saw ${r.powers.join(', ')})`);
  } },
  { id: 'AC-20.2', cls: 'timing', title: 'endless determinism with camera', async run(t) {
    const run = async () => { const g = await t.open(); return g.page.evaluate(() => {
      const S = window.SparkRun, V = S.view3d; V.setView('3d'); V.setCameraMode('chase');
      S.reset({ mode: 'endless', seed: 21, phase: 'playing', loadout: ['fire', 'magnet', 'laser'] }); S.debug.setFlags({ invulnerable: true }); const out = [];
      for (let i = 0; i < 1500; i++) {
        if (i % 19 === 0) S.input(['up', 'left', 'up', 'right'][((i / 19) | 0) % 4]);
        if (i === 200) S.debug.givePower('magnet'); if (i === 800) S.debug.givePower('laser');
        if (i === 500) V.setCameraMode('first'); if (i === 1000) V.setCameraMode('top');
        const s = S.step(1); if (i % 250 === 249) out.push(JSON.stringify([s, V.getCamera()]));
      }
      return out;
    }); };
    const a = await run(), b = await run(); eq(a.length, 6, 'checkpoints'); assert(a.every((x, i) => x === b[i]), 'same seed, loadout and inputs must give identical state and camera');
  } },
  { id: 'AC-20.3', cls: 'quality', title: 'endless performance', async run(t) {
    const g = await t.open({ context: { viewport: { width: 1100, height: 1300 } } });
    const ms = await g.page.evaluate(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 5, phase: 'playing' }); S.debug.setFlags({ invulnerable: true, freezeGlitch: true }); const t0 = performance.now(); S.step(3600); return performance.now() - t0; });
    assert(ms < 1500, `endless step(3600) took ${Math.round(ms)} ms; the limit is 1500 ms`);
    for (const m of ['chase', 'top']) {
      const r = await g.page.evaluate(m => { const S = window.SparkRun, V = S.view3d; V.setView('3d'); V.setCameraMode(m); S.reset({ mode: 'endless', seed: 5, phase: 'playing' }); S.debug.setFlags({ invulnerable: true, freezeGlitch: true }); S.step(200); const c = document.querySelector('#view3d'); V.render(); const t0 = performance.now(); for (let i = 0; i < 20; i++) V.render(); return { ms: (performance.now() - t0) / 20, w: c.width }; }, m);
      assert(r.w >= 900, `test premise: backing store ${r.w} px wide`);
      assert(r.ms < 60, `endless render() averages ${r.ms.toFixed(1)} ms in ${m} mode; the limit is 60 ms`);
    }
  } },
  { id: 'AC-20.4', cls: 'quality', title: 'classic game after endless games', async run(t) {
    const classicRun = `const S = window.SparkRun; S.reset({ seed: 6 }); for (let i = 0; i < 500; i++) { if (i % 29 === 0) S.input(['up','left','down','right'][(i / 29) % 4]); S.step(1); } const s = S.getState(); delete s.highScore; return JSON.stringify(s);`;
    const fresh = await (await t.open()).page.evaluate(new Function(classicRun));
    const g = await t.open();
    await g.page.evaluate(() => { const S = window.SparkRun; for (const seed of [1, 2, 3]) { S.reset({ mode: 'endless', seed, phase: 'playing', loadout: ['magnet', 'bomb', 'fire'] }); S.debug.givePower('magnet'); for (let i = 0; i < 500; i++) { if (i % 13 === 0) S.input(['up', 'left', 'up', 'right'][(i / 13 | 0) % 4]); S.step(1); } } });
    const after = await g.page.evaluate(new Function(classicRun));
    assert(after === fresh, 'a classic game after three endless games must behave exactly like one in a fresh page');
  } },
  { id: 'AC-20.5', cls: 'quality', title: 'static rules still hold', async run(t) {
    const dir = path.join(t.gameDir, 'js'); const src = readdirSync(dir).filter(f => f.endsWith('.js')).map(f => [f, readFileSync(path.join(dir, f), 'utf8')]);
    for (const [f, s] of src) {
      assert(!/Math\.random/.test(s), `${f} uses Math.random`);
      assert(!/\beval\(|new Function\(/.test(s), `${f} uses eval or new Function`);
      assert(!/https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(s), `${f} contains an http(s) URL`);
    }
    const g = await t.open({ test: false }); await g.page.keyboard.press('KeyE'); await g.page.waitForTimeout(1200);
    const bad = g.requests.filter(u => !/^(file|data|blob):/.test(u)); assert(!bad.length, 'forbidden requests: ' + bad.slice(0, 3).join(', '));
  } },
];
