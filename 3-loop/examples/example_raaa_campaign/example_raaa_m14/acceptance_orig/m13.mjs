import { assert, eq, near, world, chunkSeq, WALK, tileAt, tilesAt, endlessPlaying, lastEvents } from './lib256.mjs';

export default [
  { id: 'AC-13.1', cls: 'hook-contract', title: 'endless reset and state shape', async run(t) {
    const g = await t.open();
    const s = await g.reset({ mode: 'endless' });
    eq(s.gameMode, 'endless', 'gameMode'); eq([s.lives, s.level, s.bitsRemaining, s.phase], [1, 1, -1, 'ready'], 'lives, level, bitsRemaining, phase');
    eq([s.mode, s.modeTicksLeft, s.bonus], ['chase', -1, null], 'mode, modeTicksLeft, bonus');
    assert(s.maze && Array.isArray(s.maze.tiles) && s.maze.tiles.length === 0 && s.maze.width === 27, 'maze must be { width: 27, height: null, tiles: [] } in the endless game');
    const e = s.endless; assert(e && typeof e === 'object', 'getState().endless must be an object in the endless game');
    const want = { topRow: -47, bottomRow: 0, glitchY: 6, glitchSpeed: 2, playTicks: 0, distance: 0, chain: 0, bestChain: 0, overflows: 0, power: null, viewTop: -22 };
    for (const [k, v] of Object.entries(want)) eq(e[k], v, `endless.${k}`);
    eq(e.loadout, ['laser', 'freeze', 'bomb'], 'endless.loadout default');
    for (const k of ['chunks', 'pickups', 'beam', 'fire']) assert(Array.isArray(e[k]), `endless.${k} must be an array`);
    eq(e.beam, [], 'beam'); eq(e.fire, [], 'fire'); assert(typeof e.bestDistance === 'number', 'bestDistance must be a number');
    eq([s.player.x, s.player.y, s.player.dir], [13, -2, 'up'], 'Spark start');
    assert(await g.page.evaluate(() => typeof window.SparkRun.endless?.tileAt === 'function'), 'SparkRun.endless.tileAt must be a function');
    const c = await g.reset();
    eq([c.gameMode, c.endless, c.bitsRemaining, c.lives], ['classic', null, 233, 3], 'classic reset after endless: gameMode, endless, bitsRemaining, lives');
  } },
  { id: 'AC-13.2', cls: 'generation', title: 'chunk template sequence', async run(t) {
    const g = await t.open();
    for (const seed of [1, 7, 42, 12345]) {
      let s = await g.reset({ mode: 'endless', seed });
      eq(s.endless.chunks, chunkSeq(seed, 3), `seed ${seed}: chunks after reset`);
      await g.dbg('setPlayer', 13, -150, 'up'); s = await g.state();
      const n = s.endless.chunks.length; assert(n >= 12, `seed ${seed}: with Spark at y = -150 at least 12 chunks must exist, got ${n}`);
      eq(s.endless.chunks, chunkSeq(seed, n), `seed ${seed}: chunk sequence (mulberry32(seed + 1000))`);
    }
  } },
  { id: 'AC-13.3', cls: 'generation', title: 'tileAt and the templates', async run(t) {
    const g = await t.open();
    for (const seed of [5, 99]) {
      await g.reset({ mode: 'endless', seed });
      const w = world(seed, 3), list = [];
      for (let y = -47; y <= 0; y++) for (let x = 0; x < 27; x++) list.push([x, y]);
      const got = await tilesAt(g, list);
      const bad = list.map(([x, y], i) => [x, y, got[i], w.tile(x, y)]).filter(r => r[2] !== r[3]);
      assert(!bad.length, `seed ${seed}: ${bad.length} tiles differ from the templates, e.g. ${bad.slice(0, 4).map(r => `(${r[0]},${r[1]}) got ${JSON.stringify(r[2])} want ${JSON.stringify(r[3])}`).join('; ')}`);
      const nulls = await tilesAt(g, [[3, 1], [3, 5], [-1, -5], [27, -5], [5, -48], [5, -200]]);
      eq(nulls, [null, null, null, null, null, null], 'tileAt for y > 0, x outside 0–26 and rows not generated');
    }
    await g.reset();
    eq(await tileAt(g, 1, -1), null, 'tileAt outside an endless game');
  } },
  { id: 'AC-13.4', cls: 'generation', title: 'generation ahead of Spark', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 3 });
    eq(s.endless.topRow, -47, 'topRow at the start');
    for (const y of [-10, -33, -60, -61, -90, -130, -200]) {
      await g.dbg('setPlayer', 13, y, 'up'); s = await g.state();
      assert(!(s.endless.topRow > s.player.y - 40), `after setPlayer(13, ${y}) topRow ${s.endless.topRow} must be <= player.y - 40`);
      assert(s.endless.topRow > s.player.y - 40 - 16, `after setPlayer(13, ${y}) too many chunks were generated (topRow ${s.endless.topRow})`);
      s = await g.step(1);
      assert(!(s.endless.topRow > s.player.y - 40) && s.endless.topRow > s.player.y - 56, `after a tick at y ${s.player.y}: topRow ${s.endless.topRow}`);
      eq(s.endless.topRow, -16 * (s.endless.chunks.length - 1) - 15, 'topRow matches the number of chunks');
    }
    const ev = lastEvents(s, 'chunk');
    assert(ev.length > 0, 'chunk events must be logged');
    for (const e of ev) eq(e.template, s.endless.chunks[e.index], `chunk event ${e.index} template`);
  } },
  { id: 'AC-13.5', cls: 'movement', title: 'Spark moves in the endless maze', async run(t) {
    const g = await t.open();
    let s = await g.reset({ mode: 'endless', seed: 2 });
    await g.dbg('setFlags', { invulnerable: true, freezeGlitch: true }); await g.dbg('clearDrones');
    s = await g.step(119); eq([s.phase, s.player.y], ['ready', -2], 'still ready after 119 ticks');
    s = await g.step(1); eq(s.phase, 'playing', 'playing after 120 ticks');
    s = await g.step(12); near(s.player.y, -3.5, 1e-6, 'Spark moves up 1.5 tiles in 12 ticks'); eq([s.player.speed, s.player.dir], [7.5, 'up'], 'speed and dir');
    s = await g.step(30); eq([s.player.x, s.player.y, s.player.moving], [13, -5, false], 'Spark stops at (13, -5) below the wall');
    await g.input('left'); s = await g.step(16); near(s.player.x, 11, 1e-6, 'turned left and moved 2 tiles'); eq(s.player.dir, 'left', 'dir after the turn');
    await g.dbg('setPlayer', 1, -5, 'left'); s = await g.step(20); eq([s.player.x, s.player.y, s.player.moving], [1, -5, false], 'no tunnel on the west side');
    await g.dbg('setPlayer', 25, -5, 'right'); s = await g.step(20); eq([s.player.x, s.player.y, s.player.moving], [25, -5, false], 'no tunnel on the east side');
  } },
  { id: 'AC-13.6', cls: 'scoring', title: 'bits and cores', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 });
    s = await g.step(30);
    eq([s.score, s.bitsEaten], [30, 3], 'three bits on the way to (13, -5)');
    const bits = s.events.filter(e => e.type === 'bit');
    eq(bits.map(e => [e.value, e.chain]), [[10, 1], [10, 2], [10, 3]], 'bit events (value, chain)');
    await g.dbg('setPlayer', 4, -11, 'right'); const before = (await g.state()).score;
    s = await g.step(24);
    assert(s.events.some(e => e.type === 'core'), 'eating the core at (6, -11) logs a core event');
    assert(s.overload.active, 'the core starts an overload');
    const ate = s.events.filter(e => e.type === 'bit' && e.tick > s.tick - 24).reduce((a, e) => a + e.value, 0);
    eq(s.score - before, ate + 50, 'score change = bit values + 50 for the core');
  } },
  { id: 'AC-13.7', cls: 'quality', title: 'determinism and the classic game', async run(t) {
    const script = seed => `const S = window.SparkRun; S.reset({ mode: 'endless', seed: ${seed}, phase: 'playing' }); S.debug.setFlags({ invulnerable: true });
      for (let i = 0; i < 1200; i++) { if (i % 23 === 0) S.input(['up','left','up','right'][(i / 23) % 4]); S.step(1); } return JSON.stringify(S.getState());`;
    const run = async seed => { const g = await t.open(); return g.page.evaluate(new Function(script(seed))); };
    const a = await run(9), b = await run(9); assert(a === b, 'same seed and inputs must give identical states');
    const g = await t.open();
    const pick = await g.page.evaluate(() => { const S = window.SparkRun; return [1, 2, 3, 4].map(seed => { S.reset({ mode: 'endless', seed }); S.debug.setPlayer(13, -120, 'up'); return S.getState().endless.chunks.join(''); }); });
    const exp = [1, 2, 3, 4].map(sd => chunkSeq(sd, pick[[1, 2, 3, 4].indexOf(sd)].length).join(''));
    eq(pick, exp, 'chunk sequences for seeds 1–4');
    assert(new Set(pick).size > 1, 'different seeds must give different worlds');
    const classicRun = `const S = window.SparkRun; S.reset({ seed: 4 }); for (let i = 0; i < 400; i++) { if (i % 31 === 0) S.input(['up','left','down','right'][(i / 31) % 4]); S.step(1); } const s = S.getState(); delete s.highScore; return JSON.stringify(s);`;
    const fresh = await (await t.open()).page.evaluate(new Function(classicRun));
    const h = await t.open();
    await h.page.evaluate(() => { const S = window.SparkRun; S.reset({ mode: 'endless', seed: 3, phase: 'playing' }); S.debug.setFlags({ invulnerable: true }); for (let i = 0; i < 700; i++) { if (i % 17 === 0) S.input(['up','left','up','right'][(i / 17) % 4]); S.step(1); } });
    const after = await h.page.evaluate(new Function(classicRun));
    assert(after === fresh, 'a classic game after an endless game must behave exactly like a classic game in a fresh page');
  } },
];
