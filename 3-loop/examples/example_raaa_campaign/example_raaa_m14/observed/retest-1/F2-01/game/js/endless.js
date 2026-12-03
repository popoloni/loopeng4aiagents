/* SPARK RUN — OVERFLOW, the endless mode (SPEC section 14). No DOM, no wall-clock time.
 * Implements the endless world (chunks, 14.2), Spark in the endless game (14.3), chains (14.6)
 * the glitch (14.4) and the power-up pickup groundwork (14.7). Drones (14.5) come later. */
(function () {
  'use strict';

  var W = 27;
  var CHUNK_ROWS = 16;
  var EPS = 1e-6;
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  var OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
  var START_X = 13, START_Y = -2;
  var SPARK_SPEED = 7.5, SPARK_SPEED_OVERLOAD = 8.0;
  var OVERLOAD_TICKS = 360;
  var POWER_TICKS = 360, POWER_MAX = 600, POWER_EXTRA_TICKS = 60;
  var POWERUPS = ['laser', 'freeze', 'bomb', 'stealth', 'fire', 'magnet'];
  var DEFAULT_LOADOUT = ['laser', 'freeze', 'bomb'];
  var GLITCH_START = 6, GLITCH_START_SPEED = 2;
  var CHAIN_OVERFLOW = 256;
  var MARKERS = 'HLZFW';

  // Chunk templates (14.11). Row 0 is the northernmost row of the chunk.
  var TEMPLATES = {
    S: [
      '#.#####.#####.#####.#####.#',
      '#.........................#',
      '#.###.#######.#######.###.#',
      '#.###.#######.#######.###.#',
      '#.....o.................o.#',
      '###.#####.#.#####.#.#####.#',
      '###.#####.#.#####.#.#####.#',
      '#.........#.........#.....#',
      '#.#######.#####.#####.###.#',
      '#.#######.#####.#####.###.#',
      '#.........................#',
      '#.###.###.###.#.###.###.###',
      '#.###.###.###.#.###.###.###',
      '#............ ............#',
      '#.#####.#####.#####.#####.#',
      '#.........................#'
    ],
    A: [
      '#.#####.#####.#####.#####.#',
      '#.....W...................#',
      '#.###.#####.#####.#####.#.#',
      '#.###.#####.#####.#####.#.#',
      '#.....P.....#.......H.....#',
      '#####.#####.#.#####.#####.#',
      '#####.#####.#.#####.#####.#',
      '#.........................#',
      '#.###.###.#######.###.###.#',
      '#.###.###.#######.###.###.#',
      '#.....###....o....###.....#',
      '###.#.###.#######.###.#.###',
      '###.#.###.#######.###.#.###',
      '#.....F...................#',
      '#.#####.#####.#####.#####.#',
      '#.........................#'
    ],
    B: [
      '#.#####.#####.#####.#####.#',
      '#...........L.............#',
      '#.#####.###.###.###.#####.#',
      '#.#####.###.###.###.#####.#',
      '#.......#.....P.....#.....#',
      '#.#####.#.#########.#.###.#',
      '#.#####.#.#########.#.###.#',
      '#.........................#',
      '###.###.#####.#####.###.###',
      '###.###.#####.#####.###.###',
      '#.....Z...................#',
      '#.###.#######.#######.###.#',
      '#.###.#######.#######.###.#',
      '#.....................W...#',
      '#.#####.#####.#####.#####.#',
      '#.........................#'
    ],
    C: [
      '#.#####.#####.#####.#####.#',
      '#.........................#',
      '#.#.#####.#######.#####.#.#',
      '#.#.#####.#######.#####.#.#',
      '#.#...H...#.......#...P.#.#',
      '#.#.#####.#.#####.#.#####.#',
      '#.#.#####.#.#####.#.#####.#',
      '#...........o.............#',
      '#.#######.###.###.#######.#',
      '#.#######.###.###.#######.#',
      '#.......L.................#',
      '#.#####.#####.#####.#####.#',
      '#.#####.#####.#####.#####.#',
      '#...F.....................#',
      '#.###.#######.#######.###.#',
      '#.........................#'
    ],
    D: [
      '#.#####.#####.#####.#####.#',
      '#.....W...................#',
      '#.###.###.#.#####.#.###.###',
      '#.###.###.#.#####.#.###.###',
      '#.........#...P...#.......#',
      '###.#####.#.#####.#.#####.#',
      '###.#####.#.#####.#.#####.#',
      '#.....Z.......H...........#',
      '#.###.#####.#.#.#####.###.#',
      '#.###.#####.#.#.#####.###.#',
      '#...........#.#...........#',
      '#.#######.#.#.#.#.#######.#',
      '#.#######.#.#.#.#.#######.#',
      '#.........#.....#..o......#',
      '#.#####.#####.#####.#####.#',
      '#.........................#'
    ],
    E: [
      '#.#####.#####.#####.#####.#',
      '#.....................L...#',
      '#.###.#######.#######.###.#',
      '#.###.#######.#######.###.#',
      '#.....F.........W.........#',
      '#.#######.#.#####.#.#######',
      '#.#######.#.#####.#.#######',
      '#.........#...P...#.......#',
      '#####.###.#.#####.#.###.#.#',
      '#####.###.#.#####.#.###.#.#',
      '#.........................#',
      '#.###.###.#######.###.###.#',
      '#.###.###.#######.###.###.#',
      '#.......H.......P.........#',
      '#.###.#####.#####.#####.#.#',
      '#.........................#'
    ],
    F: [
      '#.#####.#####.#####.#####.#',
      '#.........................#',
      '###.#####.#####.#####.#.###',
      '###.#####.#####.#####.#.###',
      '#...........Z.............#',
      '#.#.###.#########.###.#.#.#',
      '#.#.###.#########.###.#.#.#',
      '#.#.......P...o.......#.#.#',
      '#.#.#####.#.###.#.#####.#.#',
      '#.#.#####.#.###.#.#####.#.#',
      '#.....H...#.....#.........#',
      '#.#######.#.###.#.#######.#',
      '#.#######.#.###.#.#######.#',
      '#.........L...............#',
      '#.###.#######.#######.###.#',
      '#.........................#'
    ]
  };

  function mulberry32(a) {
    a |= 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function isWalkable(ch) { return ch === '.' || ch === 'o' || ch === ' ' || ch === 'P'; }
  function isInt(v) { return typeof v === 'number' && isFinite(v) && Math.abs(v - Math.round(v)) < EPS; }
  function onCentre(p) { return isInt(p.x) && isInt(p.y); }
  function snapE(p) {
    if (isInt(p.x)) p.x = Math.round(p.x);
    if (isInt(p.y)) p.y = Math.round(p.y);
  }
  function validLoadout(v) {
    if (!Array.isArray(v) || v.length !== 3) return DEFAULT_LOADOUT.slice();
    for (var i = 0; i < 3; i++) {
      if (POWERUPS.indexOf(v[i]) < 0) return DEFAULT_LOADOUT.slice();
      if (v.indexOf(v[i]) !== i) return DEFAULT_LOADOUT.slice();
    }
    return v.slice();
  }

  function create(ctx) {
    var s = ctx.s, emit = ctx.emit, sfx = ctx.sfx, updateHigh = ctx.updateHigh, setPhase = ctx.setPhase;

    // Tile of the endless world at integer (x, y), or null (outside columns, not generated, discarded, y > 0).
    function cell(e, x, y) {
      if (!isInt(x) || !isInt(y)) return null;
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || x >= W || y > 0) return null;
      if (y > e.glitchY + 2) return null;
      var k = -y;
      if (k >= e.grid.length) return null;
      return e.grid[k][x];
    }

    function walkableFrom(e, tx, ty, dir) {
      var v = DIRS[dir];
      return isWalkable(cell(e, tx + v[0], ty + v[1]));
    }

    function distToCentre(p) {
      var d;
      switch (p.dir) {
        case 'right': d = Math.ceil(p.x) - p.x; break;
        case 'left': d = p.x - Math.floor(p.x); break;
        case 'down': d = Math.ceil(p.y) - p.y; break;
        default: d = p.y - Math.floor(p.y); break;
      }
      return d < EPS ? 1 : d;
    }

    // 14.2: chunk j covers rows -16j-15 .. -16j; grid[k] is the row y = -k.
    function appendChunk(e) {
      var j = e.chunks.length;
      var tpl = j === 0 ? 'S' : 'ABCDEF'.charAt(Math.floor(e.gen() * 6));
      var rows = TEMPLATES[tpl];
      e.chunks.push(tpl);
      // power-up pickups: the k-th P (row-major) of chunk j holds loadout[(j + k) % 3]
      var k = 0;
      for (var i = 0; i < CHUNK_ROWS; i++) {
        var y = -16 * j - 15 + i;
        for (var x = 0; x < W; x++) {
          if (rows[i].charAt(x) === 'P') {
            e.pickupType[x + ',' + y] = e.loadout[(j + k) % 3];
            k++;
          }
        }
      }
      // grid rows go southward-first in index order: template row 15 is grid[16j]
      for (var r = CHUNK_ROWS - 1; r >= 0; r--) {
        var chars = rows[r].split('');
        for (var c = 0; c < W; c++) if (MARKERS.indexOf(chars[c]) >= 0) chars[c] = '.';
        e.grid.push(chars);
      }
      emit('chunk', { index: j, template: tpl });
    }

    // 14.2 generation: chunks while topRow > player.y - 40 (topRow = 1 - 16 * chunks).
    function generate(e) {
      while (1 - e.grid.length > s.player.y - 40) appendChunk(e);
    }

    function updateDistance(e) {
      var d = Math.max(0, START_Y - Math.round(s.player.y));
      if (d > e.distance) e.distance = d;
      if (e.distance > s.bestDistance) s.bestDistance = e.distance;
    }

    function addScore(n) {
      s.score += n;
      updateHigh();
    }

    function startOverload() {
      s.overload = { active: true, ticksLeft: OVERLOAD_TICKS, flashing: OVERLOAD_TICKS <= 120, chainIndex: 0 };
    }
    function endOverload() {
      s.overload = { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 };
    }

    function gainChain(e) {
      e.chain += 1;
      if (e.chain > e.bestChain) e.bestChain = e.chain;
    }
    function checkOverflow(e) {
      if (e.chain < CHAIN_OVERFLOW) return;
      s.drones.forEach(function () { addScore(100); });
      s.drones = [];
      e.overflows += 1;
      e.chain = 0;
      emit('overflow', { overflows: e.overflows });
    }
    function breakChain(e) {
      emit('chainBroken', { length: e.chain });
      e.chain = 0;
    }

    function eatBit(e, tx, ty) {
      e.grid[-ty][tx] = ' ';
      gainChain(e);
      var value = 10 * (1 + Math.floor((e.chain - 1) / 64));
      addScore(value);
      s.bitsEaten += 1;
      emit('bit', { tileX: tx, tileY: ty, value: value, chain: e.chain });
      sfx('bit');
      checkOverflow(e);
    }
    function eatCore(e, tx, ty) {
      e.grid[-ty][tx] = ' ';
      addScore(50);
      emit('core', { tileX: tx, tileY: ty });
      sfx('core');
      startOverload();
    }
    function eatPickup(e, tx, ty) {
      var type = e.pickupType[tx + ',' + ty] || e.loadout[0];
      e.grid[-ty][tx] = ' ';
      if (!e.power) {
        e.power = { type: type, ticksLeft: POWER_TICKS };
        emit('powerup', { power: type });
      } else {
        e.power.ticksLeft = Math.min(POWER_MAX, e.power.ticksLeft + POWER_EXTRA_TICKS);
        addScore(50);
        gainChain(e);
        emit('bigBit', { tileX: tx, tileY: ty, value: 50, chain: e.chain });
        checkOverflow(e);
      }
    }
    function collect(e, tx, ty) {
      var row = e.grid[-ty];
      if (!row || tx < 0 || tx >= W) return;
      var ch = row[tx];
      if (ch === '.') eatBit(e, tx, ty);
      else if (ch === 'o') eatCore(e, tx, ty);
      else if (ch === 'P') eatPickup(e, tx, ty);
    }

    // 5.5 / 5.6 without tunnel: Spark's movement in the endless world.
    function sparkMove(e) {
      var p = s.player;
      if (p.nextDir && p.nextDir === OPP[p.dir] && !onCentre(p)) {
        p.dir = p.nextDir; p.nextDir = null; p.moving = true;
      }
      var dist = (s.overload.active ? SPARK_SPEED_OVERLOAD : SPARK_SPEED) / 60;
      var guard = 0;
      while (dist > EPS && guard++ < 8) {
        var step;
        if (onCentre(p)) {
          snapE(p);
          var tx = Math.round(p.x), ty = Math.round(p.y);
          if (p.nextDir && walkableFrom(e, tx, ty, p.nextDir)) {
            p.dir = p.nextDir; p.nextDir = null; p.moving = true;
          } else if (walkableFrom(e, tx, ty, p.dir)) {
            p.moving = true;
          } else {
            p.moving = false;
            break;
          }
          step = Math.min(dist, 1);
        } else {
          p.moving = true;
          step = Math.min(dist, distToCentre(p));
        }
        var v = DIRS[p.dir];
        p.x += v[0] * step;
        p.y += v[1] * step;
        snapE(p);
        dist -= step;
      }
    }

    // 14.4 glitch speed before the catch-up multiplier: 2 tiles/s, +0.25 per 600 playing ticks, capped at 6.
    function glitchBaseSpeed(e) {
      return Math.min(6, 2 + 0.25 * Math.floor(e.playTicks / 600));
    }

    // 14.4 contact: the glitch kills Spark whatever the flags say.
    function glitchKill() {
      s.lives = 0;
      emit('death', { cause: 'glitch', lives: 0 });
      sfx('death');
      endOverload();
      s.bonus = null;
      setPhase('dying');
    }

    // 14.4 order inside one endless playing tick.
    function tick() {
      var e = s.endless;
      var p = s.player;
      sparkMove(e);
      var tx = Math.round(p.x), ty = Math.round(p.y);
      if (tx !== e.lastX || ty !== e.lastY) {
        e.lastX = tx; e.lastY = ty;
        if (cell(e, tx, ty) === ' ' && e.chain > 0) breakChain(e);
      }
      updateDistance(e);
      collect(e, tx, ty);
      // power-up and overload timers
      if (e.power) {
        e.power.ticksLeft -= 1;
        if (e.power.ticksLeft <= 0) {
          var t = e.power.type;
          e.power = null;
          emit('powerEnd', { power: t });
        }
      }
      if (s.overload.active) {
        s.overload.ticksLeft -= 1;
        s.overload.flashing = s.overload.ticksLeft <= 120;
        if (s.overload.ticksLeft <= 0) endOverload();
      }
      // (5) the glitch moves north (catch-up ×3 when far behind Spark), then touches Spark
      var v = glitchBaseSpeed(e);
      if (e.glitchY - p.y > 20) v *= 3;
      e.glitchSpeed = v;
      if (!s.flags.freezeGlitch) e.glitchY -= v / 60;
      if (e.glitchY - p.y < 0.5) {
        glitchKill();
        return;
      }
      // (6) discarding is implicit (cell and bottomRow follow glitchY); generation of new rows
      generate(e);
      e.playTicks += 1;
    }

    // Starts an endless game in s: world, Spark, empty drone list (drones come with M15).
    function init(opts) {
      s.endless = {
        chunks: [], grid: [], pickupType: {},
        gen: mulberry32(s.seed + 1000),
        glitchY: GLITCH_START, glitchSpeed: GLITCH_START_SPEED, playTicks: 0,
        distance: 0, chain: 0, bestChain: 0, overflows: 0,
        loadout: validLoadout(opts.loadout), power: null,
        lastX: START_X, lastY: START_Y
      };
      s.gameMode = 'endless';
      s.level = 1;
      s.lives = 1;
      s.bitsEaten = 0;
      s.bitsRemaining = -1;
      s.bonus = null;
      s.drones = [];
      s.mode = 'chase';
      s.modeTicksLeft = -1;
      s.modeIndex = 0;
      s.idleTimer = 0;
      s.resumeTicks = 0;
      endOverload();
      s.player = { x: START_X, y: START_Y, dir: 'up', nextDir: null, moving: true, speed: 0 };
      generate(s.endless);
    }

    // After debug.setPlayer: the move is not a tile change (no chain break).
    function placed() {
      var e = s.endless;
      generate(e);
      e.lastX = Math.round(s.player.x);
      e.lastY = Math.round(s.player.y);
      updateDistance(e);
    }

    function pickupList(e) {
      var out = [];
      for (var j = 0; j < e.chunks.length; j++) {
        for (var i = 0; i < CHUNK_ROWS; i++) {
          var y = -16 * j - 15 + i;
          if (y > e.glitchY + 2) continue;
          var row = e.grid[-y];
          for (var x = 0; x < W; x++) {
            if (row[x] === 'P') out.push({ x: x, y: y, type: e.pickupType[x + ',' + y] });
          }
        }
      }
      return out;
    }

    function snapshot() {
      var e = s.endless;
      return {
        chunks: e.chunks.slice(),
        topRow: 1 - e.grid.length,
        bottomRow: Math.min(0, Math.floor(e.glitchY + 2)),
        glitchY: e.glitchY,
        glitchSpeed: e.glitchSpeed,
        playTicks: e.playTicks,
        distance: e.distance,
        bestDistance: s.bestDistance,
        chain: e.chain,
        bestChain: e.bestChain,
        overflows: e.overflows,
        loadout: e.loadout.slice(),
        power: e.power ? { type: e.power.type, ticksLeft: e.power.ticksLeft } : null,
        pickups: pickupList(e),
        beam: [],
        fire: [],
        viewTop: s.player.y - 20
      };
    }

    return {
      init: init,
      tick: tick,
      placed: placed,
      snapshot: snapshot,
      tileAt: function (x, y) {
        if (s.gameMode !== 'endless' || !s.endless) return null;
        return cell(s.endless, x, y);
      },
      setChain: function (n) {
        var e = s.endless;
        if (!e) return;
        e.chain = Math.max(0, Math.floor(Number(n) || 0));
        if (e.chain > e.bestChain) e.bestChain = e.chain;
      },
      setGlitch: function (y) {
        var e = s.endless;
        if (e && typeof y === 'number' && isFinite(y)) e.glitchY = y;
      },
      givePower: function (type) {
        var e = s.endless;
        if (!e || POWERUPS.indexOf(type) < 0) return;
        e.power = { type: type, ticksLeft: POWER_TICKS };
        emit('powerup', { power: type });
      },
      // debug: destroys all drones without events or score (14.10)
      clearDrones: function () {
        if (s.endless) s.drones = [];
      }
    };
  }

  window.SparkEndless = { create: create, TEMPLATES: TEMPLATES };
})();
