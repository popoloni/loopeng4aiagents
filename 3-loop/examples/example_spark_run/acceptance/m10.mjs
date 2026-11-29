import { assert, eq, near, wrapGame, parked, tilesOf, pick, C, close, MAZE } from './lib3d.mjs';

const rgbs = a => `rgb(${a.join(',')})`;
const lastPhaseTick = (s, ph) => { for (let i = s.events.length - 1; i >= 0; i--) if (s.events[i].type === 'phase' && s.events[i].phase === ph) return s.events[i].tick; return null; };
async function stepTo(g, pred, max = 800) { let s = await g.state(); for (let i = 0; i < max && !pred(s); i++) s = await g.step(1); return s; }

export default [
  { id: 'AC-10.1', cls: 'render', title: 'frightened and returning drones', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await parked(g, v, { mode: 'top', tile: [1, 1], dir: 'down', settle: 0 });
    await g.dbg('setDrone', 'hunter', { tileX: 4, tileY: 1, state: 'frightened' });
    await g.dbg('setDrone', 'pincer', { tileX: 16, tileY: 1, state: 'returning' }); await v.render();
    await v.expectColour(4, 0.4, 1, C.fright, 'frightened drone (not flashing)');
    const cam = await v.cam(), { h } = await v.size(); const F = (h / 2) / Math.tan(cam.fov * Math.PI / 360);
    const p = await v.project(16, 0.4, 1);
    assert(close(await v.pixel(p.x, p.y), C.white), `returning drone centre should be white, got ${rgbs(await v.pixel(p.x, p.y))}`);
    assert(!close(await v.pixel(p.x + 0.12 * F / p.depth + 3, p.y), C.white), 'returning drone must be a small dot (radius 0.12)');
    assert(!close(await v.pixel(p.x + 0.3 * F / p.depth, p.y), C.white), 'returning drone must be smaller than a normal drone');
    await g.dbg('setDrone', 'pincer', { state: 'active' });
    // eat a core to start a real overload, then watch the flashing
    await g.step(1);
    let s = await stepTo(g, s => s.overload.active, 80); assert(s.overload.active, 'test premise: Spark should have eaten the core at (1, 2)');
    s = await stepTo(g, s => s.overload.flashing, 600); assert(s.overload.flashing, 'test premise: overload should start flashing');
    await g.dbg('setDrone', 'hunter', { tileX: 4, tileY: 1, state: 'frightened' });
    for (let i = 0; i < 4; i++) {
      s = await stepTo(g, s => s.tick % 15 === 0, 15); await g.dbg('setDrone', 'hunter', { state: 'frightened' }); await v.render();
      const want = Math.floor(s.tick / 15) % 2 === 1 ? C.white : C.fright;
      await v.expectColour(4, 0.4, 1, want, `flashing frightened drone at tick ${s.tick} (odd 15-tick block = white)`);
      await g.step(15);
    }
  } },
  { id: 'AC-10.2', cls: 'render', title: 'eaten collectibles disappear', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await parked(g, v, { mode: 'top', tile: [1, 1], dir: 'left' });
    await v.expectNear(5, 0.12, 1, C.bit, 'bit before eating'); await v.expectColour(1, 0.25, 2, C.core, 'core before eating');
    await g.dbg('eatBits', 30); await v.render();
    const s = await g.state(); const tiles = s.maze.tiles;
    assert(tiles[1][5] === ' ' && tiles[2][1] === ' ', 'test premise: eatBits(30) should have removed the first collectibles');
    await v.expectColour(5, 0.12, 1, C.floor, 'bit after eating'); await v.expectColour(1, 0.25, 2, C.floor, 'core after eating');
    const left = pick(tilesOf('.').filter(([c, r]) => tiles[r][c] === '.' && Math.hypot(s.player.x - c, s.player.y - r) > 1.6), 8);
    for (const [c, r] of left) await v.expectNear(c, 0.12, r, C.bit, `remaining bit at (${c}, ${r})`);
  } },
  { id: 'AC-10.3', cls: 'render', title: 'Spark shrinks while dying', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await parked(g, v, { mode: 'top', tile: [1, 1], dir: 'left', settle: 5 });
    const cam = await v.cam(), { h } = await v.size(); const F = (h / 2) / Math.tan(cam.fov * Math.PI / 360);
    const p = await v.project(1, 0.4, 1), r0 = 0.35 * F / p.depth;
    await g.dbg('kill'); let s = await g.state(); eq(s.phase, 'dying', 'phase after kill()');
    const t0 = lastPhaseTick(s, 'dying'); assert(t0 !== null, 'test premise: a phase event for dying');
    for (const [off, inside, outside] of [[0, 0.75, null], [30, 0.3, 0.7]]) {
      s = await g.step(off - (s.tick - t0)); await v.render();
      assert(close(await v.pixel(p.x + r0 * inside, p.y), C.spark), `${off} ticks into dying: pixel at ${inside}×full radius should still be Spark's colour`);
      if (outside) assert(!close(await v.pixel(p.x + r0 * outside, p.y), C.spark), `${off} ticks into dying Spark's radius should be half: pixel at ${outside}×full radius must not be Spark's colour`);
    }
    s = await g.step(61 - (s.tick - t0)); await v.render();
    assert(!close(await v.pixel(p.x, p.y), C.spark), 'Spark must be gone 60 ticks into dying');
  } },
  { id: 'AC-10.4', cls: 'render', title: 'bonus item', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await parked(g, v, { mode: 'top' });
    await g.dbg('eatBits', 60); await v.render();
    const s = await g.state(); assert(s.bonus, 'test premise: the bonus should have appeared after 60 collectibles');
    await v.expectColour(s.bonus.tileX, 0.35, s.bonus.tileY, C.bonus, 'bonus item');
  } },
  { id: 'AC-10.5', cls: 'render', title: 'level-complete flash', async run(t) {
    for (const reduced of [false, true]) {
      const g = await t.open(reduced ? { context: { reducedMotion: 'reduce' } } : {}); const v = wrapGame(g);
      await parked(g, v, { mode: 'top' });
      await g.dbg('eatBits', 300); let s = await g.state(); eq(s.phase, 'levelComplete', 'phase after clearing the maze');
      const t0 = lastPhaseTick(s, 'levelComplete');
      for (const off of [0, 15, 30, 45]) {
        s = await g.step(off - (s.tick - t0)); await v.render();
        const want = (!reduced && Math.floor(off / 15) % 2 === 1) ? C.white : C.top;
        for (const [c, r] of pick(tilesOf('#'), 4)) await v.expectColour(c, 0.8, r, want, `wall top at ${off} ticks into levelComplete${reduced ? ' (reduced motion)' : ''}`);
      }
    }
  } },
  { id: 'AC-10.6', cls: 'timing', title: 'automatic drawing', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d'); await g.reset({ phase: 'playing' });
    let d0 = await v.draws(); await g.page.waitForTimeout(300); let d1 = await v.draws();
    assert(d1 > d0, `in 3D view the scene must be drawn every frame (draws ${d0} → ${d1} in 300 ms)`);
    const sync = await g.page.evaluate(() => { const S = SparkRun, V = S.view3d, a = V.stats().draws; S.step(1); const b = V.stats().draws; V.render(); const c = V.stats().draws; return { step: b - a, render: c - b }; });
    assert(sync.step >= 1, 'step() must redraw the 3D scene synchronously while the view is 3d');
    eq(sync.render, 1, 'render() must count as exactly one draw (measured within one task)');
    await v.setView('2d'); d0 = await v.draws(); await g.page.waitForTimeout(300); await g.step(5); d1 = await v.draws();
    eq(d1, d0, 'in 2D view the 3D scene must not be drawn');
  } },
];
