/* SPARK RUN — canvas rendering (SPEC §4, §14.8). Read-only view of the simulation state.
 * Units: one tile = 1 unit; entity (c, r) is drawn centred at (c, r). */
(function () {
  'use strict';

  var MAZE = window.SparkMaze;
  var W = MAZE.WIDTH;
  var H = MAZE.HEIGHT;
  var VIEW_ROWS = 29;   // the endless view shows 29 rows (14.8)

  var colours = {};
  var wallEdges = null;

  // Endless drone and pickup colours (14.8), matching the 3D view.
  var ENDLESS_DRONE = { hunter: '#facc15', lancer: '#fb7185', sleeper: '#94a3b8', faller: '#fb923c', sweeper: '#4ade80' };
  var ASLEEP = '#475569';
  var PICKUP = { laser: '#f43f5e', freeze: '#67e8f9', bomb: '#e5e7eb', stealth: '#71717a', fire: '#f97316', magnet: '#60a5fa' };
  // Glitch palette: every entry is red-dominant (red >= 150, green and blue <= 100).
  var GLITCH = ['#ef4444', '#dc2626', '#b91c1c', '#991b1b'];

  function readColours() {
    var cs = window.getComputedStyle(document.documentElement);
    var names = ['bg', 'wall', 'gate', 'bit', 'core', 'spark', 'hunter', 'scout', 'pincer', 'drifter', 'frightened', 'white'];
    names.forEach(function (n) {
      colours[n] = cs.getPropertyValue('--' + n).trim() || '#ffffff';
    });
  }

  // Adds the circuit-trace edges of wall tile (c, r) that border a non-wall tile.
  function pushWallEdges(edges, c, r, isWall) {
    if (!isWall(c + 1, r)) edges.push([c + 0.5, r - 0.5, c + 0.5, r + 0.5]);
    if (!isWall(c - 1, r)) edges.push([c - 0.5, r - 0.5, c - 0.5, r + 0.5]);
    if (!isWall(c, r + 1)) edges.push([c - 0.5, r + 0.5, c + 0.5, r + 0.5]);
    if (!isWall(c, r - 1)) edges.push([c - 0.5, r - 0.5, c + 0.5, r - 0.5]);
  }

  // Wall tiles drawn as circuit traces along every edge that borders a non-wall tile.
  function buildWallEdges() {
    var edges = [];
    var isWall = function (cc, rr) {
      if (rr < 0 || rr >= H) return true;
      if (cc < 0 || cc >= W) return true;
      return MAZE.ROWS[rr].charAt(cc) === '#';
    };
    for (var r = 0; r < H; r++) {
      for (var c = 0; c < W; c++) {
        if (MAZE.ROWS[r].charAt(c) !== '#') continue;
        pushWallEdges(edges, c, r, isWall);
      }
    }
    return edges;
  }

  var canvas, ctx, cssW = 0, cssH = 0;

  function resize(canvasEl, stageEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    var availW = Math.max(1, stageEl.clientWidth - 8);
    var availH = Math.max(1, stageEl.clientHeight - 8);
    cssH = Math.min(availH, availW * H / W);
    cssW = cssH * W / H;
    var dpr = window.devicePixelRatio || 1;
    canvas.style.width = cssW.toFixed(2) + 'px';
    canvas.style.height = cssH.toFixed(2) + 'px';
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));
    // Returned so the 3D canvas can take exactly the same CSS size (SPEC 13.1, 9.2).
    return { w: cssW, h: cssH };
  }

  function drawDiamond(x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x - s, y);
    ctx.closePath();
    ctx.fill();
  }

  function drawHexagon(x, y, r) {
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = Math.PI / 3 * i;
      var px = x + r * Math.cos(a), py = y + r * Math.sin(a);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function strokeEdges(edges) {
    ctx.strokeStyle = colours.wall;
    ctx.lineWidth = 0.12;
    ctx.shadowColor = colours.wall;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    edges.forEach(function (e) {
      ctx.moveTo(e[0], e[1]);
      ctx.lineTo(e[2], e[3]);
    });
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Drones (7.x, 14.5). Endless drones use their own colours and the darker asleep sleeper.
  function drawDrones(S, endless) {
    S.drones.forEach(function (d) {
      var dv = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[d.dir] || [0, 0];
      var lensOnly = d.state === 'returning' || d.state === 'entering';
      var bob = d.state === 'docked' ? Math.sin(S.tick / 10) * 0.04 : 0;
      var x = d.x, y = d.y + bob;
      if (!lensOnly) {
        var body;
        if (endless) {
          body = d.state === 'asleep' ? ASLEEP : (ENDLESS_DRONE[d.name] || colours.white);
        } else {
          body = colours[d.name];
        }
        if (d.state === 'frightened') {
          // Overload flashing alternates the body with white every 15 ticks (SPEC 4, 13.5).
          var flashOn = S.overload.flashing && Math.floor(S.tick / 15) % 2 === 1;
          body = flashOn ? colours.white : colours.frightened;
        }
        ctx.fillStyle = body;
        drawHexagon(x, y, 0.4);
        ctx.fill();
        if (d.state === 'frightened') {
          ctx.strokeStyle = colours.white;
          ctx.lineWidth = 0.04;
          ctx.beginPath();
          for (var k = -0.3; k <= 0.3; k += 0.2) {
            ctx.moveTo(x - 0.3, y + k);
            ctx.lineTo(x + 0.3, y + k + 0.1);
          }
          ctx.stroke();
        }
      }
      ctx.fillStyle = colours.white;
      ctx.beginPath();
      ctx.arc(x + dv[0] * 0.22, y + dv[1] * 0.22, 0.1, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Spark: rounded body, antenna, eyes looking along its direction of travel.
  function drawSpark(P) {
    var pv = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[P.dir] || [0, 0];
    ctx.shadowColor = colours.spark;
    ctx.shadowBlur = 8;
    ctx.fillStyle = colours.spark;
    var half = 0.33, rad = 0.12;
    ctx.beginPath();
    ctx.moveTo(P.x - half + rad, P.y - half);
    ctx.arcTo(P.x + half, P.y - half, P.x + half, P.y + half, rad);
    ctx.arcTo(P.x + half, P.y + half, P.x - half, P.y + half, rad);
    ctx.arcTo(P.x - half, P.y + half, P.x - half, P.y - half, rad);
    ctx.arcTo(P.x - half, P.y - half, P.x + half, P.y - half, rad);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = colours.spark;
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(P.x, P.y - half);
    ctx.lineTo(P.x, P.y - half - 0.18);
    ctx.stroke();
    ctx.fillStyle = colours.bg;
    for (var e = -1; e <= 1; e += 2) {
      ctx.beginPath();
      ctx.arc(P.x + e * 0.13 + pv[0] * 0.08, P.y - 0.05 + pv[1] * 0.08, 0.06, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBoard(S) {
    var sx = canvas.width / W;
    var sy = canvas.height / H;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = colours.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Tile (c, r) spans [c-0.5, c+0.5]; world units map to pixels with an origin offset of half a tile.
    ctx.setTransform(sx, 0, 0, sy, sx * 0.5, sy * 0.5);
    ctx.lineCap = 'round';

    // Walls: glowing circuit traces.
    if (!wallEdges) wallEdges = buildWallEdges();
    strokeEdges(wallEdges);

    // Gate: dashed amber line across the gate tile (13, 11).
    ctx.strokeStyle = colours.gate;
    ctx.lineWidth = 0.1;
    ctx.setLineDash([0.12, 0.08]);
    ctx.beginPath();
    ctx.moveTo(12.5, 11);
    ctx.lineTo(13.5, 11);
    ctx.stroke();
    ctx.setLineDash([]);

    // Collectibles.
    var pulse = 0.2 + 0.03 * Math.sin(S.tick / 6);
    for (var r = 0; r < H; r++) {
      for (var c = 0; c < W; c++) {
        var ch = S.tiles[r][c];
        if (ch === '.') {
          ctx.fillStyle = colours.bit;
          ctx.fillRect(c - 0.06, r - 0.06, 0.12, 0.12);
        } else if (ch === 'o') {
          ctx.fillStyle = colours.core;
          drawDiamond(c, r, pulse + 0.05);
          ctx.fill();
        }
      }
    }

    if (S.bonus) {
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(S.bonus.tileX - 0.2, S.bonus.tileY - 0.2, 0.4, 0.4);
    }

    drawDrones(S, false);
    drawSpark(S.player);
  }

  // Endless view (14.8): the canvas shows 29 rows from viewTop = player.y - 20 downwards.
  // Tile (c, y) is centred at ((c + 0.5) * ts, (y - viewTop + 0.5) * ts), ts = canvas.width / 27.
  function drawEndless(S) {
    var E = S.endless;
    var RUN = window.SparkRun;
    var top = S.player.y - 20;
    var ts = canvas.width / W;
    var tileAt = RUN.endless.tileAt;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = colours.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Local coordinates: x = column, y = world row; origin at the top of the view.
    ctx.setTransform(ts, 0, 0, ts, ts * 0.5, ts * (0.5 - top));
    ctx.lineCap = 'round';

    var rowLo = Math.floor(top) - 1, rowHi = Math.ceil(top + VIEW_ROWS) + 1;
    var isWall = function (c, r) {
      if (c < 0 || c >= W) return true;
      var t = tileAt(c, r);
      return t === null || t === '#';
    };
    var r, c, t;

    var edges = [];
    for (r = rowLo; r <= rowHi; r++) {
      for (c = 0; c < W; c++) {
        if (tileAt(c, r) === '#') pushWallEdges(edges, c, r, isWall);
      }
    }
    strokeEdges(edges);

    // Bits, cores and power-up pickups on live rows only.
    var pulse = 0.2 + 0.03 * Math.sin(S.tick / 6);
    for (r = rowLo; r <= rowHi; r++) {
      for (c = 0; c < W; c++) {
        t = tileAt(c, r);
        if (t === '.') {
          // Snap each bit to whole device pixels so its centre pixel is exactly the bit colour (14.8).
          var bcx = (c + 0.5) * ts, bcy = (r - top + 0.5) * ts;
          var bsz = Math.max(3, Math.round(0.12 * ts));
          var bx0 = Math.floor(bcx) - 1, by0 = Math.floor(bcy) - 1;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = colours.bit;
          ctx.fillRect(bx0, by0, bsz, bsz);
          ctx.setTransform(ts, 0, 0, ts, ts * 0.5, ts * (0.5 - top));
        } else if (t === 'o') {
          ctx.fillStyle = colours.core;
          drawDiamond(c, r, pulse + 0.05);
          ctx.fill();
        }
      }
    }
    (E.pickupList || []).forEach(function (p) {
      if (tileAt(p.x, p.y) !== 'P') return;
      ctx.fillStyle = PICKUP[p.type] || colours.white;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 0.3, 0, Math.PI * 2);
      ctx.fill();
    });

    drawDrones(S, true);
    drawSpark(S.player);

    // The glitch (14.8): every pixel whose world row is below glitchY is red noise.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var g = E.glitchY;
    var py0 = Math.max(0, Math.floor((g - top + 0.5) * ts) - 2);
    for (var py = py0; py < canvas.height; py++) {
      var wr = top - 0.5 + py / ts;
      if (!(wr > g)) continue;
      ctx.fillStyle = GLITCH[(py * 31 + Math.floor(S.tick / 3) * 17) % GLITCH.length];
      ctx.fillRect(0, py, canvas.width, 1);
    }
  }

  window.SparkRender = {
    init: function (canvasEl, stageEl) {
      readColours();
      return resize(canvasEl, stageEl);
    },
    resize: resize,
    draw: function (S) {
      if (!ctx) return;
      if (S.gameMode === 'endless' && S.endless) drawEndless(S);
      else drawBoard(S);
    }
  };
})();
