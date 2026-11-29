/* SPARK RUN 2D renderer (SPEC section 4, 14.8). Reads a state snapshot; never changes game state. */
(function (root) {
  'use strict';

  var COL = {
    bg: '#06120c',
    wall: '#22c55e',
    bit: '#86efac',
    core: '#f0abfc',
    spark: '#7dd3fc',
    gate: '#f59e0b',
    bonus: '#fb923c',
    hunter: '#facc15',
    scout: '#34d399',
    pincer: '#a78bfa',
    drifter: '#cbd5e1',
    lancer: '#fb7185',
    sleeper: '#94a3b8',
    faller: '#fb923c',
    sweeper: '#4ade80',
    frightened: '#334155',
    white: '#ffffff',
    dark: '#06120c',
    glitch: '#ef4444',
    glitchNoise: '#991b1b'
  };
  var DRONE_COL = {
    hunter: COL.hunter, scout: COL.scout, pincer: COL.pincer, drifter: COL.drifter,
    lancer: COL.lancer, sleeper: COL.sleeper, faller: COL.faller, sweeper: COL.sweeper
  };
  var PICKUP_COL = {
    laser: '#f43f5e', freeze: '#67e8f9', bomb: '#e5e7eb', stealth: '#71717a', fire: '#f97316', magnet: '#60a5fa'
  };
  var VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  // Tile getter: returns the character at (c, r), or null when there is no tile there.
  function isWall(get, c, r) {
    var v = get(c, r);
    return v === null || v === undefined || v === '#';
  }

  function drawWalls(ctx, get, rLo, rHi, cols, ts, flash) {
    ctx.save();
    ctx.strokeStyle = flash ? COL.white : COL.wall;
    ctx.lineWidth = Math.max(1.5, ts * 0.08);
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = ts * 0.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (var r = rLo; r < rHi; r++) {
      for (var c = 0; c < cols; c++) {
        if (get(c, r) !== '#') continue;
        var x = c * ts;
        var y = r * ts;
        if (!isWall(get, c, r - 1)) { ctx.moveTo(x, y); ctx.lineTo(x + ts, y); }
        if (!isWall(get, c, r + 1)) { ctx.moveTo(x, y + ts); ctx.lineTo(x + ts, y + ts); }
        if (!isWall(get, c - 1, r)) { ctx.moveTo(x, y); ctx.lineTo(x, y + ts); }
        if (!isWall(get, c + 1, r)) { ctx.moveTo(x + ts, y); ctx.lineTo(x + ts, y + ts); }
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawGate(ctx, ts) {
    ctx.save();
    ctx.strokeStyle = COL.gate;
    ctx.lineWidth = Math.max(2, ts * 0.1);
    ctx.setLineDash([ts * 0.15, ts * 0.1]);
    ctx.beginPath();
    ctx.moveTo(13 * ts, 11.5 * ts);
    ctx.lineTo(14 * ts, 11.5 * ts);
    ctx.stroke();
    ctx.restore();
  }

  function drawCollectibles(ctx, get, rLo, rHi, cols, ts, now) {
    var pulse = 0.28 + 0.04 * Math.sin(now / 150);
    for (var r = rLo; r < rHi; r++) {
      for (var c = 0; c < cols; c++) {
        var ch = get(c, r);
        var cx = (c + 0.5) * ts;
        var cy = (r + 0.5) * ts;
        if (ch === '.') {
          var s = ts * 0.14;
          ctx.fillStyle = COL.bit;
          ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
        } else if (ch === 'o') {
          var h = ts * pulse;
          ctx.save();
          ctx.fillStyle = COL.core;
          ctx.shadowColor = COL.core;
          ctx.shadowBlur = ts * 0.4;
          ctx.beginPath();
          ctx.moveTo(cx, cy - h);
          ctx.lineTo(cx + h, cy);
          ctx.lineTo(cx, cy + h);
          ctx.lineTo(cx - h, cy);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  function drawPickups(ctx, pickups, ts) {
    (pickups || []).forEach(function (p) {
      ctx.save();
      ctx.fillStyle = PICKUP_COL[p.type] || COL.white;
      ctx.beginPath();
      ctx.arc((p.x + 0.5) * ts, (p.y + 0.5) * ts, ts * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawDrone(ctx, d, ts, tick) {
    var cx = d.x * ts + ts / 2;
    var cy = d.y * ts + ts / 2;
    var rad = ts * 0.42;
    var v = VEC[d.dir] || [0, 0];
    var lensX = cx + v[0] * rad * 0.35;
    var lensY = cy + v[1] * rad * 0.35;
    if (d.state === 'returning' || d.state === 'entering') {
      ctx.fillStyle = COL.white;
      ctx.beginPath();
      ctx.arc(lensX, lensY, rad * 0.3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (d.state === 'docked') {
      cy += Math.sin(tick / 20) * ts * 0.03;
    }
    var body = DRONE_COL[d.name] || COL.white;
    if (d.name === 'sleeper' && d.state === 'asleep') body = '#475569';
    var frightened = d.state === 'frightened';
    if (frightened) {
      body = (tick % 30 >= 15 && d.flashing) ? COL.white : COL.frightened;
    }
    ctx.save();
    ctx.beginPath();
    for (var k = 0; k < 6; k++) {
      var a = Math.PI / 3 * k + Math.PI / 6;
      var px = cx + Math.cos(a) * rad;
      var py = cy + Math.sin(a) * rad;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = body;
    ctx.fill();
    if (frightened) {
      ctx.strokeStyle = COL.white;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var j = 0; j < 3; j++) {
        var oy = cy - rad * 0.5 + j * rad * 0.5;
        ctx.moveTo(cx - rad * 0.6, oy + ((tick + j) % 3) * 0.5);
        ctx.lineTo(cx + rad * 0.6, oy - ((tick + j) % 2) * 0.5);
      }
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = COL.dark;
    ctx.beginPath();
    ctx.arc(lensX, lensY, rad * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSpark(ctx, p, ts, scale) {
    var cx = p.x * ts + ts / 2;
    var cy = p.y * ts + ts / 2;
    var side = ts * 0.7 * (scale === undefined ? 1 : scale);
    if (side <= 0) return;
    var v = VEC[p.dir] || [-1, 0];
    var perp = [-v[1], v[0]];
    ctx.save();
    ctx.shadowColor = COL.spark;
    ctx.shadowBlur = ts * 0.4;
    ctx.fillStyle = COL.spark;
    var r = side * 0.25;
    var x0 = cx - side / 2;
    var y0 = cy - side / 2;
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0);
    ctx.arcTo(x0 + side, y0, x0 + side, y0 + side, r);
    ctx.arcTo(x0 + side, y0 + side, x0, y0 + side, r);
    ctx.arcTo(x0, y0 + side, x0, y0, r);
    ctx.arcTo(x0, y0, x0 + side, y0, r);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = COL.spark;
    ctx.lineWidth = Math.max(1, ts * 0.05);
    ctx.beginPath();
    ctx.moveTo(cx, y0);
    ctx.lineTo(cx, y0 - ts * 0.18);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = COL.dark;
    for (var s = -1; s <= 1; s += 2) {
      var ex = cx + v[0] * side * 0.12 + perp[0] * side * 0.2 * s;
      var ey = cy + v[1] * side * 0.12 + perp[1] * side * 0.2 * s;
      ctx.beginPath();
      ctx.arc(ex, ey, side * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBonus(ctx, b, ts) {
    if (!b) return;
    var cx = (b.tileX + 0.5) * ts;
    var cy = (b.tileY + 0.5) * ts;
    var s = ts * 0.3;
    ctx.save();
    ctx.strokeStyle = COL.bonus;
    ctx.lineWidth = Math.max(1.5, ts * 0.06);
    ctx.strokeRect(cx - s, cy - s, s * 2, s * 2);
    ctx.restore();
  }

  // 14.8: the glitch covers every pixel whose world row is greater than glitchY.
  // Drawn in backing-store pixels; every colour used is red-dominant.
  function drawGlitch(ctx, st, viewTop, ts, cssTs) {
    var canvas = ctx.canvas;
    var backTs = canvas.width / st.maze.width;
    var front = (st.endless.glitchY - viewTop + 0.5) * backTs;
    var first = Math.floor(front) + 1;
    if (first < 0) first = 0;
    if (first >= canvas.height) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COL.glitch;
    ctx.fillRect(0, first, canvas.width, canvas.height - first);
    var block = Math.max(2, Math.round(backTs / 4));
    var tick = st.tick || 0;
    ctx.fillStyle = COL.glitchNoise;
    for (var by = Math.floor(first / block); by * block < canvas.height; by++) {
      for (var bx = 0; bx * block < canvas.width; bx++) {
        var h = ((bx * 73856093) ^ (by * 19349663) ^ (Math.floor(tick / 4) * 83492791)) >>> 0;
        if (h % 3 !== 0) continue;
        var y0 = Math.max(first, by * block);
        var y1 = Math.min(canvas.height, (by + 1) * block);
        if (y1 > y0) ctx.fillRect(bx * block, y0, block, y1 - y0);
      }
    }
    ctx.restore();
  }

  // Last event tick of a given phase name (events carry {type:'phase', phase, tick}).
  function lastPhaseTick(events, name) {
    for (var i = events.length - 1; i >= 0; i--) {
      var e = events[i];
      if (e && e.type === 'phase' && e.phase === name) return e.tick;
    }
    return null;
  }

  // lookup (optional): endless tile lookup (c, r) -> char or null; used in the endless game (14.8).
  function draw(ctx, st, width, height, nowMs, lookup) {
    var ts = width / st.maze.width;
    ctx.fillStyle = COL.bg;
    ctx.fillRect(0, 0, width, height);
    var events = st.events || [];
    var flashWalls = false;
    if (st.phase === 'levelComplete' && !st.reducedMotion) {
      var t0 = lastPhaseTick(events, 'levelComplete');
      flashWalls = t0 !== null && Math.floor((st.tick - t0) / 15) % 2 === 1;
    }

    var endless = st.gameMode === 'endless' && typeof lookup === 'function' && !!st.player && !!st.endless;
    var get, rLo, rHi, cols = st.maze.width, viewTop = 0;
    if (endless) {
      viewTop = st.player.y - 20;
      get = function (c, r) {
        if (c < 0 || c >= cols) return null;
        var v = lookup(c, r);
        return v === undefined ? null : v;
      };
      rLo = Math.floor(viewTop) - 1;
      rHi = Math.ceil(viewTop + 29) + 1;
      ctx.save();
      ctx.translate(0, -viewTop * ts);
    } else {
      var tiles = st.maze.tiles;
      get = function (c, r) {
        if (r < 0 || r >= tiles.length || c < 0 || c >= tiles[r].length) return null;
        return tiles[r].charAt(c);
      };
      rLo = 0;
      rHi = tiles.length;
    }

    drawWalls(ctx, get, rLo, rHi, cols, ts, flashWalls);
    if (!endless) drawGate(ctx, ts);
    drawCollectibles(ctx, get, rLo, rHi, cols, ts, nowMs);
    if (endless) drawPickups(ctx, st.endless.pickups, ts);
    drawBonus(ctx, st.bonus, ts);
    st.drones.forEach(function (d) {
      var copy = { name: d.name, x: d.x, y: d.y, dir: d.dir, state: d.state, flashing: st.overload.flashing };
      drawDrone(ctx, copy, ts, st.tick);
    });
    if (st.phase !== 'title') {
      var scale = 1;
      if (st.phase === 'dying') {
        var td = lastPhaseTick(events, 'dying');
        if (td !== null) scale = Math.max(0, 1 - (st.tick - td) / 60);
      }
      if (scale > 0) drawSpark(ctx, st.player, ts, scale);
    }
    if (endless) {
      ctx.restore();
      drawGlitch(ctx, st, viewTop, ts);
    }
  }

  root.SparkRender = { draw: draw, COLORS: COL };
})(window);
