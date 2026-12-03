import { assert, eq, near, world, endlessPlaying, lastEvents } from './lib256.mjs';

const bitsSince = (s, tick) => s.events.filter(e => e.type === 'bit' && e.tick > tick).map(e => [e.chain, e.value]);
async function stepUntil(g, pred, max = 200) { let s = await g.state(); for (let i = 0; i < max && !pred(s); i++) s = await g.step(1); return s; }

export default [
  { id: 'AC-17.1', cls: 'scoring', title: 'chain counting and bit values', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 }); s = await g.step(30);
    eq(s.endless.chain, 3, 'chain after three bits'); eq(bitsSince(s, 0), [[1, 10], [2, 10], [3, 10]], 'first bits of a chain');
    await g.dbg('setPlayer', 1, -5, 'right');
    for (const [set, want] of [[63, [[64, 10], [65, 20]]], [127, [[128, 20], [129, 30]]], [191, [[192, 30], [193, 40]]], [250, [[251, 40], [252, 40]]]]) {
      await g.dbg('setChain', set); const t0 = (await g.state()).tick;
      s = await stepUntil(g, s => bitsSince(s, t0).length >= 2, 30);
      eq(bitsSince(s, t0).slice(0, 2), want, `bits after setChain(${set}) (chain, value)`);
    }
  } },
  { id: 'AC-17.2', cls: 'scoring', title: 'breaking the chain', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 });
    await g.dbg('setPlayer', 1, -5, 'right'); s = await g.step(40);
    const c = s.endless.chain; assert(c >= 5, `test premise: a chain along row -5 (got ${c})`);
    await g.input('left'); s = await g.step(16);
    const br = lastEvents(s, 'chainBroken');
    assert(br.length >= 1, 'turning back over eaten tiles must break the chain'); eq(br[0].length, c, 'chainBroken length'); eq(s.endless.chain, 0, 'chain after the break');
    // cores neither add nor break
    await g.dbg('setPlayer', 4, -11, 'right'); const t1 = (await g.state()).tick; s = await g.step(30);
    assert(s.events.some(e => e.type === 'core' && e.tick > t1), 'test premise: the core at (6, -11) was eaten');
    assert(!s.events.some(e => e.type === 'chainBroken' && e.tick > t1), 'a core must not break the chain');
    const bits = bitsSince(s, t1).map(b => b[0]);
    eq(bits, bits.map((_, i) => bits[0] + i), 'chain keeps counting across the core');
    // pickups neither add nor break
    const w = world(2, 3);
    const p = w.picks.find(p => w.tile(p.x - 1, p.y) === '.' && w.tile(p.x - 2, p.y) === '.' && w.tile(p.x + 1, p.y) === '.');
    assert(p, 'test premise: a pickup in a horizontal corridor');
    await g.dbg('setPlayer', p.x - 2, p.y, 'right'); await g.dbg('clearDrones'); const t2 = (await g.state()).tick; s = await g.step(30);
    assert(!s.events.some(e => e.type === 'chainBroken' && e.tick > t2), 'a pickup must not break the chain');
    const b2 = bitsSince(s, t2).map(b => b[0]);
    assert(b2.length >= 3, 'test premise: bits on both sides of the pickup');
    eq(b2.slice(0, 3), [b2[0], b2[0] + 1, b2[0] + 2], 'the pickup does not add to the chain');
  } },
  { id: 'AC-17.3', cls: 'scoring', title: 'overflow at 256', async run(t) {
    const g = await t.open();
    await endlessPlaying(g, { seed: 2 }); await g.step(30);
    for (const x of [3, 9, 21]) await g.dbg('spawnDrone', 'sleeper', x, -11);
    await g.dbg('setPlayer', 1, -5, 'right'); await g.dbg('setChain', 255);
    const s0 = await g.state(), a = s0.score, t0 = s0.tick;
    const s = await stepUntil(g, s => s.events.some(e => e.type === 'overflow'), 30);
    const ov = lastEvents(s, 'overflow'); assert(ov.length === 1, 'one overflow event');
    eq([s.drones.length, s.endless.overflows, s.endless.chain], [0, 1, 0], 'drones, overflows, chain after the overflow');
    assert(s.endless.bestChain >= 256, `bestChain ${s.endless.bestChain}`);
    const bits = s.events.filter(e => e.type === 'bit' && e.tick > t0);
    eq([bits[0].chain, bits[0].value], [256, 40], 'the 256th bit (chain, value)');
    eq(s.score - a, bits.reduce((x, e) => x + e.value, 0) + 300, 'score: bit values + 100 per destroyed drone (3 drones)');
  } },
  { id: 'AC-17.4', cls: 'scoring', title: 'bestChain', async run(t) {
    const g = await t.open();
    let s = await endlessPlaying(g, { seed: 2 });
    await g.dbg('setPlayer', 1, -5, 'right'); s = await g.step(60);
    const peak = Math.max(...s.events.filter(e => e.type === 'bit').map(e => e.chain));
    await g.input('left'); s = await g.step(20);
    eq(s.endless.chain, 0, 'chain broken'); eq(s.endless.bestChain, peak, 'bestChain keeps the longest chain');
    s = await g.reset({ mode: 'endless', seed: 2 }); eq([s.endless.chain, s.endless.bestChain], [0, 0], 'a new game starts at 0');
  } },
  { id: 'AC-17.5', cls: 'a11y', title: 'overflow announcement and HUD chain', async run(t) {
    const g = await t.open();
    await endlessPlaying(g, { seed: 2 });
    await g.dbg('setPlayer', 1, -5, 'right'); let s = await g.step(30);
    const text = sel => g.page.evaluate(sel => document.querySelector(sel)?.textContent.trim(), sel);
    eq(await text('#hud-chain'), String(s.endless.chain), '#hud-chain');
    await g.dbg('setChain', 255); s = await stepUntil(g, s => s.events.some(e => e.type === 'overflow'), 30);
    const ann = (await text('#announcer') || '').toLowerCase(); assert(ann.includes('overflow'), `#announcer should say Overflow, says ${JSON.stringify(ann)}`);
    eq(await text('#hud-chain'), String(s.endless.chain), '#hud-chain after the overflow');
  } },
];
