/* SPARK RUN — 3D view: camera, projection and scene. Canvas 2D only; reads simulation state, never changes it. */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var COL = {
    bg: '#06120c', gate: '#f59e0b', wallTop: '#166534', wallNS: '#22c55e', wallEW: '#15803d',
    bit: '#86efac', core: '#f0abfc', spark: '#7dd3fc', fright: '#334155', white: '#ffffff', bonus: '#fb923c'
  };
  var DRONE_COL = { hunter: '#facc15', scout: '#34d399', pincer: '#a78bfa', drifter: '#cbd5e1' };
  var HEADING = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 };
  var MODE_K = { chase: 0.12, first: 0.25, top: 0.12 };

  function wrapAngle(a) { return a - TAU * Math.floor((a + Math.PI) / TAU); }

  // Camera targets for the current Spark state (13.4).
  function targetsFor(mode, p) {
    var psi = HEADING.hasOwnProperty(p.dir) ? HEADING[p.dir] : 0;
    if (mode === 'first') return { x: p.x, y: 0.55, z: p.y, yaw: psi, pitch: 0.05, fov: 75 };
    if (mode === 'top') return { x: 13, y: 36, z: 14, yaw: 0, pitch: Math.PI / 2, fov: 45 };
    return { x: p.x - 3.2 * Math.sin(psi), y: 4.2, z: p.y + 3.2 * Math.cos(psi), yaw: psi, pitch: 0.75, fov: 60 };
  }

  function create(canvas, s, MAZE, W, H, initialMode) {
    var ctx = canvas.getContext('2d');
    var mode = MODE_K.hasOwnProperty(initialMode) ? initialMode : 'chase';
    var cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 60 };
    var drawCount = 0;

    var walls = [], gates = [];
    for (var r0 = 0; r0 < H; r0++) {
      for (var c0 = 0; c0 < W; c0++) {
        var ch0 = MAZE[r0].charAt(c0);
        if (ch0 === '#') walls.push({ c: c0, r: r0 });
        else if (ch0 === '-') gates.push({ c: c0, r: r0 });
      }
    }

    function isOpen(c, r) {
      return c >= 0 && c < W && r >= 0 && r < H && MAZE[r].charAt(c) !== '#';
    }

    function focal() { return (canvas.height / 2) / Math.tan(cam.fov * Math.PI / 360); }

    // Projection (13.3).
    function project(x, y, z) {
      var sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
      var sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
      var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      var depth = dx * (sy * cp) - dy * sp - dz * (cy * cp);
      if (!(depth >= 0.05)) return null;
      var xc = dx * cy + dz * sy;
      var yc = dx * (sy * sp) + dy * cp - dz * (cy * sp);
      var f = focal();
      return { x: canvas.width / 2 + f * xc / depth, y: canvas.height / 2 - f * yc / depth, depth: depth };
    }

    function snap() {
      var t = targetsFor(mode, s.player);
      cam.x = t.x; cam.y = t.y; cam.z = t.z;
      cam.yaw = wrapAngle(t.yaw); cam.pitch = t.pitch; cam.fov = t.fov;
    }

    // Glide (13.4), called at the end of every simulated tick.
    function glide() {
      var t = targetsFor(mode, s.player);
      var k = s.reducedMotion ? 1 : MODE_K[mode];
      cam.x += (t.x - cam.x) * k;
      cam.y += (t.y - cam.y) * k;
      cam.z += (t.z - cam.z) * k;
      cam.yaw = wrapAngle(cam.yaw + wrapAngle(t.yaw - cam.yaw) * k);
      cam.pitch += (t.pitch - cam.pitch) * k;
      cam.fov += (t.fov - cam.fov) * k;
    }

    function quad(pts, colour) {
      var q = [];
      for (var i = 0; i < pts.length; i++) {
        var p = project(pts[i][0], pts[i][1], pts[i][2]);
        if (!p) return;
        q.push(p);
      }
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(q[0].x, q[0].y);
      for (var j = 1; j < q.length; j++) ctx.lineTo(q[j].x, q[j].y);
      ctx.closePath();
      ctx.fill();
    }

    function drawWall(w, topColour) {
      var c = w.c, r = w.r;
      var x0 = c - 0.5, x1 = c + 0.5, z0 = r - 0.5, z1 = r + 0.5, h = 0.8;
      if (isOpen(c, r - 1) && cam.z < z0) quad([[x0, 0, z0], [x1, 0, z0], [x1, h, z0], [x0, h, z0]], COL.wallNS);
      if (isOpen(c, r + 1) && cam.z > z1) quad([[x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]], COL.wallNS);
      if (isOpen(c - 1, r) && cam.x < x0) quad([[x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0]], COL.wallEW);
      if (isOpen(c + 1, r) && cam.x > x1) quad([[x1, 0, z0], [x1, 0, z1], [x1, h, z1], [x1, h, z0]], COL.wallEW);
      if (cam.y > h) quad([[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]], topColour);
    }

    function addSprite(items, x, y, z, rad, colour) {
      var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      items.push({
        d: dx * dx + dy * dy + dz * dz, z: z, x: x,
        fn: function () {
          var p = project(x, y, z);
          if (!p) return;
          var rr = rad * focal() / p.depth;
          ctx.fillStyle = colour;
          ctx.beginPath();
          ctx.arc(p.x, p.y, rr, 0, TAU);
          ctx.fill();
        }
      });
    }

    function lastPhaseTick(name) {
      for (var i = s.events.length - 1; i >= 0; i--) {
        var e = s.events[i];
        if (e.type === 'phase' && e.phase === name) return e.tick;
      }
      return null;
    }

    function render() {
      drawCount += 1;
      var tick = s.tick;
      ctx.fillStyle = COL.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      var topColour = COL.wallTop;
      if (s.phase === 'levelComplete' && !s.reducedMotion) {
        var t0 = lastPhaseTick('levelComplete');
        if (t0 !== null && Math.floor((tick - t0) / 15) % 2 === 1) topColour = COL.white;
      }

      // 1. floor decal: the gate
      for (var g = 0; g < gates.length; g++) {
        var gx = gates[g].c, gz = gates[g].r;
        quad([[gx - 0.5, 0.02, gz - 0.5], [gx + 0.5, 0.02, gz - 0.5], [gx + 0.5, 0.02, gz + 0.5], [gx - 0.5, 0.02, gz + 0.5]], COL.gate);
      }

      // 2. everything else, painter's order
      var items = [];
      for (var i = 0; i < walls.length; i++) {
        var w = walls[i];
        var dx = w.c - cam.x, dy = 0.4 - cam.y, dz = w.r - cam.z;
        items.push({ d: dx * dx + dy * dy + dz * dz, z: w.r, x: w.c, fn: drawWall.bind(null, w, topColour) });
      }
      for (var r = 0; r < H; r++) {
        for (var c = 0; c < W; c++) {
          var t = s.tiles[r] ? s.tiles[r][c] : null; // the endless world has no classic tiles (M16)
          if (t === '.') addSprite(items, c, 0.12, r, 0.07, COL.bit);
          else if (t === 'o') addSprite(items, c, 0.25, r, 0.2, COL.core);
        }
      }
      if (s.bonus) addSprite(items, s.bonus.tileX, 0.35, s.bonus.tileY, 0.25, COL.bonus);
      for (var d = 0; d < s.drones.length; d++) {
        var dr = s.drones[d], col, rad = 0.35;
        if (dr.state === 'frightened') {
          col = (s.overload.flashing && Math.floor(tick / 15) % 2 === 1) ? COL.white : COL.fright;
        } else if (dr.state === 'returning') {
          col = COL.white; rad = 0.12;
        } else {
          col = DRONE_COL[dr.name] || COL.white;
        }
        addSprite(items, dr.x, 0.4, dr.y, rad, col);
      }
      var p = s.player, sparkRad = 0.35;
      if (s.phase === 'dying') {
        var d0 = lastPhaseTick('dying');
        if (d0 !== null) sparkRad = 0.35 * Math.max(0, 1 - (tick - d0) / 60);
      }
      if (sparkRad > 0) addSprite(items, p.x, 0.4, p.y, sparkRad, COL.spark);

      items.sort(function (a, b) {
        if (a.d !== b.d) return b.d - a.d;
        if (a.z !== b.z) return b.z - a.z;
        return b.x - a.x;
      });
      for (var k = 0; k < items.length; k++) items[k].fn();
    }

    function resize(cssW, cssH, dpr) {
      var bw = Math.max(27, Math.round(cssW * dpr));
      var bh = Math.max(29, Math.round(cssH * dpr));
      canvas.style.width = cssW + 'px';
      canvas.style.height = cssH + 'px';
      if (canvas.width !== bw) canvas.width = bw;
      if (canvas.height !== bh) canvas.height = bh;
    }

    function pixel(px, py) {
      var d = ctx.getImageData(px, py, 1, 1).data;
      return [d[0], d[1], d[2]];
    }

    snap();

    return {
      resize: resize,
      snap: snap,
      glide: glide,
      render: render,
      project: project,
      pixel: pixel,
      stats: function () { return { draws: drawCount }; },
      getCamera: function () {
        return { x: cam.x, y: cam.y, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, fov: cam.fov };
      },
      getCameraMode: function () { return mode; },
      setCameraMode: function (m) { if (MODE_K.hasOwnProperty(m)) mode = m; }
    };
  }

  window.SparkView3D = { create: create };
})();
