/* SPARK RUN — simulation core and test hook (SPEC §3 A4–A7, §5–§8, §6).
 * The simulation advances only in fixed ticks and never reads wall-clock time. */
(function () {
  'use strict';

  var MAZE = window.SparkMaze;
  var W = MAZE.WIDTH;   // 27
  var H = MAZE.HEIGHT;  // 29
  var TUNNEL_ROW = 13;
  var TICK_RATE = 60;
  var EVENT_LIMIT = 50;
  var READY_TICKS = 120;
  var DYING_TICKS = 90;
  var LEVEL_COMPLETE_TICKS = 120;
  var BONUS_TICKS = 540;
  var BONUS_TILE = { x: 13, y: 16 };
  var GATE_EXIT = { x: 13, y: 10 };
  var PHASES = ['title', 'ready', 'playing', 'paused', 'dying', 'levelComplete', 'gameOver'];
  var DRONE_NAMES = ['hunter', 'scout', 'pincer', 'drifter'];
  var DRONE_STATES = ['docked', 'leaving', 'active', 'frightened', 'returning', 'entering', 'asleep'];
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  var OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
  var SCATTER = {
    hunter: { x: 24, y: -2 },
    scout: { x: 2, y: -2 },
    pincer: { x: 26, y: 30 },
    drifter: { x: 0, y: 30 }
  };
  var START = {
    player: { x: 13, y: 22, dir: 'left' },
    drones: {
      hunter: { x: 13, y: 10, dir: 'left', state: 'active' },
      scout: { x: 13, y: 13, dir: 'up', state: 'docked' },
      pincer: { x: 11, y: 13, dir: 'up', state: 'docked' },
      drifter: { x: 15, y: 13, dir: 'up', state: 'docked' }
    }
  };

  // Table 8.1 speeds, indexed by tier: 0 = level 1, 1 = levels 2–4, 2 = level 5+.
  var SPARK_SPEED = [7.5, 8.5, 9.0];
  var SPARK_OVERLOAD_SPEED = [8.0, 9.0, 9.0];
  var DRONE_SPEED = [7.0, 8.0, 8.5];
  var DRONE_FRIGHTENED = [4.5, 5.0, 5.5];
  var DRONE_TUNNEL = [3.5, 4.0, 4.5];
  var LEAVING_SPEED = 4.0;
  var RETURNING_SPEED = 14.0;
  var CHAIN_VALUES = [150, 300, 600, 1200];   // 7.8: drones caught in one overload
  var DOCK_CENTRE_Y = 13;                     // 7.3: dock centre tile (13, 13)

  // Table 8.2 mode schedules; duration in seconds, -1 = forever.
  var SCHEDULES = [
    [['scatter', 6], ['chase', 22], ['scatter', 6], ['chase', 22], ['scatter', 4], ['chase', -1]],
    [['scatter', 5], ['chase', 25], ['scatter', 5], ['chase', 25], ['scatter', 3], ['chase', -1]],
    [['scatter', 4], ['chase', 30], ['scatter', 4], ['chase', -1]]
  ];

  // Table 8.5 bonus items: [maximum level, name, value].
  var BONUSES = [
    [1, 'Battery', 100], [2, 'Capacitor', 300], [4, 'Resistor', 500], [6, 'Transistor', 700],
    [8, 'Diode', 1000], [10, 'Relay', 2000], [12, 'Coil', 3000], [Infinity, 'Processor', 5000]
  ];

  var HIGH_KEY = 'sparkrun.highScore';
  var MUTE_KEY = 'sparkrun.muted';
  var BEST_DISTANCE_KEY = 'sparkrun.bestDistance';

  // Endless mode OVERFLOW (SPEC 14). Chunk templates come from js/chunks.js (14.11).
  var CHUNK_ROWS = 16;
  var CHUNK_LETTERS = 'ABCDEF';
  var ENDLESS_START = { x: 13, y: -2, dir: 'up' };
  var ENDLESS_OVERLOAD_TICKS = 360;
  var ENDLESS_POWER_TICKS = 360;
  var FIRE_TICKS = 120;          // 14.7 fire: burning trail length
  var LASER_RANGE = 12;          // 14.7 laser: beam length in tiles
  var BLAST_RADIUS = 4;          // 14.7 bomb: Chebyshev radius of the explosion
  var MAGNET_RANGE = 3;          // 14.7 magnet: Manhattan radius of the bit pull
  var POWER_TYPES = ['laser', 'freeze', 'bomb', 'stealth', 'fire', 'magnet'];
  var DEFAULT_LOADOUT = ['laser', 'freeze', 'bomb'];
  var DRONE_MARKERS = 'HLZFW';
  var MARKER_TYPE = { H: 'hunter', Z: 'sleeper', L: 'lancer', F: 'faller', W: 'sweeper' };
  var ENDLESS_DRONE_START = {   // 14.5: start dir per type
    hunter: { dir: 'left' }, sleeper: { dir: 'left' }, lancer: { dir: 'down' },
    faller: { dir: 'down' }, sweeper: { dir: 'right' }
  };
  var ENDLESS_DRONE_SPEED = { hunter: 6.5, sleeper: 6.5, faller: 4.0, sweeper: 5.0 };
  var ENDLESS_FRIGHTENED_SPEED = 4.0;
  var LANCER_SPEED = 10.0;
  var LANCER_SIGHT = 12;
  var storedBestDistance = Math.max(0, clampInt(storageGet(BEST_DISTANCE_KEY), 0));

  function tier(level) { return level <= 1 ? 0 : (level <= 4 ? 1 : 2); }

  function overloadTicks(level) {
    var table = [420, 360, 300, 240, 180, 120, 120, 120, 60];
    return table[Math.min(Math.max(level, 1), 9) - 1];
  }

  function bonusFor(level) {
    for (var i = 0; i < BONUSES.length; i++) {
      if (level <= BONUSES[i][0]) return { name: BONUSES[i][1], value: BONUSES[i][2] };
    }
    return null;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clampInt(v, fallback) {
    var n = Number(v);
    return (typeof v === 'number' || typeof v === 'string') && isFinite(n) ? Math.floor(n) : fallback;
  }

  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
  }

  function countCollectibles(tiles) {
    var n = 0;
    for (var r = 0; r < H; r++) {
      for (var c = 0; c < W; c++) {
        var ch = tiles[r][c];
        if (ch === '.' || ch === 'o') n++;
      }
    }
    return n;
  }

  // ---------------------------------------------------------------- state
  var hooks = { onPhase: null, onSfx: null, onStep: null, onTick: null, onReset: null, onViewKey: null };
  var S = null;

  function freshState() {
    var audioAvailable = typeof window.AudioContext !== 'undefined' ||
      typeof window.webkitAudioContext !== 'undefined';
    var reduced = false;
    try {
      reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { reduced = false; }
    var hs = clampInt(storageGet(HIGH_KEY), 0);
    return {
      phase: 'title', phaseTicks: 0, tick: 0,
      level: 1, score: 0, highScore: hs, lives: 3, extraLifeAwarded: false,
      bitsEaten: 0, bitsRemaining: 0,
      tiles: MAZE.createTiles(),
      player: { x: 13, y: 22, dir: 'left', nextDir: null, moving: false },
      drones: [],
      mode: 'scatter', modeIndex: 0, modeTicksLeft: 360, modeFrozen: false,
      overload: { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 },
      bonus: null,
      audio: { available: audioAvailable, muted: storageGet(MUTE_KEY) === '1', lastSfx: null },
      reducedMotion: reduced,
      events: [],
      flags: { invulnerable: false, freezeDrones: false, freezeGlitch: false },
      seed: 1, rng: mulberry32(1),
      newLevel: false,
      idleTicks: 0, playTicks: 0, lostLife: false,
      gameMode: 'classic', endless: null
    };
  }

  function isEndless() { return S.gameMode === 'endless'; }

  function schedule() { return SCHEDULES[tier(S.level)]; }

  function resetSchedule() {
    if (isEndless()) {
      S.mode = 'chase';
      S.modeIndex = 0;
      S.modeTicksLeft = -1;
      S.modeFrozen = false;
      return;
    }
    var first = schedule()[0];
    S.mode = first[0];
    S.modeIndex = 0;
    S.modeTicksLeft = first[1] < 0 ? -1 : first[1] * TICK_RATE;
    S.modeFrozen = false;
  }

  function placeEntities() {
    var start = isEndless() ? ENDLESS_START : START.player;
    S.player.x = start.x;
    S.player.y = start.y;
    S.player.dir = start.dir;
    S.player.nextDir = null;
    S.player.moving = false;
    if (isEndless()) {
      S.drones = [];   // endless drones arrive with M15
      return;
    }
    S.drones = DRONE_NAMES.map(function (name) {
      var s = START.drones[name];
      return { name: name, x: s.x, y: s.y, dir: s.dir, state: s.state };
    });
  }

  function pushEvent(ev) {
    ev.tick = S.tick;
    S.events.push(ev);
    if (S.events.length > EVENT_LIMIT) S.events.splice(0, S.events.length - EVENT_LIMIT);
  }

  function sfx(name) {
    S.audio.lastSfx = name;
    if (hooks.onSfx && S.audio.available && !S.audio.muted) hooks.onSfx(name);
  }

  function setPhase(p) {
    if (S.phase === p) return;
    S.phase = p;
    S.phaseTicks = 0;
    pushEvent({ type: 'phase', phase: p });
    notifyPhase(p);
  }

  function notifyPhase(p) {
    var announceLevel = p === 'ready' && S.newLevel;
    if (announceLevel) S.newLevel = false;
    if (hooks.onPhase) hooks.onPhase(p, announceLevel);
  }

  // Endless games have no extra life (14.1) and leave the classic high score alone.
  function addScore(n) {
    S.score += n;
    if (isEndless()) return;
    if (!S.extraLifeAwarded && S.score >= 10000) {
      S.extraLifeAwarded = true;
      S.lives += 1;
      pushEvent({ type: 'extraLife' });
      sfx('extraLife');
    }
    if (S.score > S.highScore) S.highScore = S.score;
  }

  function saveHighScore() {
    storageSet(HIGH_KEY, String(S.highScore));
  }

  function resetInternal(opts) {
    var phase = opts.phase === 'playing' || opts.phase === 'title' ? opts.phase : 'ready';
    var endless = opts.mode === 'endless';
    S.gameMode = endless ? 'endless' : 'classic';
    S.seed = clampInt(opts.seed, 1);
    S.rng = mulberry32(S.seed);
    S.level = endless ? 1 : Math.max(1, clampInt(opts.level, 1));
    S.lives = endless ? 1 : clampInt(opts.lives, 3);
    S.score = Math.max(0, clampInt(opts.score, 0));
    S.extraLifeAwarded = S.score >= 10000;
    if (!endless && S.score > S.highScore) S.highScore = S.score;
    S.tick = 0;
    S.events = [];
    // Endless games keep the classic tile grid so the renderers stay valid; endless tiles come from S.endless.
    S.tiles = MAZE.createTiles();
    S.bitsRemaining = endless ? -1 : countCollectibles(S.tiles);
    S.bitsEaten = 0;
    S.overload = { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 };
    S.bonus = null;
    S.flags = { invulnerable: false, freezeDrones: false, freezeGlitch: false };
    S.lostLife = false;
    S.idleTicks = 0;
    S.playTicks = 0;
    S.newLevel = !endless;
    S.audio.lastSfx = null;
    rememberBest();   // a game abandoned by reset still counts towards the stored best
    S.endless = endless ? newEndlessState(S.seed, opts.loadout) : null;
    resetSchedule();
    placeEntities();
    if (endless) ensureChunks();
    S.phase = phase;
    S.phaseTicks = 0;
    notifyPhase(phase);
  }

  // ---------------------------------------------------------------- grid helpers
  function wrapX(c) { return ((c % W) + W) % W; }

  // Endless world tile (14.2, 14.10): null outside the live world.
  function endlessTile(x, y) {
    var E = S.endless;
    if (!isEndless() || !E) return null;
    if (typeof x !== 'number' || typeof y !== 'number') return null;
    if (x !== Math.floor(x) || y !== Math.floor(y)) return null;
    if (x < 0 || x >= W || y > 0) return null;
    if (y > Math.floor(E.glitchY + 2)) return null;
    var row = E.rows[-y];
    return row ? row[x] : null;
  }

  function cellAt(c, r) {
    if (isEndless()) {
      var t = endlessTile(c, r);
      return t === null ? '#' : t;
    }
    if (r < 0 || r >= H) return '#';
    if (c < 0 || c >= W) {
      if (r !== TUNNEL_ROW) return '#';
      c = wrapX(c);
    }
    return S.tiles[r][c];
  }

  function sparkWalkable(c, r) {
    var ch = cellAt(c, r);
    return ch === '.' || ch === 'o' || ch === ' ' || ch === 'P';
  }

  function tileX(x) { return wrapX(Math.round(x)); }

  function onCentre(e) {
    return Math.abs(e.x - Math.round(e.x)) < 1e-9 && Math.abs(e.y - Math.round(e.y)) < 1e-9;
  }

  // Removes floating-point drift only when the entity is already on a tile centre.
  function snap(e) {
    if (!onCentre(e)) return;
    e.x = Math.round(e.x);
    e.y = Math.round(e.y);
  }

  function wrapEntity(e) {
    if (isEndless()) return;   // the endless world has no tunnel (14.3)
    if (e.x < -0.5) e.x += W;
    else if (e.x >= W - 0.5) e.x -= W;
  }

  // ---------------------------------------------------------------- Spark (5.5, 5.6)
  function sparkSpeed() {
    if (S.overload.active) return SPARK_OVERLOAD_SPEED[tier(S.level)];
    return SPARK_SPEED[tier(S.level)];
  }

  function decideSpark(P) {
    var c = tileX(P.x), r = Math.round(P.y);
    var v;
    if (P.nextDir) {
      v = DIRS[P.nextDir];
      if (sparkWalkable(c + v[0], r + v[1])) {
        P.dir = P.nextDir;
        P.nextDir = null;
        P.moving = true;
        return;
      }
    }
    v = DIRS[P.dir];
    P.moving = sparkWalkable(c + v[0], r + v[1]);
  }

  function moveSpark() {
    var P = S.player;
    var rem = sparkSpeed() / TICK_RATE;
    // Reversal happens at once, anywhere (5.6). On a tile centre the reverse neighbour must be
    // walkable, so a stopped Spark never reverses into a wall; the normal decision handles that case.
    if (P.nextDir && P.nextDir === OPPOSITE[P.dir] &&
        (!onCentre(P) || sparkWalkable(tileX(P.x) + DIRS[P.nextDir][0], Math.round(P.y) + DIRS[P.nextDir][1]))) {
      P.dir = P.nextDir;
      P.nextDir = null;
      P.moving = true;
    }
    if (onCentre(P)) decideSpark(P);
    var guard = 0;
    while (P.moving && rem > 1e-12 && guard++ < 16) {
      var v = DIRS[P.dir];
      var d;
      if (v[0] !== 0) {
        d = v[0] > 0 ? Math.floor(P.x) + 1 - P.x : P.x - (Math.ceil(P.x) - 1);
      } else {
        d = v[1] > 0 ? Math.floor(P.y) + 1 - P.y : P.y - (Math.ceil(P.y) - 1);
      }
      var s = Math.min(rem, d);
      P.x += v[0] * s;
      P.y += v[1] * s;
      rem -= s;
      wrapEntity(P);
      snap(P);
      if (onCentre(P)) decideSpark(P);
    }
  }

  // ---------------------------------------------------------------- collectibles (7.2, 7.8, 7.9)
  // 7.8: starts or restarts the overload. Active and frightened drones become frightened and reverse.
  function startOverload(level) {
    S.overload.active = true;
    S.overload.ticksLeft = isEndless() ? ENDLESS_OVERLOAD_TICKS : overloadTicks(level);
    S.overload.flashing = S.overload.ticksLeft <= 120;
    S.overload.chainIndex = 0;
    S.drones.forEach(function (d) {
      if (d.state === 'active' || d.state === 'frightened') {
        d.state = 'frightened';
        d.dir = OPPOSITE[d.dir];
        d.charging = false;   // 14.5: a lancer is not charging after an overload
      }
    });
  }

  // Catches a frightened drone (7.7, 7.8): chain score, drone returns to the gate.
  function catchDrone(d) {
    var value = CHAIN_VALUES[Math.min(S.overload.chainIndex, CHAIN_VALUES.length - 1)];
    S.overload.chainIndex += 1;
    d.state = 'returning';
    addScore(value);
    pushEvent({ type: 'droneEaten', name: d.name, value: value });
    sfx('droneEaten');
  }

  function spawnBonusIfDue() {
    if (S.bitsEaten === 60 || S.bitsEaten === 150) {
      var b = bonusFor(S.level);
      S.bonus = { name: b.name, value: b.value, tileX: BONUS_TILE.x, tileY: BONUS_TILE.y, ticksLeft: BONUS_TICKS };
      pushEvent({ type: 'bonusSpawn', name: b.name, value: b.value, tileX: BONUS_TILE.x, tileY: BONUS_TILE.y });
    }
  }

  // Removes the collectible at (c, r) if there is one. award=false: no score, no overload (debug).
  function eatTile(c, r, award) {
    var ch = S.tiles[r][c];
    if (ch !== '.' && ch !== 'o') return false;
    S.tiles[r][c] = ' ';
    S.idleTicks = 0;
    S.bitsEaten += 1;
    S.bitsRemaining -= 1;
    if (ch === '.') {
      if (award) addScore(10);
      pushEvent({ type: 'bit', tileX: c, tileY: r });
      if (award) sfx('bit');
    } else {
      if (award) addScore(50);
      if (award) startOverload(S.level);
      pushEvent({ type: 'core', tileX: c, tileY: r });
      if (award) sfx('core');
    }
    spawnBonusIfDue();
    return true;
  }

  function checkLevelComplete() {
    if (S.bitsRemaining === 0 && (S.phase === 'playing' || S.phase === 'ready')) {
      pushEvent({ type: 'levelComplete', level: S.level });
      S.bonus = null;
      sfx('levelComplete');
      setPhase('levelComplete');
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- mode schedule (7.6)
  function reverseActiveDrones() {
    S.drones.forEach(function (d) {
      if (d.state === 'active') d.dir = OPPOSITE[d.dir];
    });
  }

  function modeTick() {
    if (S.modeFrozen || S.modeTicksLeft <= 0 || S.overload.active) return;
    S.modeTicksLeft -= 1;
    if (S.modeTicksLeft === 0) {
      var seq = schedule();
      S.modeIndex = Math.min(S.modeIndex + 1, seq.length - 1);
      S.mode = seq[S.modeIndex][0];
      S.modeTicksLeft = seq[S.modeIndex][1] < 0 ? -1 : seq[S.modeIndex][1] * TICK_RATE;
      pushEvent({ type: 'modeChange', mode: S.mode });
      reverseActiveDrones();
    }
  }

  function overloadTick() {
    var O = S.overload;
    if (!O.active) return;
    O.ticksLeft -= 1;
    O.flashing = O.ticksLeft <= 120;
    if (O.ticksLeft <= 0) {
      O.active = false;
      O.ticksLeft = 0;
      O.flashing = false;
      // 7.8: frightened drones become active again, without reversing.
      S.drones.forEach(function (d) {
        if (d.state === 'frightened') d.state = 'active';
      });
    }
  }

  // ---------------------------------------------------------------- drone release (7.3, table 8.4)
  var IDLE_RELEASE_TICKS = 240;
  var POST_LIFE_RELEASE = [60, 180, 300];   // scout, pincer, drifter: playing ticks after a lost life
  var RELEASE_ORDER = [1, 2, 3];            // indices into S.drones: scout, pincer, drifter

  function releaseThreshold(level, k) {
    var table = level === 1 ? [0, 30, 60] : (level === 2 ? [0, 0, 40] : [0, 0, 0]);
    return table[k];
  }

  // Releases the first docked drone in release order when its condition holds. Only the first
  // docked drone is considered each tick, so drones leave one per tick at most.
  function releaseDrones() {
    for (var k = 0; k < RELEASE_ORDER.length; k++) {
      var d = S.drones[RELEASE_ORDER[k]];
      if (d.state !== 'docked') continue;
      var due = S.lostLife
        ? S.playTicks >= POST_LIFE_RELEASE[k]
        : S.bitsEaten >= releaseThreshold(S.level, k);
      if (due || S.idleTicks >= IDLE_RELEASE_TICKS) {
        d.state = 'leaving';
        S.idleTicks = 0;
      }
      return;
    }
  }

  // ---------------------------------------------------------------- drone movement (5.5, 7.5)
  // Decision at a tile centre: candidates exclude the reverse direction; the candidate whose
  // neighbour is closest (squared Euclidean) to the target wins; ties go up, left, down, right.
  // Frightened drones choose at random with the seeded generator (7.5); the candidate list is
  // built in the same order, so a given seed always yields the same moves.
  function decideDrone(d) {
    var c = tileX(d.x), r = Math.round(d.y);
    var order = ['up', 'left', 'down', 'right'];
    var cands = [];
    for (var i = 0; i < order.length; i++) {
      var dir = order[i];
      if (dir === OPPOSITE[d.dir]) continue;
      var v = DIRS[dir];
      if (sparkWalkable(c + v[0], r + v[1])) cands.push(dir);
    }
    if (d.state === 'frightened') {
      d.dir = cands.length ? cands[Math.floor(S.rng() * cands.length)] : OPPOSITE[d.dir];
      return;
    }
    var t = droneTarget(d);
    var best = null, bestDist = Infinity;
    for (var k = 0; k < cands.length; k++) {
      var w = DIRS[cands[k]];
      var nx = wrapX(c + w[0]) - t.x, ny = (r + w[1]) - t.y;
      var dist = nx * nx + ny * ny;
      if (dist < bestDist) { bestDist = dist; best = cands[k]; }
    }
    if (best === null) best = OPPOSITE[d.dir];   // no candidates: reverse (7.5 rule 4)
    d.dir = best;
  }

  // A returning drone that reaches the gate exit (13, 10) becomes entering (7.3).
  function arriveAtGate(d) {
    if (d.state !== 'returning') return false;
    if (tileX(d.x) !== GATE_EXIT.x || Math.round(d.y) !== GATE_EXIT.y) return false;
    d.state = 'entering';
    d.x = GATE_EXIT.x;
    d.y = GATE_EXIT.y;
    return true;
  }

  // Movement for active, frightened and returning drones (5.5, 7.5).
  function moveRoaming(d) {
    var rem = droneSpeed(d) / TICK_RATE;
    if (onCentre(d)) {
      if (arriveAtGate(d)) return;
      decideDrone(d);
    }
    var guard = 0;
    while (rem > 1e-12 && guard++ < 16) {
      var v = DIRS[d.dir];
      var dist;
      if (v[0] !== 0) {
        dist = v[0] > 0 ? Math.floor(d.x) + 1 - d.x : d.x - (Math.ceil(d.x) - 1);
      } else {
        dist = v[1] > 0 ? Math.floor(d.y) + 1 - d.y : d.y - (Math.ceil(d.y) - 1);
      }
      var s = Math.min(rem, dist);
      d.x += v[0] * s;
      d.y += v[1] * s;
      rem -= s;
      wrapEntity(d);
      snap(d);
      if (onCentre(d)) {
        if (arriveAtGate(d)) return;
        decideDrone(d);
      }
    }
  }

  // Entering (7.3): down through the gate to the dock centre (13, 13), then leaving.
  function moveEntering(d) {
    d.y += LEAVING_SPEED / TICK_RATE;
    if (d.y >= DOCK_CENTRE_Y) {
      d.x = GATE_EXIT.x;
      d.y = DOCK_CENTRE_Y;
      d.state = 'leaving';
    }
  }

  // Leaving (7.3): slide horizontally to column 13, then up through the gate to (13, 10).
  function moveLeaving(d) {
    var rem = LEAVING_SPEED / TICK_RATE;
    var dx = GATE_EXIT.x - d.x;
    if (Math.abs(dx) > 1e-9) {
      var s = Math.min(rem, Math.abs(dx));
      d.x += Math.sign(dx) * s;
      rem -= s;
      if (Math.abs(GATE_EXIT.x - d.x) < 1e-9) d.x = GATE_EXIT.x;
    }
    if (rem > 1e-12 && d.x === GATE_EXIT.x) {
      d.y -= rem;
      if (d.y <= GATE_EXIT.y) {
        d.y = GATE_EXIT.y;
        d.state = 'active';
        d.dir = 'left';
      }
    }
  }

  function moveDrones() {
    if (S.flags.freezeDrones) return;
    S.drones.forEach(function (d) {
      if (d.state === 'active' || d.state === 'frightened' || d.state === 'returning') moveRoaming(d);
      else if (d.state === 'leaving') moveLeaving(d);
      else if (d.state === 'entering') moveEntering(d);
    });
  }

  // ---------------------------------------------------------------- deaths and level flow (7.1, 7.7)
  function killSpark(cause) {
    S.lives -= 1;
    S.lostLife = true;
    S.player.moving = false;
    S.player.nextDir = null;
    S.bonus = null;
    S.overload = { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 };
    clearPower();
    pushEvent({ type: 'death', cause: cause || 'drone' });
    sfx('death');
    setPhase('dying');
  }

  function droneCollides(d) {
    var P = S.player;
    var dx = Math.abs(d.x - P.x);
    if (!isEndless()) dx = Math.min(dx, W - dx);   // the endless world has no wrap (14.2)
    var dy = d.y - P.y;
    if (dx * dx + dy * dy < 0.36) return true;
    return tileX(d.x) === tileX(P.x) && Math.round(d.y) === Math.round(P.y);
  }

  // 7.7: an active drone kills Spark (unless invulnerable); a frightened drone is caught.
  // Returning and entering drones never interact with Spark.
  function checkCollisions() {
    for (var i = 0; i < S.drones.length; i++) {
      var d = S.drones[i];
      if (!droneCollides(d)) continue;
      if (d.state === 'frightened') {
        catchDrone(d);
      } else if (d.state === 'active' && !S.flags.invulnerable) {
        killSpark();
        return true;
      }
    }
    return false;
  }

  function playingTick() {
    modeTick();
    overloadTick();
    S.playTicks += 1;
    S.idleTicks += 1;
    releaseDrones();
    moveSpark();
    moveDrones();
    var P = S.player;
    var tx = tileX(P.x), ty = Math.round(P.y);
    // Bonus countdown runs before eating, so a bonus spawned this tick keeps its full 540 ticks.
    if (S.bonus) {
      S.bonus.ticksLeft -= 1;
      if (S.bonus.ticksLeft <= 0) {
        pushEvent({ type: 'bonusExpired', name: S.bonus.name });
        S.bonus = null;
      } else if (S.bonus.tileX === tx && S.bonus.tileY === ty) {
        addScore(S.bonus.value);
        pushEvent({ type: 'bonusEaten', name: S.bonus.name, value: S.bonus.value });
        sfx('bonus');
        S.bonus = null;
      }
    }
    eatTile(tx, ty, true);
    if (checkLevelComplete()) return;
    checkCollisions();
  }

  function tickOnce() {
    S.tick += 1;
    switch (S.phase) {
      case 'ready':
        S.phaseTicks += 1;
        if (S.phaseTicks >= READY_TICKS) {
          S.idleTicks = 0;
          S.playTicks = 0;
          setPhase('playing');
        }
        break;
      case 'playing':
        if (isEndless()) endlessTick();
        else playingTick();
        break;
      case 'dying':
        S.phaseTicks += 1;
        if (S.phaseTicks >= DYING_TICKS) {
          if (S.lives > 0) {
            placeEntities();
            resetSchedule();
            setPhase('ready');
          } else {
            if (isEndless()) rememberBest();
            else saveHighScore();
            setPhase('gameOver');
          }
        }
        break;
      case 'levelComplete':
        S.phaseTicks += 1;
        if (S.phaseTicks >= LEVEL_COMPLETE_TICKS) {
          S.level += 1;
          S.tiles = MAZE.createTiles();
          S.bitsRemaining = countCollectibles(S.tiles);
          S.bitsEaten = 0;
          S.lostLife = false;
          S.overload = { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 };
          S.bonus = null;
          placeEntities();
          resetSchedule();
          S.newLevel = true;
          setPhase('ready');
        }
        break;
      default:
        break; // title, paused, gameOver: nothing moves
    }
    if (isEndless()) ensureChunks(); // 14.2: generation runs after every tick
    if (hooks.onTick) hooks.onTick(S); // presentation only (3D camera glide, 13.4)
  }

  // ---------------------------------------------------------------- endless world (14.2 - 14.7)
  function validLoadout(list) {
    if (!Array.isArray(list) || list.length !== 3) return DEFAULT_LOADOUT.slice();
    for (var i = 0; i < 3; i++) {
      if (POWER_TYPES.indexOf(list[i]) < 0) return DEFAULT_LOADOUT.slice();
      if (list.indexOf(list[i]) !== i) return DEFAULT_LOADOUT.slice();
    }
    return list.slice();
  }

  function newEndlessState(seed, loadout) {
    return {
      gen: mulberry32(seed + 1000),   // 14.2: generator for chunk templates only
      loadout: validLoadout(loadout),
      templates: [],                  // template letter of each generated chunk, j = 0, 1, ...
      rows: [],                       // rows[-y] = array of 27 tile characters, null once discarded
      nextDiscard: 0,
      pickupList: [],                 // { x, y, type } of pickups not yet collected
      nextId: 1,                      // 14.5: id of the next endless drone spawned
      topRow: 1,                      // replaced by generateChunk
      glitchY: 6, glitchSpeed: 2, playTicks: 0,
      glitchBase: 6, glitchTravel: 0,  // glitchY = glitchBase - glitchTravel / 60 (see moveGlitch)
      distance: 0, bestDistance: storedBestDistance,
      chain: 0, bestChain: 0, overflows: 0,
      power: null,                    // { type, ticksLeft }
      fire: [],                       // 14.7 burning tiles: { x, y, ticksLeft }
      lastX: ENDLESS_START.x, lastY: ENDLESS_START.y
    };
  }

  // Generates chunk j = templates.length (14.2). Chunk 0 is S; later chunks draw from gen().
  function generateChunk() {
    var E = S.endless;
    var j = E.templates.length;
    var name = j === 0 ? 'S' : CHUNK_LETTERS.charAt(Math.floor(E.gen() * 6));
    var tpl = window.SparkChunks[name];
    var pIndex = 0;
    for (var i = 0; i < CHUNK_ROWS; i++) {
      var y = -CHUNK_ROWS * j - 15 + i;
      var row = [];
      for (var c = 0; c < W; c++) {
        var ch = tpl[i].charAt(c);
        if (DRONE_MARKERS.indexOf(ch) >= 0) {           // 14.5: the drone spawns, the marker becomes a bit
          spawnEndlessDrone(MARKER_TYPE[ch], c, y, null);
          ch = '.';
        }
        if (ch === 'P') {
          E.pickupList.push({ x: c, y: y, type: E.loadout[(j + pIndex) % 3] });
          pIndex += 1;
        }
        row.push(ch);
      }
      E.rows[-y] = row;
    }
    E.templates.push(name);
    E.topRow = -CHUNK_ROWS * j - 15;
    pushEvent({ type: 'chunk', index: j, template: name });
  }

  // Generation (14.2): chunks are added while topRow > player.y - 40.
  function ensureChunks() {
    var E = S.endless;
    if (E.templates.length === 0) generateChunk();
    while (E.topRow > S.player.y - 40) generateChunk();
  }

  // Discarding (14.2, 14.4): rows south of the glitch's live limit are dropped for good.
  function discardRows() {
    var E = S.endless;
    var limit = -Math.floor(E.glitchY + 2);   // rows with k < limit are no longer live
    while (E.nextDiscard < limit) {
      E.rows[E.nextDiscard] = null;
      E.nextDiscard += 1;
    }
    var live = Math.floor(E.glitchY + 2);
    E.pickupList = E.pickupList.filter(function (p) { return p.y <= live; });
  }

  function updateDistance() {
    var E = S.endless;
    var d = Math.max(0, -2 - Math.round(S.player.y));
    if (d > E.distance) E.distance = d;
    if (E.distance > E.bestDistance) E.bestDistance = E.distance;
  }

  // 14.9: the stored best only ever grows, so a later game starts from it, not from the page-load value.
  function rememberBest() {
    if (!S.endless) return;
    if (S.endless.bestDistance > storedBestDistance) storedBestDistance = S.endless.bestDistance;
    storageSet(BEST_DISTANCE_KEY, String(storedBestDistance));
  }

  // 14.6: keeps bestChain current and handles the overflow at 256.
  function afterChain() {
    var E = S.endless;
    if (E.chain > E.bestChain) E.bestChain = E.chain;
    if (E.chain < 256) return;
    S.drones.forEach(function () { addScore(100); });
    S.drones = [];
    E.overflows += 1;
    pushEvent({ type: 'overflow', length: E.chain });
    E.chain = 0;
  }

  // 14.6: a Spark tile change onto a corridor space breaks a running chain.
  function trackSparkTile() {
    var E = S.endless;
    var c = tileX(S.player.x), r = Math.round(S.player.y);
    if (c === E.lastX && r === E.lastY) return;
    if (powerType() === 'fire') lightFire(E.lastX, E.lastY);   // 14.7: the tile Spark left burns
    E.lastX = c;
    E.lastY = r;
    var row = E.rows[-r];
    if (row && row[c] === ' ' && E.chain > 0) {
      pushEvent({ type: 'chainBroken', length: E.chain });
      E.chain = 0;
    }
  }

  function removePickup(c, r) {
    var list = S.endless.pickupList;
    for (var i = 0; i < list.length; i++) {
      if (list[i].x === c && list[i].y === r) { list.splice(i, 1); return; }
    }
  }

  // 14.3, 14.6, 14.7: eating the tile Spark stands on.
  function endlessEat() {
    var E = S.endless;
    var c = tileX(S.player.x), r = Math.round(S.player.y);
    var row = E.rows[-r];
    if (!row) return;
    var ch = row[c];
    if (ch === '.') {
      eatBitAt(c, r);
    } else if (ch === 'o') {
      row[c] = ' ';
      addScore(50);
      pushEvent({ type: 'core', tileX: c, tileY: r });
      sfx('core');
      startOverload(S.level);
    } else if (ch === 'P') {
      row[c] = ' ';
      var type = E.loadout[0];
      for (var i = 0; i < E.pickupList.length; i++) {
        if (E.pickupList[i].x === c && E.pickupList[i].y === r) { type = E.pickupList[i].type; break; }
      }
      removePickup(c, r);
      if (!E.power) {
        E.power = { type: type, ticksLeft: ENDLESS_POWER_TICKS };
        pushEvent({ type: 'powerup', power: type });
      } else {
        E.power.ticksLeft = Math.min(600, E.power.ticksLeft + 60);
        addScore(50);
        E.chain += 1;
        pushEvent({ type: 'bigBit', tileX: c, tileY: r });
        afterChain();
      }
    }
  }

  // 14.6: one bit eaten at (c, r), by Spark or by the magnet.
  function eatBitAt(c, r) {
    var E = S.endless;
    E.rows[-r][c] = ' ';
    S.bitsEaten += 1;
    E.chain += 1;
    var value = 10 * (1 + Math.floor((E.chain - 1) / 64));
    addScore(value);
    pushEvent({ type: 'bit', value: value, chain: E.chain, tileX: c, tileY: r });
    sfx('bit');
    afterChain();
  }

  // 14.7: the active power-up's type, or null.
  function powerType() {
    return S.endless && S.endless.power ? S.endless.power.type : null;
  }

  // 14.7 freeze: every drone's speed is multiplied by 0.25.
  function speedScale() {
    return powerType() === 'freeze' ? 0.25 : 1;
  }

  // 14.7: a drone destroyed by a power-up scores 100.
  function powerKill(d, eventType) {
    S.drones = S.drones.filter(function (x) { return x !== d; });
    addScore(100);
    pushEvent({ type: eventType, id: d.id });
  }

  // 14.7 laser: walkable tiles straight ahead of Spark, up to LASER_RANGE, stopping at the first wall.
  function beamTiles() {
    if (powerType() !== 'laser') return [];
    var v = DIRS[S.player.dir];
    var c = tileX(S.player.x), r = Math.round(S.player.y);
    var out = [];
    for (var k = 1; k <= LASER_RANGE; k++) {
      var x = c + v[0] * k, y = r + v[1] * k;
      if (!sparkWalkable(x, y)) break;
      out.push({ x: x, y: y });
    }
    return out;
  }

  function laserZap() {
    var beam = beamTiles();
    if (!beam.length) return;
    S.drones.slice().forEach(function (d) {
      var c = tileX(d.x), r = Math.round(d.y);
      for (var i = 0; i < beam.length; i++) {
        if (beam[i].x === c && beam[i].y === r) { powerKill(d, 'zapped'); return; }
      }
    });
  }

  // 14.7: the active power-up ends with a powerEnd event.
  function endPower() {
    var E = S.endless;
    if (!E.power) return;
    pushEvent({ type: 'powerEnd', power: E.power.type });
    E.power = null;
  }

  // 14.7 bomb: every drone within Chebyshev BLAST_RADIUS of Spark is destroyed, then the power ends.
  function bombBlast() {
    var c = tileX(S.player.x), r = Math.round(S.player.y);
    S.drones.slice().forEach(function (d) {
      var dist = Math.max(Math.abs(tileX(d.x) - c), Math.abs(Math.round(d.y) - r));
      if (dist <= BLAST_RADIUS) powerKill(d, 'blast');
    });
    endPower();
  }

  // 14.7 fire: a burning tile is lit (or relit) for FIRE_TICKS.
  function lightFire(x, y) {
    var E = S.endless;
    for (var i = 0; i < E.fire.length; i++) {
      if (E.fire[i].x === x && E.fire[i].y === y) { E.fire[i].ticksLeft = FIRE_TICKS; return; }
    }
    E.fire.push({ x: x, y: y, ticksLeft: FIRE_TICKS });
  }

  function fireBurn() {
    var E = S.endless;
    if (!E.fire.length) return;
    S.drones.slice().forEach(function (d) {
      var c = tileX(d.x), r = Math.round(d.y);
      for (var i = 0; i < E.fire.length; i++) {
        if (E.fire[i].x === c && E.fire[i].y === r) { powerKill(d, 'burned'); return; }
      }
    });
  }

  function fireTick() {
    var E = S.endless;
    E.fire.forEach(function (f) { f.ticksLeft -= 1; });
    E.fire = E.fire.filter(function (f) { return f.ticksLeft > 0; });
  }

  // 14.7 magnet: every bit within MAGNET_RANGE (Manhattan) of Spark is eaten, row-major.
  function magnetEat() {
    var E = S.endless;
    var c = tileX(S.player.x), r = Math.round(S.player.y);
    for (var y = r - MAGNET_RANGE; y <= r + MAGNET_RANGE; y++) {
      if (y > 0 || y > Math.floor(E.glitchY + 2)) continue;
      var row = E.rows[-y];
      if (!row) continue;
      for (var x = c - MAGNET_RANGE; x <= c + MAGNET_RANGE; x++) {
        if (x < 0 || x >= W) continue;
        if (Math.abs(x - c) + Math.abs(y - r) > MAGNET_RANGE) continue;
        if (row[x] === '.') eatBitAt(x, y);
      }
    }
  }

  // 14.4 (4): power-up effects, then the power-up and fire timers count down.
  function powerStep() {
    var E = S.endless;
    var type = powerType();
    if (type === 'laser') laserZap();
    if (type === 'magnet') magnetEat();
    fireBurn();
    if (E.power) {
      E.power.ticksLeft -= 1;
      if (E.power.ticksLeft <= 0) {
        if (E.power.type === 'bomb') bombBlast();   // the bomb explodes when its time runs out
        else endPower();
      }
    }
    fireTick();
  }

  // Death and game over end every power-up and burning tile.
  function clearPower() {
    if (!S.endless) return;
    S.endless.power = null;
    S.endless.fire = [];
  }

  // 14.4: speed in tiles/s, tripled while the glitch is more than 20 rows behind Spark.
  function moveGlitch() {
    var E = S.endless;
    var v = Math.min(6, 2 + 0.25 * Math.floor(E.playTicks / 600));
    if (E.glitchY - S.player.y > 20) v *= 3;
    E.glitchSpeed = v;
    if (S.flags.freezeGlitch) return;
    // Travel is summed as an exact number (speeds are multiples of 0.25) and divided once,
    // so 2 tiles in 60 ticks is exactly 2 rather than a sum of 60 rounded steps.
    E.glitchTravel += v;
    E.glitchY = E.glitchBase - E.glitchTravel / TICK_RATE;
  }

  function glitchKill() {
    S.lives = 0;
    S.player.moving = false;
    S.player.nextDir = null;
    S.bonus = null;
    S.overload = { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 };
    clearPower();
    pushEvent({ type: 'death', cause: 'glitch' });
    sfx('death');
    setPhase('dying');
  }

  // ---------------------------------------------------------------- endless drones (14.5)
  function spawnEndlessDrone(type, x, y, dir) {
    var E = S.endless;
    var d = {
      id: E.nextId, name: type, x: x, y: y,
      dir: dir || ENDLESS_DRONE_START[type].dir,
      state: type === 'sleeper' ? 'asleep' : 'active',
      charging: false
    };
    E.nextId += 1;
    S.drones.push(d);
    return d.id;
  }

  function sparkTile() { return { x: tileX(S.player.x), y: Math.round(S.player.y) }; }

  function neighbourWalkable(c, r, dir) {
    var v = DIRS[dir];
    return sparkWalkable(c + v[0], r + v[1]);
  }

  // Distance along d.dir to the next tile centre strictly ahead (or the current one when off-centre).
  function distToNextCentre(d) {
    var v = DIRS[d.dir];
    if (v[0] !== 0) return v[0] > 0 ? Math.floor(d.x) + 1 - d.x : d.x - (Math.ceil(d.x) - 1);
    return v[1] > 0 ? Math.floor(d.y) + 1 - d.y : d.y - (Math.ceil(d.y) - 1);
  }

  // Moves a drone along its dir at the given speed; decide(d) runs on every tile centre reached.
  function walkAlong(d, speed, decide) {
    var rem = speed / TICK_RATE;
    if (onCentre(d)) decide(d);
    var guard = 0;
    while (rem > 1e-12 && guard++ < 16) {
      var s = Math.min(rem, distToNextCentre(d));
      var v = DIRS[d.dir];
      d.x += v[0] * s;
      d.y += v[1] * s;
      rem -= s;
      wrapEntity(d);
      snap(d);
      if (onCentre(d)) decide(d);
    }
  }

  // Sleeper (14.5): asleep within Manhattan distance 6 wakes; active beyond 12 falls asleep again.
  function sleeperWake(d) {
    var s = sparkTile();
    var dist = Math.abs(tileX(d.x) - s.x) + Math.abs(Math.round(d.y) - s.y);
    if (d.state === 'asleep' && dist <= 6) d.state = 'active';
    else if (d.state === 'active' && dist > 12) d.state = 'asleep';
  }

  // Faller (14.5): down if walkable; else keep a walkable left/right dir; else left; else right; else up.
  function decideFaller(d) {
    var c = tileX(d.x), r = Math.round(d.y);
    if (neighbourWalkable(c, r, 'down')) d.dir = 'down';
    else if ((d.dir === 'left' || d.dir === 'right') && neighbourWalkable(c, r, d.dir)) { /* keep */ }
    else if (neighbourWalkable(c, r, 'left')) d.dir = 'left';
    else if (neighbourWalkable(c, r, 'right')) d.dir = 'right';
    else d.dir = 'up';
  }

  // Sweeper (14.5): keep dir while walkable, otherwise reverse.
  function decideSweeper(d) {
    if (!neighbourWalkable(tileX(d.x), Math.round(d.y), d.dir)) d.dir = OPPOSITE[d.dir];
  }

  function endlessDecide(d) {
    if (d.state === 'frightened') decideDrone(d);          // 7.5 random choice
    else if (d.name === 'faller') decideFaller(d);
    else if (d.name === 'sweeper') decideSweeper(d);
    else decideDrone(d);                                  // hunter and awake sleeper: rule 7.5
  }

  // Lancer sighting (14.5): Spark in the same row or column, at most 12 tiles, clear between.
  function sightDir(d) {
    if (S.endless.power && S.endless.power.type === 'stealth') return null;
    var s = sparkTile();
    var lx = tileX(d.x), ly = Math.round(d.y);
    var dx = s.x - lx, dy = s.y - ly;
    var vx = 0, vy = 0, dir;
    if (dx === 0 && dy !== 0) { vy = dy > 0 ? 1 : -1; dir = vy > 0 ? 'down' : 'up'; }
    else if (dy === 0 && dx !== 0) { vx = dx > 0 ? 1 : -1; dir = vx > 0 ? 'right' : 'left'; }
    else return null;
    var dist = Math.abs(dx) + Math.abs(dy);
    if (dist > LANCER_SIGHT) return null;
    for (var k = 1; k < dist; k++) {
      if (!sparkWalkable(lx + vx * k, ly + vy * k)) return null;
    }
    return dir;
  }

  // Charging lancer: straight line at LANCER_SPEED; at a centre with a wall ahead it stops and is idle.
  function lancerCharge(d, speed) {
    var rem = speed / TICK_RATE;
    var guard = 0;
    while (rem > 1e-12 && guard++ < 16) {
      if (onCentre(d) && !neighbourWalkable(tileX(d.x), Math.round(d.y), d.dir)) {
        d.charging = false;
        return;
      }
      var s = Math.min(rem, distToNextCentre(d));
      var v = DIRS[d.dir];
      d.x += v[0] * s;
      d.y += v[1] * s;
      rem -= s;
      wrapEntity(d);
      snap(d);
    }
  }

  function lancerStep(d) {
    var k = speedScale();
    if (d.state === 'frightened') { walkAlong(d, ENDLESS_FRIGHTENED_SPEED * k, endlessDecide); return; }
    if (d.state !== 'active') return;
    if (d.charging) { lancerCharge(d, LANCER_SPEED * k); return; }
    if (!onCentre(d)) {
      // Not charging and off a centre: move on in dir to the next centre, then stop there.
      var s = Math.min(LANCER_SPEED * k / TICK_RATE, distToNextCentre(d));
      var v = DIRS[d.dir];
      d.x += v[0] * s;
      d.y += v[1] * s;
      wrapEntity(d);
      snap(d);
      return;
    }
    var dir = sightDir(d);
    if (!dir) return;           // idle until sighted
    d.charging = true;
    d.dir = dir;
    lancerCharge(d, LANCER_SPEED * k);
  }

  // Speeds in tiles/s (14.5); zero while not playing or while asleep or idle.
  function endlessSpeed(d) {
    if (S.phase !== 'playing') return 0;
    var k = speedScale();
    if (d.state === 'frightened') return ENDLESS_FRIGHTENED_SPEED * k;
    if (d.state !== 'active') return 0;
    if (d.name === 'lancer') return (d.charging || !onCentre(d)) ? LANCER_SPEED * k : 0;
    return (ENDLESS_DRONE_SPEED[d.name] || 0) * k;
  }

  function moveEndlessDrone(d) {
    if (d.name === 'lancer') { lancerStep(d); return; }
    if (d.state !== 'active' && d.state !== 'frightened') return;   // asleep sleepers stay put
    walkAlong(d, endlessSpeed(d), endlessDecide);
  }

  // Active drones kill (unless invulnerable); frightened drones are caught (14.5); asleep ones do nothing.
  function catchEndlessDrone(d) {
    var value = CHAIN_VALUES[Math.min(S.overload.chainIndex, CHAIN_VALUES.length - 1)];
    S.overload.chainIndex += 1;
    S.drones = S.drones.filter(function (x) { return x !== d; });
    addScore(value);
    pushEvent({ type: 'droneEaten', id: d.id, name: d.name, value: value });
    sfx('droneEaten');
  }

  function endlessCollisions() {
    var list = S.drones.slice();
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (S.drones.indexOf(d) < 0 || !droneCollides(d)) continue;   // a blast may have removed it
      if (d.state === 'frightened') {
        catchEndlessDrone(d);
      } else if (d.state === 'active' && !S.flags.invulnerable) {
        var type = powerType();
        if (type === 'bomb') bombBlast();                  // 14.7: the contact is an explosion
        else if (type === 'fire') powerKill(d, 'burned');  // 14.7: the contact destroys the drone
        else if (type !== 'stealth') {                     // 14.7: stealth drones do not kill on contact
          killSpark('drone');
          return true;
        }
      }
    }
    return false;
  }

  // Steps (2) and (3) of 14.4: sleepers check their distance, drones move, then collisions.
  function moveEndlessDrones() {
    if (!S.flags.freezeDrones) {                        // frozen drones neither move nor change state (6)
      S.drones.forEach(function (d) { if (d.name === 'sleeper') sleeperWake(d); });
      S.drones.forEach(moveEndlessDrone);
    }
    return endlessCollisions();
  }

  // 14.4: drones reached by the glitch (glitchY − y < 0.5) are destroyed.
  function glitchDrones() {
    var E = S.endless;
    S.drones = S.drones.filter(function (d) {
      if (E.glitchY - d.y >= 0.5) return true;
      pushEvent({ type: 'droneLost', id: d.id });
      return false;
    });
  }

  // 14.4 order inside one endless playing tick.
  function endlessTick() {
    var E = S.endless;
    moveSpark();                       // (1) Spark moves and collects
    trackSparkTile();
    endlessEat();
    updateDistance();
    if (moveEndlessDrones()) return;   // (2) drones move, (3) collisions
    overloadTick();                    // (4) overload timer
    powerStep();                       // (4) power-up effects and the power-up and fire timers
    moveGlitch();                      // (5) the glitch moves, then contacts
    if (E.glitchY - S.player.y < 0.5) {
      glitchKill();
      return;
    }
    glitchDrones();
    discardRows();                     // (6) discarding and generation
    ensureChunks();
    E.playTicks += 1;
  }

  // ---------------------------------------------------------------- drone targets (7.4), reported in getState
  function droneTarget(d) {
    if (isEndless()) return endlessTarget(d);
    var P = S.player;
    var hero = { x: tileX(P.x), y: Math.round(P.y) };
    var dv = DIRS[P.dir];
    var chase = S.mode === 'chase';
    if (d.state === 'returning' || d.state === 'entering') return { x: GATE_EXIT.x, y: GATE_EXIT.y };
    if (d.state !== 'active') return null;
    if (d.name === 'hunter') {
      var overdrive = S.bitsRemaining <= 20;
      return (chase || overdrive) ? hero : SCATTER.hunter;
    }
    if (d.name === 'scout') {
      return chase ? { x: hero.x + 4 * dv[0], y: hero.y + 4 * dv[1] } : SCATTER.scout;
    }
    if (d.name === 'pincer') {
      var h = S.drones[0];
      var ht = { x: tileX(h.x), y: Math.round(h.y) };
      return chase ? { x: 2 * hero.x - ht.x, y: 2 * hero.y - ht.y } : SCATTER.pincer;
    }
    // drifter
    if (!chase) return SCATTER.drifter;
    var dx = tileX(d.x) - hero.x, dy = Math.round(d.y) - hero.y;
    return dx * dx + dy * dy > 36 ? hero : SCATTER.drifter;
  }

  // Overdrive products rounded to 3 decimals, so 7.0 × 1.05 reads as exactly 7.35.
  function roundSpeed(x) { return Math.round(x * 1000) / 1000; }

  // 14.5: an active hunter or awake sleeper targets Spark's tile; everything else has no target.
  // 14.7 stealth: the target is the drone's own tile plus 4 steps along its dir.
  function endlessTarget(d) {
    if (d.state !== 'active') return null;
    if (d.name === 'hunter' || d.name === 'sleeper') {
      if (powerType() === 'stealth') {
        var v = DIRS[d.dir];
        return { x: tileX(d.x) + 4 * v[0], y: Math.round(d.y) + 4 * v[1] };
      }
      return sparkTile();
    }
    return null;
  }

  function droneSpeed(d) {
    if (isEndless()) return endlessSpeed(d);
    if (S.phase !== 'playing') return 0;
    var t = tier(S.level);
    if (d.state === 'leaving' || d.state === 'entering') return LEAVING_SPEED;
    if (d.state === 'returning') return RETURNING_SPEED;
    if (d.state !== 'active' && d.state !== 'frightened') return 0;
    var tx = tileX(d.x), ty = Math.round(d.y);
    if (ty === TUNNEL_ROW && (tx <= 4 || tx >= 22)) return DRONE_TUNNEL[t];
    if (d.state === 'frightened') return DRONE_FRIGHTENED[t];
    var v = DRONE_SPEED[t];
    if (d.name === 'hunter') {
      if (S.bitsRemaining <= 10) v = roundSpeed(v * 1.10);
      else if (S.bitsRemaining <= 20) v = roundSpeed(v * 1.05);
    }
    return v;
  }

  // ---------------------------------------------------------------- state snapshot (6)
  function endlessSnapshot() {
    var E = S.endless;
    var live = Math.floor(E.glitchY + 2);
    return {
      chunks: E.templates.slice(),
      topRow: E.topRow,
      bottomRow: Math.min(0, live),
      glitchY: E.glitchY,
      glitchSpeed: E.glitchSpeed,
      playTicks: E.playTicks,
      distance: E.distance,
      bestDistance: E.bestDistance,
      chain: E.chain,
      bestChain: E.bestChain,
      overflows: E.overflows,
      loadout: E.loadout.slice(),
      power: E.power ? { type: E.power.type, ticksLeft: E.power.ticksLeft } : null,
      pickups: E.pickupList.filter(function (p) { return p.y <= live; })
        .map(function (p) { return { x: p.x, y: p.y, type: p.type }; }),
      beam: beamTiles(),
      fire: E.fire.map(function (f) { return { x: f.x, y: f.y, ticksLeft: f.ticksLeft }; }),
      viewTop: S.player.y - 20
    };
  }

  function getState() {
    var P = S.player;
    var snapshot = {
      phase: S.phase,
      tick: S.tick,
      gameMode: S.gameMode,
      level: S.level,
      score: S.score,
      highScore: S.highScore,
      lives: S.lives,
      extraLifeAwarded: S.extraLifeAwarded,
      bitsEaten: S.bitsEaten,
      bitsRemaining: S.bitsRemaining,
      maze: isEndless() ? { width: W, height: null, tiles: [] } : {
        width: W,
        height: H,
        tiles: S.tiles.map(function (row) { return row.join(''); })
      },
      endless: isEndless() ? endlessSnapshot() : null,
      player: {
        x: P.x,
        y: P.y,
        tileX: tileX(P.x),
        tileY: Math.round(P.y),
        dir: P.dir,
        nextDir: P.nextDir,
        moving: P.moving,
        speed: (P.moving && S.phase === 'playing') ? sparkSpeed() : 0
      },
      drones: S.drones.map(function (d) {
        return {
          id: d.id === undefined ? null : d.id,
          name: d.name,
          x: d.x,
          y: d.y,
          tileX: tileX(d.x),
          tileY: Math.round(d.y),
          dir: d.dir,
          state: d.state,
          target: droneTarget(d),
          speed: droneSpeed(d)
        };
      }),
      mode: S.mode,
      modeTicksLeft: S.modeTicksLeft,
      overload: {
        active: S.overload.active,
        ticksLeft: S.overload.ticksLeft,
        flashing: S.overload.flashing,
        chainIndex: S.overload.chainIndex
      },
      bonus: S.bonus ? {
        name: S.bonus.name,
        value: S.bonus.value,
        tileX: S.bonus.tileX,
        tileY: S.bonus.tileY,
        ticksLeft: S.bonus.ticksLeft
      } : null,
      audio: {
        available: S.audio.available,
        muted: S.audio.muted,
        lastSfx: S.audio.lastSfx
      },
      reducedMotion: S.reducedMotion,
      events: S.events.slice()
    };
    // Deep copy as plain JSON data: mutating the result never touches the game.
    return JSON.parse(JSON.stringify(snapshot));
  }

  // ---------------------------------------------------------------- input and keys
  function setInput(dir) {
    S.player.nextDir = Object.prototype.hasOwnProperty.call(DIRS, dir) ? dir : null;
  }

  function toggleMute() {
    S.audio.muted = !S.audio.muted;
    storageSet(MUTE_KEY, S.audio.muted ? '1' : '0');
  }

  function startNewGame() {
    resetInternal({ phase: 'ready', level: 1, lives: 3, score: 0 });
    pushEvent({ type: 'phase', phase: 'ready' });
  }

  // 14.9: KeyE on the title starts an endless game (seed 1, default loadout).
  function startEndlessGame() {
    resetInternal({ mode: 'endless', seed: 1, phase: 'ready', score: 0 });
    pushEvent({ type: 'phase', phase: 'ready' });
  }

  function handleKey(code) {
    switch (code) {
      case 'ArrowUp': case 'KeyW': setInput('up'); break;
      case 'ArrowDown': case 'KeyS': setInput('down'); break;
      case 'ArrowLeft': case 'KeyA': setInput('left'); break;
      case 'ArrowRight': case 'KeyD': setInput('right'); break;
      case 'Enter': case 'Space':
        if (S.phase === 'title') startNewGame();
        else if (S.phase === 'gameOver') setPhase('title');
        break;
      case 'KeyE':
        if (S.phase === 'title') startEndlessGame();
        break;
      case 'KeyP': case 'Escape':
        if (S.phase === 'playing') setPhase('paused');
        else if (S.phase === 'paused') setPhase('playing');
        break;
      case 'KeyM': toggleMute(); break;
      case 'KeyV': case 'KeyC':
        // View keys never touch the simulation; the browser layer owns the 3D view (13.1).
        if (hooks.onViewKey) hooks.onViewKey(code);
        break;
      default: break;
    }
  }

  // ---------------------------------------------------------------- debug (6)
  function findDrone(name) {
    for (var i = 0; i < S.drones.length; i++) {
      if (S.drones[i].name === name) return S.drones[i];
    }
    return null;
  }

  function findDroneById(id) {
    for (var i = 0; i < S.drones.length; i++) {
      if (S.drones[i].id === id) return S.drones[i];
    }
    return null;
  }

  var debug = {
    setPlayer: function (tx, ty, dir) {
      var P = S.player;
      P.x = Number(tx);
      P.y = Number(ty);
      if (Object.prototype.hasOwnProperty.call(DIRS, dir)) P.dir = dir;
      P.nextDir = null;
      P.moving = false;
      if (isEndless()) {
        // The move caused by debug is not a tile change for chains (14.6): record the new tile.
        S.endless.lastX = tileX(P.x);
        S.endless.lastY = Math.round(P.y);
        ensureChunks();
        updateDistance();
      }
      return getState();
    },
    setGlitch: function (y) {
      if (isEndless() && isFinite(Number(y))) {
        S.endless.glitchBase = Number(y);
        S.endless.glitchTravel = 0;
        S.endless.glitchY = Number(y);
      }
      return getState();
    },
    setChain: function (n) {
      if (!isEndless()) return getState();
      S.endless.chain = Math.max(0, clampInt(n, 0));
      if (S.endless.chain > S.endless.bestChain) S.endless.bestChain = S.endless.chain;
      return getState();
    },
    givePower: function (type) {
      if (isEndless() && POWER_TYPES.indexOf(type) >= 0) {
        S.endless.power = { type: type, ticksLeft: ENDLESS_POWER_TICKS };
        pushEvent({ type: 'powerup', power: type });
      }
      return getState();
    },
    // setDrone(id, props) for endless drones (14.10); setDrone(name, props) keeps the classic form.
    setDrone: function (ref, props) {
      var d = typeof ref === 'number' ? findDroneById(ref) : findDrone(ref);
      if (!d || !props) return getState();
      if (typeof props.tileX === 'number') d.x = props.tileX;
      if (typeof props.tileY === 'number') d.y = props.tileY;
      if (Object.prototype.hasOwnProperty.call(DIRS, props.dir)) d.dir = props.dir;
      if (DRONE_STATES.indexOf(props.state) >= 0) d.state = props.state;
      return getState();
    },
    setMode: function (mode) {
      if (mode === 'scatter' || mode === 'chase') {
        S.mode = mode;
        S.modeFrozen = true;
        S.modeTicksLeft = -1;
      }
      return getState();
    },
    eatBits: function (n) {
      if (isEndless()) return getState();   // classic-only helper
      var left = Math.max(0, clampInt(n, 0));
      for (var r = 0; r < H && left > 0; r++) {
        for (var c = 0; c < W && left > 0; c++) {
          if (eatTile(c, r, false)) left -= 1;
        }
      }
      if (S.bitsRemaining === 0) checkLevelComplete();
      return getState();
    },
    setScore: function (n) {
      S.score = Math.max(0, clampInt(n, 0));
      if (S.score > S.highScore) S.highScore = S.score;
      return getState();
    },
    setFlags: function (flags) {
      if (flags && typeof flags === 'object') {
        if ('invulnerable' in flags) S.flags.invulnerable = !!flags.invulnerable;
        if ('freezeDrones' in flags) S.flags.freezeDrones = !!flags.freezeDrones;
        if ('freezeGlitch' in flags) S.flags.freezeGlitch = !!flags.freezeGlitch;
      }
      return getState();
    },
    kill: function () {
      if (S.phase === 'playing') killSpark();
      return getState();
    },
    // 14.10: spawns a drone with the next id and returns that id (null when not possible).
    spawnDrone: function (type, tileX, tileY, dir) {
      if (!isEndless() || !S.endless) return null;
      if (!Object.prototype.hasOwnProperty.call(ENDLESS_DRONE_START, type)) return null;
      var x = Number(tileX), y = Number(tileY);
      if (!isFinite(x) || !isFinite(y)) return null;
      var d = Object.prototype.hasOwnProperty.call(DIRS, dir) ? dir : null;
      return spawnEndlessDrone(type, x, y, d);
    },
    // 14.10: destroys every endless drone without events or score.
    clearDrones: function () {
      S.drones = [];
      return getState();
    }
  };

  // ---------------------------------------------------------------- public API
  function step(n) {
    var count = n === undefined ? 1 : clampInt(n, 1);
    for (var i = 0; i < count; i++) tickOnce();
    if (hooks.onStep) hooks.onStep();
    return getState();
  }

  var testMode = /(?:^|[?&])test=1(?:&|$)/.test(window.location.search || '');

  S = freshState();
  placeEntities();
  S.bitsRemaining = countCollectibles(S.tiles);

  window.SparkRun = {
    reset: function (options) {
      resetInternal(options || {});
      if (hooks.onReset) hooks.onReset(S);
      if (hooks.onStep) hooks.onStep();
      return getState();
    },
    step: step,
    input: function (dir) { setInput(dir); return getState(); },
    key: function (code) { handleKey(String(code)); if (hooks.onStep) hooks.onStep(); return getState(); },
    getState: getState,
    endless: { tileAt: endlessTile },
    debug: debug
  };

  // Internal interface for the browser layer (rendering, real-time loop, sound).
  window.SparkCore = {
    testMode: testMode,
    hooks: hooks,
    raw: function () { return S; },
    advance: function (n) { for (var i = 0; i < n; i++) tickOnce(); },
    save: saveHighScore,
    bestDistance: function () { return storedBestDistance; },
    keyCodeIsGame: function (code) { return /^(Arrow(Up|Down|Left|Right)|Key[WASDPMVCE]|Enter|Space|Escape)$/.test(code); }
  };

  // The page always starts in phase title (A7); nothing runs until the player starts a game.
  S.phase = 'title';
  S.phaseTicks = 0;
})();
