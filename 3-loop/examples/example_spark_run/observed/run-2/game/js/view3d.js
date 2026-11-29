/* SPARK RUN 3D view (SPEC section 13): a Canvas 2D perspective drawing of the same game state.
   It only reads the state it is given and never changes the simulation. Loaded after render.js, before main.js. */
(function (root) {
  'use strict';

  var VIEWS = ['2d', '3d'];
  var CAMERAS = ['chase', 'first', 'top'];
  var TWO_PI = Math.PI * 2;
  var BG = '#06120c';
  var GATE = '#f59e0b';
  var SIDE_NS = '#22c55e';
  var SIDE_EW = '#15803d';
  var TOP = '#166534';
  var TOP_FLASH = '#ffffff';
  var SPARK = '#7dd3fc';
  var BIT = '#86efac';
  var CORE = '#f0abfc';
  var BONUS = '#fb923c';
  var FRIGHT = '#334155';
  var DRONE = {
    hunter: '#facc15', scout: '#34d399', pincer: '#a78bfa', drifter: '#cbd5e1',
    lancer: '#fb7185', sleeper: '#94a3b8', faller: '#fb923c', sweeper: '#4ade80'
  };
  var DRONE_ASLEEP = '#475569';
  var GLITCH = '#ef4444';
  var PICKUP = {
    laser: '#f43f5e', freeze: '#67e8f9', bomb: '#e5e7eb', stealth: '#71717a', fire: '#f97316', magnet: '#60a5fa'
  };
  var HEADING = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 };
  var MODE = {
    chase: { k: 0.12 },
    first: { k: 0.25 },
    top: { k: 0.12 }
  };

  function wrapAngle(a) { return a - TWO_PI * Math.floor((a + Math.PI) / TWO_PI); }
  function sget(key) { try { return root.localStorage.getItem(key); } catch (e) { return null; } }
  function sset(key, value) { try { root.localStorage.setItem(key, value); } catch (e) { /* storage unavailable */ } }

  // Camera targets (13.4). Spark's heading ψ is taken from its dir.
  function targetFor(mode, st) {
    var p = st.player || { x: 13, y: 23, dir: 'up' };
    var endless = st.gameMode === 'endless';
    if (mode === 'top') {
      // 14.8: the endless top target follows Spark north.
      if (endless) return { x: 13, y: 30, z: p.y - 6, yaw: 0, pitch: Math.PI / 2, fov: 50 };
      return { x: 13, y: 36, z: 14, yaw: 0, pitch: Math.PI / 2, fov: 45 };
    }
    var psi = HEADING[p.dir] !== undefined ? HEADING[p.dir] : 0;
    if (mode === 'first') return { x: p.x, y: 0.55, z: p.y, yaw: psi, pitch: 0.05, fov: 75 };
    return {
      x: p.x - 3.2 * Math.sin(psi), y: 4.2, z: p.y + 3.2 * Math.cos(psi),
      yaw: psi, pitch: 0.75, fov: 60
    };
  }

  // Projection basis for a camera (13.3).
  function basis(c) {
    var sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    var sp = Math.sin(c.pitch), cp = Math.cos(c.pitch);
    return {
      fwd: [sy * cp, -sp, -cy * cp],
      right: [cy, 0, sy],
      up: [sy * sp, cp, -cy * sp]
    };
  }

  function projector(c, W, H) {
    var B = basis(c);
    var f = (H / 2) / Math.tan(c.fov * Math.PI / 360);
    return function (x, y, z) {
      var dx = x - c.x, dy = y - c.y, dz = z - c.z;
      var depth = dx * B.fwd[0] + dy * B.fwd[1] + dz * B.fwd[2];
      if (depth < 0.05) return null;
      var xc = dx * B.right[0] + dy * B.right[1] + dz * B.right[2];
      var yc = dx * B.up[0] + dy * B.up[1] + dz * B.up[2];
      return { x: W / 2 + f * xc / depth, y: H / 2 - f * yc / depth, depth: depth };
    };
  }

  function lastPhaseTick(events, name) {
    for (var i = events.length - 1; i >= 0; i--) {
      var e = events[i];
      if (e && e.type === 'phase' && e.phase === name) return e.tick;
    }
    return null;
  }

  function create(opts) {
    var canvas = opts.canvas;
    var ctx = canvas.getContext('2d');
    var getState = opts.getState;
    var lookup = typeof opts.endlessTileAt === 'function' ? opts.endlessTileAt : null;

    var view = sget('sparkrun.view');
    if (VIEWS.indexOf(view) < 0) view = '2d';
    var cameraMode = sget('sparkrun.camera');
    if (CAMERAS.indexOf(cameraMode) < 0) cameraMode = 'chase';

    var cam = null;
    var draws = 0;

    function snap(st) {
      var t = targetFor(cameraMode, st);
      cam = { x: t.x, y: t.y, z: t.z, yaw: wrapAngle(t.yaw), pitch: t.pitch, fov: t.fov };
    }

    // One simulated tick of camera glide (13.4).
    function glide(st) {
      if (!cam) snap(st);
      var t = targetFor(cameraMode, st);
      var k = st.reducedMotion ? 1 : MODE[cameraMode].k;
      cam.x += (t.x - cam.x) * k;
      cam.y += (t.y - cam.y) * k;
      cam.z += (t.z - cam.z) * k;
      cam.pitch += (t.pitch - cam.pitch) * k;
      cam.fov += (t.fov - cam.fov) * k;
      cam.yaw = wrapAngle(cam.yaw + wrapAngle(t.yaw - cam.yaw) * k);
    }

    function drawShape(shape, cx, cy, s, colour) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      if (shape === 'square') {
        ctx.rect(cx - s, cy - s, 2 * s, 2 * s);
      } else if (shape === 'rsquare') {
        var x = cx - s, y = cy - s, w = 2 * s, r = 0.35 * s;
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.arcTo(x + w, y, x + w, y + r, r);
        ctx.lineTo(x + w, y + w - r);
        ctx.arcTo(x + w, y + w, x + w - r, y + w, r);
        ctx.lineTo(x + r, y + w);
        ctx.arcTo(x, y + w, x, y + w - r, r);
        ctx.lineTo(x, y + r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath();
      } else if (shape === 'diamond') {
        ctx.moveTo(cx, cy - s);
        ctx.lineTo(cx + s, cy);
        ctx.lineTo(cx, cy + s);
        ctx.lineTo(cx - s, cy);
        ctx.closePath();
      } else if (shape === 'hexagon') {
        for (var i = 0; i < 6; i++) {
          var a = i * Math.PI / 3;
          var hx = cx + s * Math.cos(a), hy = cy + s * Math.sin(a);
          if (i === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
      } else {
        ctx.arc(cx, cy, s, 0, TWO_PI);
      }
      ctx.fill();
    }

    function drawScene(st) {
      var W = canvas.width, H = canvas.height;
      var P = projector(cam, W, H);
      var f = (H / 2) / Math.tan(cam.fov * Math.PI / 360);
      var tiles = st.maze.tiles, MW = st.maze.width, MH = st.maze.height;
      var tick = st.tick, phase = st.phase, events = st.events || [];
      var endless = st.gameMode === 'endless' && !!st.endless && lookup !== null;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, W, H);

      function ch(c, r) {
        if (endless) {
          if (c < 0 || c >= MW) return null;
          var v = lookup(c, r);
          return v === undefined ? null : v;
        }
        if (c < 0 || r < 0 || c >= MW || r >= MH) return null;
        return tiles[r].charAt(c);
      }
      function open(c, r) { var t = ch(c, r); return t !== null && t !== '#'; }

      function quad(pts, colour) {
        var q = [];
        for (var i = 0; i < pts.length; i++) {
          var p = P(pts[i][0], pts[i][1], pts[i][2]);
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

      // Floor decal: the ghost gate (13.5, step 1).
      for (var gr = 0; gr < MH; gr++) for (var gc = 0; gc < MW; gc++) {
        if (ch(gc, gr) === '-') {
          quad([[gc - 0.5, 0.02, gr - 0.5], [gc + 0.5, 0.02, gr - 0.5],
            [gc + 0.5, 0.02, gr + 0.5], [gc - 0.5, 0.02, gr + 0.5]], GATE);
        }
      }

      var topColour = TOP;
      var t0Level = lastPhaseTick(events, 'levelComplete');
      if (phase === 'levelComplete' && !st.reducedMotion && t0Level !== null &&
          Math.floor((tick - t0Level) / 15) % 2 === 1) {
        topColour = TOP_FLASH;
      }

      var objs = [];
      function add(x, y, z, draw) {
        var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
        objs.push({ d: dx * dx + dy * dy + dz * dz, x: x, z: z, draw: draw });
      }
      function sprite(x, y, z, size, shape, colour) {
        add(x, y, z, function () {
          var p = P(x, y, z);
          if (p) drawShape(shape, p.x, p.y, size * f / p.depth, colour);
        });
      }

      // Wall boxes (13.5, step 2).
      function wall(c, r) {
        return function () {
          var x0 = c - 0.5, x1 = c + 0.5, z0 = r - 0.5, z1 = r + 0.5;
          if (open(c, r - 1) && cam.z < z0) quad([[x0, 0, z0], [x1, 0, z0], [x1, 0.8, z0], [x0, 0.8, z0]], SIDE_NS);
          if (open(c, r + 1) && cam.z > z1) quad([[x0, 0, z1], [x1, 0, z1], [x1, 0.8, z1], [x0, 0.8, z1]], SIDE_NS);
          if (open(c - 1, r) && cam.x < x0) quad([[x0, 0, z0], [x0, 0, z1], [x0, 0.8, z1], [x0, 0.8, z0]], SIDE_EW);
          if (open(c + 1, r) && cam.x > x1) quad([[x1, 0, z0], [x1, 0, z1], [x1, 0.8, z1], [x1, 0.8, z0]], SIDE_EW);
          if (cam.y > 0.8) quad([[x0, 0.8, z0], [x1, 0.8, z0], [x1, 0.8, z1], [x0, 0.8, z1]], topColour);
        };
      }

      // Endless: only live rows within 30 rows of the camera's z (14.8); classic: the whole maze.
      var rLo = endless ? Math.floor(cam.z) - 30 : 0;
      var rHi = endless ? Math.floor(cam.z) + 30 : MH - 1;
      for (var r = rLo; r <= rHi; r++) for (var c = 0; c < MW; c++) {
        var t = ch(c, r);
        if (t === '#') {
          add(c, 0.4, r, wall(c, r));
        } else if (t === '.') {
          sprite(c, 0.12, r, 0.07, 'square', BIT);
        } else if (t === 'o') {
          sprite(c, 0.25, r, 0.2, 'diamond', CORE);
        }
      }

      if (endless) {
        // Power-up pickups (circles, colour by type) and the glitch quad (14.8).
        (st.endless.pickups || []).forEach(function (p) {
          sprite(p.x, 0.3, p.y, 0.3, 'circle', PICKUP[p.type] || '#ffffff');
        });
        var g = st.endless.glitchY;
        if (typeof g === 'number' && isFinite(g)) {
          add(13, 1, g, function () {
            quad([[-0.5, 0, g], [26.5, 0, g], [26.5, 2, g], [-0.5, 2, g]], GLITCH);
          });
        }
      }

      // Spark (not drawn in first person; shrinks while dying, 13.5).
      if (cameraMode !== 'first' && st.player) {
        var size = 0.35, drawSpark = true;
        if (phase === 'dying') {
          var t0 = lastPhaseTick(events, 'dying');
          var m = t0 === null ? 1 : Math.max(0, 1 - (tick - t0) / 60);
          size = 0.35 * m;
          drawSpark = m > 0;
        }
        if (drawSpark) sprite(st.player.x, 0.4, st.player.y, size, 'rsquare', SPARK);
      }

      // Drones (13.5): frightened = dark hexagon (flashing white), returning = lens only.
      (st.drones || []).forEach(function (d) {
        if (d.state === 'returning') {
          sprite(d.x, 0.4, d.y, 0.12, 'circle', '#ffffff');
          return;
        }
        var colour = DRONE[d.name] || '#ffffff';
        if (d.name === 'sleeper' && d.state === 'asleep') colour = DRONE_ASLEEP;
        if (d.state === 'frightened') {
          var flash = st.overload && st.overload.flashing && Math.floor(tick / 15) % 2 === 1;
          colour = flash ? '#ffffff' : FRIGHT;
        }
        sprite(d.x, 0.4, d.y, 0.35, 'hexagon', colour);
      });

      if (st.bonus) sprite(st.bonus.tileX, 0.35, st.bonus.tileY, 0.25, 'circle', BONUS);

      objs.sort(function (a, b) { return (b.d - a.d) || (b.z - a.z) || (b.x - a.x); });
      for (var i = 0; i < objs.length; i++) objs[i].draw();
    }

    function render() {
      draws += 1;
      drawScene(getState());
    }

    snap(getState());

    return {
      getView: function () { return view; },
      setView: function (v) {
        if (VIEWS.indexOf(v) >= 0) {
          view = v;
          sset('sparkrun.view', v);
        }
        return view;
      },
      getCameraMode: function () { return cameraMode; },
      setCameraMode: function (m) {
        if (CAMERAS.indexOf(m) >= 0) {
          cameraMode = m;
          sset('sparkrun.camera', m);
        }
        return cameraMode;
      },
      getCamera: function () {
        return { x: cam.x, y: cam.y, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, fov: cam.fov };
      },
      project: function (x, y, z) {
        return projector(cam, canvas.width, canvas.height)(x, y, z);
      },
      render: render,
      pixel: function (px, py) {
        var d = ctx.getImageData(px, py, 1, 1).data;
        return [d[0], d[1], d[2]];
      },
      stats: function () { return { draws: draws }; },
      snap: snap,
      glide: glide
    };
  }

  root.SparkView3D = { create: create, CAMERAS: CAMERAS, VIEWS: VIEWS, BG: BG };
})(window);
