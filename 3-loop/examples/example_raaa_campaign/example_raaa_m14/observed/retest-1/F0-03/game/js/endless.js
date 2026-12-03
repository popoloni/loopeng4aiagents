/* SPARK RUN — OVERFLOW: the endless mode (SPEC section 14). Own simulation; no DOM, no wall-clock time. */
(function () {
  'use strict';

  var W = 27;
  var CHUNK_ROWS = 16;
  var EPS = 1e-6;
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  var OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
  var START_X = 13, START_Y = -2;
  var SPARK_SPEED = 7.5;
  var SPARK_SPEED_OVERLOAD = 8.0;
  var OVERLOAD_TICKS = 360;
  var READY_TICKS = 120;
  var DYING_TICKS = 90;
  var GLITCH_START = 6;
  var POWER_TYPES = ['laser', 'freeze', 'bomb', 'stealth', 'fire', 'magnet'];
  var DEFAULT_LOADOUT = ['laser', 'freeze', 'bomb'];
  var TEMPLATE_CHOICES = 'ABCDEF';
  var DRONE_MARKERS = 'HLZFW';

  // Chunk templates (SPEC 14.11), row 0 first.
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

  // SPEC 14.2: mulberry32 exactly as written there.
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function isInt(v) { return Math.abs(v - Math.round(v)) < EPS; }
  function onCentre(e) { return isInt(e.x) && isInt(e.y); }
  function walkable(ch) { return ch === '.' || ch === 'o' || ch === ' ' || ch === 'P'; }

  // Distance to the next tile centre in the entity's direction (as classic 5.5).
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

  function validLoadout(l) {
    if (!Array.isArray(l) || l.length !== 3) return DEFAULT_LOADOUT.slice();
    for (var i = 0; i < 3; i++) {
      if (POWER_TYPES.indexOf(l[i]) < 0) return DEFAULT_LOADOUT.slice();
      if (l.indexOf(l[i]) !== i) return DEFAULT_LOADOUT.slice();
    }
    return l.slice();
  }

  function createEndless(hooks) {
    hooks = hooks || {};
    // Audio state is shared with the classic game (same object), so mute and sound settings carry over.
    var audio = hooks.audio || { available: false, muted: false, lastSfx: null };
    var s = null;

    function emit(type, details) {
      var ev = { tick: s.tick, type: type };
      if (details) for (var k in details) ev[k] = details[k];
      s.events.push(ev);
      if (s.events.length > 50) s.events.splice(0, s.events.length - 50);
      if (hooks.onEvent) { try { hooks.onEvent(type, ev); } catch (e) { /* ignore */ } }
    }
    function sfx(name) {
      audio.lastSfx = name;
      if (hooks.onSfx) { try { hooks.onSfx(name, audio.muted); } catch (e) { /* ignore */ } }
    }
    function setPhase(p) {
      var prev = s.phase;
      s.phase = p;
      s.phaseTicks = 0;
      emit('phase', { phase: p });
      if (hooks.onPhase) { try { hooks.onPhase(p, prev, s); } catch (e) { /* ignore */ } }
    }
    function addScore(n) {
      s.score += n;
      if (s.score > s.highScore) s.highScore = s.score;
    }

    // ---- world ----
    function topRow() {
      var n = s.chunks.length;
      return n ? -CHUNK_ROWS * (n - 1) - 15 : 1;
    }
    function tileAt(x, y) {
      if (!s) return null;
      if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
      if (x < 0 || x >= W || y > 0) return null;
      if (y > s.glitchY + 2) return null; // discarded row
      var j = Math.floor(-y / CHUNK_ROWS);
      var chunk = s.chunks[j];
      if (!chunk) return null;
      return chunk.rows[y + CHUNK_ROWS * j + 15][x];
    }
    function setTile(x, y, ch) {
      var j = Math.floor(-y / CHUNK_ROWS);
      s.chunks[j].rows[y + CHUNK_ROWS * j + 15][x] = ch;
    }
    function generateChunk() {
      var j = s.chunks.length;
      var template = j === 0 ? 'S' : TEMPLATE_CHOICES.charAt(Math.floor(s.gen() * 6));
      var src = TEMPLATES[template];
      var rows = [], pickups = [];
      for (var i = 0; i < CHUNK_ROWS; i++) {
        var row = src[i].split('');
        var y = -CHUNK_ROWS * j - 15 + i;
        for (var c = 0; c < W; c++) {
          var ch = row[c];
          if (DRONE_MARKERS.indexOf(ch) >= 0) row[c] = '.';
          else if (ch === 'P') pickups.push({ x: c, y: y, type: s.loadout[(j + pickups.length) % 3] });
        }
        rows.push(row);
      }
      s.chunks.push({ template: template, rows: rows, pickups: pickups });
      emit('chunk', { index: j, template: template });
    }
    function ensureChunks() {
      var guard = 0;
      while (topRow() > s.player.y - 40 && guard++ < 1000) generateChunk();
    }
    function listPickups() {
      var out = [];
      s.chunks.forEach(function (c) {
        c.pickups.forEach(function (p) {
          if (tileAt(p.x, p.y) === 'P') out.push({ x: p.x, y: p.y, type: p.type });
        });
      });
      return out;
    }

    // ---- Spark ----
    function tileXNow() { return Math.round(s.player.x); }
    function tileYNow() { return Math.round(s.player.y); }
    function neighbourWalkable(dir) {
      var v = DIRS[dir];
      return walkable(tileAt(tileXNow() + v[0], tileYNow() + v[1]));
    }
    function snapPlayer() {
      var p = s.player;
      if (isInt(p.x)) p.x = Math.round(p.x);
      if (isInt(p.y)) p.y = Math.round(p.y);
    }
    function sparkSpeed() { return s.overload.active ? SPARK_SPEED_OVERLOAD : SPARK_SPEED; }
    function moveSpark() {
      var p = s.player;
      if (p.nextDir && p.nextDir === OPP[p.dir] && !onCentre(p)) {
        p.dir = p.nextDir; p.nextDir = null; p.moving = true;
      }
      var dist = sparkSpeed() / 60;
      var guard = 0;
      while (dist > EPS && guard++ < 8) {
        var step;
        if (onCentre(p)) {
          snapPlayer();
          if (p.nextDir && neighbourWalkable(p.nextDir)) {
            p.dir = p.nextDir; p.nextDir = null; p.moving = true;
          } else if (neighbourWalkable(p.dir)) {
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
        snapPlayer();
        dist -= step;
      }
    }

    // ---- collecting, chains, overload ----
    function eatBit(x, y) {
      s.chain += 1;
      if (s.chain > s.bestChain) s.bestChain = s.chain;
      var value = 10 * (1 + Math.floor((s.chain - 1) / 64));
      setTile(x, y, ' ');
      s.bitsEaten += 1;
      addScore(value);
      emit('bit', { value: value, chain: s.chain });
      sfx('bit');
      if (s.chain >= 256) {
        emit('overflow', {});
        s.overflows += 1;
        s.chain = 0;
      }
    }
    function eatCore(x, y) {
      setTile(x, y, ' ');
      addScore(50);
      emit('core', {});
      sfx('core');
      s.overload = { active: true, ticksLeft: OVERLOAD_TICKS, flashing: OVERLOAD_TICKS <= 120, chainIndex: 0 };
    }
    function endOverload() {
      s.overload = { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 };
    }
    // SPEC 14.4: the glitch speed v (tiles/s) of this playing tick; x3 while it is far behind Spark.
    function glitchVelocity() {
      var v = Math.min(6, 2 + 0.25 * Math.floor(s.playTicks / 600));
      if (s.glitchY - s.player.y > 20) v *= 3;
      return v;
    }
    function moveGlitch() {
      var v = glitchVelocity();
      s.glitchSpeed = v;
      if (!s.flags.freezeGlitch) s.glitchY -= v / 60;
    }
    function removeGlitchedDrones() {
      s.drones = s.drones.filter(function (d) {
        if (s.glitchY - d.y < 0.5) {
          emit('droneLost', { id: d.id });
          return false;
        }
        return true;
      });
    }
    function updateDistance() {
      var d = Math.max(0, -2 - tileYNow()); // SPEC 14.3
      if (d > s.distance) s.distance = d;
      if (s.distance > s.bestDistance) s.bestDistance = s.distance;
    }
    function die(cause) {
      if (s.phase === 'dying' || s.phase === 'gameOver') return;
      s.lives = 0;
      emit('death', { cause: cause });
      sfx('death');
      endOverload();
      setPhase('dying');
    }

    // ---- ticks ----
    function playingTick() {
      moveSpark();
      var tx = tileXNow(), ty = tileYNow();
      var key = tx + ',' + ty;
      if (key !== s.lastKey) {
        s.lastKey = key;
        if (s.chain > 0 && tileAt(tx, ty) === ' ') {
          emit('chainBroken', { length: s.chain });
          s.chain = 0;
        }
      }
      var ch = tileAt(tx, ty);
      if (ch === '.') eatBit(tx, ty);
      else if (ch === 'o') eatCore(tx, ty);
      if (s.overload.active) {
        s.overload.ticksLeft -= 1;
        s.overload.flashing = s.overload.ticksLeft <= 120;
        if (s.overload.ticksLeft <= 0) endOverload();
      }
      updateDistance();
      // (5) the glitch moves, then its contacts
      moveGlitch();
      if (s.glitchY - s.player.y < 0.5) {
        s.playTicks += 1;
        die('glitch');
        return;
      }
      removeGlitchedDrones();
      // (6) discarding (tileAt reads glitchY) and generation
      ensureChunks();
      s.playTicks += 1;
    }
    function tickOnce() {
      s.tick += 1;
      if (s.phase === 'ready') {
        s.phaseTicks += 1;
        if (s.phaseTicks >= READY_TICKS) setPhase('playing');
      } else if (s.phase === 'playing') {
        playingTick();
      } else if (s.phase === 'dying') {
        s.phaseTicks += 1;
        if (s.phaseTicks >= DYING_TICKS) setPhase('gameOver');
      }
      ensureChunks();
    }

    // ---- public API ----
    function newState(opts) {
      var seed = (typeof opts.seed === 'number' && isFinite(opts.seed)) ? opts.seed : 1;
      var score = (typeof opts.score === 'number' && isFinite(opts.score)) ? Math.max(0, Math.floor(opts.score)) : 0;
      var st = {
        seed: seed,
        gen: mulberry32(seed + 1000),   // chunk templates (14.2)
        rng: mulberry32(seed),          // frightened drones (14.5)
        phase: opts.phase === 'playing' ? 'playing' : (opts.phase === 'title' ? 'title' : 'ready'),
        drones: [],                     // endless drones (SPEC 14.5; spawned from M15 on)
        phaseTicks: 0,
        tick: 0,
        lives: 1,
        level: 1,
        audio: audio,
        score: score, highScore: score,
        bitsEaten: 0,
        chain: 0, bestChain: 0, overflows: 0,
        chunks: [],
        glitchY: GLITCH_START, glitchSpeed: 2, playTicks: 0,
        distance: 0, bestDistance: 0,
        loadout: validLoadout(opts.loadout),
        player: { x: START_X, y: START_Y, dir: 'up', nextDir: null, moving: true },
        overload: { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 },
        events: [],
        flags: { invulnerable: false, freezeDrones: false, freezeGlitch: false },
        lastKey: START_X + ',' + START_Y
      };
      return st;
    }

    function reset(opts) {
      opts = opts || {};
      audio.lastSfx = null;
      s = newState(opts);
      ensureChunks();
      return getState();
    }
    function step(n) {
      if (n === undefined || n === null) n = 1;
      n = Math.max(0, Math.floor(Number(n) || 0));
      if (!s) return null;
      for (var i = 0; i < n; i++) tickOnce();
      return getState();
    }
    function input(dir) {
      if (!s) return;
      if (dir === null || dir === undefined) { s.player.nextDir = null; return; }
      if (DIRS.hasOwnProperty(dir)) s.player.nextDir = dir;
    }
    function togglePause() {
      if (!s) return;
      if (s.phase === 'playing') setPhase('paused');
      else if (s.phase === 'paused') setPhase('playing');
    }
    function key(code) {
      switch (code) {
        case 'ArrowUp': case 'KeyW': input('up'); break;
        case 'ArrowDown': case 'KeyS': input('down'); break;
        case 'ArrowLeft': case 'KeyA': input('left'); break;
        case 'ArrowRight': case 'KeyD': input('right'); break;
        case 'KeyP': case 'Escape': togglePause(); break;
        case 'KeyM': if (hooks.toggleMute) hooks.toggleMute(); break;
        default: break;
      }
    }

    function getState() {
      if (!s) return null;
      var p = s.player;
      return {
        phase: s.phase,
        tick: s.tick,
        level: 1, score: s.score, highScore: s.highScore, lives: s.lives,
        extraLifeAwarded: false,
        bitsEaten: s.bitsEaten,
        bitsRemaining: -1,
        maze: { width: W, height: null, tiles: [] },
        player: {
          x: p.x, y: p.y, tileX: tileXNow(), tileY: tileYNow(),
          dir: p.dir, nextDir: p.nextDir, moving: p.moving,
          speed: p.moving ? sparkSpeed() : 0
        },
        drones: s.drones.map(function (d) { return JSON.parse(JSON.stringify(d)); }),
        mode: 'chase',
        modeTicksLeft: -1,
        overload: {
          active: s.overload.active, ticksLeft: s.overload.ticksLeft,
          flashing: s.overload.flashing, chainIndex: s.overload.chainIndex
        },
        bonus: null,
        audio: { available: !!audio.available, muted: !!audio.muted, lastSfx: audio.lastSfx },
        reducedMotion: !!(hooks.reducedMotion && hooks.reducedMotion()),
        events: s.events.map(function (e) { return JSON.parse(JSON.stringify(e)); }),
        gameMode: 'endless',
        endless: {
          chunks: s.chunks.map(function (c) { return c.template; }),
          topRow: topRow(),
          bottomRow: Math.min(0, Math.floor(s.glitchY + 2)),
          glitchY: s.glitchY,
          glitchSpeed: s.glitchSpeed,
          playTicks: s.playTicks,
          distance: s.distance,
          bestDistance: s.bestDistance,
          chain: s.chain,
          bestChain: s.bestChain,
          overflows: s.overflows,
          loadout: s.loadout.slice(),
          power: null,
          pickups: listPickups(),
          beam: [],
          fire: [],
          viewTop: p.y - 20
        }
      };
    }

    var debug = {
      setPlayer: function (tx, ty, dir) {
        if (!s) return;
        var p = s.player;
        p.x = Math.round(Number(tx)); p.y = Math.round(Number(ty));
        if (DIRS.hasOwnProperty(dir)) p.dir = dir;
        p.nextDir = null;
        p.moving = true;
        s.lastKey = tileXNow() + ',' + tileYNow(); // placing Spark is not a tile change
        ensureChunks();
      },
      setScore: function (n) {
        if (!s) return;
        s.score = Math.floor(Number(n) || 0);
        if (s.score > s.highScore) s.highScore = s.score;
      },
      setFlags: function (flags) {
        if (!s || !flags) return;
        if ('invulnerable' in flags) s.flags.invulnerable = !!flags.invulnerable;
        if ('freezeDrones' in flags) s.flags.freezeDrones = !!flags.freezeDrones;
        if ('freezeGlitch' in flags) s.flags.freezeGlitch = !!flags.freezeGlitch;
      },
      kill: function () { if (s) die('drone'); },
      clearDrones: function () { if (s) s.drones = []; }, // destroys all drones: no events, no score (SPEC 14.10)
      setChain: function (n) {
        if (!s) return;
        s.chain = Math.max(0, Math.floor(Number(n) || 0));
        if (s.chain > s.bestChain) s.bestChain = s.chain;
      },
      setGlitch: function (y) {
        if (!s) return;
        var v = Number(y);
        if (isFinite(v)) s.glitchY = v;
      }
    };

    return {
      get s() { return s; },
      reset: reset,
      step: step,
      input: input,
      key: key,
      getState: getState,
      debug: debug,
      togglePause: togglePause,
      tileAt: tileAt,
      TEMPLATES: TEMPLATES
    };
  }

  window.SparkEndless = { create: createEndless };
})();
