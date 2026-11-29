import { assert, eq, near, wrapGame, parked, tilesOf, pick, C, close, MAZE, SHAPE, shapeCheck } from './lib3d.mjs';

const rgbs = a => `rgb(${a.join(',')})`;
const farFrom = (s, [c, r], d = 1.6) => [s.player, ...s.drones].every(e => Math.hypot(e.x - c, e.y - r) > d);

export default [
  { id: 'AC-9.1', cls: 'render', title: 'wall tops and floor from above', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    const s = await parked(g, v, { mode: 'top' });
    for (const [c, r] of pick(tilesOf('#'), 16)) await v.expectColour(c, 0.8, r, C.top, `wall top of tile (${c}, ${r})`);
    const floors = pick(tilesOf(' ').filter(p => farFrom(s, p)), 10);
    assert(floors.length >= 5, 'test premise: no empty floor tiles found');
    for (const [c, r] of floors) await v.expectColour(c, 0, r, C.floor, `empty floor of tile (${c}, ${r})`);
  } },
  { id: 'AC-9.2', cls: 'render', title: 'bits and cores', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    const s = await parked(g, v, { mode: 'top' });
    for (const [c, r] of pick(tilesOf('.').filter(p => farFrom(s, p)), 14)) await v.expectNear(c, 0.12, r, C.bit, `bit at (${c}, ${r})`);
    for (const [c, r] of tilesOf('o')) await v.expectNear(c, 0.25, r, C.core, `core at (${c}, ${r})`);
  } },
  { id: 'AC-9.3', cls: 'render', title: 'Spark and drone sprites', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await parked(g, v, { mode: 'top' });
    const place = { hunter: [6, 1], scout: [10, 1], pincer: [16, 1], drifter: [20, 1] };
    for (const [n, [c, r]] of Object.entries(place)) await g.dbg('setDrone', n, { tileX: c, tileY: r, state: 'active' });
    await v.render();
    const cam = await v.cam(), { h } = await v.size();
    const F = (h / 2) / Math.tan(cam.fov * Math.PI / 360);
    const list = [['Spark', C.spark, 1, 1], ...Object.entries(place).map(([n, [c, r]]) => [n, C[n], c, r])];
    for (const [name, col, c, r] of list) {
      const p = await v.project(c, 0.4, r); const rad = 0.35 * F / p.depth;
      assert(close(await v.pixel(p.x, p.y), col), `${name}: centre pixel is ${rgbs(await v.pixel(p.x, p.y))}, expected ${rgbs(col)}`);
      assert(close(await v.pixel(p.x + rad - 2, p.y), col), `${name}: pixel 2 px inside the expected radius (${rad.toFixed(1)} px) must have the sprite colour`);
      assert(!close(await v.pixel(p.x + rad + 2.5, p.y), col), `${name}: pixel 2.5 px outside the expected radius (${rad.toFixed(1)} px) must not have the sprite colour (sprite too large?)`);
    }
  } },
  { id: 'AC-9.4', cls: 'render', title: 'side faces seen in first person', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    for (const [tile, dir, col, what] of [[[1, 1], 'up', C.ns, 'north wall (south-facing face)'], [[1, 1], 'left', C.ew, 'west wall (east-facing face)'], [[1, 27], 'down', C.ns, 'south wall (north-facing face)']]) {
      await parked(g, v, { mode: 'first', tile, dir });
      const { w, h } = await v.size(); const px = await v.pixel(w / 2, h / 2);
      assert(close(px, col), `facing the ${what}: centre pixel is ${rgbs(px)}, expected ${rgbs(col)}`);
      const tops = await g.page.evaluate(() => { const c = document.querySelector('#view3d'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 5) if (Math.abs(d[i] - 22) <= 3 && Math.abs(d[i + 1] - 101) <= 3 && Math.abs(d[i + 2] - 52) <= 3) n++; return n; });
      assert(tops === 0, `in first-person view (camera below the wall tops) no wall-top colour may appear, found ${tops} sampled pixels`);
    }
  } },
  { id: 'AC-9.5', cls: 'render', title: 'occlusion by walls', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d'); await v.setCam('first'); await g.reset({ seed: 2 }); await g.dbg('setFlags', { freezeDrones: true, invulnerable: true });
    await g.dbg('setDrone', 'hunter', { tileX: 10, tileY: 22, state: 'active' }); await v.render();
    await v.expectColour(10, 0.4, 22, C.hunter, 'drone in the open corridor');
    await g.dbg('setDrone', 'hunter', { tileX: 5, tileY: 22, state: 'active' }); await v.render();
    await v.expectColour(5, 0.4, 22, C.ew, 'drone hidden behind a three-tile wall must show the wall face');
  } },
  { id: 'AC-9.6', cls: 'render', title: 'nearer sprite wins', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d'); await v.setCam('first'); await g.reset({ seed: 2 }); await g.dbg('setFlags', { freezeDrones: true, invulnerable: true });
    for (const [near_, far_] of [['hunter', 'scout'], ['scout', 'hunter']]) {
      await g.dbg('setDrone', near_, { tileX: 11, tileY: 22, state: 'active' }); await g.dbg('setDrone', far_, { tileX: 9, tileY: 22, state: 'active' }); await v.render();
      const pn = await v.project(11, 0.4, 22), pf = await v.project(9, 0.4, 22), cam = await v.cam(), { h } = await v.size();
      const rn = 0.35 * ((h / 2) / Math.tan(cam.fov * Math.PI / 360)) / pn.depth;
      assert(Math.hypot(pn.x - pf.x, pn.y - pf.y) < rn * 0.8, 'test premise: the far sprite centre must lie inside the near sprite');
      assert(close(await v.pixel(pf.x, pf.y), C[near_]), `the nearer ${near_} must cover the farther ${far_}; pixel is ${rgbs(await v.pixel(pf.x, pf.y))}`);
    }
  } },
  { id: 'AC-9.7', cls: 'render', title: 'gate and background', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await parked(g, v, { mode: 'top' });
    const [[c, r]] = tilesOf('-');
    await v.expectColour(c, 0.02, r, C.gate, 'gate tile');
    await v.setCam('first'); await g.reset({ seed: 2 }); await v.render();   // looking along a corridor: the sky above the walls shows the background
    const { w } = await v.size();
    for (const [x, y] of [[w / 2, 2], [w / 2 + 40, 3]]) assert(close(await v.pixel(x, y), C.floor), `background pixel (${Math.round(x)}, ${y}) above the walls should be the floor colour, got ${rgbs(await v.pixel(x, y))}`);
  } },
  { id: 'AC-9.8', cls: 'render', title: 'sprites keep their 2D shapes', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    await v.setView('3d');
    // Spark from the chase camera, in the open corridor of row 4 (nothing between the camera and Spark)
    await v.setCam('chase'); await g.reset({ phase: 'title' }); await g.dbg('setFlags', { invulnerable: true, freezeDrones: true });
    await g.dbg('setPlayer', 13, 4, 'left'); await g.step(300); await v.render();
    await shapeCheck(v, { what: 'Spark (a square with rounded corners)', x: 13, y: 0.4, z: 4, size: 0.35, col: C.spark, inside: SHAPE.squareIn, outside: SHAPE.squareOut });
    // a drone two tiles ahead, in first person along the bit-free corridor of row 10
    await v.setCam('first'); await g.reset({ phase: 'title' }); await g.dbg('setFlags', { invulnerable: true, freezeDrones: true });
    await g.dbg('setPlayer', 17, 10, 'left'); await g.dbg('setDrone', 'hunter', { tileX: 15, tileY: 10, state: 'active' });
    await g.step(300); await v.render();
    await shapeCheck(v, { what: 'hunter drone (a hexagon with a vertex pointing right)', x: 15, y: 0.4, z: 10, size: 0.35, col: C.hunter, inside: SHAPE.hexIn, outside: SHAPE.hexOut });
    // the core at (1, 22), one tile ahead in first person
    await g.reset({ phase: 'title' }); await g.dbg('setFlags', { invulnerable: true, freezeDrones: true });
    await g.dbg('setPlayer', 2, 22, 'left'); await g.step(300); await v.render();
    await shapeCheck(v, { what: 'core (a diamond)', x: 1, y: 0.25, z: 22, size: 0.2, col: C.core, inside: SHAPE.diamondIn, outside: SHAPE.diamondOut });
  } },
];
