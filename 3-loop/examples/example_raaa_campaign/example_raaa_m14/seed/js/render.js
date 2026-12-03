/* SPARK RUN — canvas renderer (reads simulation state only). */
(function () {
  'use strict';
  var DIRV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  function readColours() {
    var cs = getComputedStyle(document.documentElement);
    function v(name, d) { var x = cs.getPropertyValue(name).trim(); return x || d; }
    return {
      bg: v('--bg', '#06120c'), wall: v('--wall', '#22c55e'), gate: v('--gate', '#f59e0b'),
      bit: v('--bit', '#86efac'), core: v('--core', '#f0abfc'), spark: v('--spark', '#7dd3fc'),
      hunter: v('--hunter', '#facc15'), scout: v('--scout', '#34d399'),
      pincer: v('--pincer', '#a78bfa'), drifter: v('--drifter', '#cbd5e1'), fright: v('--fright', '#334155')
    };
  }

  function createRenderer(canvas, maze, W, H) {
    var ctx = canvas.getContext('2d');
    var col = readColours();
    var wallCache = {};
    var ts = 10;

    function isWall(c, r) {
      if (r < 0 || r >= H || c < 0 || c >= W) return true;
      var ch = maze[r][c];
      return ch === '#';
    }

    function buildWalls(colour) {
      var off = document.createElement('canvas');
      off.width = canvas.width; off.height = canvas.height;
      var g = off.getContext('2d');
      g.strokeStyle = colour;
      g.lineWidth = Math.max(1, ts * 0.14);
      g.lineCap = 'round';
      g.shadowColor = colour;
      g.shadowBlur = ts * 0.5;
      g.beginPath();
      for (var r = 0; r < H; r++) {
        for (var c = 0; c < W; c++) {
          if (!isWall(c, r)) continue;
          var x0 = c * ts, y0 = r * ts, x1 = x0 + ts, y1 = y0 + ts;
          var inset = ts * 0.2;
          // end adjustment: trim at convex corners, extend at concave corners
          var adj = function (sc, sr, dc, dr) {
            if (!isWall(sc, sr)) return -inset;
            return isWall(dc, dr) ? inset : 0;
          };
          if (!isWall(c, r - 1)) {
            g.moveTo(x0 - adj(c - 1, r, c - 1, r - 1), y0 + inset);
            g.lineTo(x1 + adj(c + 1, r, c + 1, r - 1), y0 + inset);
          }
          if (!isWall(c, r + 1)) {
            g.moveTo(x0 - adj(c - 1, r, c - 1, r + 1), y1 - inset);
            g.lineTo(x1 + adj(c + 1, r, c + 1, r + 1), y1 - inset);
          }
          if (!isWall(c - 1, r)) {
            g.moveTo(x0 + inset, y0 - adj(c, r - 1, c - 1, r - 1));
            g.lineTo(x0 + inset, y1 + adj(c, r + 1, c - 1, r + 1));
          }
          if (!isWall(c + 1, r)) {
            g.moveTo(x1 - inset, y0 - adj(c, r - 1, c + 1, r - 1));
            g.lineTo(x1 - inset, y1 + adj(c, r + 1, c + 1, r + 1));
          }
        }
      }
      g.stroke();
      // trace pads at the corners of the board
      g.shadowBlur = 0;
      g.fillStyle = colour;
      for (var rr = 0; rr < H; rr++) {
        for (var cc = 0; cc < W; cc++) {
          var ch = maze[rr][cc];
          if (ch === '=') {
            g.globalAlpha = 0.12;
            g.fillRect(cc * ts, rr * ts, ts, ts);
            g.globalAlpha = 1;
          }
        }
      }
      return off;
    }

    function resize(cssW, cssH, dpr) {
      var bw = Math.max(27, Math.round(cssW * dpr));
      var bh = Math.max(29, Math.round(cssH * dpr));
      canvas.style.width = cssW + 'px';
      canvas.style.height = cssH + 'px';
      if (canvas.width !== bw) canvas.width = bw;
      if (canvas.height !== bh) canvas.height = bh;
      ts = canvas.width / W;
      wallCache = {};
    }

    function walls(colour) {
      if (!wallCache[colour]) wallCache[colour] = buildWalls(colour);
      return wallCache[colour];
    }

    function cx(x) { return (x + 0.5) * ts; }

    function hexPath(x, y, rad) {
      ctx.beginPath();
      for (var i = 0; i < 6; i++) {
        var a = Math.PI / 6 + i * Math.PI / 3;
        var px = x + rad * Math.cos(a), py = y + rad * Math.sin(a);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }

    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    function drawSpark(p, phase, phaseTicks) {
      var x = cx(p.x), y = cx(p.y);
      var size = ts * 0.78;
      if (phase === 'dying') size *= Math.max(0.1, 1 - phaseTicks / 90);
      var v = DIRV[p.dir] || [0, 0];
      ctx.save();
      ctx.shadowColor = col.spark;
      ctx.shadowBlur = ts * 0.6;
      ctx.fillStyle = col.spark;
      roundRect(x - size / 2, y - size / 2, size, size, size * 0.28);
      ctx.fill();
      ctx.shadowBlur = 0;
      // antenna
      ctx.strokeStyle = col.spark;
      ctx.lineWidth = Math.max(1, ts * 0.08);
      ctx.beginPath();
      ctx.moveTo(x, y - size / 2);
      ctx.lineTo(x + ts * 0.1, y - size / 2 - ts * 0.22);
      ctx.stroke();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(x + ts * 0.1, y - size / 2 - ts * 0.24, ts * 0.07, 0, Math.PI * 2);
      ctx.fill();
      // eyes
      var ex = v[0] * size * 0.16, ey = v[1] * size * 0.16;
      ctx.fillStyle = '#06120c';
      var sep = size * 0.2;
      var perpX = v[1] !== 0 ? 1 : 0, perpY = v[0] !== 0 ? 1 : 0;
      for (var s = -1; s <= 1; s += 2) {
        ctx.beginPath();
        ctx.arc(x + ex + s * sep * perpX, y + ey + s * sep * perpY - (perpY ? 0 : size * 0.05), size * 0.09, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawDrone(d, overload, tick) {
      var x = cx(d.x), y = cx(d.y);
      var rad = ts * 0.46;
      var v = DIRV[d.dir] || [0, 0];
      if (d.state === 'docked') y += Math.sin(tick / 10 + d.x) * ts * 0.08;
      ctx.save();
      if (d.state !== 'returning') {
        var body = col[d.name];
        var frightened = d.state === 'frightened';
        if (frightened) {
          body = col.fright;
          if (overload.flashing && Math.floor(overload.ticksLeft / 15) % 2 === 0) body = '#ffffff';
        }
        ctx.shadowColor = body;
        ctx.shadowBlur = ts * 0.4;
        ctx.fillStyle = body;
        hexPath(x, y, rad);
        ctx.fill();
        ctx.shadowBlur = 0;
        if (frightened) {
          ctx.strokeStyle = body === '#ffffff' ? col.fright : '#ffffff';
          ctx.lineWidth = Math.max(1, ts * 0.05);
          ctx.beginPath();
          for (var i = -1; i <= 1; i++) {
            var yy = y + i * rad * 0.4;
            ctx.moveTo(x - rad * 0.6, yy);
            ctx.lineTo(x - rad * 0.2, yy - rad * 0.12);
            ctx.lineTo(x + rad * 0.2, yy + rad * 0.12);
            ctx.lineTo(x + rad * 0.6, yy);
          }
          ctx.stroke();
          ctx.restore();
          return;
        }
      }
      // lens
      var lx = x + v[0] * rad * 0.35, ly = y + v[1] * rad * 0.35;
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(lx, ly, rad * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(lx + v[0] * rad * 0.12, ly + v[1] * rad * 0.12, rad * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function draw(s, frame) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = col.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      var wallColour = col.wall;
      if (s.phase === 'levelComplete' && !s.reducedMotion && Math.floor(s.phaseTicks / 15) % 2 === 1) wallColour = '#ffffff';
      ctx.drawImage(walls(wallColour), 0, 0);

      // gate
      ctx.save();
      ctx.strokeStyle = col.gate;
      ctx.lineWidth = Math.max(1, ts * 0.14);
      ctx.setLineDash([ts * 0.18, ts * 0.12]);
      ctx.beginPath();
      ctx.moveTo(13 * ts, 11.5 * ts);
      ctx.lineTo(14 * ts, 11.5 * ts);
      ctx.stroke();
      ctx.restore();

      // collectibles
      var tiles = s.tiles;
      var pulse = s.reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(frame / 8);
      ctx.fillStyle = col.bit;
      var bs = Math.max(1, ts * 0.2);
      for (var r = 0; r < tiles.length; r++) {
        var row = tiles[r];
        for (var c = 0; c < row.length; c++) {
          if (row[c] === '.') ctx.fillRect(cx(c) - bs / 2, cx(r) - bs / 2, bs, bs);
        }
      }
      ctx.save();
      ctx.fillStyle = col.core;
      ctx.shadowColor = col.core;
      ctx.shadowBlur = ts * 0.5;
      for (var r2 = 0; r2 < tiles.length; r2++) {
        var row2 = tiles[r2];
        for (var c2 = 0; c2 < row2.length; c2++) {
          if (row2[c2] !== 'o') continue;
          var d = ts * 0.38 * pulse, x = cx(c2), y = cx(r2);
          ctx.beginPath();
          ctx.moveTo(x, y - d); ctx.lineTo(x + d, y); ctx.lineTo(x, y + d); ctx.lineTo(x - d, y);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();

      // bonus
      if (s.bonus) {
        var bx = cx(s.bonus.tileX), by = cx(s.bonus.tileY);
        ctx.save();
        ctx.fillStyle = '#fb923c';
        ctx.shadowColor = '#fb923c';
        ctx.shadowBlur = ts * 0.5;
        ctx.fillRect(bx - ts * 0.32, by - ts * 0.2, ts * 0.64, ts * 0.4);
        ctx.fillStyle = '#e5e7eb';
        ctx.fillRect(bx - ts * 0.45, by - ts * 0.04, ts * 0.13, ts * 0.08);
        ctx.fillRect(bx + ts * 0.32, by - ts * 0.04, ts * 0.13, ts * 0.08);
        ctx.restore();
      }

      for (var i = 0; i < s.drones.length; i++) drawDrone(s.drones[i], s.overload, s.tick);
      drawSpark(s.player, s.phase, s.phaseTicks);
    }

    return { resize: resize, draw: draw };
  }

  window.SparkRender = { create: createRenderer };
})();
