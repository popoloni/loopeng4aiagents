/* SPARK RUN — OVERFLOW: the endless mode (SPEC section 14). No DOM access except localStorage. */
(function () {
  'use strict';

  var W = 27;
  var CHUNK_ROWS = 16;
  var GLITCH_LEAD = 2;
  var OVERLOAD_TICKS = 360;
  var POWER_TICKS = 360;
  var POWER_CAP = 600;
  var POWER_EXTEND = 60;
  var BEST_KEY = 'sparkrun.bestDistance';
  var DEFAULT_LOADOUT = ['laser', 'freeze', 'bomb'];
  var POWER_TYPES = ['laser', 'freeze', 'bomb', 'stealth', 'fire', 'magnet'];
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  var OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };

  // Template markers (14.2 / 14.5): marker -> drone type, start dir, start state, speed.
  var MARKERS = {
    H: { name: 'hunter', dir: 'left', state: 'active', speed: 6.5 },
    Z: { name: 'sleeper', dir: 'left', state: 'asleep', speed: 6.5 },
    L: { name: 'lancer', dir: 'down', state: 'active', speed: 10.0 },
    F: { name: 'faller', dir: 'down', state: 'active', speed: 4.0 },
    W: { name: 'sweeper', dir: 'right', state: 'active', speed: 5.0 }
  };

  var SPEED_BY_NAME = { hunter: 6.5, sleeper: 6.5, lancer: 10.0, faller: 4.0, sweeper: 5.0 };

  // Chunk templates (14.11), 27 columns x 16 rows each, row 0 first.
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

  // mulberry32 exactly as SPEC 14.2.
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function validLoadout(l) {
    if (!Array.isArray(l) || l.length !== 3) return DEFAULT_LOADOUT.slice();
    for (var i = 0; i < 3; i++) if (POWER_TYPES.indexOf(l[i]) < 0) return DEFAULT_LOADOUT.slice();
    if (l[0] === l[1] || l[0] === l[2] || l[1] === l[2]) return DEFAULT_LOADOUT.slice();
    return l.slice();
  }

  function readBest() {
    try {
      var raw = window.localStorage.getItem(BEST_KEY);
      if (raw === null) return 0;
      var v = Number(raw);
      return isFinite(v) && v >= 0 ? Math.floor(v) : 0;
    } catch (e) { return 0; }
  }
  function writeBest(v) {
    try { window.localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* ignore */ }
  }

  function isInt(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }

  // ctx: { s, emit(type, details), sfx(name), setPhase(p), addScore(n), updateSpark(),
  //        tileXOf(e), tileYOf(e) }  — supplied by the simulation.
  function create(ctx) {
    var s = ctx.s;
    var api = {};

    function setTile(x, y, ch) { s.endless.rows[y][x] = ch; }

    function removeCollectibleTile(x, y) { setTile(x, y, ' '); }

    function spawn(E, marker, c, y) {
      var m = MARKERS[marker];
      E.drones.push({ id: E.nextId++, name: m.name, x: c, y: y, dir: m.dir, state: m.state });
    }

    function generateChunk(E) {
      var j = E.chunks.length;
      var tpl = j === 0 ? 'S' : 'ABCDEF'.charAt(Math.floor(E.gen() * 6));
      var rowsT = TEMPLATES[tpl];
      E.chunks.push(tpl);
      var top = -CHUNK_ROWS * j - 15;
      var pIdx = 0;
      for (var i = 0; i < CHUNK_ROWS; i++) {
        var y = top + i;
        var row = [];
        for (var c = 0; c < W; c++) {
          var ch = rowsT[i].charAt(c);
          if (MARKERS.hasOwnProperty(ch)) {
            spawn(E, ch, c, y);
            row.push('.');
          } else if (ch === 'P') {
            E.pickups.push({ x: c, y: y, type: E.loadout[(j + pIdx) % 3] });
            pIdx += 1;
            row.push('P');
          } else {
            row.push(ch);
          }
        }
        E.rows[y] = row;
      }
      E.topRow = top;
      ctx.emit('chunk', { index: j, template: tpl });
    }

    // Generate chunks while topRow > player.y - 40 (14.2).
    function generate() {
      var E = s.endless;
      if (!E) return;
      while (E.topRow > s.player.y - 40) generateChunk(E);
    }

    // Discard rows south of the glitch's live band (14.2).
    function discard() {
      var E = s.endless;
      var lim = E.glitchY + GLITCH_LEAD;
      for (var k in E.rows) {
        if (Number(k) > lim) delete E.rows[k];
      }
    }

    api.tileAt = function (x, y) {
      var E = s.endless;
      if (!E) return null;
      if (!isInt(x) || !isInt(y)) return null;
      if (x < 0 || x >= W || y > 0 || y < E.topRow) return null;
      if (y > E.glitchY + GLITCH_LEAD) return null;
      var row = E.rows[y];
      return row ? row[x] : null;
    };

    function endOverload() {
      var o = s.overload;
      o.active = false; o.ticksLeft = 0; o.flashing = false;
      s.endless.drones.forEach(function (d) { if (d.state === 'frightened') d.state = 'active'; });
    }
    function startOverload() {
      var o = s.overload;
      o.active = true; o.ticksLeft = OVERLOAD_TICKS; o.flashing = false; o.chainIndex = 0;
      s.endless.drones.forEach(function (d) {
        if (d.state === 'active') { d.state = 'frightened'; d.dir = OPP[d.dir]; }
      });
    }

    function bumpChain() {
      var E = s.endless;
      E.chain += 1;
      if (E.chain > E.bestChain) E.bestChain = E.chain;
    }
    function checkOverflow() {
      var E = s.endless;
      if (E.chain < 256) return;
      ctx.emit('overflow', { overflows: E.overflows + 1 });
      E.drones.forEach(function () { ctx.addScore(100); });
      E.drones = [];
      E.overflows += 1;
      E.chain = 0;
    }

    function eatBit(x, y) {
      var E = s.endless;
      removeCollectibleTile(x, y);
      bumpChain();
      var value = 10 * (1 + Math.floor((E.chain - 1) / 64));
      s.bitsEaten += 1;
      ctx.addScore(value);
      ctx.emit('bit', { value: value, chain: E.chain });
      ctx.sfx('bit');
      checkOverflow();
    }
    function eatCore(x, y) {
      removeCollectibleTile(x, y);
      ctx.addScore(50);
      ctx.emit('core', {});
      ctx.sfx('core');
      startOverload();
    }
    function eatPickup(x, y) {
      var E = s.endless;
      var type = null;
      removeCollectibleTile(x, y);
      for (var i = 0; i < E.pickups.length; i++) {
        if (E.pickups[i].x === x && E.pickups[i].y === y) {
          type = E.pickups[i].type;
          E.pickups.splice(i, 1);
          break;
        }
      }
      if (!E.power) {
        E.power = { type: type, ticksLeft: POWER_TICKS };
        ctx.emit('powerup', { power: type });
      } else {
        E.power.ticksLeft = Math.min(POWER_CAP, E.power.ticksLeft + POWER_EXTEND);
        ctx.addScore(50);
        bumpChain();
        ctx.emit('bigBit', {});
        checkOverflow();
      }
    }

    function killByGlitch() {
      s.lives = 0;
      ctx.emit('death', { cause: 'glitch' });
      ctx.sfx('death');
      endOverload();
      ctx.setPhase('dying');
    }

    // One playing tick of the endless game (14.4 order).
    api.tick = function () {
      var E = s.endless;
      var p = s.player;
      // (1) Spark moves and collects.
      ctx.updateSpark();
      var tx = ctx.tileXOf(p), ty = ctx.tileYOf(p);
      if (tx !== E.lastX || ty !== E.lastY) {
        E.lastX = tx; E.lastY = ty;
        if (api.tileAt(tx, ty) === ' ' && E.chain > 0) {
          ctx.emit('chainBroken', { length: E.chain });
          E.chain = 0;
        }
      }
      updateDistance(ty);
      var ch = api.tileAt(tx, ty);
      if (ch === '.') eatBit(tx, ty);
      else if (ch === 'o') eatCore(tx, ty);
      else if (ch === 'P') eatPickup(tx, ty);

      // (2)–(3) drones: not yet simulated (endless drones are spawned but static).

      // (4) timers.
      if (s.overload.active) {
        s.overload.ticksLeft -= 1;
        s.overload.flashing = s.overload.ticksLeft <= 120;
        if (s.overload.ticksLeft <= 0) endOverload();
      }
      if (E.power) {
        E.power.ticksLeft -= 1;
        if (E.power.ticksLeft <= 0) {
          var type = E.power.type;
          E.power = null;
          ctx.emit('powerEnd', { power: type });
        }
      }

      // (5) the glitch moves, then contacts.
      var v = Math.min(6, 2 + 0.25 * Math.floor(E.playTicks / 600));
      if (E.glitchY - p.y > 20) v *= 3;
      E.glitchSpeed = v;
      if (!s.flags.freezeGlitch) E.glitchY -= v / 60;
      if (E.glitchY - p.y < 0.5) killByGlitch();

      // (6) discarding and generation; then the playing-tick counter.
      api.settle();
      E.playTicks += 1;
    };

    // Discard and generate (after every tick, after reset and after debug moves).
    api.settle = function () {
      if (!s.endless) return;
      discard();
      generate();
    };

    api.start = function (seed, loadout) {
      var E = {
        gen: mulberry32(seed + 1000),
        chunks: [], rows: {}, topRow: 1, nextId: 1,
        drones: [], pickups: [],
        glitchY: 6, glitchSpeed: 2, playTicks: 0,
        distance: 0, bestDistance: readBest(),
        chain: 0, bestChain: 0, overflows: 0,
        loadout: validLoadout(loadout), power: null,
        lastX: ctx.tileXOf(s.player), lastY: ctx.tileYOf(s.player)
      };
      s.endless = E;
      generate();
    };

    api.onGameOver = function () {
      var E = s.endless;
      if (E) writeBest(E.bestDistance);
    };

    api.afterSetPlayer = function () {
      var E = s.endless;
      if (!E) return;
      E.lastX = ctx.tileXOf(s.player);
      E.lastY = ctx.tileYOf(s.player);
      updateDistance(E.lastY);
      api.settle();
    };

    // distance = max over the game of −2 − tileY, never below 0 (14.3); best follows live.
    function updateDistance(ty) {
      var E = s.endless;
      var d = Math.max(0, -2 - ty);
      if (d > E.distance) E.distance = d;
      if (E.distance > E.bestDistance) E.bestDistance = E.distance;
    }

    api.drones = function () {
      var E = s.endless;
      var p = s.player;
      return E.drones.map(function (d) {
        var target = null;
        if (d.state === 'active' && (d.name === 'hunter' || d.name === 'sleeper')) {
          target = { x: ctx.tileXOf(p), y: ctx.tileYOf(p) };
        }
        var speed = 0;
        if (d.state !== 'asleep' && d.name !== 'lancer') speed = SPEED_BY_NAME[d.name];
        return { id: d.id, name: d.name, x: d.x, y: d.y, tileX: d.x, tileY: d.y, dir: d.dir, state: d.state, target: target, speed: speed };
      });
    };

    api.snapshot = function () {
      var E = s.endless;
      var p = s.player;
      var lim = E.glitchY + GLITCH_LEAD;
      var pickups = [];
      E.pickups.forEach(function (q) {
        if (q.y >= E.topRow && q.y <= 0 && q.y <= lim) pickups.push({ x: q.x, y: q.y, type: q.type });
      });
      return {
        chunks: E.chunks.slice(),
        topRow: E.topRow,
        bottomRow: Math.min(0, Math.floor(lim)),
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
        pickups: pickups,
        beam: [],
        fire: [],
        viewTop: p.y - 20
      };
    };

    // ---- debug (14.10) ----
    api.debug = {
      spawnDrone: function (type, tx, ty, dir) {
        var E = s.endless;
        if (!E) return null;
        var spec = null;
        for (var k in MARKERS) if (MARKERS[k].name === type) spec = MARKERS[k];
        if (!spec) return null;
        var id = E.nextId++;
        E.drones.push({
          id: id, name: type, x: Math.round(tx), y: Math.round(ty),
          dir: DIRS.hasOwnProperty(dir) ? dir : spec.dir,
          state: spec.name === 'sleeper' ? 'asleep' : 'active'
        });
        return id;
      },
      clearDrones: function () {
        if (s.endless) s.endless.drones = [];
      },
      setDrone: function (id, props) {
        var E = s.endless;
        if (!E || !props) return;
        for (var i = 0; i < E.drones.length; i++) {
          var d = E.drones[i];
          if (d.id !== id) continue;
          if (typeof props.tileX === 'number') d.x = Math.round(props.tileX);
          if (typeof props.tileY === 'number') d.y = Math.round(props.tileY);
          if (DIRS.hasOwnProperty(props.dir)) d.dir = props.dir;
          if (typeof props.state === 'string') d.state = props.state;
          return;
        }
      },
      setGlitch: function (y) {
        if (s.endless && typeof y === 'number' && isFinite(y)) s.endless.glitchY = y;
      },
      setChain: function (n) {
        var E = s.endless;
        if (!E) return;
        E.chain = Math.max(0, Math.floor(Number(n) || 0));
        if (E.chain > E.bestChain) E.bestChain = E.chain;
      },
      givePower: function (type) {
        var E = s.endless;
        if (!E || POWER_TYPES.indexOf(type) < 0) return;
        E.power = { type: type, ticksLeft: POWER_TICKS };
        ctx.emit('powerup', { power: type });
      }
    };

    return api;
  }

  window.SparkEndless = { create: create, TEMPLATES: TEMPLATES, MARKERS: MARKERS };
})();
