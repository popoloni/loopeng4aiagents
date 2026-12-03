import { assert, eq, near, world, WALK, DIRS, ECOL, endlessPlaying, lastEvents, tileAt, tilesAt } from './lib256.mjs';
import { wrapGame } from './lib3d.mjs';

async function stepUntil(g, pred, max = 200) { let s = await g.state(); for (let i = 0; i < max && !pred(s); i++) s = await g.step(1); return s; }
const ann = g => g.page.evaluate(() => (document.querySelector('#announcer')?.textContent || '').toLowerCase());
const byId = (s, id) => s.drones.find(d => d.id === id);
// pickups reachable by walking right from the tile west of them
const approachable = w => w.picks.filter(p => w.tile(p.x - 1, p.y) === '.' && WALK(w.tile(p.x + 1, p.y)));

export default [
  { id: 'AC-18.1', cls: 'power', title: 'loadout and pickup types', async run(t) {
    const g = await t.open();
    eq((await g.reset({ mode: 'endless' })).endless.loadout, ['laser', 'freeze', 'bomb'], 'default loadout');
    eq((await g.reset({ mode: 'endless', loadout: ['magnet', 'fire', 'stealth'] })).endless.loadout, ['magnet', 'fire', 'stealth'], 'custom loadout');
    for (const bad of [['laser', 'laser', 'bomb'], ['laser', 'freeze'], ['laser', 'warp', 'bomb'], 'laser'])
      eq((await g.reset({ mode: 'endless', loadout: bad })).endless.loadout, ['laser', 'freeze', 'bomb'], `invalid loadout ${JSON.stringify(bad)} falls back to the default`);
    for (const [seed, lo] of [[3, ['magnet', 'fire', 'stealth']], [11, ['laser', 'freeze', 'bomb']]]) {
      await g.reset({ mode: 'endless', seed, loadout: lo }); await g.dbg('setPlayer', 13, -130, 'up');
      const s = await g.state(), w = world(seed, s.endless.chunks.length);
      const want = w.picks.map(p => ({ x: p.x, y: p.y, type: lo[(p.j + p.k) % 3] }));
      eq(s.endless.pickups, want, `seed ${seed}: pickups (generation order, type = loadout[(j + k) % 3])`);
      const ch = await tilesAt(g, want.map(p => [p.x, p.y])); assert(ch.every(c => c === 'P'), 'tileAt of every pickup is P');
    }
  } },
  { id: 'AC-18.2', cls: 'power', title: 'collecting, timer and big bits', async run(t) {
    const g = await t.open();
    const seed = 3, lo = ['laser', 'freeze', 'bomb'];
    await endlessPlaying(g, { seed, loadout: lo });
    const w = world(seed, 3), ps = approachable(w);
    assert(ps.length >= 2, 'test premise: two approachable pickups');
    const p = ps[0], type = lo[(p.j + p.k) % 3];
    await g.dbg('setPlayer', p.x - 1, p.y, 'right'); await g.dbg('clearDrones');
    let s = await stepUntil(g, s => s.endless.power, 12);
    assert(s.endless.power, 'collecting the pickup activates a power-up');
    eq(s.endless.power.type, type, 'power-up type'); assert(s.endless.power.ticksLeft >= 355 && s.endless.power.ticksLeft <= 360, `ticksLeft ${s.endless.power.ticksLeft}`);
    const pu = lastEvents(s, 'powerup'); assert(pu.length && pu.at(-1).power === type, `powerup event with power '${type}', got ${JSON.stringify(pu)}`);
    eq(await tileAt(g, p.x, p.y), ' ', 'the pickup tile becomes empty');
    assert((await ann(g)).includes(type), `#announcer should name the power-up (${type}), says ${JSON.stringify(await ann(g))}`);
    const left = s.endless.power.ticksLeft;
    await g.key('KeyP'); s = await g.step(40); eq(s.endless.power.ticksLeft, left, 'the timer does not run while paused'); await g.key('KeyP');
    s = await g.step(left - 1); assert(s.endless.power && s.endless.power.ticksLeft === 1, `one tick left (got ${JSON.stringify(s.endless.power)})`);
    s = await g.step(1); eq(s.endless.power, null, 'the power-up ends after 360 playing ticks');
    assert(lastEvents(s, 'powerEnd').some(e => e.power === type), 'powerEnd event with the power');
    // big bit
    await g.dbg('givePower', 'freeze');
    const q = ps[1]; await g.dbg('setPlayer', q.x - 1, q.y, 'right'); await g.dbg('clearDrones');
    const s0 = await g.state();
    s = await stepUntil(g, s => s.events.some(e => e.type === 'bigBit' && e.tick > s0.tick), 12);
    assert(s.events.some(e => e.type === 'bigBit' && e.tick > s0.tick), 'a pickup during a power-up is a big bit');
    const dt = s.tick - s0.tick;
    eq(s.endless.power.type, 'freeze', 'the active power-up stays'); eq(s.endless.power.ticksLeft, s0.endless.power.ticksLeft - dt + 60, 'big bit adds 60 ticks');
    const bitv = s.events.filter(e => e.type === 'bit' && e.tick > s0.tick).reduce((a, e) => a + e.value, 0);
    eq(s.score - s0.score - bitv, 50, 'big bit scores 50');
  } },
  { id: 'AC-18.3', cls: 'power', title: 'laser', async run(t) {
    const g = await t.open();
    await endlessPlaying(g, { seed: 2 }); await g.step(30);
    await g.dbg('setPlayer', 1, -5, 'right'); await g.dbg('givePower', 'laser');
    const id = await g.dbg('spawnDrone', 'sleeper', 9, -8), id2 = await g.dbg('spawnDrone', 'sleeper', 8, -5);
    const a = await g.state(); let s = await g.step(1);
    assert(!byId(s, id2), 'a drone in the beam is destroyed'); assert(byId(s, id), 'a drone outside the beam survives');
    assert(lastEvents(s, 'zapped').some(e => e.id === id2), 'zapped event');
    const bitv = s.events.filter(e => e.type === 'bit' && e.tick > a.tick).reduce((x, e) => x + e.value, 0);
    eq(s.score - a.score - bitv, 100, 'a zapped drone scores 100');
    const expectBeam = async s => { const p = s.player, v = DIRS[p.dir], out = []; for (let i = 1; i <= 12; i++) { const c = await tileAt(g, p.tileX + v[0] * i, p.tileY + v[1] * i); if (!(c === '.' || c === 'o' || c === ' ' || c === 'P')) break; out.push({ x: p.tileX + v[0] * i, y: p.tileY + v[1] * i }); } return out; };
    eq(s.endless.beam, await expectBeam(s), 'beam along row -5 (12 tiles)'); eq(s.endless.beam.length, 12, 'beam length capped at 12');
    await g.dbg('setPlayer', 13, -5, 'up'); s = await g.step(1); eq(s.endless.beam, [], 'beam stops at the wall right in front');
    await g.dbg('setPlayer', 13, -2, 'up'); s = await g.step(1); eq(s.endless.beam, await expectBeam(s), 'beam stops before the first wall');
    assert(s.endless.beam.length >= 1 && s.endless.beam.length < 12, 'test premise: a short beam');
  } },
  { id: 'AC-18.4', cls: 'power', title: 'freeze and bomb', async run(t) {
    const g = await t.open();
    await endlessPlaying(g, { seed: 2 }); await g.step(30); await g.dbg('setPlayer', 13, -8, 'up');
    await g.dbg('givePower', 'freeze');
    const sw = await g.dbg('spawnDrone', 'sweeper', 3, -5), hu = await g.dbg('spawnDrone', 'hunter', 20, -11);
    let s = await g.step(1); eq([byId(s, sw).speed, byId(s, hu).speed], [1.25, 1.625], 'freeze quarters speeds');
    s = await endlessPlaying(g, { seed: 2 }, { freezeGlitch: true, freezeDrones: true }); await g.step(30);
    await g.dbg('givePower', 'bomb');
    const touch = await g.dbg('spawnDrone', 'hunter', 13, -5), near3 = await g.dbg('spawnDrone', 'sweeper', 17, -5), far = await g.dbg('spawnDrone', 'sweeper', 18, -5);
    s = await g.step(1);
    eq(s.phase, 'playing', 'the bomb saves Spark from an active hunter on its tile (drones frozen with debug.setFlags({ freezeDrones: true }): per SPEC 6 they neither move nor change state)'); assert(!byId(s, touch) && !byId(s, near3), 'drones within Chebyshev distance 4 are destroyed'); assert(byId(s, far), 'a drone at Chebyshev distance 5 survives');
    eq(s.endless.power, null, 'the bomb is used up'); assert(lastEvents(s, 'blast').length === 2, 'two blast events');
    await g.dbg('givePower', 'bomb'); const late = await g.dbg('spawnDrone', 'sweeper', 9, -5);
    s = await g.step(359); assert(byId(s, late) && s.endless.power, 'bomb still waiting before its time runs out (drones frozen with debug.setFlags({ freezeDrones: true }): per SPEC 6 they neither move nor change state)');
    s = await g.step(1); assert(!byId(s, late), 'the bomb explodes when its time runs out'); assert(byId(s, far), 'out of range still survives');
    eq(s.endless.power, null, 'power after the timed explosion');
  } },
  { id: 'AC-18.5', cls: 'power', title: 'stealth and fire', async run(t) {
    const g = await t.open();
    await endlessPlaying(g, { seed: 2 }, { freezeGlitch: true, freezeDrones: true }); await g.step(30);
    await g.dbg('givePower', 'stealth'); await g.dbg('spawnDrone', 'hunter', 13, -5);
    let s = await g.step(5); eq(s.phase, 'playing', 'stealth: an active hunter on Spark\'s tile does not kill (drones frozen with debug.setFlags({ freezeDrones: true }): per SPEC 6 they neither move nor change state)');
    await g.dbg('setFlags', { freezeDrones: false }); s = await g.step(1);
    const h = s.drones[0], v = DIRS[h.dir]; eq(h.target, { x: h.tileX + 4 * v[0], y: h.tileY + 4 * v[1] }, 'stealth: hunter target = own tile + 4 × dir');
    await g.dbg('clearDrones'); await g.dbg('setPlayer', 1, -5, 'left');
    const ln = await g.dbg('spawnDrone', 'lancer', 8, -5); s = await g.step(10);
    eq([byId(s, ln).x, byId(s, ln).speed], [8, 0], 'stealth: a lancer is not sighted');
    s = await endlessPlaying(g, { seed: 2 }, { freezeGlitch: true }); await g.step(30);
    await g.dbg('setPlayer', 1, -5, 'right'); await g.dbg('givePower', 'fire');
    s = await g.step(20);
    const f = s.endless.fire; assert(f.some(x => x.x === 1 && x.y === -5) && f.some(x => x.x === 2 && x.y === -5), `fire trail behind Spark: ${JSON.stringify(f)}`);
    assert(f.every(x => x.ticksLeft <= 120 && x.ticksLeft > 90), 'fire timers');
    const burn = await g.dbg('spawnDrone', 'sleeper', 1, -5); s = await g.step(1);
    assert(!byId(s, burn), 'a drone on a burning tile is destroyed'); assert(lastEvents(s, 'burned').some(e => e.id === burn), 'burned event');
    await g.dbg('setFlags', { freezeDrones: true }); const st = await g.state();
    const hit = await g.dbg('spawnDrone', 'hunter', st.player.tileX, st.player.tileY); s = await g.step(1);
    eq(s.phase, 'playing', 'fire: Spark survives an active hunter on its tile (drones frozen with debug.setFlags({ freezeDrones: true }): per SPEC 6 they neither move nor change state)'); assert(!byId(s, hit), 'fire: the touching drone is destroyed');
  } },
  { id: 'AC-18.6', cls: 'power', title: 'magnet', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 }); s = await g.step(30);
    const near3 = []; for (let y = -8; y <= -2; y++) for (let x = 10; x <= 16; x++) if (Math.abs(x - 13) + Math.abs(y + 5) <= 3) near3.push([x, y]);
    const before = await tilesAt(g, near3); const bits = near3.filter((_, i) => before[i] === '.');
    assert(bits.length >= 4, 'test premise: bits around (13, -5)');
    await g.dbg('givePower', 'magnet'); const a = await g.state(); s = await g.step(1);
    eq(await tilesAt(g, bits), bits.map(() => ' '), 'all bits within Manhattan distance 3 are eaten');
    eq(s.bitsEaten - a.bitsEaten, bits.length, 'bitsEaten'); eq(s.endless.chain - a.endless.chain, bits.length, 'chain');
    const far = await tileAt(g, 13, -11); eq(far, '.', 'a bit 6 tiles away stays');
  } },
  { id: 'AC-18.7', cls: 'render', title: '3D pickups', async run(t) {
    const g = await t.open(); const v = wrapGame(g);
    const seed = 3, lo = ['fire', 'magnet', 'stealth'];
    await v.setView('3d'); await v.setCam('top');
    const w = world(seed, 9), seen = new Set();
    const ps = w.picks.filter(p => { const ty = lo[(p.j + p.k) % 3]; if (seen.has(ty)) return false; seen.add(ty); return true; });
    assert(ps.length === 3, 'test premise: pickups of three types');
    for (const p of ps) {
      await g.reset({ mode: 'endless', seed, loadout: lo }); await g.dbg('setPlayer', 13, p.y + 6, 'up');
      await g.step(100); await v.render();
      await v.expectColour(p.x, 0.3, p.y, ECOL[lo[(p.j + p.k) % 3]], `${lo[(p.j + p.k) % 3]} pickup at (${p.x}, ${p.y})`);
    }
  } },
];
