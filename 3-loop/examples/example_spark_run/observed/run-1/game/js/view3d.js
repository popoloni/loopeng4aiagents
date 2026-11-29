/* SPARK RUN — 3D view shell (SPEC §13). Canvas 2D only.
 * Presentation only: it reads the simulation through hooks and never writes to it.
 * Owns the view and camera mode, their persistence, the #view3d canvas and the
 * SparkRun.view3d hook. */
(function () {
  'use strict';

  var core = window.SparkCore;
  var RUN = window.SparkRun;
  var VIEW_KEY = 'sparkrun.view';
  var CAMERA_KEY = 'sparkrun.camera';
  var CAMERAS = ['chase', 'first', 'top'];
  var CAMERA_WORDS = { chase: 'chase', first: 'first person', top: 'top' };
  var BG = '#06120c';
  var TWO_PI = Math.PI * 2;
  var HEADING = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 };

  var els = null;   // { game, view3d, toggle, cycle, announce }
  var canvas = null;
  var ctx = null;
  var view = '2d';
  var mode = 'chase';
  var draws = 0;
  var cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 60 };

  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
  }

  // Wrap an angle into [−π, π) (13.4).
  function wrap(a) {
    return a - TWO_PI * Math.floor((a + Math.PI) / TWO_PI);
  }

  // Targets of the current camera mode for Spark's state (13.4).
  function targets(S) {
    var P = S.player;
    var psi = HEADING[P.dir] !== undefined ? HEADING[P.dir] : 0;
    if (mode === 'first') {
      return { x: P.x, y: 0.55, z: P.y, yaw: psi, pitch: 0.05, fov: 75, k: 0.25 };
    }
    if (mode === 'top') {
      if (S.gameMode === 'endless') return { x: 13, y: 30, z: P.y - 6, yaw: 0, pitch: Math.PI / 2, fov: 50, k: 0.12 };
      return { x: 13, y: 36, z: 14, yaw: 0, pitch: Math.PI / 2, fov: 45, k: 0.12 };
    }
    return {
      x: P.x - 3.2 * Math.sin(psi), y: 4.2, z: P.y + 3.2 * Math.cos(psi),
      yaw: psi, pitch: 0.75, fov: 60, k: 0.12
    };
  }

  // Snap: the camera equals the targets exactly (after reset and at load).
  function snap(S) {
    var t = targets(S);
    cam = { x: t.x, y: t.y, z: t.z, yaw: wrap(t.yaw), pitch: t.pitch, fov: t.fov };
  }

  // A reset only marks the snap as pending. It is applied on the next read or tick, with the
  // camera mode in effect at that moment, so the result never depends on the mode that was
  // active before the reset (determinism, AC-12.4).
  var pendingSnap = false;
  function settle() {
    if (pendingSnap) {
      pendingSnap = false;
      snap(core.raw());
    }
  }

  // Glide: one step toward the targets, after every simulated tick (13.4).
  function glide(S) {
    settle();
    var t = targets(S);
    var k = S.reducedMotion ? 1 : t.k;
    cam.x += (t.x - cam.x) * k;
    cam.y += (t.y - cam.y) * k;
    cam.z += (t.z - cam.z) * k;
    cam.yaw = wrap(cam.yaw + wrap(t.yaw - cam.yaw) * k);
    cam.pitch += (t.pitch - cam.pitch) * k;
    cam.fov += (t.fov - cam.fov) * k;
  }

  // Focal length in backing-store pixels: f = (H / 2) / tan(fov / 2) (13.3).
  function focal() {
    return (canvas.height / 2) / Math.tan((cam.fov * Math.PI / 180) / 2);
  }

  // Projection of a world point with the current camera (13.3).
  function project(x, y, z) {
    settle();
    if (!canvas) return null;
    var W = canvas.width, H = canvas.height;
    var sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    var sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
    var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    var depth = dx * (sy * cp) + dy * (-sp) + dz * (-cy * cp);
    if (depth < 0.05) return null;
    var xc = dx * cy + dz * sy;
    var yc = dx * (sy * sp) + dy * cp + dz * (-cy * sp);
    var f = focal();
    return { x: W / 2 + f * xc / depth, y: H / 2 - f * yc / depth, depth: depth };
  }

  // ---------------------------------------------------------------- scene (13.5)
  var COLOUR = {
    gate: '#f59e0b',
    wallTop: '#166534',
    wallNS: '#22c55e',
    wallEW: '#15803d',
    flash: '#ffffff',
    bit: '#86efac',
    core: '#f0abfc',
    spark: '#7dd3fc',
    bonus: '#fb923c',
    frightened: '#334155',
    returning: '#ffffff',
    drone: {
      hunter: '#facc15', scout: '#34d399', pincer: '#a78bfa', drifter: '#cbd5e1',
      lancer: '#fb7185', sleeper: '#94a3b8', faller: '#fb923c', sweeper: '#4ade80'
    },
    asleep: '#475569',
    glitch: '#ef4444',
    pickup: { laser: '#f43f5e', freeze: '#67e8f9', bomb: '#e5e7eb', stealth: '#71717a', fire: '#f97316', magnet: '#60a5fa' }
  };
  var WALL_H = 0.8;
  var ENDLESS_WALL_RANGE = 30;   // 14.8: wall boxes within 30 rows of the camera
  var W_ENDLESS = 27;            // endless columns 0-26 (14.2)
  var GATE_Y = 0.02;

  // Tick of the most recent 'phase' event with this phase, or null (events last until reset).
  function phaseTick(S, name) {
    for (var i = S.events.length - 1; i >= 0; i--) {
      var ev = S.events[i];
      if (ev.type === 'phase' && ev.phase === name) return ev.tick;
    }
    return null;
  }

  // Fills a quad through four world points; skipped when any corner has no projection.
  function fillQuad(pts, colour) {
    var q = [];
    for (var i = 0; i < pts.length; i++) {
      var p = project(pts[i][0], pts[i][1], pts[i][2]);
      if (!p) return;
      q.push(p);
    }
    ctx.beginPath();
    ctx.moveTo(q[0].x, q[0].y);
    for (var j = 1; j < q.length; j++) ctx.lineTo(q[j].x, q[j].y);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  }

  // Billboard disc: projected centre, screen radius = radius · f / depth.
  function fillDisc(x, y, z, radius, colour) {
    var p = project(x, y, z);
    if (!p) return;
    var r = radius * focal() / p.depth;
    if (!(r > 0)) return;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TWO_PI);
    ctx.fillStyle = colour;
    ctx.fill();
  }

  // Wall box on tile (c, r). Side faces toward open neighbours are drawn only from outside
  // their plane; the top face only when the camera is above it. Sides are drawn before the top.
  function drawWall(open, c, r, topColour) {
    var x0 = c - 0.5, x1 = c + 0.5, z0 = r - 0.5, z1 = r + 0.5, h = WALL_H;
    if (open(c, r - 1) && cam.z < z0) fillQuad([[x0, 0, z0], [x1, 0, z0], [x1, h, z0], [x0, h, z0]], COLOUR.wallNS);
    if (open(c, r + 1) && cam.z > z1) fillQuad([[x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]], COLOUR.wallNS);
    if (open(c - 1, r) && cam.x < x0) fillQuad([[x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0]], COLOUR.wallEW);
    if (open(c + 1, r) && cam.x > x1) fillQuad([[x1, 0, z0], [x1, 0, z1], [x1, h, z1], [x1, h, z0]], COLOUR.wallEW);
    if (cam.y > h) fillQuad([[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]], topColour);
  }

  // Draws the whole 3D scene into #view3d (13.5): background, gate decal, then every wall
  // and sprite sorted farthest first (painter's algorithm).
  function drawScene(S) {
    var tiles = S.tiles, P = S.player, tick = S.tick;
    var topColour = COLOUR.wallTop;
    if (S.phase === 'levelComplete' && !S.reducedMotion) {
      var tl = phaseTick(S, 'levelComplete');
      if (tl !== null && Math.floor((tick - tl) / 15) % 2 === 1) topColour = COLOUR.flash;
    }

    var endless = S.gameMode === 'endless' && !!S.endless;
    var r, c;
    var items = [];
    var add = function (x, y, z, fn, args) {
      var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      items.push({ d2: dx * dx + dy * dy + dz * dz, x: x, z: z, fn: fn, args: args });
    };
    var disc = function (x, y, z, radius, colour) { add(x, y, z, fillDisc, [x, y, z, radius, colour]); };

    if (endless) {
      // Endless world (14.8): tiles come from the live rows; the glitch is a vertical quad.
      var tileAt = window.SparkRun.endless.tileAt;
      var open = function (cc, rr) {
        var t = tileAt(cc, rr);
        return t !== null && t !== '#';
      };
      var zc = Math.floor(cam.z);
      for (r = zc - ENDLESS_WALL_RANGE; r <= zc + ENDLESS_WALL_RANGE; r++) {
        for (c = 0; c < W_ENDLESS; c++) {
          var et = tileAt(c, r);
          if (et === '#') add(c, 0.4, r, drawWall, [open, c, r, topColour]);
          else if (et === '.') disc(c, 0.12, r, 0.07, COLOUR.bit);
          else if (et === 'o') disc(c, 0.25, r, 0.2, COLOUR.core);
        }
      }
      S.endless.pickupList.forEach(function (p) {
        if (tileAt(p.x, p.y) === 'P') disc(p.x, 0.3, p.y, 0.3, COLOUR.pickup[p.type] || COLOUR.flash);
      });
      var g = S.endless.glitchY;
      var gq = [[-0.5, 0, g], [26.5, 0, g], [26.5, 2, g], [-0.5, 2, g]];
      add(13, 1, g, fillQuad, [gq, COLOUR.glitch]);
    } else {
      // 1. Floor decal: the gate.
      for (r = 0; r < tiles.length; r++) {
        for (c = 0; c < tiles[r].length; c++) {
          if (tiles[r][c] === '-') {
            fillQuad([[c - 0.5, GATE_Y, r - 0.5], [c + 0.5, GATE_Y, r - 0.5],
                      [c + 0.5, GATE_Y, r + 0.5], [c - 0.5, GATE_Y, r + 0.5]], COLOUR.gate);
          }
        }
      }

      // 2. Everything else, sorted by squared distance from the camera to the centre.
      var classicOpen = function (cc, rr) {
        return rr >= 0 && rr < tiles.length && cc >= 0 && cc < tiles[rr].length && tiles[rr][cc] !== '#';
      };
      for (r = 0; r < tiles.length; r++) {
        for (c = 0; c < tiles[r].length; c++) {
          var ch = tiles[r][c];
          if (ch === '#') add(c, 0.4, r, drawWall, [classicOpen, c, r, topColour]);
          else if (ch === '.') disc(c, 0.12, r, 0.07, COLOUR.bit);
          else if (ch === 'o') disc(c, 0.25, r, 0.2, COLOUR.core);
        }
      }
      if (S.bonus) disc(S.bonus.tileX, 0.35, S.bonus.tileY, 0.25, COLOUR.bonus);
    }

    // Spark: not drawn in first person; shrinks while dying (60 ticks).
    if (mode !== 'first') {
      var sparkR = 0.35;
      var td = S.phase === 'dying' ? phaseTick(S, 'dying') : null;
      if (td !== null) sparkR *= Math.max(0, 1 - (tick - td) / 60);
      if (sparkR > 0) disc(P.x, 0.4, P.y, sparkR, COLOUR.spark);
    }

    S.drones.forEach(function (d) {
      var colour = COLOUR.drone[d.name] || COLOUR.flash;
      var radius = 0.35;
      if (d.state === 'asleep') {
        colour = COLOUR.asleep;
      } else if (d.state === 'returning') {
        colour = COLOUR.returning;
        radius = 0.12;
      } else if (d.state === 'frightened') {
        colour = COLOUR.frightened;
        if (S.overload.flashing && Math.floor(tick / 15) % 2 === 1) colour = COLOUR.flash;
      }
      disc(d.x, 0.4, d.y, radius, colour);
    });

    items.sort(function (a, b) { return (b.d2 - a.d2) || (b.z - a.z) || (b.x - a.x); });
    for (var i = 0; i < items.length; i++) items[i].fn.apply(null, items[i].args);
  }

  // Draws the 3D scene into #view3d, whatever the view is (13.2).
  function render() {
    settle();
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawScene(core.raw());
    draws += 1;
  }

  function pixel(px, py) {
    if (!ctx) return null;
    var d = ctx.getImageData(px, py, 1, 1).data;
    return [d[0], d[1], d[2]];
  }

  // Same CSS size as #game, backing store scaled by devicePixelRatio (9.2, 13.1).
  function resize(el, size) {
    canvas = el;
    ctx = canvas.getContext('2d');
    var dpr = window.devicePixelRatio || 1;
    canvas.style.width = size.w.toFixed(2) + 'px';
    canvas.style.height = size.h.toFixed(2) + 'px';
    canvas.width = Math.max(1, Math.round(size.w * dpr));
    canvas.height = Math.max(1, Math.round(size.h * dpr));
  }

  // Automatic drawing: only while the view is 3d (13.6).
  function frame() {
    if (view === '3d') render();
  }

  // Shows the visible view, updates the controls to match the state.
  function paint() {
    var is3d = view === '3d';
    els.game.hidden = is3d;
    els.view3d.hidden = !is3d;
    els.toggle.setAttribute('aria-pressed', is3d ? 'true' : 'false');
    els.toggle.textContent = is3d ? 'View: 3D' : 'View: 2D';
    els.cycle.setAttribute('data-camera', mode);
    els.cycle.textContent = 'Camera: ' + mode;
    frame();
  }

  function setView(v) {
    if (v !== '2d' && v !== '3d') return;
    var changed = v !== view;
    view = v;
    storageSet(VIEW_KEY, v);
    paint();
    if (changed) els.announce(v === '3d' ? '3D view' : '2D view');
  }

  function setCameraMode(m) {
    if (CAMERAS.indexOf(m) < 0) return;
    var changed = m !== mode;
    mode = m;
    storageSet(CAMERA_KEY, m);
    paint();
    if (changed) els.announce('Camera ' + CAMERA_WORDS[m]);
  }

  function cycleCamera() {
    setCameraMode(CAMERAS[(CAMERAS.indexOf(mode) + 1) % CAMERAS.length]);
  }

  // KeyV / KeyC from the keyboard or SparkRun.key (13.1). Never touches the simulation.
  function onViewKey(code) {
    if (code === 'KeyV') setView(view === '3d' ? '2d' : '3d');
    else if (code === 'KeyC') cycleCamera();
  }

  // options: { game, view3d, toggle, cycle, announce }; size: { w, h } CSS px of #game.
  function init(options, size) {
    els = options;
    var sv = storageGet(VIEW_KEY);
    var sc = storageGet(CAMERA_KEY);
    view = sv === '3d' ? '3d' : '2d';
    mode = CAMERAS.indexOf(sc) >= 0 ? sc : 'chase';

    resize(els.view3d, size);
    snap(core.raw());
    paint();

    els.toggle.addEventListener('click', function () { setView(view === '3d' ? '2d' : '3d'); });
    els.cycle.addEventListener('click', cycleCamera);

    core.hooks.onTick = glide;
    core.hooks.onReset = function () { pendingSnap = true; };
    core.hooks.onViewKey = onViewKey;
  }

  window.SparkView3D = {
    init: init,
    resize: resize,
    frame: frame
  };

  RUN.view3d = {
    getView: function () { return view; },
    setView: setView,
    getCameraMode: function () { return mode; },
    setCameraMode: setCameraMode,
    getCamera: function () {
      settle();
      return { x: cam.x, y: cam.y, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, fov: cam.fov };
    },
    project: project,
    render: render,
    pixel: pixel,
    stats: function () { return { draws: draws }; }
  };
})();
