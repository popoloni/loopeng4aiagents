/* OVERFLOW endless drones: movement and state rules (SPEC 14.5, 7.5).
 * Pure functions: no DOM, no clock. sim.js owns the game state, the collisions and the scoring, and
 * passes a context { walk(c, r), spark: { x, y }, rng } to each call. */
(function (root) {
  'use strict';

  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  var OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
  var CAND_ORDER = ['up', 'left', 'down', 'right'];

  // 14.5 table: start dir and speed (tiles/s) of each type when awake and not frightened.
  var TYPES = {
    hunter: { dir: 'left', speed: 6.5 },
    sleeper: { dir: 'left', speed: 6.5 },
    lancer: { dir: 'down', speed: 10 },
    faller: { dir: 'down', speed: 4 },
    sweeper: { dir: 'right', speed: 5 }
  };
  var MARKER_NAME = { H: 'hunter', Z: 'sleeper', L: 'lancer', F: 'faller', W: 'sweeper' };
  var FRIGHT_SPEED = 4;
  var WAKE_DIST = 6;
  var SLEEP_DIST = 12;
  var SIGHT_DIST = 12;

  function sgn(v) { return v > 0 ? 1 : (v < 0 ? -1 : 0); }

  function atCentre(d) {
    return Math.abs(d.x - Math.round(d.x)) < 1e-9 && Math.abs(d.y - Math.round(d.y)) < 1e-9;
  }

  function distToNext(x, y, dir) {
    if (dir === 'right') return Math.floor(x + 1e-9) + 1 - x;
    if (dir === 'left') return x - (Math.ceil(x - 1e-9) - 1);
    if (dir === 'down') return Math.floor(y + 1e-9) + 1 - y;
    return y - (Math.ceil(y - 1e-9) - 1);
  }

  function advance(d, dist) {
    var v = DIRS[d.dir];
    d.x += v[0] * dist;
    d.y += v[1] * dist;
  }

  function snap(d) {
    d.x = Math.round(d.x);
    d.y = Math.round(d.y);
  }

  // Walk `dist` tiles along d.dir. At each tile centre with a pending decision, `choose(d, ctx)` picks the
  // next direction. Returns the distance actually walked.
  function walk(d, ctx, dist, choose) {
    var rem = dist;
    var moved = false;
    for (var g = 0; g < 400; g++) {
      if (atCentre(d) && d.needDecision) {
        d.needDecision = false;
        choose(d, ctx);
      }
      if (rem <= 1e-9) break;
      var toC = distToNext(d.x, d.y, d.dir);
      var st = Math.min(rem, toC);
      advance(d, st);
      rem -= st;
      moved = true;
      if (toC - st <= 1e-9) {
        snap(d);
        d.needDecision = true;
      }
    }
    return moved;
  }

  // Neighbour directions in candidate order, excluding the reverse of the current dir, that are walkable.
  function candidates(d, ctx) {
    var c = Math.round(d.x);
    var r = Math.round(d.y);
    var out = [];
    for (var i = 0; i < CAND_ORDER.length; i++) {
      var dn = CAND_ORDER[i];
      if (dn === OPP[d.dir]) continue;
      var v = DIRS[dn];
      if (ctx.walk(c + v[0], r + v[1])) out.push(dn);
    }
    return out;
  }

  // 7.5: towards the target tile; no candidate means reverse.
  function chooseTowards(d, ctx) {
    var cands = candidates(d, ctx);
    if (cands.length === 0) { d.dir = OPP[d.dir]; return; }
    if (!d.target) { d.dir = cands[0]; return; }
    var c = Math.round(d.x);
    var r = Math.round(d.y);
    var best = cands[0];
    var bestD = Infinity;
    for (var k = 0; k < cands.length; k++) {
      var w = DIRS[cands[k]];
      var nx = c + w[0];
      var ny = r + w[1];
      var dist = (nx - d.target.x) * (nx - d.target.x) + (ny - d.target.y) * (ny - d.target.y);
      if (dist < bestD) { bestD = dist; best = cands[k]; }
    }
    d.dir = best;
  }

  // Frightened: uniform random among the candidates with the game's seeded generator.
  function chooseRandom(d, ctx) {
    var cands = candidates(d, ctx);
    if (cands.length === 0) { d.dir = OPP[d.dir]; return; }
    d.dir = cands[Math.floor(ctx.rng() * cands.length)];
  }

  // Faller (14.5): down if walkable; else keep dir if left or right and walkable; else left; else right; else up.
  function chooseFaller(d, ctx) {
    var c = Math.round(d.x);
    var r = Math.round(d.y);
    function ok(dn) { var v = DIRS[dn]; return ctx.walk(c + v[0], r + v[1]); }
    if (ok('down')) { d.dir = 'down'; return; }
    if ((d.dir === 'left' || d.dir === 'right') && ok(d.dir)) return;
    if (ok('left')) { d.dir = 'left'; return; }
    if (ok('right')) { d.dir = 'right'; return; }
    d.dir = 'up';
  }

  // Sweeper (14.5): keep dir if walkable, otherwise reverse.
  function chooseSweeper(d, ctx) {
    var c = Math.round(d.x);
    var r = Math.round(d.y);
    var v = DIRS[d.dir];
    if (!ctx.walk(c + v[0], r + v[1])) d.dir = OPP[d.dir];
  }

  // Lancer sighting: Spark in the same row or column, 1 to 12 tiles away, every tile between walkable.
  // Returns the direction towards Spark, or null.
  function sight(d, ctx) {
    var lx = Math.round(d.x);
    var ly = Math.round(d.y);
    var dx = ctx.spark.x - lx;
    var dy = ctx.spark.y - ly;
    if (dx !== 0 && dy !== 0) return null;
    var dist = Math.abs(dx) + Math.abs(dy);
    if (dist < 1 || dist > SIGHT_DIST) return null;
    var sx = sgn(dx);
    var sy = sgn(dy);
    for (var k = 1; k < dist; k++) {
      if (!ctx.walk(lx + sx * k, ly + sy * k)) return null;
    }
    if (dx !== 0) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'down' : 'up';
  }

  // Lancer (14.5): idle until sighted; charges straight at 10 tiles/s; stops at a wall.
  // k: the speed multiplier (18 freeze: 0.25; 1 otherwise).
  function moveLancer(d, ctx, dist, k) {
    var moved = false;
    if (!d.charging && atCentre(d) && !ctx.stealth) {
      var toward = sight(d, ctx);
      if (toward) {
        d.charging = true;
        d.dir = toward;
        d.needDecision = true;
      }
    }
    if (d.charging) {
      var rem = dist;
      for (var g = 0; g < 400; g++) {
        if (atCentre(d) && d.needDecision) {
          d.needDecision = false;
          var v = DIRS[d.dir];
          if (!ctx.walk(Math.round(d.x) + v[0], Math.round(d.y) + v[1])) {
            d.charging = false;
            break;
          }
        }
        if (rem <= 1e-9) break;
        var toC = distToNext(d.x, d.y, d.dir);
        var st = Math.min(rem, toC);
        advance(d, st);
        rem -= st;
        moved = true;
        if (toC - st <= 1e-9) {
          snap(d);
          d.needDecision = true;
        }
      }
    } else if (!atCentre(d)) {
      // Not charging and off a centre (after an overload): finish the leg to the next centre, then stop.
      var toN = distToNext(d.x, d.y, d.dir);
      var s2 = Math.min(dist, toN);
      advance(d, s2);
      moved = true;
      if (toN - s2 <= 1e-9) snap(d);
    }
    // Moving while charging, or on the way to a centre after an overload; idle (0) once stopped.
    d.speed = (d.charging || (moved && !atCentre(d))) ? TYPES.lancer.speed * k : 0;
  }

  // Target (7.4 / 14.5): Spark's tile for an active hunter and an awake sleeper; otherwise null.
  // stealth (18): the target is the drone's own tile + 4 × its dir vector instead.
  function retarget(d, spark, stealth) {
    if (d.state === 'active' && (d.name === 'hunter' || d.name === 'sleeper')) {
      if (stealth) {
        var v = DIRS[d.dir];
        d.target = { x: Math.round(d.x) + 4 * v[0], y: Math.round(d.y) + 4 * v[1] };
      } else {
        d.target = { x: spark.x, y: spark.y };
      }
    } else {
      d.target = null;
    }
  }

  // Build a drone. state defaults to asleep for a sleeper and active otherwise; dir defaults to the type's start dir.
  function make(id, name, x, y, dir, state) {
    var t = TYPES[name];
    var st = state || (name === 'sleeper' ? 'asleep' : 'active');
    var d = {
      id: id, name: name, x: x, y: y,
      dir: dir || t.dir,
      state: st,
      target: null,
      speed: 0,
      needDecision: true,
      charging: false
    };
    if (st === 'active' && name !== 'lancer') d.speed = t.speed;
    if (st === 'frightened') d.speed = FRIGHT_SPEED;
    return d;
  }

  // One playing tick of one drone (SPEC 14.4 step 2). ctx = { walk(c, r), spark: {x, y}, rng }.
  // ctx.scale (18 freeze) multiplies every awake drone's speed; ctx.stealth (18) changes targets and sight.
  function update(d, ctx) {
    var k = ctx.scale || 1;
    if (d.name === 'sleeper') {
      var md = Math.abs(Math.round(d.x) - ctx.spark.x) + Math.abs(Math.round(d.y) - ctx.spark.y);
      if (d.state === 'asleep' && md <= WAKE_DIST) d.state = 'active';
      else if (d.state === 'active' && md > SLEEP_DIST) d.state = 'asleep';
    }
    if (d.state === 'asleep') {
      d.speed = 0;
      d.target = null;
      return;
    }
    if (d.state === 'frightened') {
      d.target = null;
      d.speed = FRIGHT_SPEED * k;
      walk(d, ctx, FRIGHT_SPEED * k / 60, chooseRandom);
      return;
    }
    retarget(d, ctx.spark, ctx.stealth);
    if (d.name === 'lancer') {
      moveLancer(d, ctx, TYPES.lancer.speed * k / 60, k);
      return;
    }
    if (d.name === 'faller') {
      d.speed = TYPES.faller.speed * k;
      walk(d, ctx, TYPES.faller.speed * k / 60, chooseFaller);
      return;
    }
    if (d.name === 'sweeper') {
      d.speed = TYPES.sweeper.speed * k;
      walk(d, ctx, TYPES.sweeper.speed * k / 60, chooseSweeper);
      return;
    }
    // hunter, or an awake sleeper
    d.speed = TYPES.hunter.speed * k;
    walk(d, ctx, TYPES.hunter.speed * k / 60, chooseTowards);
  }

  // Reverse a drone now. A drone on a centre keeps the new direction for this tick when it can move on.
  function reverse(d, ctx) {
    d.dir = OPP[d.dir];
    if (!atCentre(d)) return;
    var v = DIRS[d.dir];
    if (ctx.walk(Math.round(d.x) + v[0], Math.round(d.y) + v[1])) d.needDecision = false;
  }

  root.SparkEndlessDrones = {
    TYPES: TYPES,
    MARKER_NAME: MARKER_NAME,
    FRIGHT_SPEED: FRIGHT_SPEED,
    make: make,
    update: update,
    retarget: retarget,
    reverse: reverse,
    sight: sight
  };
})(window);
