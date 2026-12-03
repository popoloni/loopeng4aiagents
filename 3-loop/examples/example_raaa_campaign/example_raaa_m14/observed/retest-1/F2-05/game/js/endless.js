/* SPARK RUN — endless mode OVERFLOW (section 14).
 * Pure logic over the simulation state object `s` (the endless game lives in s.endless).
 * No DOM, no wall-clock time. Loaded before sim.js uses it. */
(function () {
  'use strict';

  var W = 27;
  var CHUNK_ROWS = 16;
  var GLITCH_START = 6;
  var OVERLOAD_TICKS = 360;
  var START_X = 13, START_Y = -2;
  var EPS = 1e-6;
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  var OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
  var TEMPLATE_KEYS = 'ABCDEF';
  var DRONE_MARKERS = 'HLZFW';
  var POWER_TYPES = ['laser', 'freeze', 'bomb', 'stealth', 'fire', 'magnet'];
  var DEFAULT_LOADOUT = ['laser', 'freeze', 'bomb'];

  // Chunk templates (14.11). 27 columns x 16 rows each, row 0 first.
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

  // mulberry32 exactly as in section 14.2.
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
  function isInt(v) { return Math.abs(v - Math.round(v)) < EPS; }
  function onCentre(e) { return isInt(e.x) && isInt(e.y); }
  function snapE(e) {
    if (isInt(e.x)) e.x = Math.round(e.x);
    if (isInt(e.y)) e.y = Math.round(e.y);
  }
  function distToCentre(e) {
    var d;
    switch (e.dir) {
      case 'right': d = Math.ceil(e.x) - e.x; break;
      case 'left': d = e.x - Math.floor(e.x); break;
      case 'down': d = Math.ceil(e.y) - e.y; break;
      default: d = e.y - Math.floor(e.y); break;
    }
    return d < EPS ? 1 : d;
  }
  function sparkSpeed(s) { return s.overload.active ? 8.0 : 7.5; }

  function validLoadout(v) {
    if (!Array.isArray(v) || v.length !== 3) return DEFAULT_LOADOUT.slice();
    for (var i = 0; i < 3; i++) {
      if (POWER_TYPES.indexOf(v[i]) < 0) return DEFAULT_LOADOUT.slice();
      for (var j = 0; j < i; j++) if (v[j] === v[i]) return DEFAULT_LOADOUT.slice();
    }
    return v.slice();
  }

  // Row y lives at grid[-y]; y <= 0 only.
  function tileAt(s, x, y) {
    var E = s.endless;
    if (!E) return null;
    if (typeof x !== 'number' || typeof y !== 'number') return null;
    if (!isInt(x) || !isInt(y)) return null;
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || x >= W || y > 0) return null;
    if (y > E.glitchY + 2) return null; // discarded: south of the live rows
    var row = E.grid[-y];
    return row ? row[x] : null;
  }
  function setTile(s, x, y, ch) { s.endless.grid[-y][x] = ch; }

  function topRowOf(E) {
    return E.chunks.length ? -CHUNK_ROWS * (E.chunks.length - 1) - 15 : 1;
  }

  function generateChunk(s, h) {
    var E = s.endless;
    var j = E.chunks.length;
    var tpl = j === 0 ? 'S' : TEMPLATE_KEYS.charAt(Math.floor(E.gen() * 6));
    E.chunks.push(tpl);
    var lines = TEMPLATES[tpl];
    var pk = 0;
    for (var i = 0; i < CHUNK_ROWS; i++) {
      var y = -CHUNK_ROWS * j - 15 + i;
      var row = [];
      for (var c = 0; c < W; c++) {
        var ch = lines[i].charAt(c);
        if (DRONE_MARKERS.indexOf(ch) >= 0) {
          ch = '.'; // drone spawning arrives with milestone 15
        } else if (ch === 'P') {
          E.pickups.push({ x: c, y: y, type: E.loadout[(j + pk) % 3], alive: true });
          pk += 1;
        }
        row.push(ch);
      }
      E.grid[-y] = row;
    }
    h.emit('chunk', { index: j, template: tpl });
  }

  function ensureChunks(s, h) {
    var E = s.endless;
    var limit = s.player.y - 40;
    while (E.chunks.length === 0 || topRowOf(E) > limit) generateChunk(s, h);
  }

  function discard(s) {
    var E = s.endless;
    var limit = -(E.glitchY + 2); // index i (row -i) is discarded when -i > glitchY + 2
    while (E.discardIdx < limit && E.discardIdx < E.grid.length) {
      E.grid[E.discardIdx] = null;
      E.discardIdx += 1;
    }
  }

  function updateDistance(s) {
    var E = s.endless;
    var d = Math.max(0, -2 - Math.round(s.player.y));
    if (d > E.distance) E.distance = d;
    if (E.distance > s.bestDistance) s.bestDistance = E.distance;
  }

  function walkableNeighbour(s, e, dir) {
    var v = DIRS[dir];
    return isWalkable(tileAt(s, Math.round(e.x) + v[0], Math.round(e.y) + v[1]));
  }

  // Spark movement as 5.5 / 5.6, without the tunnel and on the endless world.
  function moveSpark(s) {
    var p = s.player;
    if (p.nextDir && p.nextDir === OPP[p.dir] && !onCentre(p)) {
      p.dir = p.nextDir;
      p.nextDir = null;
      p.moving = true;
    }
    var dist = sparkSpeed(s) / 60;
    var guard = 0;
    while (dist > EPS && guard++ < 8) {
      var step;
      if (onCentre(p)) {
        snapE(p);
        if (p.nextDir && walkableNeighbour(s, p, p.nextDir)) {
          p.dir = p.nextDir;
          p.nextDir = null;
          p.moving = true;
        } else if (walkableNeighbour(s, p, p.dir)) {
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

  function startOverload(s) {
    s.overload.active = true;
    s.overload.ticksLeft = OVERLOAD_TICKS;
    s.overload.flashing = s.overload.ticksLeft <= 120;
    s.overload.chainIndex = 0;
  }
  function endOverload(s) {
    s.overload.active = false;
    s.overload.ticksLeft = 0;
    s.overload.flashing = false;
  }

  function breakChain(s, h) {
    var E = s.endless;
    h.emit('chainBroken', { length: E.chain });
    E.chain = 0;
  }
  function overflow(s, h) {
    var E = s.endless;
    E.overflows += 1;
    E.chain = 0;
    h.emit('overflow', { overflows: E.overflows });
  }

  function collect(s, h, tx, ty) {
    var E = s.endless;
    var ch = tileAt(s, tx, ty);
    if (ch === '.') {
      E.chain += 1;
      if (E.chain > E.bestChain) E.bestChain = E.chain;
      var value = 10 * (1 + Math.floor((E.chain - 1) / 64));
      setTile(s, tx, ty, ' ');
      s.bitsEaten += 1;
      s.score += value;
      h.emit('bit', { value: value, chain: E.chain, tileX: tx, tileY: ty });
      h.sfx('bit');
      if (E.chain >= 256) overflow(s, h);
    } else if (ch === 'o') {
      setTile(s, tx, ty, ' ');
      s.score += 50;
      h.emit('core', { tileX: tx, tileY: ty });
      h.sfx('core');
      startOverload(s);
    } else if (ch === 'P') {
      // Power-up activation is milestone 18; the pickup is removed for now.
      setTile(s, tx, ty, ' ');
      for (var i = 0; i < E.pickups.length; i++) {
        var pk = E.pickups[i];
        if (pk.alive && pk.x === tx && pk.y === ty) { pk.alive = false; break; }
      }
    }
  }

  function kill(s, h, cause) {
    s.lives = 0;
    h.emit('death', { cause: cause, lives: 0 });
    h.sfx('death');
    endOverload(s);
    s.overload.chainIndex = 0;
    h.setPhase('dying');
  }

  // One `playing` tick of the endless game (order of 14.4).
  function tick(s, h) {
    var E = s.endless;
    var p = s.player;
    // (1) Spark moves and collects
    moveSpark(s);
    var tx = Math.round(p.x), ty = Math.round(p.y);
    if (tx !== E.prevTX || ty !== E.prevTY) {
      if (tileAt(s, tx, ty) === ' ' && E.chain > 0) breakChain(s, h);
      E.prevTX = tx;
      E.prevTY = ty;
    }
    collect(s, h, tx, ty);
    updateDistance(s);
    // (2) and (3): drones arrive with milestone 15.
    // (4) overload timer
    if (s.overload.active) {
      s.overload.ticksLeft -= 1;
      s.overload.flashing = s.overload.ticksLeft <= 120;
      if (s.overload.ticksLeft <= 0) endOverload(s);
    }
    // (5) the glitch moves north and may touch Spark
    // v includes the catch-up multiplier (14.4) and is what glitchSpeed reports.
    var v = Math.min(6, 2 + 0.25 * Math.floor(E.playTicks / 600));
    if (E.glitchY - p.y > 20) v *= 3;
    E.glitchSpeed = v;
    if (!s.flags.freezeGlitch) {
      E.glitchY -= v / 60;
    }
    if (E.glitchY - p.y < 0.5) kill(s, h, 'glitch');
    // (6) discarding and generation
    discard(s);
    ensureChunks(s, h);
    E.playTicks += 1;
  }

  // Starts a new endless game in s (positions, world and counters; phase is set by the caller).
  function start(s, seed, opts, h) {
    s.endless = {
      seed: seed,
      gen: mulberry32(seed + 1000),
      rng: mulberry32(seed),
      chunks: [], grid: [], discardIdx: 0,
      glitchY: GLITCH_START, glitchSpeed: 2, playTicks: 0,
      distance: 0, chain: 0, bestChain: 0, overflows: 0,
      loadout: validLoadout(opts && opts.loadout),
      power: null, pickups: [], beam: [], fire: [],
      prevTX: START_X, prevTY: START_Y
    };
    s.player = { x: START_X, y: START_Y, dir: 'up', nextDir: null, moving: true, speed: 0 };
    ensureChunks(s, h);
  }

  function snapshot(s) {
    var E = s.endless;
    if (!E) return null;
    var live = E.glitchY + 2;
    return {
      chunks: E.chunks.slice(),
      topRow: topRowOf(E),
      bottomRow: Math.min(0, Math.floor(live)),
      glitchY: E.glitchY,
      glitchSpeed: E.glitchSpeed,
      playTicks: E.playTicks,
      distance: E.distance,
      bestDistance: s.bestDistance,
      chain: E.chain,
      bestChain: E.bestChain,
      overflows: E.overflows,
      loadout: E.loadout.slice(),
      power: E.power ? { type: E.power.type, ticksLeft: E.power.ticksLeft } : null,
      pickups: E.pickups.filter(function (pk) { return pk.alive && pk.y <= live; })
        .map(function (pk) { return { x: pk.x, y: pk.y, type: pk.type }; }),
      beam: [],
      fire: [],
      viewTop: s.player.y - 20
    };
  }

  // Debug helpers (section 14.10). A move made by debug is not a tile change.
  function setPlayer(s, h, tx, ty, dir) {
    var p = s.player;
    p.x = Math.round(tx);
    p.y = Math.round(ty);
    if (DIRS.hasOwnProperty(dir)) p.dir = dir;
    p.nextDir = null;
    p.moving = true;
    ensureChunks(s, h);
    s.endless.prevTX = p.x;
    s.endless.prevTY = p.y;
    updateDistance(s);
  }
  function setGlitch(s, y) {
    if (typeof y === 'number' && isFinite(y)) s.endless.glitchY = y;
  }
  function setChain(s, n) {
    var E = s.endless;
    E.chain = Math.max(0, Math.floor(Number(n) || 0));
    if (E.chain > E.bestChain) E.bestChain = E.chain;
  }

  window.SparkEndless = {
    start: start,
    tick: tick,
    tileAt: tileAt,
    snapshot: snapshot,
    setPlayer: setPlayer,
    setGlitch: setGlitch,
    setChain: setChain,
    TEMPLATES: TEMPLATES,
    POWER_TYPES: POWER_TYPES
  };
})();
