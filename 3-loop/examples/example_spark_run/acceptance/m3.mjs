import { assert, eq, near, drone, NAMES, OPP, tileAt, inTunnel, PARK } from './lib.mjs';

const FREEZE = { invulnerable: true, freezeDrones: true };
const T = d => d.target && [d.target.x, d.target.y];
const RANDOM_WALK = `if (i % 23 === 0) S.input(['up','left','down','right'][(i * 7 + 1) % 4]);`;

export default [
  { id: 'AC-3.1', cls: 'ai', title: 'hunter chase target', async run(t) {
    const g = await t.open();
    await g.playing({}, FREEZE);
    await g.dbg('setMode', 'chase');
    for (const [x, y, d] of [[3, 19, 'left'], [21, 1, 'up'], [13, 27, 'right']]) {
      await g.dbg('setPlayer', x, y, d);
      const s = await g.step(1);
      eq(T(drone(s, 'hunter')), [s.player.tileX, s.player.tileY], `hunter target with Spark on (${s.player.tileX},${s.player.tileY})`);
    }
  } },
  { id: 'AC-3.2', cls: 'ai', title: 'scout chase target', async run(t) {
    const g = await t.open();
    await g.playing({}, FREEZE);
    await g.dbg('setMode', 'chase');
    await g.dbg('setDrone', 'scout', { tileX: 1, tileY: 4, dir: 'up', state: 'active' });
    const exp = { left: [9, 19], right: [17, 19], up: [13, 15], down: [13, 23] };
    for (const d of ['left', 'right', 'up', 'down']) {
      await g.dbg('setPlayer', 13, 19, d);
      const s = await g.step(1);
      eq(T(drone(s, 'scout')), exp[d], `scout target with Spark on (13,19) facing ${d}`);
    }
  } },
  { id: 'AC-3.3', cls: 'ai', title: 'pincer chase target', async run(t) {
    const g = await t.open();
    await g.playing({}, FREEZE);
    await g.dbg('setMode', 'chase');
    await g.dbg('setDrone', 'pincer', { tileX: 1, tileY: 1, dir: 'right', state: 'active' });
    for (const [hx, hy, px, py] of [[10, 4, 6, 19], [20, 27, 3, 4]]) {
      await g.dbg('setDrone', 'hunter', { tileX: hx, tileY: hy });
      await g.dbg('setPlayer', px, py, 'left');
      const s = await g.step(1);
      const h = drone(s, 'hunter');
      eq(T(drone(s, 'pincer')), [2 * s.player.tileX - h.tileX, 2 * s.player.tileY - h.tileY], `pincer target (Spark (${s.player.tileX},${s.player.tileY}), hunter (${h.tileX},${h.tileY}))`);
    }
  } },
  { id: 'AC-3.4', cls: 'ai', title: 'drifter chase target', async run(t) {
    const g = await t.open();
    await g.playing({}, FREEZE);
    await g.dbg('setMode', 'chase');
    const cases = [[1, 1, 25, 27, 'right', 'far'], [5, 19, 9, 19, 'up', 'near'], [3, 19, 9, 19, 'up', 'exactly 6']];
    for (const [dx, dy, px, py, pd, label] of cases) {
      await g.dbg('setDrone', 'drifter', { tileX: dx, tileY: dy, dir: 'right', state: 'active' });
      await g.dbg('setPlayer', px, py, pd);
      const s = await g.step(1);
      const want = label === 'far' ? [s.player.tileX, s.player.tileY] : [0, 30];
      eq(T(drone(s, 'drifter')), want, `drifter target (${label}: drifter (${dx},${dy}), Spark (${s.player.tileX},${s.player.tileY}))`);
    }
  } },
  { id: 'AC-3.5', cls: 'ai', title: 'scatter corners', async run(t) {
    const g = await t.open();
    await g.playing({}, FREEZE);
    await g.dbg('setMode', 'scatter');
    const spots = { hunter: [1, 1], scout: [25, 1], pincer: [1, 27], drifter: [25, 27] };
    for (const n of NAMES) await g.dbg('setDrone', n, { tileX: spots[n][0], tileY: spots[n][1], dir: 'right', state: 'active' });
    await g.dbg('setPlayer', ...PARK);
    const s = await g.step(1);
    const exp = { hunter: [24, -2], scout: [2, -2], pincer: [26, 30], drifter: [0, 30] };
    for (const n of NAMES) eq(T(drone(s, n)), exp[n], `${n} scatter target`);
  } },
  { id: 'AC-3.6', cls: 'ai', title: 'decision rule at junctions', async run(t) {
    const g = await t.open();
    const cases = [
      { name: 'hunter', at: [5, 4], dir: 'right', spark: [1, 27, 'left'], want: 'down', why: 'target (1,27): down is closest' },
      { name: 'hunter', at: [5, 4], dir: 'down', spark: [5, 1, 'up'], want: 'left', why: 'target (5,1) straight behind: reverse forbidden, left/right tie -> left' },
      { name: 'scout', at: [5, 4], dir: 'left', spark: [4, 7, 'up'], want: 'up', why: 'target (4,3): up/left tie -> up' },
    ];
    for (const c of cases) {
      await g.playing({}, { invulnerable: true });
      await g.dbg('setMode', 'chase');
      await g.dbg('setPlayer', ...c.spark);
      await g.dbg('setDrone', c.name, { tileX: c.at[0], tileY: c.at[1], dir: c.dir, state: 'active' });
      const s = await g.step(3);
      const d = drone(s, c.name);
      eq(d.dir, c.want, `${c.name} leaving (5,4) heading ${c.dir} (${c.why}); position (${d.x.toFixed(2)},${d.y.toFixed(2)})`);
    }
  } },
  { id: 'AC-3.7', cls: 'rules', title: 'no reversals outside mode switches', async run(t) {
    const g = await t.open();
    await g.playing({ seed: 5 }, { invulnerable: true });
    const bad = await g.loop(1500, `${RANDOM_WALK}
      const prev = S.__p || (S.__p = S.getState());
      const s = S.step(1);
      const switched = s.mode !== prev.mode;
      for (let k = 0; k < 4; k++) {
        const a = prev.drones[k], b = s.drones[k];
        const opp = {up:'down',down:'up',left:'right',right:'left'}[a.dir];
        if (a.state === 'active' && b.state === 'active' && b.dir === opp && !switched && out.length < 3) out.push({ tick: s.tick, drone: b.name, from: a.dir, to: b.dir, at: [b.x, b.y] });
      }
      S.__p = s;`);
    assert(!bad.length, 'active drone reversed without a mode switch: ' + JSON.stringify(bad));
  } },
  { id: 'AC-3.8', cls: 'timing', title: 'level 1 mode schedule', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    const tr = await g.loop(1700, 'const s = S.step(1); out.push([s.tick, s.mode, s.modeTicksLeft]);');
    eq(tr[0][1], 'scatter', 'mode on the first playing tick');
    const sw = []; for (let i = 1; i < tr.length; i++) if (tr[i][1] !== tr[i - 1][1]) sw.push([tr[i][0], tr[i][1]]);
    assert(sw.length >= 2, 'expected switches to chase and back to scatter within 1700 ticks, got ' + JSON.stringify(sw));
    assert(sw[0][1] === 'chase' && Math.abs(sw[0][0] - 360) <= 1, `first switch should be to chase at tick 360 ±1, got ${JSON.stringify(sw[0])}`);
    assert(sw[1][1] === 'scatter' && Math.abs(sw[1][0] - 1680) <= 1, `second switch should be to scatter at tick 1680 ±1, got ${JSON.stringify(sw[1])}`);
    const dec = tr.slice(10, 300).every((r, i, a) => i === 0 || r[2] === a[i - 1][2] - 1);
    assert(dec, 'modeTicksLeft does not decrease by 1 per playing tick');
  } },
  { id: 'AC-3.9', cls: 'rules', title: 'reversal on mode switch', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    await g.step(340);
    await g.dbg('setFlags', { freezeDrones: true });
    const spots = { hunter: [20, 4, 'left'], scout: [3, 19, 'right'], pincer: [21, 27, 'left'], drifter: [5, 25, 'right'] };
    for (const n of NAMES) await g.dbg('setDrone', n, { tileX: spots[n][0], tileY: spots[n][1], dir: spots[n][2], state: 'active' });
    await g.step(355 - 340);
    await g.dbg('setFlags', { freezeDrones: false });
    const tr = await g.loop(12, 'const s = S.step(1); out.push(s);');
    const k = tr.findIndex((s, i) => i > 0 && s.mode !== tr[i - 1].mode);
    assert(k > 0, 'no mode switch observed between ticks 356 and 367');
    for (let j = 0; j < 4; j++) {
      const a = tr[k - 1].drones[j], b = tr[k].drones[j];
      if (a.state === 'active' && b.state === 'active') eq(b.dir, OPP[a.dir], `${b.name} dir right after the switch (was ${a.dir})`);
    }
  } },
  { id: 'AC-3.10', cls: 'movement', title: 'active drone speed', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    await g.dbg('setDrone', 'hunter', { tileX: 20, tileY: 4, dir: 'right', state: 'active' });
    const tr = await g.loop(60, 'const d = S.step(1).drones[0]; out.push([d.x, d.y, d.speed, d.tileX, d.tileY, d.state]);');
    let len = 0, px = 20, py = 4;
    for (const [x, y, v, tx, ty, st] of tr) {
      let dx = x - px; if (dx > 13.5) dx -= 27; if (dx < -13.5) dx += 27;
      len += Math.abs(dx) + Math.abs(y - py); px = x; py = y;
      if (st === 'active' && !inTunnel(tx, ty)) near(v, 7.0, 1e-6, `hunter speed on level 1 at (${tx},${ty})`);
    }
    near(len, 7.0, 0.3, 'hunter path length over 60 ticks');
  } },
  { id: 'AC-3.11', cls: 'movement', title: 'tunnel slowdown', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    await g.dbg('setDrone', 'hunter', { tileX: 4, tileY: 13, dir: 'left', state: 'active' });
    const s = await g.step(1);
    near(drone(s, 'hunter').speed, 3.5, 1e-6, 'hunter speed in the tunnel zone on level 1');
  } },
  { id: 'AC-3.12', cls: 'rules', title: 'level 1 release thresholds', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    let s = await g.step(5);
    assert(drone(s, 'scout').state !== 'docked', 'scout should leave the dock within 5 playing ticks on level 1');
    s = await g.step(95);
    eq(drone(s, 'pincer').state, 'docked', 'pincer state at tick 100 with bitsEaten 0');
    await g.dbg('eatBits', 29); s = await g.step(2);
    eq(drone(s, 'pincer').state, 'docked', 'pincer state with bitsEaten 29');
    await g.dbg('eatBits', 1); s = await g.step(2);
    assert(drone(s, 'pincer').state !== 'docked', 'pincer should leave within 2 ticks of bitsEaten reaching 30');
    eq(drone(s, 'drifter').state, 'docked', 'drifter state with bitsEaten 30');
    await g.dbg('eatBits', 30); s = await g.step(2);
    assert(drone(s, 'drifter').state !== 'docked', 'drifter should leave within 2 ticks of bitsEaten reaching 60');
  } },
  { id: 'AC-3.13', cls: 'rules', title: 'idle-timer release', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    const tr = await g.loop(520, 'const s = S.step(1); out.push([s.tick, s.drones[2].state, s.drones[3].state, s.bitsEaten]);');
    eq(tr[tr.length - 1][3], 0, 'bitsEaten (Spark parked on a bit-free tile)');
    const p = tr.find(r => r[1] !== 'docked'), d = tr.find(r => r[2] !== 'docked');
    assert(p && p[0] >= 238 && p[0] <= 244, `pincer should be released by the idle timer about 240 ticks into play, got tick ${p && p[0]}`);
    assert(d && d[0] - p[0] >= 238 && d[0] - p[0] <= 242, `drifter should be released about 240 ticks after the pincer, got ${d ? d[0] - p[0] : 'never'}`);
  } },
  { id: 'AC-3.14', cls: 'rules', title: 'leaving through the gate', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    const tr = await g.loop(300, 'const d = S.step(1).drones[1]; out.push([d.x, d.y, d.state, d.dir, d.tileX, d.tileY]);');
    const off = tr.find(r => r[2] === 'leaving' && r[1] > 10.5 && r[1] < 11.5 && Math.abs(r[0] - 13) > 1e-6);
    assert(!off, `scout passed the gate row off-centre at x=${off && off[0]}`);
    const act = tr.find(r => r[2] === 'active');
    assert(act, 'scout never became active within 300 ticks');
    eq([act[4], act[5], act[3]], [13, 10, 'left'], 'scout [tileX,tileY,dir] when it becomes active');
  } },
  { id: 'AC-3.15', cls: 'rules', title: 'collision kills Spark', async run(t) {
    const g = await t.open();
    await g.reset({ phase: 'playing' });
    await g.dbg('setPlayer', 20, 4, 'left');
    await g.dbg('setDrone', 'hunter', { tileX: 16, tileY: 4, dir: 'right', state: 'active' });
    let s, n = 0;
    do { s = await g.step(1); n++; } while (s.phase === 'playing' && n < 40);
    eq([s.phase, s.lives], ['dying', 2], '[phase,lives] after the hunter reaches Spark');
    assert(s.events.some(e => e.type === 'death'), 'no "death" event');
    const eaten = s.maze.tiles[4].slice(18, 21);
    s = await g.step(91);
    eq(s.phase, 'ready', 'phase 91 ticks after death');
    eq([s.player.x, s.player.y, s.player.dir], [13, 22, 'left'], 'Spark back at start');
    eq([drone(s, 'hunter').x, drone(s, 'hunter').y, drone(s, 'hunter').state], [13, 10, 'active'], 'hunter back at start');
    eq([drone(s, 'scout').state, drone(s, 'pincer').state, drone(s, 'drifter').state], ['docked', 'docked', 'docked'], 'other drones docked again');
    eq(s.maze.tiles[4].slice(18, 21), eaten, 'bits eaten before the death stay eaten');
  } },
  { id: 'AC-3.16', cls: 'rules', title: 'game over on last life', async run(t) {
    const g = await t.open();
    await g.reset({ phase: 'playing', lives: 1 });
    await g.dbg('kill');
    let s = await g.step(1);
    eq(s.phase, 'dying', 'phase after debug.kill()');
    s = await g.step(91);
    eq([s.phase, s.lives], ['gameOver', 0], '[phase,lives] 92 ticks after losing the last life');
  } },
  { id: 'AC-3.17', cls: 'rules', title: 'drones stay on walkable tiles', async run(t) {
    const g = await t.open();
    await g.playing({ seed: 9 }, { invulnerable: true });
    const bad = await g.loop(1500, `${RANDOM_WALK}
      const s = S.step(1);
      for (const d of s.drones) {
        const c = s.maze.tiles[d.tileY] && s.maze.tiles[d.tileY][d.tileX];
        const free = ['active','frightened','returning'].includes(d.state);
        if (free && !(c === '.' || c === 'o' || c === ' ') && out.length < 3) out.push({ tick: s.tick, drone: d.name, state: d.state, tile: [d.tileX, d.tileY], char: c });
      }`);
    assert(!bad.length, 'drone on a forbidden tile: ' + JSON.stringify(bad));
  } },
];
