import { assert, eq, near, drone, NAMES, OPP, inTunnel, PARK } from './lib.mjs';

const CORE = [1, 2, 'left']; // standing on the core at (1,2); moving left is blocked
const FAR = { hunter: [25, 27, 'left'], scout: [1, 27, 'right'], pincer: [25, 19, 'left'], drifter: [1, 19, 'right'] };

async function allActive(g) {
  for (const n of NAMES) await g.dbg('setDrone', n, { tileX: FAR[n][0], tileY: FAR[n][1], dir: FAR[n][2], state: 'active' });
}

export default [
  { id: 'AC-4.1', cls: 'rules', title: 'core starts overload', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    await g.dbg('setDrone', 'hunter', { tileX: 20, tileY: 4, dir: 'left', state: 'active' });
    const a = await g.step(4);
    eq(drone(a, 'hunter').dir, 'left', 'hunter dir before the core');
    await g.dbg('setPlayer', ...CORE);
    const s = await g.step(1);
    assert(s.overload.active, 'overload.active should be true after eating a core');
    assert([419, 420].includes(s.overload.ticksLeft), `overload.ticksLeft on level 1 should be 420 (or 419 after the same tick), got ${s.overload.ticksLeft}`);
    eq([drone(s, 'hunter').state, drone(s, 'hunter').dir], ['frightened', 'right'], 'hunter [state,dir] after the core (must reverse)');
  } },
  { id: 'AC-4.2', cls: 'movement', title: 'frightened and overload speeds', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.dbg('setDrone', 'hunter', { tileX: 20, tileY: 27, dir: 'left', state: 'active' });
    await g.dbg('setPlayer', ...CORE);
    await g.step(1);
    await g.dbg('setPlayer', 20, 4, 'left');
    const s = await g.step(3);
    const h = drone(s, 'hunter');
    eq([h.state, h.target], ['frightened', null], 'hunter [state,target] during overload');
    if (!inTunnel(h.tileX, h.tileY)) near(h.speed, 4.5, 1e-6, 'frightened drone speed on level 1');
    near(s.player.speed, 8.0, 1e-6, 'Spark speed during overload on level 1');
  } },
  { id: 'AC-4.3', cls: 'ai', title: 'frightened movement deterministic', async run(t) {
    const src = `
      S.reset({ seed: 7, phase: 'playing' }); S.debug.setFlags({ invulnerable: true });
      const far = ${JSON.stringify(FAR)};
      for (const n of Object.keys(far)) S.debug.setDrone(n, { tileX: far[n][0], tileY: far[n][1], dir: far[n][2], state: 'active' });
      S.debug.setPlayer(1, 2, 'left'); S.step(300);
      return JSON.stringify(S.getState().drones);`;
    const run = async () => { const g = await t.open(); return g.page.evaluate(s => (new Function('S', s))(window.SparkRun), src); };
    const a = await run(), b = await run();
    assert(a === b, 'frightened drones moved differently in two runs with the same seed');
  } },
  { id: 'AC-4.4', cls: 'timing', title: 'flashing in the last 120 ticks', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.dbg('setPlayer', ...CORE);
    const bad = await g.loop(430, `const s = S.step(1); const o = s.overload;
      if (o.active && o.flashing !== (o.ticksLeft <= 120) && out.length < 3) out.push({ ticksLeft: o.ticksLeft, flashing: o.flashing });`);
    assert(!bad.length, 'overload.flashing should be true exactly while ticksLeft <= 120: ' + JSON.stringify(bad));
  } },
  { id: 'AC-4.5', cls: 'rules', title: 'overload ends and pauses the mode schedule', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    await allActive(g);
    const before = await g.step(20);
    await g.dbg('setPlayer', ...CORE);
    const tr = await g.loop(440, 'const s = S.step(1); out.push(s);');
    const end = tr.findIndex((s, i) => i > 0 && tr[i - 1].overload.active && !s.overload.active);
    assert(end > 0, 'overload did not end within 440 ticks');
    const prev = tr[end - 1], s = tr[end];
    for (let k = 0; k < 4; k++) if (prev.drones[k].state === 'frightened') eq(s.drones[k].state, 'active', `${s.drones[k].name} state when the overload ends`);
    assert(!s.drones.some(d => d.state === 'frightened'), 'a drone is still frightened after the overload ended');
    assert(Math.abs(s.modeTicksLeft - before.modeTicksLeft) <= 2, `modeTicksLeft advanced during overload: ${before.modeTicksLeft} before, ${s.modeTicksLeft} after`);
  } },
  { id: 'AC-4.6', cls: 'scoring', title: 'chain scoring and returning', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await allActive(g);
    await g.dbg('setPlayer', ...CORE);
    let s = await g.step(1);
    for (const n of NAMES) eq(drone(s, n).state, 'frightened', `${n} state after the core`);
    let score = s.score;
    const vals = [150, 300, 600, 1200];
    for (let i = 0; i < 4; i++) {
      await g.dbg('setDrone', NAMES[i], { tileX: 1, tileY: 2 });
      s = await g.step(1);
      eq(s.score - score, vals[i], `points for catching drone #${i + 1} (${NAMES[i]})`);
      score = s.score;
      const d = drone(s, NAMES[i]);
      eq([d.state, d.target && [d.target.x, d.target.y]], ['returning', [13, 10]], `${NAMES[i]} [state,target] after being caught`);
    }
    s = await g.step(1);
    near(drone(s, 'drifter').speed, 14, 1e-6, 'returning drone speed');
  } },
  { id: 'AC-4.7', cls: 'rules', title: 'returning drone re-enters and leaves', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await allActive(g);
    await g.dbg('setPlayer', ...CORE);
    await g.step(1);
    await g.dbg('setDrone', 'hunter', { tileX: 1, tileY: 2 });
    const seq = await g.loop(900, 'const st = S.step(1).drones[0].state; if (out[out.length - 1] !== st) out.push(st);');
    const want = ['returning', 'entering', 'leaving', 'active'];
    let k = 0; for (const st of seq) if (st === want[k]) k++;
    assert(k === 4, `hunter state sequence after being caught should include returning → entering → leaving → active within 15 s; got ${seq.join(' → ')}`);
  } },
  { id: 'AC-4.8', cls: 'rules', title: 'frightened and returning drones are harmless', async run(t) {
    const g = await t.open();
    await g.reset({ phase: 'playing' });
    await allActive(g);
    await g.dbg('setPlayer', ...CORE);
    await g.step(1);
    await g.dbg('setDrone', 'scout', { tileX: 1, tileY: 2 });
    let s = await g.step(1);
    eq([s.phase, s.lives, drone(s, 'scout').state], ['playing', 3, 'returning'], '[phase,lives,scout] after touching a frightened drone');
    await g.dbg('setDrone', 'scout', { tileX: 1, tileY: 2 });
    s = await g.step(1);
    eq([s.phase, s.lives], ['playing', 3], '[phase,lives] after touching a returning drone');
  } },
  { id: 'AC-4.9', cls: 'scoring', title: 'second core restarts overload and chain', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await allActive(g);
    await g.dbg('setPlayer', ...CORE);
    await g.step(30);
    await g.dbg('setDrone', 'hunter', { tileX: 1, tileY: 2 });
    let s = await g.step(1);
    eq(s.overload.chainIndex, 1, 'chainIndex after one catch');
    await g.dbg('setPlayer', 25, 2, 'right');
    s = await g.step(1);
    assert([419, 420].includes(s.overload.ticksLeft), `ticksLeft after a second core should restart at 420, got ${s.overload.ticksLeft}`);
    eq(s.overload.chainIndex, 0, 'chainIndex after a second core');
    const score = s.score;
    const victim = s.drones.find(d => d.state === 'frightened');
    assert(victim, 'no frightened drone after the second core');
    await g.dbg('setDrone', victim.name, { tileX: 25, tileY: 2 });
    s = await g.step(1);
    eq(s.score - score, 150, 'first catch after the second core');
  } },
  { id: 'AC-4.10', cls: 'timing', title: 'overload duration per level', async run(t) {
    const g = await t.open();
    for (const [level, d] of [[2, 360], [3, 300], [4, 240], [5, 180], [6, 120], [8, 120], [9, 60], [12, 60]]) {
      await g.playing({ level }, { invulnerable: true });
      await g.dbg('setPlayer', ...CORE);
      const s = await g.step(1);
      assert([d, d - 1].includes(s.overload.ticksLeft), `overload ticksLeft on level ${level} should start at ${d}, got ${s.overload.ticksLeft}`);
    }
  } },
  { id: 'AC-4.11', cls: 'rules', title: 'docked drones unaffected', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.dbg('setPlayer', ...CORE);
    const s = await g.step(1);
    eq([drone(s, 'pincer').state, drone(s, 'drifter').state], ['docked', 'docked'], '[pincer,drifter] state when an overload starts while they are docked');
  } },
];
