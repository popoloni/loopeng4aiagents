import { assert, eq, near, drone, NAMES, inTunnel, PARK } from './lib.mjs';

const CORE = [1, 2, 'left'];
const bonusView = b => b && [b.name, b.value, b.tileX, b.tileY];

export default [
  { id: 'AC-5.1', cls: 'scoring', title: 'first bonus at 60', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    await g.dbg('eatBits', 59);
    let s = await g.step(1);
    eq(s.bonus, null, 'bonus with bitsEaten 59');
    await g.dbg('eatBits', 1);
    s = await g.step(1);
    eq(bonusView(s.bonus), ['Battery', 100, 13, 16], 'bonus [name,value,tileX,tileY] at bitsEaten 60 on level 1');
    assert([539, 540].includes(s.bonus.ticksLeft), `bonus ticksLeft should start at 540, got ${s.bonus.ticksLeft}`);
    assert(s.events.some(e => e.type === 'bonusSpawn'), 'no "bonusSpawn" event');
  } },
  { id: 'AC-5.2', cls: 'scoring', title: 'second bonus at 150', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    await g.dbg('eatBits', 60);
    await g.step(545);
    await g.dbg('eatBits', 89);
    let s = await g.step(1);
    eq(s.bonus, null, 'bonus with bitsEaten 149 (first bonus expired)');
    await g.dbg('eatBits', 1);
    s = await g.step(1);
    eq(bonusView(s.bonus), ['Battery', 100, 13, 16], 'second bonus at bitsEaten 150');
  } },
  { id: 'AC-5.3', cls: 'timing', title: 'bonus expires after 540 ticks', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    await g.dbg('eatBits', 60);
    let s = await g.step(538);
    assert(s.bonus !== null, 'bonus disappeared before 540 ticks');
    s = await g.step(4);
    eq(s.bonus, null, 'bonus 542 ticks after it appeared');
    assert(s.events.some(e => e.type === 'bonusExpired'), 'no "bonusExpired" event');
  } },
  { id: 'AC-5.4', cls: 'scoring', title: 'eating the bonus', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    await g.dbg('eatBits', 60);
    await g.step(1);
    await g.dbg('setPlayer', 11, 16, 'right');
    const s = await g.step(30);
    eq([s.score, s.bonus], [100, null], '[score,bonus] after Spark crosses the bonus tile (ring tiles hold no bits)');
    assert(s.events.some(e => e.type === 'bonusEaten'), 'no "bonusEaten" event');
  } },
  { id: 'AC-5.5', cls: 'scoring', title: 'bonus table', async run(t) {
    const g = await t.open();
    const table = [[1, 'Battery', 100], [2, 'Capacitor', 300], [3, 'Resistor', 500], [4, 'Resistor', 500], [5, 'Transistor', 700], [7, 'Diode', 1000], [9, 'Relay', 2000], [11, 'Coil', 3000], [13, 'Processor', 5000], [20, 'Processor', 5000]];
    for (const [level, name, value] of table) {
      await g.playing({ level }, { invulnerable: true });
      await g.park();
      await g.dbg('eatBits', 60);
      const s = await g.step(1);
      eq(s.bonus && [s.bonus.name, s.bonus.value], [name, value], `bonus on level ${level}`);
    }
  } },
  { id: 'AC-5.6', cls: 'scoring', title: 'extra life once at 10,000', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.dbg('setScore', 9990);
    await g.dbg('setPlayer', 1, 1, 'left');
    let s = await g.step(1);
    eq([s.score, s.lives, s.extraLifeAwarded], [10000, 4, true], '[score,lives,extraLifeAwarded] after reaching 10,000');
    assert(s.events.some(e => e.type === 'extraLife'), 'no "extraLife" event');
    await g.dbg('setScore', 19990);
    await g.dbg('setPlayer', 3, 1, 'left');
    s = await g.step(10);
    assert(s.score >= 20000, 'score should pass 20,000');
    eq(s.lives, 4, 'lives after passing 20,000 (only one extra life per game)');
  } },
  { id: 'AC-5.7', cls: 'movement', title: 'speed tables', async run(t) {
    const g = await t.open();
    const rows = { 1: [7.5, 7.0, 4.5, 3.5], 2: [8.5, 8.0, 5.0, 4.0], 4: [8.5, 8.0, 5.0, 4.0], 5: [9.0, 8.5, 5.5, 4.5], 9: [9.0, 8.5, 5.5, 4.5] };
    for (const [level, [spark, act, fr, tun]] of Object.entries(rows)) {
      await g.playing({ level: +level }, { invulnerable: true });
      await g.dbg('setPlayer', 20, 4, 'left');
      await g.dbg('setDrone', 'hunter', { tileX: 20, tileY: 27, dir: 'left', state: 'active' });
      await g.dbg('setDrone', 'scout', { tileX: 3, tileY: 13, dir: 'left', state: 'active' });
      let s = await g.step(2);
      near(s.player.speed, spark, 1e-6, `Spark speed on level ${level}`);
      near(drone(s, 'hunter').speed, act, 1e-6, `active drone speed on level ${level}`);
      near(drone(s, 'scout').speed, tun, 1e-6, `tunnel-zone drone speed on level ${level}`);
      await g.dbg('setDrone', 'hunter', { tileX: 20, tileY: 27, dir: 'left', state: 'active' });
      await g.dbg('setPlayer', ...CORE);
      s = await g.step(2);
      const h = drone(s, 'hunter');
      eq(h.state, 'frightened', `hunter state after the core on level ${level}`);
      near(h.speed, fr, 1e-6, `frightened drone speed on level ${level}`);
    }
  } },
  { id: 'AC-5.8', cls: 'rules', title: 'mode schedules on levels 2 and 5', async run(t) {
    const g = await t.open();
    for (const [level, want, n] of [[2, [[300, 'chase'], [1800, 'scatter']], 1900], [5, [[240, 'chase'], [2040, 'scatter'], [2280, 'chase']], 2400]]) {
      await g.playing({ level }, { invulnerable: true });
      await g.park();
      const tr = await g.loop(n, 'const s = S.step(1); out.push([s.tick, s.mode, s.modeTicksLeft]);');
      const sw = []; for (let i = 1; i < tr.length; i++) if (tr[i][1] !== tr[i - 1][1]) sw.push([tr[i][0], tr[i][1]]);
      assert(sw.length >= want.length, `level ${level}: expected switches near ${JSON.stringify(want)}, got ${JSON.stringify(sw)}`);
      want.forEach(([tick, mode], i) => assert(sw[i][1] === mode && Math.abs(sw[i][0] - tick) <= 1, `level ${level} switch #${i + 1}: expected ${mode} at tick ${tick} ±1, got ${JSON.stringify(sw[i])}`));
      if (level === 5) eq(tr[tr.length - 1][2], -1, 'modeTicksLeft in the final (endless) chase on level 5');
    }
  } },
  { id: 'AC-5.9', cls: 'rules', title: 'release thresholds on levels 2 and 3', async run(t) {
    const g = await t.open();
    await g.playing({ level: 2 }, { invulnerable: true });
    await g.park();
    let s = await g.step(5);
    eq([drone(s, 'scout').state !== 'docked', drone(s, 'pincer').state !== 'docked', drone(s, 'drifter').state], [true, true, 'docked'], 'level 2 after 5 ticks [scout out, pincer out, drifter]');
    await g.dbg('eatBits', 39); s = await g.step(2);
    eq(drone(s, 'drifter').state, 'docked', 'level 2 drifter with bitsEaten 39');
    await g.dbg('eatBits', 1); s = await g.step(2);
    assert(drone(s, 'drifter').state !== 'docked', 'level 2 drifter should leave at bitsEaten 40');
    await g.playing({ level: 3 }, { invulnerable: true });
    await g.park();
    s = await g.step(5);
    assert(NAMES.slice(1).every(n => drone(s, n).state !== 'docked'), 'level 3: all drones should leave within 5 ticks');
  } },
  { id: 'AC-5.10', cls: 'rules', title: 'overdrive', async run(t) {
    const g = await t.open();
    await g.playing({}, { invulnerable: true });
    await g.park();
    await g.dbg('eatBits', 212);
    await g.dbg('setDrone', 'hunter', { tileX: 20, tileY: 27, dir: 'left', state: 'active' });
    let s = await g.step(1);
    near(drone(s, 'hunter').speed, 7.0, 1e-6, 'hunter speed with 21 collectibles left');
    await g.dbg('eatBits', 1);
    s = await g.step(1);
    eq(s.bitsRemaining, 20, 'bitsRemaining');
    near(drone(s, 'hunter').speed, 7.35, 1e-6, 'hunter speed with 20 collectibles left');
    eq(s.mode, 'scatter', 'mode');
    const h = drone(s, 'hunter');
    eq(h.target && [h.target.x, h.target.y], [s.player.tileX, s.player.tileY], 'hunter target in scatter mode during overdrive');
    await g.dbg('eatBits', 10);
    s = await g.step(1);
    near(drone(s, 'hunter').speed, 7.7, 1e-6, 'hunter speed with 10 collectibles left');
  } },
  { id: 'AC-5.11', cls: 'rules', title: 'release delays after a lost life', async run(t) {
    const g = await t.open();
    await g.reset({ phase: 'playing' });
    await g.dbg('kill');
    await g.dbg('setFlags', { invulnerable: true });
    const tr = await g.loop(700, 'const s = S.step(1); out.push([s.phase, s.drones[1].state, s.drones[2].state, s.drones[3].state]);');
    const p0 = tr.findIndex((r, i) => r[0] === 'playing' && i > 0 && tr[i - 1][0] === 'ready');
    assert(p0 > 0, 'play did not resume after the lost life');
    const rel = k => tr.findIndex((r, i) => i >= p0 && r[k] !== 'docked') - p0 + 1;
    const got = [rel(1), rel(2), rel(3)];
    [60, 180, 300].forEach((w, i) => assert(Math.abs(got[i] - w) <= 2, `${NAMES[i + 1]} released ${got[i]} playing ticks after resuming, expected ${w} ±2 (all three: ${got.join(', ')})`));
  } },
  { id: 'AC-5.12', cls: 'rules', title: 'next level uses its tables', async run(t) {
    const g = await t.open();
    await g.playing({ score: 700 }, { invulnerable: true, freezeDrones: true });
    await g.dbg('eatBits', 232);
    await g.dbg('setPlayer', 23, 27, 'right');
    let s; let n = 0;
    do { s = await g.step(1); n++; } while (s.phase !== 'levelComplete' && n < 60);
    const score = s.score;
    s = await g.step(121);
    eq([s.level, s.phase, s.bitsRemaining, s.score], [2, 'ready', 233, score], '[level,phase,bitsRemaining,score] after completing level 1');
    s = await g.step(125);
    eq(s.phase, 'playing', 'phase after ready on level 2');
    assert(s.modeTicksLeft > 280 && s.modeTicksLeft <= 300, `level 2 first scatter should last 300 ticks, modeTicksLeft=${s.modeTicksLeft}`);
    if (s.player.moving) near(s.player.speed, 8.5, 1e-6, 'Spark speed on level 2');
    await g.park();
    await g.dbg('eatBits', 60);
    s = await g.step(1);
    eq(s.bonus && [s.bonus.name, s.bonus.value], ['Capacitor', 300], 'bonus on level 2');
  } },
];
