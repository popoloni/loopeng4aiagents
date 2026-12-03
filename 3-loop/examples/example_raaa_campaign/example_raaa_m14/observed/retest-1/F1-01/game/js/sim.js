/* SPARK RUN — simulation (no DOM, no wall-clock time). */
(function () {
  'use strict';

  var MAZE = [
    '###########################',
    '#............#............#',
    '#o###.######.#.######.###o#',
    '#.###.######.#.######.###.#',
    '#.........................#',
    '#.###.###.#######.###.###.#',
    '#.###.###.#######.###.###.#',
    '#.....###.........###.....#',
    '#####.#######.#######.#####',
    '#####.#######.#######.#####',
    '#####.###         ###.#####',
    '#####.### ###-### ###.#####',
    '#####.### #=====# ###.#####',
    '          #=====#          ',
    '#####.### #=====# ###.#####',
    '#####.### ####### ###.#####',
    '#####.###         ###.#####',
    '#####.#######.#######.#####',
    '#####.#######.#######.#####',
    '#.........................#',
    '#.###.###.#######.###.###.#',
    '#.###.###.#######.###.###.#',
    '#o....###.... ....###....o#',
    '###.#.###.#######.###.#.###',
    '###.#.###.#######.###.#.###',
    '#.....###.........###.....#',
    '#.###.###.#######.###.###.#',
    '#.........................#',
    '###########################'
  ];
  var W = 27, H = 29;
  var EPS = 1e-6;
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  var OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
  var ORDER = ['up', 'left', 'down', 'right'];
  var NAMES = ['hunter', 'scout', 'pincer', 'drifter'];
  var START = {
    hunter: { x: 13, y: 10, dir: 'left', state: 'active' },
    scout: { x: 13, y: 13, dir: 'up', state: 'docked' },
    pincer: { x: 11, y: 13, dir: 'up', state: 'docked' },
    drifter: { x: 15, y: 13, dir: 'up', state: 'docked' }
  };
  var CORNERS = { hunter: [24, -2], scout: [2, -2], pincer: [26, 30], drifter: [0, 30] };
  var GATE_EXIT = [13, 10];
  var DOCK_CENTRE = [13, 13];
  var BONUS_TILE = [13, 16];
  var PLAYER_START = [13, 22];
  var CHAIN = [150, 300, 600, 1200];
  var LOST_LIFE_RELEASE = [60, 180, 300];
  var IDLE_LIMIT = 240;
  var PHASES = ['title', 'ready', 'playing', 'paused', 'dying', 'levelComplete', 'gameOver'];

  // ---- endless mode (section 14) ----
  var CHUNK_ROWS = 16;
  var ENDLESS_OVERLOAD = 360;
  var ENDLESS_START = [13, -2];
  var DEFAULT_LOADOUT = ['laser', 'freeze', 'bomb'];
  var POWER_KINDS = ['laser', 'freeze', 'bomb', 'stealth', 'fire', 'magnet'];
  var CHUNK_TEMPLATES = {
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
    a = a >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function speedTable(level) {
    if (level <= 1) return { spark: 7.5, sparkO: 8.0, drone: 7.0, fright: 4.5, tunnel: 3.5 };
    if (level <= 4) return { spark: 8.5, sparkO: 9.0, drone: 8.0, fright: 5.0, tunnel: 4.0 };
    return { spark: 9.0, sparkO: 9.0, drone: 8.5, fright: 5.5, tunnel: 4.5 };
  }
  function modeSchedule(level) {
    if (level <= 1) return [['scatter', 360], ['chase', 1320], ['scatter', 360], ['chase', 1320], ['scatter', 240], ['chase', -1]];
    if (level <= 4) return [['scatter', 300], ['chase', 1500], ['scatter', 300], ['chase', 1500], ['scatter', 180], ['chase', -1]];
    return [['scatter', 240], ['chase', 1800], ['scatter', 240], ['chase', -1]];
  }
  function overloadDuration(level) {
    if (level <= 1) return 420;
    if (level === 2) return 360;
    if (level === 3) return 300;
    if (level === 4) return 240;
    if (level === 5) return 180;
    if (level <= 8) return 120;
    return 60;
  }
  function releaseThresholds(level) {
    if (level <= 1) return [0, 30, 60];
    if (level === 2) return [0, 0, 40];
    return [0, 0, 0];
  }
  function bonusFor(level) {
    if (level <= 1) return ['Battery', 100];
    if (level === 2) return ['Capacitor', 300];
    if (level <= 4) return ['Resistor', 500];
    if (level <= 6) return ['Transistor', 700];
    if (level <= 8) return ['Diode', 1000];
    if (level <= 10) return ['Relay', 2000];
    if (level <= 12) return ['Coil', 3000];
    return ['Processor', 5000];
  }

  function wrapX(x) {
    x = x % W;
    if (x < 0) x += W;
    if (x >= W - EPS && x < W + EPS) x = 0;
    return x;
  }
  function wrapCol(c) { return ((c % W) + W) % W; }
  function isInt(v) { return Math.abs(v - Math.round(v)) < EPS; }
  function onCentre(e) { return isInt(e.x) && isInt(e.y); }
  function snap(e) {
    if (isInt(e.x)) e.x = Math.round(e.x);
    if (isInt(e.y)) e.y = Math.round(e.y);
    e.x = wrapX(e.x);
    if (isInt(e.x)) e.x = Math.round(e.x) % W;
  }
  function tileXOf(e) { return wrapCol(Math.round(e.x)); }
  function tileYOf(e) { return Math.round(e.y); }
  function round3(v) { return Math.round(v * 1000) / 1000; }

  function createSim(hooks) {
    hooks = hooks || {};
    var s = {
      seed: 1,
      phase: 'title',
      tick: 0,
      level: 1, score: 0, highScore: 0, lives: 3, extraLifeAwarded: false,
      bitsEaten: 0, bitsRemaining: 233,
      tiles: [],
      player: null,
      drones: [],
      mode: 'scatter', modeIndex: 0, modeTicksLeft: 360, modeFrozen: false,
      overload: { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 },
      bonus: null,
      audio: { available: true, muted: false, lastSfx: null },
      reducedMotion: false,
      events: [],
      flags: { invulnerable: false, freezeDrones: false, freezeGlitch: false },
      phaseTicks: 0,
      idleTimer: 0,
      lostLife: false,
      resumeTicks: 0,
      rng: mulberry32(1),
      gameMode: 'classic',
      endless: null,          // endless world (section 14) while gameMode === 'endless'
      bestDistanceStored: 0   // stored best distance; loaded/saved by the shell (14.9)
    };

    function emit(type, details) {
      var ev = { tick: s.tick, type: type };
      if (details) for (var k in details) ev[k] = details[k];
      s.events.push(ev);
      if (s.events.length > 50) s.events.splice(0, s.events.length - 50);
    }
    function sfx(name) {
      s.audio.lastSfx = name;
      if (hooks.onSfx) { try { hooks.onSfx(name, s.audio.muted); } catch (e) { /* ignore */ } }
    }
    function updateHigh() { if (s.score > s.highScore) s.highScore = s.score; }
    function setPhase(p) {
      var prev = s.phase;
      s.phase = p;
      s.phaseTicks = 0;
      emit('phase', { phase: p });
      if (p === 'gameOver') updateHigh();
      if (hooks.onPhase) { try { hooks.onPhase(p, prev, s); } catch (e) { /* ignore */ } }
    }
    function addScore(n) {
      s.score += n;
      if (s.gameMode === 'classic' && !s.extraLifeAwarded && s.score >= 10000) {
        s.extraLifeAwarded = true;
        s.lives += 1;
        emit('extraLife', { lives: s.lives });
        sfx('extraLife');
      }
      updateHigh();
    }

    function tileAt(c, r) {
      if (r < 0 || r >= H) return '#';
      return s.tiles[r][wrapCol(c)];
    }
    function mazeWalkable(ch) { return ch === '.' || ch === 'o' || ch === ' ' || ch === 'P'; }

    // ---- endless world (section 14.2) ----
    function topRowOf(E) { return -CHUNK_ROWS * E.chunks.length + 1; }
    function bottomRowOf(E) { return Math.min(0, Math.floor(E.glitchY + 2)); }
    // Tile of the endless world; null outside the world, in ungenerated or discarded rows.
    function endlessTile(x, y) {
      var E = s.endless;
      if (!E || !Number.isInteger(x) || !Number.isInteger(y)) return null;
      if (x < 0 || x >= W || y > 0 || y > E.glitchY + 2) return null;
      if (-y >= E.rows.length) return null;
      return E.rows[-y][x];
    }
    // Walkability source: the endless world or the classic maze.
    function cellAt(c, r) { return s.endless ? endlessTile(c, r) : tileAt(c, r); }
    function generateChunk(E) {
      var j = E.chunks.length;
      var template = j === 0 ? 'S' : 'ABCDEF'[Math.floor(E.gen() * 6)];
      E.chunks.push(template);
      var rows = CHUNK_TEMPLATES[template];
      var k = 0;
      for (var i = 0; i < CHUNK_ROWS; i++) {
        var y = -CHUNK_ROWS * j - 15 + i;
        var row = rows[i].split('');
        for (var c = 0; c < W; c++) {
          var ch = row[c];
          if (ch === 'H' || ch === 'L' || ch === 'Z' || ch === 'F' || ch === 'W') {
            row[c] = '.'; // drone markers become bits; drones are spawned in 14.5 (later milestone)
          } else if (ch === 'P') {
            E.pickupList.push({ x: c, y: y, type: E.loadout[(j + k) % 3] });
            k += 1;
          }
        }
        E.rows[-y] = row;
      }
      emit('chunk', { index: j, template: template });
    }
    // Generates chunks while topRow > player.y − 40 (14.2).
    function ensureChunks() {
      var E = s.endless;
      if (!E) return;
      while (topRowOf(E) > s.player.y - 40) generateChunk(E);
    }
    function updateDistance() {
      var E = s.endless;
      var d = Math.max(0, -2 - tileYOf(s.player));
      if (d > E.distance) E.distance = d;
      if (E.distance > E.bestDistance) E.bestDistance = E.distance;
    }
    function pickLoadout(v) {
      if (Array.isArray(v) && v.length === 3 && v.every(function (k) { return POWER_KINDS.indexOf(k) >= 0; }) &&
          new Set(v).size === 3) return v.slice();
      return DEFAULT_LOADOUT.slice();
    }
    function neighbourWalkable(e, dir) {
      var v = DIRS[dir];
      return mazeWalkable(cellAt(tileXOf(e) + v[0], tileYOf(e) + v[1]));
    }
    function moveBy(e, dir, step) {
      var v = DIRS[dir];
      e.x += v[0] * step;
      e.y += v[1] * step;
      snap(e);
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

    function restoreMaze() {
      s.tiles = MAZE.map(function (row) { return row.split(''); });
      s.bitsRemaining = 0;
      for (var r = 0; r < H; r++) for (var c = 0; c < W; c++) {
        var ch = s.tiles[r][c];
        if (ch === '.' || ch === 'o') s.bitsRemaining++;
      }
      s.bitsEaten = 0;
    }

    function restartSchedule() {
      if (s.modeFrozen) return;
      var sch = modeSchedule(s.level);
      s.modeIndex = 0;
      s.mode = sch[0][0];
      s.modeTicksLeft = sch[0][1];
    }

    function resetPositions() {
      s.player = { x: PLAYER_START[0], y: PLAYER_START[1], dir: 'left', nextDir: null, moving: true, speed: 0 };
      s.drones = NAMES.map(function (n) {
        var st = START[n];
        return { name: n, x: st.x, y: st.y, dir: st.dir, state: st.state, target: null, speed: 0 };
      });
      s.overload = { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 };
      s.bonus = null;
      s.idleTimer = 0;
      s.resumeTicks = 0;
      restartSchedule();
      refreshDerived();
    }

    // ---- speeds and targets ----
    function inTunnel(e) {
      var tx = tileXOf(e), ty = tileYOf(e);
      return ty === 13 && (tx <= 4 || tx >= 22);
    }
    function sparkSpeed() {
      var t = speedTable(s.level);
      return s.overload.active ? t.sparkO : t.spark;
    }
    function overdriveFactor() {
      if (s.bitsRemaining <= 10) return 1.10;
      if (s.bitsRemaining <= 20) return 1.05;
      return 1;
    }
    function droneSpeed(d) {
      var t = speedTable(s.level);
      switch (d.state) {
        case 'docked': return 0;
        case 'leaving': case 'entering': return 4.0;
        case 'returning': return 14.0;
        case 'frightened': return inTunnel(d) ? t.tunnel : t.fright;
        default:
          if (inTunnel(d)) return t.tunnel;
          if (d.name === 'hunter') return round3(t.drone * overdriveFactor());
          return t.drone;
      }
    }
    function hunterOverdrive(d) {
      return d.name === 'hunter' && d.state === 'active' && s.bitsRemaining <= 20;
    }
    function chaseTarget(d) {
      var p = s.player;
      var hx = tileXOf(p), hy = tileYOf(p);
      var v = DIRS[p.dir];
      switch (d.name) {
        case 'hunter': return { x: hx, y: hy };
        case 'scout': return { x: hx + 4 * v[0], y: hy + 4 * v[1] };
        case 'pincer': {
          var h = s.drones[0];
          return { x: 2 * hx - tileXOf(h), y: 2 * hy - tileYOf(h) };
        }
        default: {
          var dx = tileXOf(d) - hx, dy = tileYOf(d) - hy;
          if (Math.sqrt(dx * dx + dy * dy) > 6) return { x: hx, y: hy };
          return { x: CORNERS.drifter[0], y: CORNERS.drifter[1] };
        }
      }
    }
    function computeTarget(d) {
      if (d.state === 'returning') return { x: GATE_EXIT[0], y: GATE_EXIT[1] };
      if (d.state !== 'active') return null;
      if (s.mode === 'chase' || hunterOverdrive(d)) return chaseTarget(d);
      var c = CORNERS[d.name];
      return { x: c[0], y: c[1] };
    }
    function refreshDerived() {
      if (!s.player) return;
      for (var i = 0; i < s.drones.length; i++) {
        var d = s.drones[i];
        d.target = computeTarget(d);
        d.speed = droneSpeed(d);
      }
      s.player.speed = s.player.moving ? sparkSpeed() : 0;
    }

    // ---- collectibles ----
    function removeCollectible(c, r) {
      s.tiles[r][c] = ' ';
      s.bitsEaten += 1;
      s.bitsRemaining -= 1;
      s.idleTimer = 0;
      if (s.bitsEaten === 60 || s.bitsEaten === 150) {
        var b = bonusFor(s.level);
        s.bonus = { name: b[0], value: b[1], tileX: BONUS_TILE[0], tileY: BONUS_TILE[1], ticksLeft: 540 };
        emit('bonusSpawn', { name: b[0], value: b[1] });
      }
    }
    function checkLevelComplete() {
      if (s.bitsRemaining <= 0 && s.phase !== 'levelComplete') {
        s.bonus = null;
        endOverload();
        emit('levelComplete', { level: s.level });
        sfx('levelComplete');
        setPhase('levelComplete');
        return true;
      }
      return false;
    }
    function startOverload() {
      s.overload.active = true;
      s.overload.ticksLeft = s.endless ? ENDLESS_OVERLOAD : overloadDuration(s.level);
      s.overload.flashing = s.overload.ticksLeft <= 120;
      s.overload.chainIndex = 0;
      s.drones.forEach(function (d) {
        if (d.state === 'active' || d.state === 'frightened') {
          d.state = 'frightened';
          d.dir = OPP[d.dir];
          d.reversed = true;
        }
      });
    }
    function endOverload() {
      s.overload.active = false;
      s.overload.ticksLeft = 0;
      s.overload.flashing = false;
      s.drones.forEach(function (d) { if (d.state === 'frightened') d.state = 'active'; });
    }
    function sparkEat() {
      var p = s.player;
      var tx = tileXOf(p), ty = tileYOf(p);
      var ch = s.tiles[ty] && s.tiles[ty][tx];
      if (ch === '.') {
        removeCollectible(tx, ty);
        addScore(10);
        emit('bit', { tileX: tx, tileY: ty });
        sfx('bit');
      } else if (ch === 'o') {
        removeCollectible(tx, ty);
        addScore(50);
        emit('core', { tileX: tx, tileY: ty });
        sfx('core');
        startOverload();
      }
      if (s.bonus && tx === s.bonus.tileX && ty === s.bonus.tileY) {
        var b = s.bonus;
        s.bonus = null;
        addScore(b.value);
        emit('bonusEaten', { name: b.name, value: b.value });
        sfx('bonus');
      }
      return checkLevelComplete();
    }

    // ---- movement ----
    function updateSpark() {
      var p = s.player;
      if (p.nextDir && p.nextDir === OPP[p.dir] && !onCentre(p)) {
        p.dir = p.nextDir;
        p.nextDir = null;
        p.moving = true;
      }
      var dist = sparkSpeed() / 60;
      var guard = 0;
      while (dist > EPS && guard++ < 8) {
        var step;
        if (onCentre(p)) {
          snap(p);
          if (p.nextDir && neighbourWalkable(p, p.nextDir)) {
            p.dir = p.nextDir;
            p.nextDir = null;
            p.moving = true;
          } else if (neighbourWalkable(p, p.dir)) {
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
        moveBy(p, p.dir, step);
        dist -= step;
      }
    }

    function chooseDir(d) {
      var tx = tileXOf(d), ty = tileYOf(d);
      var cands = [];
      for (var i = 0; i < 4; i++) {
        var k = ORDER[i];
        if (k === OPP[d.dir]) continue;
        var v = DIRS[k];
        if (mazeWalkable(tileAt(tx + v[0], ty + v[1]))) cands.push(k);
      }
      if (!cands.length) return OPP[d.dir];
      if (d.state === 'frightened') return cands[Math.floor(s.rng() * cands.length)];
      var t = computeTarget(d) || { x: tx, y: ty };
      d.target = t;
      var best = cands[0], bestD = Infinity;
      for (var j = 0; j < cands.length; j++) {
        var vv = DIRS[cands[j]];
        var nx = wrapCol(tx + vv[0]), ny = ty + vv[1];
        var dd = (nx - t.x) * (nx - t.x) + (ny - t.y) * (ny - t.y);
        if (dd < bestD) { bestD = dd; best = cands[j]; }
      }
      return best;
    }

    function updateDrone(d) {
      var dist = droneSpeed(d) / 60;
      var guard = 0;
      while (dist > EPS && guard++ < 10) {
        var step;
        if (d.state === 'docked') return;
        if (d.state === 'leaving') {
          if (Math.abs(d.x - DOCK_CENTRE[0]) > EPS) {
            d.dir = d.x < DOCK_CENTRE[0] ? 'right' : 'left';
            step = Math.min(dist, Math.abs(DOCK_CENTRE[0] - d.x));
          } else {
            d.x = DOCK_CENTRE[0];
            if (Math.abs(d.y - GATE_EXIT[1]) <= EPS) {
              d.y = GATE_EXIT[1]; d.state = 'active'; d.dir = 'left';
              return;
            }
            d.dir = d.y > GATE_EXIT[1] ? 'up' : 'down';
            step = Math.min(dist, Math.abs(d.y - GATE_EXIT[1]));
          }
          moveBy(d, d.dir, step);
          dist -= step;
          if (Math.abs(d.x - GATE_EXIT[0]) <= EPS && Math.abs(d.y - GATE_EXIT[1]) <= EPS) {
            d.x = GATE_EXIT[0]; d.y = GATE_EXIT[1]; d.state = 'active'; d.dir = 'left';
            return;
          }
          continue;
        }
        if (d.state === 'entering') {
          d.x = DOCK_CENTRE[0];
          d.dir = d.y < DOCK_CENTRE[1] ? 'down' : 'up';
          step = Math.min(dist, Math.abs(DOCK_CENTRE[1] - d.y));
          moveBy(d, d.dir, step);
          dist -= step;
          if (Math.abs(d.y - DOCK_CENTRE[1]) <= EPS) {
            d.y = DOCK_CENTRE[1]; d.state = 'leaving'; d.dir = 'up';
          }
          continue;
        }
        // active, frightened, returning
        if (onCentre(d)) {
          snap(d);
          if (d.state === 'returning' && tileXOf(d) === GATE_EXIT[0] && tileYOf(d) === GATE_EXIT[1]) {
            d.state = 'entering';
            d.dir = 'down';
            continue;
          }
          if (!(d.reversed && mazeWalkable(tileAt(tileXOf(d) + DIRS[d.dir][0], tileYOf(d) + DIRS[d.dir][1])))) {
            d.dir = chooseDir(d);
          } // else: a forced reversal (mode switch / overload) carries through this centre
          d.reversed = false;
          step = Math.min(dist, 1);
        } else {
          step = Math.min(dist, distToCentre(d));
        }
        moveBy(d, d.dir, step);
        dist -= step;
      }
    }

    // ---- release ----
    function release(d) {
      d.state = 'leaving';
      s.idleTimer = 0;
    }
    function releaseCheck() {
      var thr = releaseThresholds(s.level);
      for (var i = 0; i < 3; i++) {
        var d = s.drones[i + 1];
        if (d.state !== 'docked') continue;
        var ok = s.lostLife ? s.resumeTicks >= LOST_LIFE_RELEASE[i] : s.bitsEaten >= thr[i];
        if (ok) { release(d); continue; }
        break;
      }
      if (s.idleTimer >= IDLE_LIMIT) {
        for (var j = 1; j < 4; j++) {
          if (s.drones[j].state === 'docked') { release(s.drones[j]); break; }
        }
      }
    }

    // ---- mode schedule ----
    function scheduleTick() {
      if (s.modeFrozen || s.modeTicksLeft < 0) return;
      s.modeTicksLeft -= 1;
      if (s.modeTicksLeft <= 0) {
        var sch = modeSchedule(s.level);
        s.modeIndex = Math.min(s.modeIndex + 1, sch.length - 1);
        s.mode = sch[s.modeIndex][0];
        s.modeTicksLeft = sch[s.modeIndex][1];
        emit('modeChange', { mode: s.mode });
        s.drones.forEach(function (d) { if (d.state === 'active') { d.dir = OPP[d.dir]; d.reversed = true; } });
      }
    }

    // ---- collisions ----
    function die(cause) {
      // the glitch ends the game outright (14.4): lives 0 whatever the count
      s.lives = cause === 'glitch' ? 0 : s.lives - 1;
      emit('death', cause ? { lives: s.lives, cause: cause } : { lives: s.lives });
      sfx('death');
      endOverload();
      s.overload.chainIndex = 0;
      s.bonus = null;
      setPhase('dying');
    }
    function checkCollisions() {
      var p = s.player;
      var ptx = tileXOf(p), pty = tileYOf(p);
      for (var i = 0; i < 4; i++) {
        var d = s.drones[i];
        var dx = Math.abs(p.x - d.x); dx = Math.min(dx, W - dx);
        var dy = p.y - d.y;
        var hit = (ptx === tileXOf(d) && pty === tileYOf(d)) || (dx * dx + dy * dy < 0.36);
        if (!hit) continue;
        if (d.state === 'active') {
          if (!s.flags.invulnerable) { die(); return; }
        } else if (d.state === 'frightened') {
          var pts = CHAIN[Math.min(s.overload.chainIndex, CHAIN.length - 1)];
          d.state = 'returning';
          s.overload.chainIndex += 1;
          addScore(pts);
          emit('droneEaten', { name: d.name, points: pts });
          sfx('droneEaten');
        }
      }
    }

    // ---- endless tick (section 14.3–14.6; drones and glitch come in later milestones) ----
    function endlessEat(tx, ty) {
      var E = s.endless;
      var ch = endlessTile(tx, ty);
      if (ch === '.') {
        E.chain += 1;
        E.bestChain = Math.max(E.bestChain, E.chain);
        var value = 10 * (1 + Math.floor((E.chain - 1) / 64));
        E.rows[-ty][tx] = ' ';
        s.bitsEaten += 1;
        addScore(value);
        emit('bit', { tileX: tx, tileY: ty, value: value, chain: E.chain });
        sfx('bit');
      } else if (ch === 'o') {
        E.rows[-ty][tx] = ' ';
        addScore(50);
        emit('core', { tileX: tx, tileY: ty });
        sfx('core');
        startOverload();
      }
    }
    function endlessPlayingTick() {
      var E = s.endless;
      // (1) Spark moves and collects
      updateSpark();
      var tx = tileXOf(s.player), ty = tileYOf(s.player);
      if (tx !== E.lastX || ty !== E.lastY) {
        E.lastX = tx; E.lastY = ty;
        if (endlessTile(tx, ty) === ' ' && E.chain > 0) {
          emit('chainBroken', { length: E.chain });
          E.chain = 0;
        }
      }
      endlessEat(tx, ty);
      updateDistance();
      // (2)–(3) drones: none yet
      // (4) overload countdown
      if (s.overload.active) {
        s.overload.ticksLeft -= 1;
        s.overload.flashing = s.overload.ticksLeft <= 120;
        if (s.overload.ticksLeft <= 0) endOverload();
      }
      // (5) glitch: moves north at its schedule speed (14.4), then touches Spark or drones
      // playTicks counts the playing ticks before this one (14.4): 2.25 applies from the 601st tick on
      var v = Math.min(6, 2 + 0.25 * Math.floor(E.playTicks / 600));
      if (E.glitchY - s.player.y > 20) v *= 3; // catch-up
      E.glitchSpeed = v;
      if (!s.flags.freezeGlitch) E.glitchY -= v / 60;
      // (6) discarding is implied by endlessTile (rows south of glitchY + 2 are null); generation runs in tickOnce
      E.playTicks += 1;
      for (var i = s.drones.length - 1; i >= 0; i--) {
        if (E.glitchY - s.drones[i].y < 0.5) {
          emit('droneLost', { id: s.drones[i].id });
          s.drones.splice(i, 1);
        }
      }
      if (E.glitchY - s.player.y < 0.5) die('glitch');
    }

    // ---- tick ----
    function playingTick() {
      s.idleTimer += 1;
      s.resumeTicks += 1;
      // overload countdown
      if (s.overload.active) {
        s.overload.ticksLeft -= 1;
        s.overload.flashing = s.overload.ticksLeft <= 120;
        if (s.overload.ticksLeft <= 0) endOverload();
      } else {
        scheduleTick();
      }
      // bonus countdown
      if (s.bonus) {
        s.bonus.ticksLeft -= 1;
        if (s.bonus.ticksLeft <= 0) {
          emit('bonusExpired', { name: s.bonus.name });
          s.bonus = null;
        }
      }
      updateSpark();
      if (sparkEat()) return;
      if (!s.flags.freezeDrones) releaseCheck();
      refreshDerived();
      if (!s.flags.freezeDrones) {
        for (var i = 0; i < 4; i++) updateDrone(s.drones[i]);
      }
      checkCollisions();
    }

    function tickOnce() {
      s.tick += 1;
      switch (s.phase) {
        case 'ready':
          s.phaseTicks += 1;
          if (s.phaseTicks >= 120) {
            s.idleTimer = 0;
            s.resumeTicks = 0;
            setPhase('playing');
          }
          break;
        case 'playing':
          if (s.endless) endlessPlayingTick();
          else playingTick();
          break;
        case 'dying':
          s.phaseTicks += 1;
          if (s.phaseTicks >= 90) {
            if (s.lives > 0) {
              s.lostLife = true;
              resetPositions();
              setPhase('ready');
            } else {
              setPhase('gameOver');
            }
          }
          break;
        case 'levelComplete':
          s.phaseTicks += 1;
          if (s.phaseTicks >= 120) {
            s.level += 1;
            s.lostLife = false;
            restoreMaze();
            resetPositions();
            setPhase('ready');
          }
          break;
        default:
          break;
      }
      refreshDerived();
      ensureChunks();
      if (hooks.onTick) hooks.onTick(s);
    }

    // ---- endless start (section 14.1) ----
    function startEndless(opts) {
      s.endless = {
        gen: mulberry32(s.seed + 1000),
        chunks: [],          // template letter of each generated chunk
        rows: [],            // rows[-y] = generated tiles of world row y (eaten tiles become ' ')
        pickupList: [],      // [{ x, y, type }] in generation order
        lastX: ENDLESS_START[0], lastY: ENDLESS_START[1],
        glitchY: 6, glitchSpeed: 2, playTicks: 0,
        distance: 0, bestDistance: s.bestDistanceStored,
        chain: 0, bestChain: 0, overflows: 0,
        loadout: pickLoadout(opts.loadout),
        power: null
      };
      s.level = 1;
      s.lives = 1;
      s.bitsRemaining = -1;
      s.bitsEaten = 0;
      s.bonus = null;
      s.mode = 'chase';
      s.modeIndex = 0;
      s.modeTicksLeft = -1;
      s.modeFrozen = true;
      s.drones = [];
      s.overload = { active: false, ticksLeft: 0, flashing: false, chainIndex: 0 };
      s.idleTimer = 0;
      s.resumeTicks = 0;
      s.player = { x: ENDLESS_START[0], y: ENDLESS_START[1], dir: 'up', nextDir: null, moving: true, speed: 0 };
      ensureChunks();
      refreshDerived();
    }

    // ---- public API ----
    function reset(opts) {
      opts = opts || {};
      var num = function (v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; };
      var endless = opts.mode === 'endless';
      s.seed = num(opts.seed, 1);
      s.rng = mulberry32(s.seed);
      s.gameMode = endless ? 'endless' : 'classic';
      s.level = Math.max(1, Math.floor(num(opts.level, 1)));
      s.lives = Math.floor(num(opts.lives, 3));
      s.score = Math.floor(num(opts.score, 0));
      s.extraLifeAwarded = s.score >= 10000;
      updateHigh();
      s.tick = 0;
      s.events = [];
      s.flags = { invulnerable: false, freezeDrones: false, freezeGlitch: false };
      s.modeFrozen = false;
      s.lostLife = false;
      s.audio.lastSfx = null;
      restoreMaze();
      s.endless = null;
      if (endless) startEndless(opts);
      else resetPositions();
      var ph = opts.phase;
      if (ph !== 'playing' && ph !== 'title') ph = 'ready';
      var prev = s.phase;
      s.phase = ph;
      s.phaseTicks = 0;
      if (hooks.onPhase) { try { hooks.onPhase(ph, prev, s); } catch (e) { /* ignore */ } }
      return getState();
    }

    function step(n) {
      if (n === undefined || n === null) n = 1;
      n = Math.max(0, Math.floor(Number(n) || 0));
      for (var i = 0; i < n; i++) tickOnce();
      return getState();
    }

    function input(dir) {
      if (dir === null || dir === undefined) { s.player.nextDir = null; return; }
      if (DIRS.hasOwnProperty(dir)) s.player.nextDir = dir;
    }

    function newGame() {
      reset({ seed: s.seed, phase: 'ready' });
      emit('phase', { phase: 'ready' });
    }

    function togglePause() {
      if (s.phase === 'playing') setPhase('paused');
      else if (s.phase === 'paused') setPhase('playing');
    }
    function toggleMute() {
      s.audio.muted = !s.audio.muted;
      if (hooks.onMute) { try { hooks.onMute(s.audio.muted); } catch (e) { /* ignore */ } }
    }

    function key(code) {
      switch (code) {
        case 'ArrowUp': case 'KeyW': input('up'); break;
        case 'ArrowDown': case 'KeyS': input('down'); break;
        case 'ArrowLeft': case 'KeyA': input('left'); break;
        case 'ArrowRight': case 'KeyD': input('right'); break;
        case 'Enter': case 'Space': case 'NumpadEnter':
          if (s.phase === 'title') newGame();
          else if (s.phase === 'gameOver') {
            reset({ seed: s.seed, phase: 'title' });
            emit('phase', { phase: 'title' });
          }
          break;
        case 'KeyP': case 'Escape': togglePause(); break;
        case 'KeyM': toggleMute(); break;
        default: break;
      }
    }

    function copyEntity(e, extra) {
      var o = { x: wrapX(e.x), y: e.y, tileX: tileXOf(e), tileY: tileYOf(e), dir: e.dir };
      for (var k in extra) o[k] = extra[k];
      return o;
    }

    function endlessState() {
      var E = s.endless;
      var pickups = [];
      E.pickupList.forEach(function (pk) {
        if (endlessTile(pk.x, pk.y) === 'P') pickups.push({ x: pk.x, y: pk.y, type: pk.type });
      });
      return {
        chunks: E.chunks.slice(),
        topRow: topRowOf(E),
        bottomRow: bottomRowOf(E),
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
        viewTop: s.player.y - 20
      };
    }

    function getState() {
      refreshDerived();
      var p = s.player;
      var endless = s.gameMode === 'endless';
      return {
        phase: s.phase,
        tick: s.tick,
        gameMode: s.gameMode,
        level: s.level, score: s.score, highScore: s.highScore, lives: s.lives,
        extraLifeAwarded: s.extraLifeAwarded,
        bitsEaten: s.bitsEaten,
        bitsRemaining: s.bitsRemaining,
        maze: endless
          ? { width: W, height: null, tiles: [] }
          : { width: W, height: H, tiles: s.tiles.map(function (r) { return r.join(''); }) },
        player: copyEntity(p, { nextDir: p.nextDir, moving: p.moving, speed: p.moving ? sparkSpeed() : 0 }),
        drones: s.drones.map(function (d) {
          return copyEntity(d, {
            state: d.state,
            target: d.target ? { x: d.target.x, y: d.target.y } : null,
            speed: d.speed
          });
        }).map(function (o, i) {
          var r = { name: s.drones[i].name };
          for (var k in o) r[k] = o[k];
          return r;
        }),
        mode: s.mode,
        modeTicksLeft: s.modeTicksLeft,
        overload: { active: s.overload.active, ticksLeft: s.overload.ticksLeft, flashing: s.overload.flashing, chainIndex: s.overload.chainIndex },
        bonus: s.bonus ? { name: s.bonus.name, value: s.bonus.value, tileX: s.bonus.tileX, tileY: s.bonus.tileY, ticksLeft: s.bonus.ticksLeft } : null,
        audio: { available: s.audio.available, muted: s.audio.muted, lastSfx: s.audio.lastSfx },
        reducedMotion: s.reducedMotion,
        events: s.events.map(function (e) { return JSON.parse(JSON.stringify(e)); }),
        endless: endless ? endlessState() : null
      };
    }

    var debug = {
      setPlayer: function (tx, ty, dir) {
        var p = s.player;
        p.x = wrapCol(Math.round(tx)); p.y = Math.round(ty);
        if (DIRS.hasOwnProperty(dir)) p.dir = dir;
        p.nextDir = null;
        p.moving = true;
        if (s.endless) {
          // a placement is not a tile change for 14.6 / 14.7
          s.endless.lastX = tileXOf(p); s.endless.lastY = tileYOf(p);
          ensureChunks();
          updateDistance();
        }
        refreshDerived();
      },
      setDrone: function (name, props) {
        var d = null;
        for (var i = 0; i < 4; i++) if (s.drones[i].name === name) d = s.drones[i];
        if (!d || !props) return;
        if (typeof props.tileX === 'number') d.x = wrapCol(Math.round(props.tileX));
        if (typeof props.tileY === 'number') d.y = Math.round(props.tileY);
        if (DIRS.hasOwnProperty(props.dir)) d.dir = props.dir;
        d.reversed = false;
        if (typeof props.state === 'string') d.state = props.state;
        refreshDerived();
      },
      setMode: function (mode) {
        if (mode !== 'scatter' && mode !== 'chase') return;
        s.mode = mode;
        s.modeFrozen = true;
        s.modeTicksLeft = -1;
        refreshDerived();
      },
      eatBits: function (n) {
        if (s.endless) return; // the endless world has no level to clear
        n = Math.max(0, Math.floor(Number(n) || 0));
        for (var r = 0; r < H && n > 0; r++) {
          for (var c = 0; c < W && n > 0; c++) {
            var ch = s.tiles[r][c];
            if (ch === '.' || ch === 'o') { removeCollectible(c, r); n--; }
          }
        }
        checkLevelComplete();
        refreshDerived();
      },
      clearDrones: function () {
        // Endless game only (14.10): destroys every drone without events or score.
        // The classic game always has its four drones, so this is a no-op there.
        if (!s.endless) return;
        s.drones = [];
        refreshDerived();
      },
      setScore: function (n) {
        s.score = Math.floor(Number(n) || 0);
        updateHigh();
      },
      setFlags: function (flags) {
        if (!flags) return;
        if ('invulnerable' in flags) s.flags.invulnerable = !!flags.invulnerable;
        if ('freezeDrones' in flags) s.flags.freezeDrones = !!flags.freezeDrones;
        if ('freezeGlitch' in flags) s.flags.freezeGlitch = !!flags.freezeGlitch;
      },
      setGlitch: function (y) {
        // Endless game only (14.10): sets the glitch front; it does not kill by itself.
        if (!s.endless || typeof y !== 'number' || !isFinite(y)) return;
        s.endless.glitchY = y;
        refreshDerived();
      },
      kill: function () {
        if (s.phase === 'title' || s.phase === 'gameOver' || s.phase === 'dying') return;
        die(s.endless ? 'drone' : undefined);
      }
    };

    // initial state: title
    restoreMaze();
    resetPositions();

    return {
      s: s,
      reset: reset, step: step, input: input, key: key, getState: getState, debug: debug,
      togglePause: togglePause, toggleMute: toggleMute,
      MAZE: MAZE, W: W, H: H,
      endlessTileAt: endlessTile
    };
  }

  window.SparkSim = { create: createSim, PHASES: PHASES };
})();
