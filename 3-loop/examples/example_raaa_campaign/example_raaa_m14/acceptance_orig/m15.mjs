import { assert, eq, near, world, START_DIR, DIRS, OPP, ORDER, WALK, endlessPlaying, lastEvents } from './lib256.mjs';

const spawn = (g, ...a) => g.dbg('spawnDrone', ...a);
const byId = (s, id) => s.drones.find(d => d.id === id);

export default [
  { id: 'AC-15.1', cls: 'hook-contract', title: 'drones from markers; spawn and clear', async run(t) {
    const g = await t.open();
    for (const seed of [3, 8]) {
      const s = await g.reset({ mode: 'endless', seed });
      const w = world(seed, 3);
      const got = s.drones.map(d => [d.id, d.name, d.x, d.y, d.dir, d.state]);
      const want = w.markers.map((m, i) => [i + 1, m.type, m.x, m.y, START_DIR[m.type], m.type === 'sleeper' ? 'asleep' : 'active']);
      eq(got, want, `seed ${seed}: drones after reset (id, type, x, y, dir, state)`);
    }
    let s = await g.state(); const next = s.drones.length + 1;
    const id = await spawn(g, 'sweeper', 1, -5, 'left'); eq(id, next, 'spawnDrone returns the next id');
    s = await g.state(); const d = byId(s, id);
    eq([d.name, d.x, d.y, d.dir, d.state], ['sweeper', 1, -5, 'left', 'active'], 'spawned drone');
    eq(s.drones.map(d => d.id), [...s.drones.map(d => d.id)].sort((a, b) => a - b), 'drones ordered by id');
    const id2 = await spawn(g, 'sleeper', 5, -5); s = await g.state(); eq([byId(s, id2).dir, byId(s, id2).state], ['left', 'asleep'], 'default dir and state of a spawned sleeper');
    await g.dbg('setDrone', id, { tileX: 7, tileY: -11, dir: 'up' }); s = await g.state();
    eq([byId(s, id).x, byId(s, id).y, byId(s, id).dir], [7, -11, 'up'], 'setDrone by id');
    await g.dbg('clearDrones'); s = await g.state(); eq(s.drones, [], 'clearDrones');
    eq(await spawn(g, 'hunter', 3, -5), id2 + 1, 'ids keep increasing after clearDrones');
  } },
  { id: 'AC-15.2', cls: 'ai', title: 'hunter', async run(t) {
    const g = await t.open();
    await endlessPlaying(g, { seed: 2 }); await g.step(30);
    await g.dbg('setPlayer', 13, -8, 'up');
    const w = world(2, 3), walk = (x, y) => WALK(w.tile(x, y));
    const id = await spawn(g, 'hunter', 3, -14, 'left');
    const rec = await g.page.evaluate(id => { const S = window.SparkRun, r = []; for (let i = 0; i < 90; i++) { const s = S.step(1); const d = s.drones.find(d => d.id === id); r.push({ x: d.x, y: d.y, dir: d.dir, speed: d.speed, target: d.target }); } return r; }, id);
    eq(rec[0].target, { x: 13, y: -8 }, 'hunter target = Spark tile'); eq(rec[0].speed, 6.5, 'hunter speed');
    const step = 6.5 / 60, isInt = v => Math.abs(v - Math.round(v)) < 1e-7;
    let prev = { x: 3, y: -14, dir: 'left' }, decisions = 0, turns = 0;
    for (const r of rec) {
      near(Math.abs(r.x - prev.x) + Math.abs(r.y - prev.y), step, 1e-6, `hunter path length per tick (at ${r.x.toFixed(3)}, ${r.y.toFixed(3)})`);
      // the centre reached or crossed during this tick, if any
      let c = null;
      if (isInt(prev.x) && isInt(prev.y)) c = [Math.round(prev.x), Math.round(prev.y)];
      else {
        const v = DIRS[prev.dir], horiz = v[0] !== 0, pos = horiz ? prev.x : prev.y, sign = horiz ? v[0] : v[1];
        const next = sign > 0 ? Math.floor(pos + 1e-7) + 1 : Math.ceil(pos - 1e-7) - 1;
        if (Math.abs(next - pos) < step - 1e-7) c = horiz ? [next, Math.round(prev.y)] : [Math.round(prev.x), next];
      }
      if (c) {
        decisions++;
        const cands = ORDER.filter(k => k !== OPP[prev.dir] && walk(c[0] + DIRS[k][0], c[1] + DIRS[k][1]));
        let best = null, bd = Infinity;
        for (const k of cands) { const n = [c[0] + DIRS[k][0], c[1] + DIRS[k][1]]; const dd = (n[0] - 13) ** 2 + (n[1] + 8) ** 2; if (dd < bd) { bd = dd; best = k; } }
        eq(r.dir, best, `hunter decision at (${c[0]}, ${c[1]}) arriving ${prev.dir}`);
        if (r.dir !== prev.dir) turns++;
      }
      prev = r;
    }
    assert(decisions >= 6 && turns >= 1, `test premise: several decisions (${decisions}) and at least one turn (${turns})`);
  } },
  { id: 'AC-15.3', cls: 'ai', title: 'sleeper', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 }, { invulnerable: true, freezeGlitch: true });
    await g.step(30); await g.dbg('setPlayer', 1, -5, 'left');
    const id = await spawn(g, 'sleeper', 8, -5);
    s = await g.step(20); let d = byId(s, id); eq([d.state, d.x, d.speed], ['asleep', 8, 0], 'asleep at Manhattan distance 7');
    await g.dbg('setDrone', id, { tileX: 7, tileY: -5 }); s = await g.step(1); d = byId(s, id);
    eq(d.state, 'active', 'wakes at distance 6'); eq(d.target, { x: 1, y: -5 }, 'awake sleeper targets Spark');
    await g.dbg('setDrone', id, { tileX: 13, tileY: -5, state: 'active' }); s = await g.step(1); d = byId(s, id);
    eq(d.state, 'active', 'stays awake at distance 12');
    await g.dbg('setDrone', id, { tileX: 14, tileY: -5, state: 'active' }); s = await g.step(1); d = byId(s, id);
    eq([d.state, d.speed], ['asleep', 0], 'falls asleep beyond 12');
    // harmless while asleep (frozen so it cannot wake), deadly when active
    await g.dbg('clearDrones'); await g.dbg('setFlags', { invulnerable: false, freezeDrones: true });
    await spawn(g, 'sleeper', 1, -5); s = await g.step(5); eq(s.phase, 'playing', 'an asleep sleeper on Spark\'s tile is harmless (drones frozen with debug.setFlags({ freezeDrones: true }): per SPEC 6 they neither move nor change state)');
    await g.dbg('clearDrones'); await spawn(g, 'hunter', 1, -5); s = await g.step(2); eq(s.phase, 'dying', 'control: an active drone on Spark\'s tile kills (drones frozen with debug.setFlags({ freezeDrones: true }): per SPEC 6 they neither move nor change state)');
  } },
  { id: 'AC-15.4', cls: 'ai', title: 'lancer', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 }); await g.step(30);
    await g.dbg('setPlayer', 1, -5, 'left');
    const far = await spawn(g, 'lancer', 14, -5); s = await g.step(10);
    eq([byId(s, far).x, byId(s, far).speed], [14, 0], 'not sighted 13 tiles away');
    await g.dbg('clearDrones');
    const id = await spawn(g, 'lancer', 12, -5); s = await g.step(6); let d = byId(s, id);
    near(d.x, 11, 1e-6, 'charges 1 tile in 6 ticks (10 tiles/s)'); eq([d.dir, d.speed], ['left', 10], 'charge dir and speed');
    s = await g.step(120); d = byId(s, id); eq([d.x, d.y, d.speed], [1, -5, 0], 'stops at the wall and is idle');
    await g.dbg('clearDrones'); await g.dbg('setPlayer', 13, -5, 'up');
    const blocked = await spawn(g, 'lancer', 13, -11); s = await g.step(20);
    eq([byId(s, blocked).y, byId(s, blocked).speed], [-11, 0], 'not sighted through walls (same column, wall between)');
    await g.dbg('clearDrones'); await g.dbg('setPlayer', 1, -11, 'left');
    const col = await spawn(g, 'lancer', 1, -14, 'right'); s = await g.step(3);
    eq([byId(s, col).dir, byId(s, col).speed], ['down', 10], 'sighted in the same column: charges down');
  } },
  { id: 'AC-15.5', cls: 'ai', title: 'faller and sweeper', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 }); await g.step(30); await g.dbg('setPlayer', 13, -8, 'up');
    const f = await spawn(g, 'faller', 5, -5);
    s = await g.step(15); let d = byId(s, f); near(d.y, -4, 1e-6, 'faller moves down at 4 tiles/s'); eq([d.dir, d.speed], ['down', 4], 'faller dir and speed');
    s = await g.step(30); d = byId(s, f); eq([d.x, d.y], [5, -2], 'faller at (5, -2) after 45 ticks');
    s = await g.step(3); d = byId(s, f); eq(d.dir, 'left', 'blocked below: goes left'); assert(d.x < 5 && d.y === -2, 'moved left');
    await g.dbg('clearDrones');
    const w = await spawn(g, 'sweeper', 5, -5);
    s = await g.step(12); d = byId(s, w); near(d.x, 6, 1e-6, 'sweeper moves right at 5 tiles/s'); eq(d.speed, 5, 'sweeper speed');
    s = await g.step(228); d = byId(s, w); eq([d.x, d.y], [25, -5], 'sweeper reaches the east wall');
    s = await g.step(12); d = byId(s, w); near(d.x, 24, 1e-6, 'and reverses'); eq(d.dir, 'left', 'sweeper dir after reversing');
  } },
  { id: 'AC-15.6', cls: 'rules', title: 'collisions and overload', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 }, { freezeGlitch: true }); await g.step(30);
    await spawn(g, 'hunter', 13, -5); s = await g.step(1);
    eq(s.phase, 'dying', 'an active drone kills'); const d = lastEvents(s, 'death'); assert(d.length === 1 && d[0].cause === 'drone', `death event with cause 'drone', got ${JSON.stringify(d)}`);
    eq(s.lives, 0, 'lives'); s = await g.step(d[0].tick + 90 - s.tick); eq(s.phase, 'gameOver', 'gameOver 90 ticks after the death');
    s = await endlessPlaying(g, { seed: 2 }, { invulnerable: true, freezeGlitch: true }); await g.step(30);
    await spawn(g, 'hunter', 13, -5); s = await g.step(3); eq(s.phase, 'playing', 'invulnerable protects');
    await g.dbg('clearDrones');
    const sl = await spawn(g, 'sleeper', 22, -11);
    const hs = [await spawn(g, 'hunter', 20, -5), await spawn(g, 'hunter', 22, -5), await spawn(g, 'sweeper', 18, -5), await spawn(g, 'hunter', 24, -5), await spawn(g, 'hunter', 16, -5)];
    await g.dbg('setPlayer', 4, -11, 'right'); s = await g.step(14);
    assert(s.overload.active, 'test premise: Spark ate the core at (6, -11)');
    for (const id of hs) { const x = byId(s, id); eq([x.state, x.speed], ['frightened', 4], `drone ${id} frightened`); }
    eq(byId(s, sl).state, 'asleep', 'an asleep sleeper is not frightened');
    const scores = [];
    for (const id of hs) { const st = await g.state(); await g.dbg('setDrone', id, { tileX: st.player.tileX, tileY: st.player.tileY }); const a = st.score; const s2 = await g.step(1); assert(!byId(s2, id), `caught drone ${id} must be destroyed`); scores.push(s2.score - a - s2.events.filter(e => e.type === 'bit' && e.tick === s2.tick).reduce((x, e) => x + e.value, 0)); }
    eq(scores, [150, 300, 600, 1200, 1200], 'catch values in one overload');
    s = await g.state(); eq(lastEvents(s, 'droneEaten').map(e => e.id), hs, 'droneEaten events carry the ids');
  } },
  { id: 'AC-15.7', cls: 'glitch', title: 'drones and the glitch', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 }); await g.step(30);
    await g.dbg('setGlitch', -0.5);
    const a = await spawn(g, 'sweeper', 1, 0), b = await spawn(g, 'sweeper', 1, -1);
    s = await g.step(1);
    assert(!byId(s, a), 'a drone with glitchY - y < 0.5 is destroyed'); assert(byId(s, b), 'a drone 0.5 ahead of the glitch survives');
    assert(lastEvents(s, 'droneLost').some(e => e.id === a), 'droneLost event with the id');
    await g.dbg('clearDrones'); await g.dbg('setGlitch', -3.0);
    const f = await spawn(g, 'faller', 1, -9);
    const rec = await g.page.evaluate(f => { const S = window.SparkRun, r = []; for (let i = 0; i < 200; i++) { const s = S.step(1); const d = s.drones.find(d => d.id === f); r.push(d ? { y: d.y, bottom: s.endless.bottomRow } : null); if (!d) break; } return r; }, f);
    assert(rec[rec.length - 1] === null, 'the faller walking south is destroyed by the glitch');
    assert(rec.every(r => r === null || r.y <= r.bottom), 'drones never move into discarded rows');
    s = await g.state(); assert(lastEvents(s, 'droneLost').some(e => e.id === f), 'droneLost for the faller');
  } },
];
