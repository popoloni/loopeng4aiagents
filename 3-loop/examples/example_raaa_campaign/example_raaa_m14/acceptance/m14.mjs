import { assert, eq, near, tileAt, tilesAt, endlessPlaying, lastEvents } from './lib256.mjs';

export default [
  { id: 'AC-14.1', cls: 'glitch', title: 'glitch start and first second', async run(t) {
    const g = await t.open();
    let s = await g.reset({ mode: 'endless', seed: 2 });
    eq([s.endless.glitchY, s.endless.glitchSpeed], [6, 2], 'glitch at the start');
    s = await g.step(100); eq(s.endless.glitchY, 6, 'the glitch does not move during ready');
    s = await g.step(20); eq([s.phase, s.endless.glitchY, s.endless.playTicks], ['playing', 6, 0], 'playing begins, glitch still at 6');
    await g.dbg('setFlags', { invulnerable: true }); await g.dbg('clearDrones');
    s = await g.step(60); near(s.endless.glitchY, 4, 1e-6, 'glitchY after 60 playing ticks'); eq(s.endless.playTicks, 60, 'playTicks');
    await g.key('KeyP'); s = await g.step(60); eq(s.phase, 'paused', 'paused'); near(s.endless.glitchY, 4, 1e-6, 'the glitch does not move while paused');
    await g.key('KeyP'); s = await g.step(30); near(s.endless.glitchY, 3, 1e-6, 'moves again after resuming');
  } },
  { id: 'AC-14.2', cls: 'glitch', title: 'glitch speed schedule and catch-up', async run(t) {
    const g = await t.open();
    await endlessPlaying(g, { seed: 4 }, { invulnerable: true });
    // keep Spark 10 rows ahead of the glitch (no catch-up) for 10,200 playing ticks
    const out = await g.page.evaluate(() => {
      const S = window.SparkRun, rec = {};
      for (let i = 0; i < 10300; i++) {
        let s = S.getState();
        if (i % 50 === 0) { S.debug.setPlayer(13, Math.round(s.endless.glitchY - 10), 'up'); S.debug.clearDrones(); }
        s = S.step(1);
        if (s.phase !== 'playing') return { died: s.phase, at: s.endless.playTicks };
        const p = s.endless.playTicks;
        if (p === 600) rec.y600 = s.endless.glitchY, rec.v600 = s.endless.glitchSpeed;
        if (p === 601) rec.v601 = s.endless.glitchSpeed;
        if (p === 9600) rec.v9600 = s.endless.glitchSpeed;
        if (p === 9601) rec.v9601 = s.endless.glitchSpeed;
        if (p === 10201) rec.v10201 = s.endless.glitchSpeed;
      }
      return rec;
    });
    assert(!out.died, `Spark should stay alive in this test (phase ${out.died} at playTicks ${out.at})`);
    near(out.y600, 6 - 20, 1e-6, 'glitchY after 600 playing ticks at 2 tiles/s');
    eq([out.v600, out.v601], [2, 2.25], 'speed in the 600th and 601st playing tick');
    eq([out.v9600, out.v9601, out.v10201], [5.75, 6, 6], 'speed near and at the cap of 6');
    const s0 = await g.state();
    await g.dbg('setPlayer', 13, Math.round(s0.endless.glitchY - 30), 'up'); await g.dbg('clearDrones');
    const s1 = await g.step(1);
    eq(s1.endless.glitchSpeed, 18, '`endless.glitchSpeed` one tick after Spark is placed 30 rows north of the glitch (catch-up: glitchY - player.y > 20)');
    near(s0.endless.glitchY - s1.endless.glitchY, 18 / 60, 1e-6, 'catch-up movement in one tick');
  } },
  { id: 'AC-14.3', cls: 'rules', title: 'the glitch kills', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 }, { invulnerable: true });
    s = await g.step(30); eq([s.player.y, s.player.moving], [-5, false], 'Spark parked at (13, -5)');
    await g.dbg('setGlitch', -4.4); s = await g.step(10);
    eq(s.phase, 'dying', 'phase after the glitch reaches Spark (invulnerable does not protect)');
    const d = lastEvents(s, 'death'); assert(d.length === 1 && d[0].cause === 'glitch', `one death event with cause 'glitch', got ${JSON.stringify(d)}`);
    eq(s.lives, 0, 'lives');
    const t0 = d[0].tick;
    s = await g.step(t0 + 89 - s.tick); eq(s.phase, 'dying', 'still dying 89 ticks after the death');
    s = await g.step(1); eq(s.phase, 'gameOver', 'gameOver 90 ticks after the death');
  } },
  { id: 'AC-14.4', cls: 'generation', title: 'rows behind the glitch are discarded', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 });
    s = await g.step(30);
    await g.dbg('setGlitch', -3.2); s = await g.step(1);
    eq(s.endless.bottomRow, -2, 'bottomRow = min(0, floor(glitchY + 2))');
    eq(await tilesAt(g, [[1, -1], [1, 0], [13, -1]]), [null, null, null], 'tileAt of discarded rows');
    assert((await tileAt(g, 1, -2)) !== null, 'row -2 (within 2 rows of the glitch front) is still live');
    await g.dbg('setFlags', { freezeGlitch: false }); await g.dbg('setPlayer', 13, -20, 'up'); s = await g.step(200);
    eq(s.endless.bottomRow, Math.min(0, Math.floor(s.endless.glitchY + 2)), 'bottomRow follows the glitch');
    eq(await tileAt(g, 5, s.endless.bottomRow + 1), null, 'the row south of bottomRow is gone');
  } },
  { id: 'AC-14.5', cls: 'rules', title: 'distance', async run(t) {
    const g = await t.open({ init: "try{localStorage.removeItem('sparkrun.bestDistance')}catch(e){}" });
    let s = await endlessPlaying(g, { seed: 2 });
    eq(s.endless.distance, 0, 'distance at the start');
    s = await g.step(30); eq(s.endless.distance, 3, 'distance at (13, -5)');
    await g.dbg('setPlayer', 1, -5, 'down'); s = await g.step(60);
    eq([s.player.y, s.endless.distance], [0, 3], 'moving south does not reduce the distance');
    eq(s.endless.bestDistance, 3, 'bestDistance follows distance live');
    await g.dbg('setPlayer', 13, -40, 'up'); s = await g.step(1);
    eq([s.endless.distance, s.endless.bestDistance], [38, 38], 'distance after jumping north to row -40');
  } },
  { id: 'AC-14.6', cls: 'glitch', title: 'freezeGlitch and setGlitch', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 });
    s = await g.step(60); eq(s.endless.glitchY, 6, 'freezeGlitch keeps the glitch in place');
    await g.dbg('setGlitch', -1.25); s = await g.state(); eq(s.endless.glitchY, -1.25, 'setGlitch');
    eq([s.player.y, s.player.moving], [-5, false], 'Spark parked');
    await g.dbg('setGlitch', -4.7); s = await g.step(1);
    eq(s.phase, 'dying', 'a frozen glitch still kills on contact');
  } },
];
