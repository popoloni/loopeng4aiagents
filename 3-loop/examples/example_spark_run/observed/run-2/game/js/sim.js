/* SPARK RUN simulation core (SPEC sections 5, 6, 7, 8).
 * Pure tick-based logic: it never reads wall-clock time. Rendering and DOM live elsewhere. */
(function (root) {
  'use strict';

  var MZ = root.SparkMaze;
  var ED = root.SparkEndlessDrones; // endless drone rules (edrones.js, loaded before this file)
  var W = 27;
  var H = 29;
  var TUNNEL_ROW = 13;
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  var OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
  var CAND_ORDER = ['up', 'left', 'down', 'right'];
  var DRONES = ['hunter', 'scout', 'pincer', 'drifter'];
  var RELEASE = ['scout', 'pincer', 'drifter'];
  var RELEASE_AFTER_LIFE = [60, 180, 300];
  var CORNER = {
    hunter: { x: 24, y: -2 },
    scout: { x: 2, y: -2 },
    pincer: { x: 26, y: 30 },
    drifter: { x: 0, y: 30 }
  };
  var CHAIN = [150, 300, 600, 1200];
  var START_DRONES = {
    hunter: { x: 13, y: 10, dir: 'left', state: 'active' },
    scout: { x: 13, y: 13, dir: 'up', state: 'docked' },
    pincer: { x: 11, y: 13, dir: 'up', state: 'docked' },
    drifter: { x: 15, y: 13, dir: 'up', state: 'docked' }
  };
  var START_PLAYER = { x: 13, y: 22, dir: 'left' };
  var BONUS_TILE = { x: 13, y: 16 };
  var BONUS_TABLE = [
    [1, 'Battery', 100], [2, 'Capacitor', 300], [4, 'Resistor', 500], [6, 'Transistor', 700],
    [8, 'Diode', 1000], [10, 'Relay', 2000], [12, 'Coil', 3000], [Infinity, 'Processor', 5000]
  ];
  var RELEASE_THRESHOLD = [
    null,
    { scout: 0, pincer: 30, drifter: 60 },
    { scout: 0, pincer: 0, drifter: 40 },
    { scout: 0, pincer: 0, drifter: 0 }
  ];

  // Speeds in tiles per second by tier (0: level 1, 1: levels 2-4, 2: level 5+), table 8.1.
  var SPARK_SPEED = [7.5, 8.5, 9.0];
  var SPARK_OVERLOAD = [8.0, 9.0, 9.0];
  var DRONE_SPEED = [7.0, 8.0, 8.5];
  var DRONE_FRIGHT = [4.5, 5.0, 5.5];
  var DRONE_TUNNEL = [3.5, 4.0, 4.5];
  var GATE_SPEED = 4.0;
  var RETURN_SPEED = 14.0;

  function tierOf(level) { return level <= 1 ? 0 : (level <= 4 ? 1 : 2); }

  function modeSeq(level) {
    if (level === 1) {
      return [['scatter', 360], ['chase', 1320], ['scatter', 360], ['chase', 1320], ['scatter', 240], ['chase', -1]];
    }
    if (level <= 4) {
      return [['scatter', 300], ['chase', 1500], ['scatter', 300], ['chase', 1500], ['scatter', 180], ['chase', -1]];
    }
    return [['scatter', 240], ['chase', 1800], ['scatter', 240], ['chase', -1]];
  }

  function overloadTicks(level) {
    var t = [420, 360, 300, 240, 180, 120, 120, 120, 60];
    return level >= 9 ? 60 : t[level - 1];
  }

  function bonusFor(level) {
    for (var i = 0; i < BONUS_TABLE.length; i++) {
      if (level <= BONUS_TABLE[i][0]) return { name: BONUS_TABLE[i][1], value: BONUS_TABLE[i][2] };
    }
    return { name: 'Processor', value: 5000 };
  }

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function storageGet(key) {
    try { return root.localStorage.getItem(key); } catch (e) { return null; }
  }
  function storageSet(key, value) {
    try { root.localStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
  }

  function wrapX(c) { return ((c % W) + W) % W; }
  function clone(o) { return o === null || o === undefined ? o : JSON.parse(JSON.stringify(o)); }

  function countCollectibles(tiles) {
    var n = 0;
    for (var r = 0; r < H; r++) for (var c = 0; c < W; c++) {
      if (tiles[r][c] === '.' || tiles[r][c] === 'o') n++;
    }
    return n;
  }

  function walkable(ch) { return ch !== '#' && ch !== '-' && ch !== '='; }

  function createGame() {
    var highScore = parseInt(storageGet('sparkrun.highScore'), 10) || 0;
    // 14.9: the stored best distance; non-numeric stored values are ignored.
    var storedBestDistance = storageGet('sparkrun.bestDistance');
    var bestDistanceStored = /^\d+$/.test(String(storedBestDistance)) ? parseInt(storedBestDistance, 10) : 0;
    var audio = {
      available: typeof root.AudioContext === 'function' || typeof root.webkitAudioContext === 'function',
      muted: storageGet('sparkrun.muted') === '1',
      lastSfx: null
    };
    var reducedMotion = false;
    try {
      reducedMotion = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { reducedMotion = false; }

    var S = null;
    var api = { onSfx: null, onPhase: null, onOverflow: null, onPowerup: null };

    // Endless world tile for Spark's movement: no tunnel, anything missing or discarded is a wall.
    function endlessCell(c, r) {
      var v = root.SparkEndless.tileAt(S.endless.world, c, r, S.endless.glitchY);
      return v === null ? '#' : v;
    }

    function tileAt(c, r) {
      if (S.endless) return endlessCell(c, r);
      if (r < 0 || r >= H) return '#';
      if (c < 0 || c >= W) {
        if (r !== TUNNEL_ROW) return '#';
        c = wrapX(c);
      }
      return S.tiles[r][c];
    }

    function logEvent(e) {
      e.tick = S.tick;
      S.events.push(e);
      if (S.events.length > 50) S.events.shift();
    }

    function sfx(name) {
      audio.lastSfx = name;
      if (!audio.muted && typeof api.onSfx === 'function') api.onSfx(name);
    }

    // 7.10: the first time the score reaches 10,000 in a game, award one extra life (once per game).
    function checkExtraLife() {
      if (S.endless) return; // 14.1: no extra life in the endless game
      if (!S.extraLifeAwarded && S.score >= 10000) {
        S.extraLifeAwarded = true;
        S.lives += 1;
        logEvent({ type: 'extraLife' });
        sfx('extraLife');
      }
    }

    function addScore(n) {
      S.score += n;
      if (!S.endless && S.score > highScore) highScore = S.score;
      checkExtraLife();
    }

    function saveHigh() { storageSet('sparkrun.highScore', String(highScore)); }

    function saveBestDistance() {
      bestDistanceStored = Math.max(bestDistanceStored, S.endless.distance);
      storageSet('sparkrun.bestDistance', String(bestDistanceStored));
    }

    function placeEntities() {
      if (S.endless) {
        S.player = { x: 13, y: -2, dir: 'up', nextDir: null, moving: false, speed: 0, needDecision: true };
        if (!S.drones) S.drones = {}; // endless drones spawn with their chunks (14.5); keep them here
        S.overload = { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 };
        S.bonus = null;
        return;
      }
      S.player = { x: START_PLAYER.x, y: START_PLAYER.y, dir: START_PLAYER.dir, nextDir: null,
        moving: false, speed: 0, needDecision: true };
      S.drones = {};
      DRONES.forEach(function (n) {
        var s = START_DRONES[n];
        S.drones[n] = { name: n, x: s.x, y: s.y, dir: s.dir, state: s.state, target: null, speed: 0,
          needDecision: s.state === 'active' };
      });
      S.overload = { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 };
      S.bonus = null;
    }

    function restartSchedule() {
      if (S.endless) { // 14.1: the endless game is always in chase with no schedule
        S.scheduleIdx = 0;
        S.mode = 'chase';
        S.modeTicksLeft = -1;
        return;
      }
      var seq = modeSeq(S.level);
      S.scheduleIdx = 0;
      S.mode = seq[0][0];
      S.modeTicksLeft = seq[0][1];
    }

    function enterPhase(p) {
      S.phase = p;
      S.phaseTicks = 0;
      logEvent({ type: 'phase', phase: p });
      if (p === 'title' || p === 'ready') placeEntities();
      if (p === 'gameOver') {
        saveHigh();
        if (S.endless) saveBestDistance();
      }
      if (typeof api.onPhase === 'function') api.onPhase(p);
    }

    function eatCollectible(c, r, scored) {
      var ch = S.tiles[r][c];
      S.tiles[r][c] = ' ';
      S.bitsRemaining--;
      S.bitsEaten++;
      S.idleTimer = 0;
      if (ch === 'o') {
        logEvent({ type: 'core' });
        if (scored) { addScore(50); sfx('core'); startOverload(); }
      } else {
        logEvent({ type: 'bit' });
        if (scored) { addScore(10); sfx('bit'); }
      }
      if (S.bitsEaten === 60 && !S.bonusFlags[60]) spawnBonus(60);
      if (S.bitsEaten === 150 && !S.bonusFlags[150]) spawnBonus(150);
      if (S.bitsRemaining === 0 && (S.phase === 'playing' || S.phase === 'ready' || S.phase === 'paused')) {
        logEvent({ type: 'levelComplete' });
        enterPhase('levelComplete');
      }
    }

    function spawnBonus(threshold) {
      S.bonusFlags[threshold] = true;
      var b = bonusFor(S.level);
      S.bonus = { name: b.name, value: b.value, tileX: BONUS_TILE.x, tileY: BONUS_TILE.y, ticksLeft: 540 };
      logEvent({ type: 'bonusSpawn', name: b.name, value: b.value });
    }

    // ticks: the overload length; the classic game uses table 8.3, the endless game 360 (14.6).
    function startOverload(ticks) {
      var ov = S.overload;
      ov.active = true;
      ov.ticksLeft = ticks === undefined ? overloadTicks(S.level) : ticks;
      ov.flashing = ov.ticksLeft <= 120;
      ov.chainIndex = 0;
      droneList().forEach(function (d) {
        if (d.state === 'active' || d.state === 'frightened') {
          d.state = 'frightened';
          d.charging = false; // 14.5: a lancer frightened by an overload is not charging
          reverseDrone(d);
        }
      });
    }

    // Every drone in a stable order: classic by name (hunter, scout, pincer, drifter); endless by id (14.5).
    function droneList() {
      if (S.endless) {
        return Object.keys(S.drones).map(Number).sort(function (a, b) { return a - b; })
          .map(function (id) { return S.drones[id]; });
      }
      return DRONES.map(function (n) { return S.drones[n]; }).filter(Boolean);
    }

    // Reverse a drone now. A drone standing on a tile centre keeps the new direction for this tick
    // (so the reversal is visible) and decides again at its next centre.
    function reverseDrone(d) {
      d.dir = OPP[d.dir];
      if (!atCentre(d)) return;
      var v = DIRS[d.dir];
      if (walkable(tileAt(wrapX(Math.round(d.x)) + v[0], Math.round(d.y) + v[1]))) d.needDecision = false;
    }

    function endOverload() {
      var ov = S.overload;
      ov.active = false;
      ov.flashing = false;
      ov.ticksLeft = 0;
      droneList().forEach(function (d) {
        if (d.state === 'frightened') d.state = 'active';
      });
    }

    function death(cause) {
      S.lives -= 1;
      logEvent(cause ? { type: 'death', cause: cause } : { type: 'death' });
      sfx('death');
      S.bonus = null;
      S.overload = { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 };
      S.livesLostThisLevel = true;
      if (!S.scheduleFrozen) restartSchedule();
      enterPhase('dying');
    }

    // ----- Spark -----

    function normalise(e) {
      if (S.endless) return; // the endless world has no tunnel
      if (e.x < -0.5) e.x += W;
      else if (e.x >= W - 0.5) e.x -= W;
    }
    function atCentre(e) {
      return Math.abs(e.x - Math.round(e.x)) < 1e-9 && Math.abs(e.y - Math.round(e.y)) < 1e-9;
    }
    function distToNext(x, y, dir) {
      if (dir === 'right') return Math.floor(x + 1e-9) + 1 - x;
      if (dir === 'left') return x - (Math.ceil(x - 1e-9) - 1);
      if (dir === 'down') return Math.floor(y + 1e-9) + 1 - y;
      return y - (Math.ceil(y - 1e-9) - 1);
    }
    function advance(e, dist) {
      var v = DIRS[e.dir];
      e.x += v[0] * dist;
      e.y += v[1] * dist;
      normalise(e);
    }
    function snap(e) {
      e.x = Math.round(e.x);
      e.y = Math.round(e.y);
      normalise(e);
    }

    function decideSpark(p) {
      var c = wrapX(Math.round(p.x));
      var r = Math.round(p.y);
      if (p.nextDir) {
        var v = DIRS[p.nextDir];
        if (walkable(tileAt(c + v[0], r + v[1]))) {
          p.dir = p.nextDir;
          p.nextDir = null;
          p.moving = true;
          return;
        }
      }
      var w = DIRS[p.dir];
      p.moving = walkable(tileAt(c + w[0], r + w[1]));
    }

    function walkSpark(p, dist) {
      var rem = dist;
      for (var g = 0; g < 400; g++) {
        if (atCentre(p) && (p.needDecision || !p.moving)) {
          p.needDecision = false;
          decideSpark(p);
        }
        if (!p.moving || rem <= 1e-9) break;
        var toC = distToNext(p.x, p.y, p.dir);
        var st = Math.min(rem, toC);
        advance(p, st);
        rem -= st;
        if (toC - st <= 1e-9) {
          snap(p);
          p.needDecision = true;
        }
      }
    }

    // ----- Endless game: collection, chains, power-ups, glitch (14.3, 14.4, 14.6, 14.7) -----

    function bitValue(chain) { return 10 * (1 + Math.floor((chain - 1) / 64)); }

    function bumpChain() {
      var e = S.endless;
      e.chain += 1;
      if (e.chain > e.bestChain) e.bestChain = e.chain;
    }

    // 14.6: at 256 the chain overflows: every drone is destroyed for +100 each, overflows +1, chain 0.
    function checkOverflow() {
      var e = S.endless;
      if (e.chain < 256) return;
      var list = droneList();
      list.forEach(function (d) {
        delete S.drones[d.id];
        addScore(100);
      });
      e.overflows += 1;
      e.chain = 0;
      logEvent({ type: 'overflow', drones: list.length });
      if (typeof api.onOverflow === 'function') api.onOverflow();
    }

    // 14.7: a power-up ends; the event carries its type.
    function endPower() {
      var ended = S.endless.power.type;
      S.endless.power = null;
      logEvent({ type: 'powerEnd', power: ended });
    }

    // 14.7: a drone destroyed by a power-up scores +100 and logs its event.
    function powerKill(d, evt) {
      delete S.drones[d.id];
      addScore(100);
      logEvent({ type: evt, id: d.id });
    }

    // 14.7 bomb: every drone within Chebyshev distance 4 of Spark's tile is destroyed, then the power-up ends.
    function explodeBomb() {
      var pc = Math.round(S.player.x);
      var pr = Math.round(S.player.y);
      droneList().forEach(function (d) {
        if (Math.max(Math.abs(Math.round(d.x) - pc), Math.abs(Math.round(d.y) - pr)) <= 4) powerKill(d, 'blast');
      });
      endPower();
    }

    // 14.6: a bit eaten by Spark or by the magnet. Adds to the chain before the value is computed.
    function eatBit(c, r) {
      var e = S.endless;
      bumpChain();
      var v = bitValue(e.chain);
      addScore(v);
      S.bitsEaten += 1;
      logEvent({ type: 'bit', value: v, chain: e.chain });
      sfx('bit');
      root.SparkEndless.setTile(e.world, c, r, ' ');
      checkOverflow();
    }

    // 14.7: a pickup. With no power-up active it starts one; otherwise it is a big bit.
    function collectPower(type) {
      var e = S.endless;
      if (e.power) {
        bumpChain();
        e.power.ticksLeft = Math.min(600, e.power.ticksLeft + 60);
        addScore(50);
        logEvent({ type: 'bigBit' });
        checkOverflow();
      } else {
        e.power = { type: type, ticksLeft: 360 };
        logEvent({ type: 'powerup', power: type });
        if (typeof api.onPowerup === 'function') api.onPowerup(type);
      }
    }

    // 14.7 fire: the tile Spark left burns for 120 ticks (restarted if it already burns).
    function burnTile(c, r) {
      var fire = S.endless.fire;
      var hit = fire.filter(function (f) { return f.x === c && f.y === r; })[0];
      if (hit) hit.ticksLeft = 120;
      else fire.push({ x: c, y: r, ticksLeft: 120 });
    }

    function burning(c, r) {
      return S.endless.fire.some(function (f) { return f.x === c && f.y === r && f.ticksLeft > 0; });
    }

    // 14.7 laser: the walkable tiles ahead of Spark in its direction, up to 12, stopping at the first wall.
    function laserBeam() {
      var p = S.player;
      var v = DIRS[p.dir];
      var c = Math.round(p.x);
      var r = Math.round(p.y);
      var out = [];
      for (var k = 1; k <= 12; k++) {
        var cc = c + v[0] * k;
        var rr = r + v[1] * k;
        if (!walkable(endlessCell(cc, rr))) break;
        out.push({ x: cc, y: rr });
      }
      return out;
    }

    // 14.7 magnet: every bit within Manhattan distance 3 is eaten, row-major.
    function magnetEat() {
      var pc = Math.round(S.player.x);
      var pr = Math.round(S.player.y);
      for (var r = pr - 3; r <= pr + 3; r++) {
        for (var c = pc - 3; c <= pc + 3; c++) {
          if (Math.abs(c - pc) + Math.abs(r - pr) > 3 || c < 0 || c > 26) continue;
          if (endlessCell(c, r) === '.') eatBit(c, r);
        }
      }
    }

    function updateDistance() {
      var e = S.endless;
      var d = Math.max(0, -2 - Math.round(S.player.y));
      if (d > e.distance) e.distance = d;
      e.bestDistance = Math.max(bestDistanceStored, e.distance);
    }

    function ensureEndlessRows() {
      var world = S.endless.world;
      root.SparkEndless.ensureRows(world, S.player.y, function (index, template) {
        logEvent({ type: 'chunk', index: index, template: template });
        // 14.5: the drones of this chunk spawn in row-major order of its markers.
        while (world.spawns.length) {
          var sp = world.spawns.shift();
          spawnEndlessDrone(ED.MARKER_NAME[sp.marker], sp.x, sp.y);
        }
      });
    }

    // Ids start at 1 for the first drone of the game and increase by 1 per spawned drone (14.5).
    function spawnEndlessDrone(name, x, y, dir, state) {
      var e = S.endless;
      var id = e.nextDroneId;
      e.nextDroneId += 1;
      S.drones[id] = ED.make(id, name, x, y, dir, state);
      return id;
    }

    // Walkability for drones and the drone rules: live world tiles only (discarded and missing rows are walls).
    function activePower() {
      return S.endless && S.endless.power ? S.endless.power.type : null;
    }

    function endlessDroneCtx() {
      var p = S.player;
      var pw = activePower();
      return {
        walk: function (c, r) { return walkable(endlessCell(c, r)); },
        spark: { x: Math.round(p.x), y: Math.round(p.y) },
        rng: S.rng,
        scale: pw === 'freeze' ? 0.25 : 1,   // 14.7 freeze
        stealth: pw === 'stealth'            // 14.7 stealth
      };
    }

    // (2) 14.4: every endless drone updates and moves, in id order.
    function moveEndlessDrones() {
      var ctx = endlessDroneCtx();
      if (S.flags.freezeDrones) {
        droneList().forEach(function (d) { ED.retarget(d, ctx.spark, ctx.stealth); d.speed = 0; });
        return;
      }
      droneList().forEach(function (d) { ED.update(d, ctx); });
    }

    function touchesSpark(d) {
      var p = S.player;
      var dx = d.x - p.x;
      var dy = d.y - p.y;
      var sameTile = Math.round(d.x) === Math.round(p.x) && Math.round(d.y) === Math.round(p.y);
      return sameTile || Math.sqrt(dx * dx + dy * dy) < 0.6;
    }

    // Caught drones are destroyed: 150, 300, 600, then 1200 for each further catch in the overload (7.7, 14.5).
    function catchEndlessDrone(d) {
      var v = CHAIN[Math.min(S.overload.chainIndex, 3)];
      S.overload.chainIndex += 1;
      delete S.drones[d.id];
      addScore(v);
      logEvent({ type: 'droneEaten', id: d.id });
      sfx('droneEaten');
    }

    // (3) 14.4 and 7.7: an active drone kills Spark unless invulnerable; a frightened drone is caught.
    // 14.7: under stealth an active drone does nothing; under bomb the contact explodes; under fire it burns.
    function endlessCollisions() {
      var list = droneList();
      for (var i = 0; i < list.length; i++) {
        var d = list[i];
        if (!touchesSpark(d)) continue;
        if (d.state === 'active') {
          if (S.flags.invulnerable) continue;
          var pw = activePower();
          if (pw === 'stealth') continue;
          if (pw === 'bomb') { explodeBomb(); return; }
          if (pw === 'fire') { powerKill(d, 'burned'); continue; }
          death('drone');
          return;
        } else if (d.state === 'frightened') {
          catchEndlessDrone(d);
        }
      }
    }

    // (5) 14.4: a drone with glitchY − y < 0.5 is destroyed.
    function loseDronesToGlitch() {
      var g = S.endless.glitchY;
      droneList().forEach(function (d) {
        if (g - d.y < 0.5) {
          delete S.drones[d.id];
          logEvent({ type: 'droneLost', id: d.id });
        }
      });
    }

    // Spark has walked from tile (fromC, fromR) to (c, r) in this tick.
    function collectEndless(fromC, fromR, c, r) {
      var e = S.endless;
      var world = e.world;
      var ch = endlessCell(c, r);
      var moved = c !== fromC || r !== fromR;
      if (moved && ch === ' ' && e.chain > 0) {
        logEvent({ type: 'chainBroken', length: e.chain });
        e.chain = 0;
      }
      // 14.7 fire: the tile Spark left burns.
      if (moved && activePower() === 'fire') burnTile(fromC, fromR);
      if (ch === '.') {
        eatBit(c, r);
      } else if (ch === 'o') {
        addScore(50);
        logEvent({ type: 'core' });
        sfx('core');
        root.SparkEndless.setTile(world, c, r, ' ');
        startOverload(360);
      } else if (ch === 'P') {
        var type = world.pickupTypes[c + ',' + r];
        root.SparkEndless.setTile(world, c, r, ' ');
        collectPower(type);
      }
    }

    // The endless `playing` tick, in the order of 14.4.
    function tickEndless() {
      var e = S.endless;
      var ov = S.overload;
      moveSpark();
      updateDistance();
      // (2) drones move, (3) Spark-drone collisions (14.4 order).
      moveEndlessDrones();
      endlessCollisions();
      // (4) power-up effects, then the power-up, fire and overload timers count down (14.4, 14.7).
      if (S.phase === 'playing' && e.power) {
        var pt = e.power.type;
        if (pt === 'laser') {
          var beam = laserBeam();
          droneList().forEach(function (d) {
            var dc = Math.round(d.x);
            var dr = Math.round(d.y);
            if (beam.some(function (b) { return b.x === dc && b.y === dr; })) powerKill(d, 'zapped');
          });
        } else if (pt === 'magnet') {
          magnetEat();
        }
      }
      // A burning tile destroys the drone on it (any state, any tick).
      if (S.phase === 'playing') {
        droneList().forEach(function (d) {
          if (burning(Math.round(d.x), Math.round(d.y))) powerKill(d, 'burned');
        });
      }
      if (S.phase === 'playing' && e.power) {
        e.power.ticksLeft -= 1;
        if (e.power.ticksLeft <= 0) {
          if (e.power.type === 'bomb') explodeBomb();
          else endPower();
        }
      }
      e.fire.forEach(function (f) { f.ticksLeft -= 1; });
      e.fire = e.fire.filter(function (f) { return f.ticksLeft > 0; });
      if (ov.active) {
        ov.ticksLeft -= 1;
        ov.flashing = ov.ticksLeft <= 120;
        if (ov.ticksLeft <= 0) endOverload();
      }
      // (5) the glitch moves, then touches Spark or not (14.4).
      var v = Math.min(6, 2 + 0.25 * Math.floor(e.playTicks / 600));
      if (e.glitchY - S.player.y > 20) v *= 3;
      e.glitchSpeed = v;
      if (!S.flags.freezeGlitch) e.glitchY -= v / 60;
      if (S.phase === 'playing') loseDronesToGlitch();
      if (S.phase === 'playing' && e.glitchY - S.player.y < 0.5) death('glitch');
      // Drones report their targets against the end-of-tick positions (7.4).
      var endCtx = endlessDroneCtx();
      droneList().forEach(function (d) { ED.retarget(d, endCtx.spark, endCtx.stealth); });
      // (6) generation; discarding is implicit in tileAt. Then the tick counter.
      e.playTicks += 1;
    }

    function moveSpark() {
      var p = S.player;
      var t = tierOf(S.level);
      var sp = S.overload.active ? SPARK_OVERLOAD[t] : SPARK_SPEED[t];
      if (p.nextDir && p.nextDir === OPP[p.dir]) {
        // A reversal on a tile centre needs the tile behind to be walkable (N4); mid-tile, Spark is
        // heading back to a tile it has just left, which is always walkable.
        var rv = DIRS[p.nextDir];
        var rc = wrapX(Math.round(p.x));
        var rr = Math.round(p.y);
        if (!atCentre(p) || walkable(tileAt(rc + rv[0], rr + rv[1]))) {
          p.dir = p.nextDir;
          p.nextDir = null;
          p.moving = true;
        }
      }
      var fromC = Math.round(p.x);
      var fromR = Math.round(p.y);
      walkSpark(p, sp / 60);
      p.speed = p.moving ? sp : 0;

      if (S.endless) {
        collectEndless(fromC, fromR, Math.round(p.x), Math.round(p.y));
        return;
      }

      var c = wrapX(Math.round(p.x));
      var r = Math.round(p.y);
      var ch = S.tiles[r][c];
      if (ch === '.' || ch === 'o') eatCollectible(c, r, true);
      if (S.bonus && c === S.bonus.tileX && r === S.bonus.tileY) {
        addScore(S.bonus.value);
        logEvent({ type: 'bonusEaten', name: S.bonus.name, value: S.bonus.value });
        sfx('bonus');
        S.bonus = null;
      }
    }

    // ----- Drones -----

    function computeTargets() {
      var p = S.player;
      var hero = { x: wrapX(Math.round(p.x)), y: Math.round(p.y) };
      var dv = DIRS[p.dir];
      var hunterTile = { x: wrapX(Math.round(S.drones.hunter.x)), y: Math.round(S.drones.hunter.y) };
      DRONES.forEach(function (n) {
        var d = S.drones[n];
        var tg = null;
        if (d.state === 'returning') {
          tg = { x: 13, y: 10 };
        } else if (d.state === 'active') {
          var chase = S.mode === 'chase' || (n === 'hunter' && S.bitsRemaining <= 20);
          if (!chase) {
            tg = { x: CORNER[n].x, y: CORNER[n].y };
          } else if (n === 'hunter') {
            tg = { x: hero.x, y: hero.y };
          } else if (n === 'scout') {
            tg = { x: hero.x + 4 * dv[0], y: hero.y + 4 * dv[1] };
          } else if (n === 'pincer') {
            tg = { x: 2 * hero.x - hunterTile.x, y: 2 * hero.y - hunterTile.y };
          } else {
            var dx = wrapX(Math.round(d.x)) - hero.x;
            var dy = Math.round(d.y) - hero.y;
            tg = Math.sqrt(dx * dx + dy * dy) > 6 ? { x: hero.x, y: hero.y } : { x: CORNER.drifter.x, y: CORNER.drifter.y };
          }
        }
        d.target = tg;
      });
    }

    function chooseDroneDir(d) {
      var c = wrapX(Math.round(d.x));
      var r = Math.round(d.y);
      var cands = [];
      for (var i = 0; i < CAND_ORDER.length; i++) {
        var dn = CAND_ORDER[i];
        if (dn === OPP[d.dir]) continue;
        var v = DIRS[dn];
        if (walkable(tileAt(c + v[0], r + v[1]))) cands.push(dn);
      }
      if (cands.length === 0) { d.dir = OPP[d.dir]; return; }
      if (d.state === 'frightened') {
        d.dir = cands[Math.floor(S.rng() * cands.length)];
        return;
      }
      if (!d.target) { d.dir = cands[0]; return; }
      var best = cands[0];
      var bestD = Infinity;
      for (var k = 0; k < cands.length; k++) {
        var w = DIRS[cands[k]];
        var nx = wrapX(c + w[0]);
        var ny = r + w[1];
        var dist = (nx - d.target.x) * (nx - d.target.x) + (ny - d.target.y) * (ny - d.target.y);
        if (dist < bestD) { bestD = dist; best = cands[k]; }
      }
      d.dir = best;
    }

    function walkDrone(d, dist) {
      var rem = dist;
      for (var g = 0; g < 400; g++) {
        if (atCentre(d) && d.needDecision) {
          d.needDecision = false;
          chooseDroneDir(d);
        }
        if (rem <= 1e-9) break;
        var toC = distToNext(d.x, d.y, d.dir);
        var st = Math.min(rem, toC);
        advance(d, st);
        rem -= st;
        if (toC - st <= 1e-9) {
          snap(d);
          if (d.state === 'returning' && d.x === 13 && d.y === 10) {
            d.state = 'entering';
            d.dir = 'down';
            d.needDecision = false;
            return;
          }
          d.needDecision = true;
        }
      }
    }

    function moveLeaving(d) {
      var step = GATE_SPEED / 60;
      d.speed = GATE_SPEED;
      if (Math.abs(d.x - 13) > 1e-9) {
        var dx = 13 - d.x;
        var s = Math.min(Math.abs(dx), step);
        d.x += Math.sign(dx) * s;
        d.dir = dx > 0 ? 'right' : 'left';
        if (Math.abs(d.x - 13) < 1e-9) d.x = 13;
        return;
      }
      d.dir = 'up';
      d.y -= step;
      if (d.y <= GATE_EXIT_Y + 1e-9) {
        d.y = GATE_EXIT_Y;
        d.state = 'active';
        d.dir = 'left';
        d.needDecision = true;
      }
    }

    function moveEntering(d) {
      d.speed = GATE_SPEED;
      d.dir = 'down';
      d.y += GATE_SPEED / 60;
      if (d.y >= 13 - 1e-9) {
        d.y = 13;
        d.state = 'leaving';
        d.dir = 'up';
      }
    }

    var GATE_EXIT_Y = 10;

    function droneSpeed(d) {
      var t = tierOf(S.level);
      var tx = wrapX(Math.round(d.x));
      var ty = Math.round(d.y);
      var inTunnel = ty === TUNNEL_ROW && (tx <= 4 || tx >= 22);
      if (d.state === 'returning') return RETURN_SPEED;
      if (d.state === 'frightened') return inTunnel ? DRONE_TUNNEL[t] : DRONE_FRIGHT[t];
      if (inTunnel) return DRONE_TUNNEL[t];
      var sp = DRONE_SPEED[t];
      if (d.name === 'hunter' && d.state === 'active') {
        if (S.bitsRemaining <= 10) sp *= 1.10;
        else if (S.bitsRemaining <= 20) sp *= 1.05;
      }
      return sp;
    }

    function moveDrones() {
      computeTargets();
      if (S.flags.freezeDrones) {
        DRONES.forEach(function (n) { S.drones[n].speed = 0; });
        return;
      }
      DRONES.forEach(function (n) {
        var d = S.drones[n];
        if (d.state === 'docked') { d.speed = 0; return; }
        if (d.state === 'leaving') { moveLeaving(d); return; }
        if (d.state === 'entering') { moveEntering(d); return; }
        var sp = droneSpeed(d);
        d.speed = sp;
        walkDrone(d, sp / 60);
      });
    }

    function releaseDrones() {
      if (S.flags.freezeDrones) return;
      var idx = -1;
      for (var i = 0; i < RELEASE.length; i++) {
        if (S.drones[RELEASE[i]].state === 'docked') { idx = i; break; }
      }
      if (idx < 0) return;
      var name = RELEASE[idx];
      var ok;
      if (S.livesLostThisLevel) {
        ok = S.resumeTicks >= RELEASE_AFTER_LIFE[idx];
      } else {
        ok = S.bitsEaten >= RELEASE_THRESHOLD[S.level > 3 ? 3 : S.level][name];
      }
      if (S.idleTimer >= 240) ok = true;
      if (ok) {
        S.drones[name].state = 'leaving';
        S.idleTimer = 0;
      }
    }

    function catchDrone(d) {
      var v = CHAIN[Math.min(S.overload.chainIndex, 3)];
      S.overload.chainIndex += 1;
      d.state = 'returning';
      d.speed = RETURN_SPEED;
      addScore(v);
      logEvent({ type: 'droneEaten', name: d.name, value: v });
      sfx('droneEaten');
    }

    function checkCollisions() {
      var p = S.player;
      var pc = wrapX(Math.round(p.x));
      var pr = Math.round(p.y);
      for (var i = 0; i < DRONES.length; i++) {
        var d = S.drones[DRONES[i]];
        var dx = d.x - p.x;
        var dy = d.y - p.y;
        if (dx > W / 2) dx -= W;
        if (dx < -W / 2) dx += W;
        var sameTile = wrapX(Math.round(d.x)) === pc && Math.round(d.y) === pr;
        if (!(sameTile || Math.sqrt(dx * dx + dy * dy) < 0.6)) continue;
        if (d.state === 'active') {
          if (!S.flags.invulnerable) { death(); return; }
        } else if (d.state === 'frightened') {
          catchDrone(d);
        }
      }
    }

    function tickMode() {
      if (S.scheduleFrozen || S.overload.active) return;
      if (S.modeTicksLeft > 0) {
        S.modeTicksLeft -= 1;
        if (S.modeTicksLeft === 0) {
          var seq = modeSeq(S.level);
          S.scheduleIdx += 1;
          var next = seq[Math.min(S.scheduleIdx, seq.length - 1)];
          S.mode = next[0];
          S.modeTicksLeft = next[1];
          DRONES.forEach(function (n) {
            var d = S.drones[n];
            if (d.state === 'active') d.dir = OPP[d.dir];
          });
          logEvent({ type: 'modeChange', mode: S.mode });
        }
      }
    }

    function tickPlaying() {
      var ov = S.overload;
      // The mode schedule is paused for every tick on which an overload is active (7.6), including the
      // tick on which the overload ends.
      var overloadDuringTick = ov.active;
      if (ov.active) {
        ov.ticksLeft -= 1;
        ov.flashing = ov.ticksLeft <= 120;
        if (ov.ticksLeft <= 0) endOverload();
      }
      if (!overloadDuringTick) tickMode();
      if (S.bonus) {
        S.bonus.ticksLeft -= 1;
        if (S.bonus.ticksLeft <= 0) {
          logEvent({ type: 'bonusExpired', name: S.bonus.name });
          S.bonus = null;
        }
      }
      moveSpark();
      if (S.phase !== 'playing') return;
      releaseDrones();
      moveDrones();
      checkCollisions();
      if (S.phase !== 'playing') return;
      // Targets are reported against the positions at the end of the tick (7.4).
      computeTargets();
      S.idleTimer += 1;
      if (S.livesLostThisLevel) S.resumeTicks += 1;
    }

    function nextLevel() {
      S.level += 1;
      S.tiles = MZ.ROWS.map(function (r) { return r.split(''); });
      S.bitsRemaining = countCollectibles(S.tiles);
      S.bitsEaten = 0;
      S.bonusFlags = { 60: false, 150: false };
      S.livesLostThisLevel = false;
      S.idleTimer = 0;
      S.resumeTicks = 0;
      restartSchedule();
      enterPhase('ready');
    }

    function tickOne() {
      S.tick += 1;
      switch (S.phase) {
        case 'ready':
          S.phaseTicks += 1;
          if (S.phaseTicks >= 120) {
            S.idleTimer = 0;
            S.resumeTicks = 0;
            enterPhase('playing');
          }
          break;
        case 'playing':
          if (S.endless) tickEndless();
          else tickPlaying();
          break;
        case 'dying':
          S.phaseTicks += 1;
          if (S.phaseTicks >= 90) {
            if (S.lives > 0) {
              S.livesLostThisLevel = true;
              enterPhase('ready');
            } else {
              enterPhase('gameOver');
            }
          }
          break;
        case 'levelComplete':
          S.phaseTicks += 1;
          if (S.phaseTicks >= 120) nextLevel();
          break;
        default:
          break;
      }
      if (S.endless) ensureEndlessRows(); // 14.2: generation after every tick
    }

    // ----- State export -----

    // 14.10: the endless object (fields not yet in use are empty until their milestone).
    function endlessState() {
      var e = S.endless;
      var world = e.world;
      var bottom = root.SparkEndless.bottomRow(e.glitchY);
      var pickups = [];
      world.pickups.forEach(function (p) {
        if (root.SparkEndless.tileAt(world, p.x, p.y, e.glitchY) === 'P') {
          pickups.push({ x: p.x, y: p.y, type: p.type });
        }
      });
      return {
        chunks: world.chunks.slice(),
        topRow: world.topRow,
        bottomRow: bottom,
        glitchY: e.glitchY,
        glitchSpeed: e.glitchSpeed,
        playTicks: e.playTicks,
        distance: e.distance,
        bestDistance: e.bestDistance,
        chain: e.chain,
        bestChain: e.bestChain,
        overflows: e.overflows,
        loadout: world.loadout.slice(),
        power: clone(e.power),
        pickups: pickups,
        beam: e.power && e.power.type === 'laser' ? laserBeam() : [],
        fire: e.fire.map(function (f) { return { x: f.x, y: f.y, ticksLeft: f.ticksLeft }; }),
        viewTop: S.player.y - 20
      };
    }

    function getState() {
      var st = {
        phase: S.phase,
        tick: S.tick,
        level: S.level,
        score: S.score,
        highScore: highScore,
        lives: S.lives,
        extraLifeAwarded: S.extraLifeAwarded,
        bitsEaten: S.bitsEaten,
        bitsRemaining: S.bitsRemaining,
        gameMode: S.endless ? 'endless' : 'classic',
        endless: S.endless ? endlessState() : null,
        // 14.9: the stored best is shown on the title and in endless games; a classic game reports null
        // so that it starts exactly as in a fresh page (AC-13.7).
        bestDistance: S.endless || S.phase === 'title' ? bestDistanceStored : null,
        maze: S.endless ? { width: W, height: null, tiles: [] } : {
          width: W,
          height: H,
          tiles: S.tiles.map(function (row) { return row.join(''); })
        },
        player: null,
        drones: [],
        mode: S.mode,
        modeTicksLeft: S.modeTicksLeft,
        overload: clone(S.overload),
        bonus: clone(S.bonus),
        audio: { available: audio.available, muted: audio.muted, lastSfx: audio.lastSfx },
        reducedMotion: reducedMotion,
        events: clone(S.events)
      };
      var p = S.player;
      st.player = {
        x: p.x, y: p.y,
        tileX: wrapX(Math.round(p.x)), tileY: Math.round(p.y),
        dir: p.dir, nextDir: p.nextDir, moving: p.moving, speed: p.speed
      };
      if (S.endless) {
        droneList().forEach(function (d) {
          st.drones.push({
            id: d.id, name: d.name, x: d.x, y: d.y,
            tileX: Math.round(d.x), tileY: Math.round(d.y),
            dir: d.dir, state: d.state, target: clone(d.target), speed: d.speed
          });
        });
      } else DRONES.forEach(function (n) {
        var d = S.drones[n];
        st.drones.push({
          name: n, x: d.x, y: d.y,
          tileX: wrapX(Math.round(d.x)), tileY: Math.round(d.y),
          dir: d.dir, state: d.state, target: clone(d.target), speed: d.speed
        });
      });
      return st;
    }

    // ----- Public API -----

    api.getState = getState;

    // 14.10: the endless tile lookup; null outside an endless game.
    api.endlessTileAt = function (x, y) {
      if (!S.endless) return null;
      return root.SparkEndless.tileAt(S.endless.world, x, y, S.endless.glitchY);
    };

    api.reset = function (opts) {
      opts = opts || {};
      var seed = opts.seed === undefined || opts.seed === null ? 1 : (opts.seed >>> 0);
      var endless = opts.mode === 'endless';
      var level = endless || opts.level === undefined ? 1 : (opts.level | 0);
      var lives = endless ? 1 : (opts.lives === undefined ? 3 : (opts.lives | 0));
      var score = opts.score === undefined ? 0 : (opts.score | 0);
      var phase = opts.phase || 'ready';
      var tiles = MZ.ROWS.map(function (r) { return r.split(''); });
      S = {
        seed: seed,
        rng: mulberry32(seed),
        phase: 'title',
        phaseTicks: 0,
        tick: 0,
        level: level,
        score: score,
        lives: lives,
        extraLifeAwarded: score >= 10000,
        bitsEaten: 0,
        bitsRemaining: endless ? -1 : countCollectibles(tiles),
        tiles: endless ? [] : tiles,
        endless: null,
        player: null,
        drones: null,
        mode: 'scatter',
        scheduleIdx: 0,
        modeTicksLeft: 0,
        scheduleFrozen: false,
        overload: null,
        bonus: null,
        bonusFlags: { 60: false, 150: false },
        flags: { invulnerable: false, freezeDrones: false, freezeGlitch: false },
        events: [],
        idleTimer: 0,
        resumeTicks: 0,
        livesLostThisLevel: false
      };
      if (endless) {
        S.endless = {
          world: root.SparkEndless.createWorld(seed, opts.loadout),
          glitchY: 6, glitchSpeed: 2, playTicks: 0,
          distance: 0, bestDistance: bestDistanceStored,
          chain: 0, bestChain: 0, overflows: 0,
          power: null,
          fire: [],
          nextDroneId: 1
        };
      }
      if (!endless && score > highScore) highScore = score;
      audio.lastSfx = null; // a new game starts with no last sound (same as a fresh page)
      restartSchedule();
      placeEntities();
      if (endless) ensureEndlessRows();
      enterPhase(phase);
      if (phase === 'playing') { S.idleTimer = 0; S.resumeTicks = 0; }
      return getState();
    };

    api.step = function (n) {
      var count = n === undefined ? 1 : (n | 0);
      for (var i = 0; i < count; i++) tickOne();
      return getState();
    };

    api.input = function (dir) {
      if (dir === null || dir === undefined) { S.player.nextDir = null; return; }
      if (DIRS[dir]) S.player.nextDir = dir;
    };

    api.toggleMute = function () {
      audio.muted = !audio.muted;
      storageSet('sparkrun.muted', audio.muted ? '1' : '0');
      return audio.muted;
    };

    api.togglePause = function () {
      if (S.phase === 'playing') enterPhase('paused');
      else if (S.phase === 'paused') enterPhase('playing');
    };

    api.key = function (code) {
      switch (code) {
        case 'ArrowUp': case 'KeyW': api.input('up'); break;
        case 'ArrowDown': case 'KeyS': api.input('down'); break;
        case 'ArrowLeft': case 'KeyA': api.input('left'); break;
        case 'ArrowRight': case 'KeyD': api.input('right'); break;
        case 'Enter': case 'Space':
          // The classic game always starts from the default seed, as in a fresh page (14.9, 2.11).
          if (S.phase === 'title') api.reset({ phase: 'ready', seed: 1 });
          else if (S.phase === 'gameOver') enterPhase('title');
          break;
        // 14.9: E in the title starts the endless game (seed 1, default loadout).
        case 'KeyE':
          if (S.phase === 'title') api.reset({ mode: 'endless', phase: 'ready', seed: 1 });
          break;
        case 'KeyP': case 'Escape': api.togglePause(); break;
        case 'KeyM': api.toggleMute(); break;
        default: break;
      }
      return getState();
    };

    api.debug = {
      setPlayer: function (tileX, tileY, dir) {
        var p = S.player;
        p.x = tileX; p.y = tileY; p.dir = dir;
        p.nextDir = null; p.moving = false; p.speed = 0; p.needDecision = true;
        if (S.endless) {
          // Endless: generate what the new position needs; this move is not a tile change (14.10).
          ensureEndlessRows();
          updateDistance();
        }
      },
      setGlitch: function (y) {
        if (S.endless) S.endless.glitchY = Number(y);
      },
      setChain: function (n) {
        if (!S.endless) return;
        S.endless.chain = Math.max(0, n | 0);
        if (S.endless.chain > S.endless.bestChain) S.endless.bestChain = S.endless.chain;
      },
      // 14.10: destroys all endless drones without events or score (no-op in the classic game).
      clearDrones: function () {
        if (S.endless) S.drones = {};
      },
      // name: a classic drone name, or an endless drone id (14.10).
      setDrone: function (name, props) {
        var d = S.drones && S.drones[name];
        if (!d || !props) return;
        // tileX/tileY (or the aliases x/y) move the drone; tile centres are not required (e.g. 12.892).
        var px = props.tileX !== undefined ? props.tileX : props.x;
        var py = props.tileY !== undefined ? props.tileY : props.y;
        if (px !== undefined) d.x = Number(px);
        if (py !== undefined) d.y = Number(py);
        if (props.dir !== undefined) d.dir = props.dir;
        if (props.state !== undefined) d.state = props.state;
        d.charging = false;
        d.needDecision = true;
      },
      // 14.10: endless only. Spawns a drone of type `name` at props.tileX/tileY (default: column 13, Spark's row),
      // with optional props.dir and props.state. Returns its id, or null outside an endless game.
      // Positional form (14.10): spawnDrone(type, tileX, tileY, dir?, state?). An object form is also accepted.
      spawnDrone: function (name, tileX, tileY, dir, state) {
        if (!S.endless || !ED.TYPES[name]) return null;
        var props = (tileX && typeof tileX === 'object') ? tileX : { tileX: tileX, tileY: tileY, dir: dir, state: state };
        var x = props.tileX === undefined ? 13 : Number(props.tileX);
        var y = props.tileY === undefined ? Math.round(S.player.y) : Number(props.tileY);
        return spawnEndlessDrone(name, x, y, props.dir, props.state);
      },
      setMode: function (mode) {
        S.mode = mode;
        S.scheduleFrozen = true;
        S.modeTicksLeft = -1;
      },
      eatBits: function (n) {
        if (S.endless) return; // the endless world has no level bit count
        var left = n | 0;
        for (var r = 0; r < H && left > 0; r++) {
          for (var c = 0; c < W && left > 0; c++) {
            var ch = S.tiles[r][c];
            if (ch === '.' || ch === 'o') {
              eatCollectible(c, r, false);
              left--;
              if (S.phase === 'levelComplete') return;
            }
          }
        }
      },
      // 14.10: activates a power-up as if collected (a big bit when one is already active). Endless only.
      givePower: function (type) {
        if (!S.endless) return;
        if (['laser', 'freeze', 'bomb', 'stealth', 'fire', 'magnet'].indexOf(type) < 0) return;
        collectPower(type);
      },
      setScore: function (value) {
        S.score = value | 0;
        if (!S.endless && S.score > highScore) highScore = S.score;
        checkExtraLife();
      },
      setFlags: function (flags) {
        if (!flags) return;
        if (flags.invulnerable !== undefined) S.flags.invulnerable = !!flags.invulnerable;
        if (flags.freezeDrones !== undefined) S.flags.freezeDrones = !!flags.freezeDrones;
        if (flags.freezeGlitch !== undefined) S.flags.freezeGlitch = !!flags.freezeGlitch;
      },
      kill: function () {
        if (S.phase === 'playing') death();
      }
    };

    // Accessors for the renderer and the DOM layer (read-only use).
    api.view = function () { return S; };
    api.audio = audio;

    api.reset({ phase: 'title' });
    return api;
  }

  root.SparkCore = { createGame: createGame, BONUS_TILE: BONUS_TILE, DIRS: DIRS };
})(window);
