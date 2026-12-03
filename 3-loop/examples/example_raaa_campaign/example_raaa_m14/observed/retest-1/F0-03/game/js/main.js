/* SPARK RUN — page shell: real-time loop, input, HUD, overlay, 3D view controls, test hook. */
(function () {
  'use strict';

  var TEST_MODE = /[?&#]test=1(?:&|#|$)/.test(location.href) || location.href.indexOf('test=1') !== -1;
  var TICK_MS = 1000 / 60;
  var CAMERAS = ['chase', 'first', 'top'];
  var CAMERA_NAME = { chase: 'chase', first: 'first person', top: 'top' };

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* ignore */ } }

  function init() {
    var $ = function (id) { return document.getElementById(id); };
    var el = {
      canvas: $('game'), view3d: $('view3d'), viewToggle: $('view-toggle'), cameraCycle: $('camera-cycle'),
      score: $('score'), high: $('high-score'), level: $('level'), lives: $('lives'),
      overlay: $('overlay'), announcer: $('announcer'), dpad: $('dpad'), mute: $('mute'), pause: $('pause'),
      hud: $('hud'), controls: $('controls'), app: $('app')
    };
    var audio = window.SparkAudio || { available: false, unlock: function () {}, play: function () {} };

    var lastOverlayKey = null;
    var view3d = null;      // created after the simulation (see 3D view below)
    var viewMode = '2d';
    var cameraMode = 'chase';

    function announce(text) {
      // Clear first so that repeated announcements are re-read.
      el.announcer.textContent = '';
      el.announcer.textContent = text;
    }

    function onPhase(phase, prev, s) {
      switch (phase) {
        case 'ready':
          if (prev === 'levelComplete') announce('Level ' + s.level + '. Ready');
          else announce('Ready');
          break;
        case 'paused': announce('Paused'); break;
        case 'gameOver':
          if (s === sim.s) lsSet('sparkrun.highScore', String(s.highScore));
          announce('Game over');
          break;
        case 'title': announce('Title'); break;
        case 'playing': break; // keep the last announcement (Ready / Paused)
        case 'dying': announce('Spark lost. ' + s.lives + ' lives left'); break;
        case 'levelComplete': announce('Level ' + s.level + ' complete'); break;
        default: break;
      }
      updateOverlay();
    }

    var sim = window.SparkSim.create({
      onSfx: function (name, muted) { audio.play(name, muted); },
      onPhase: onPhase,
      onMute: function (m) { lsSet('sparkrun.muted', m ? '1' : '0'); },
      onTick: function () { if (view3d) view3d.glide(); }
    });
    var s = sim.s;

    // ---- game modes: classic (sim) or endless (OVERFLOW, SPEC 14) ----
    var current = 'classic';
    function cur() { return current === 'endless' ? endless.s : sim.s; }
    function activeSim() { return current === 'endless' ? endless : sim; }
    function toClassicTitle() {
      current = 'classic';
      sim.reset({ seed: 1, phase: 'title' });
    }
    var endless = window.SparkEndless.create({
      audio: s.audio,
      onSfx: function (name, muted) { audio.play(name, muted); },
      onPhase: function (phase, prev, st) { onPhase(phase, prev, st); },
      onEvent: function (type) { if (type === 'overflow') announce('Overflow'); },
      toggleMute: function () { sim.toggleMute(); },
      reducedMotion: function () { return sim.s.reducedMotion; }
    });

    // persisted settings
    var hs = parseInt(lsGet('sparkrun.highScore'), 10);
    if (isFinite(hs) && hs > 0) s.highScore = hs;
    var storedHigh = s.highScore;
    s.audio.muted = lsGet('sparkrun.muted') === '1';
    s.audio.available = !!audio.available;
    try {
      var mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
      if (mq) {
        s.reducedMotion = !!mq.matches;
        var onMq = function () { s.reducedMotion = !!mq.matches; };
        if (mq.addEventListener) mq.addEventListener('change', onMq);
        else if (mq.addListener) mq.addListener(onMq);
      }
    } catch (e) { /* ignore */ }

    // ---- overlay & HUD ----
    function updateOverlay() {
      var s = cur();
      var key = current + ':' + s.phase + ':' + s.level;
      if (key === lastOverlayKey) return;
      lastOverlayKey = key;
      var html = null;
      switch (s.phase) {
        case 'title':
          html = '<div class="panel"><div class="big">SPARK RUN</div>' +
            '<div class="small">Press ENTER or SPACE to start</div>' +
            '<div class="small">Arrows / WASD to steer &middot; P pause &middot; M mute</div></div>';
          break;
        case 'ready':
          html = '<div class="big">READY</div><div class="small">Level ' + s.level + '</div>';
          break;
        case 'paused':
          html = '<div class="panel"><div class="big">PAUSED</div><div class="small">Press P or ESC to resume</div></div>';
          break;
        case 'gameOver':
          html = '<div class="panel"><div class="big">GAME OVER</div><div class="small">Press ENTER for the title screen</div></div>';
          break;
        case 'levelComplete':
          html = '<div class="big">LEVEL CLEAR</div>';
          break;
        default:
          html = null;
      }
      if (html === null) {
        el.overlay.hidden = true;
        el.overlay.innerHTML = '';
      } else {
        el.overlay.innerHTML = html;
        el.overlay.hidden = false;
      }
    }

    var hudCache = {};
    function setText(node, k, v) {
      if (hudCache[k] !== v) { hudCache[k] = v; node.textContent = v; }
    }
    function updateHud() {
      var s = cur();
      setText(el.score, 'score', String(s.score));
      setText(el.high, 'high', String(s.highScore));
      if (s === sim.s && s.highScore !== storedHigh && s.highScore > 0) { storedHigh = s.highScore; lsSet('sparkrun.highScore', String(s.highScore)); }
      if (s.audio.available && !audio.available) s.audio.available = false;
      setText(el.level, 'level', String(s.level));
      if (hudCache.lives !== s.lives) {
        hudCache.lives = s.lives;
        el.lives.setAttribute('data-lives', String(s.lives));
        el.lives.setAttribute('aria-label', s.lives + (s.lives === 1 ? ' life' : ' lives'));
        var n = Math.max(0, Math.min(s.lives, 20));
        el.lives.innerHTML = '';
        for (var i = 0; i < n; i++) {
          var sp = document.createElement('span');
          sp.className = 'life-icon';
          sp.setAttribute('aria-hidden', 'true');
          el.lives.appendChild(sp);
        }
      }
      var paused = s.phase === 'paused' ? 'true' : 'false';
      if (el.pause.getAttribute('aria-pressed') !== paused) el.pause.setAttribute('aria-pressed', paused);
      var muted = s.audio.muted ? 'true' : 'false';
      if (el.mute.getAttribute('aria-pressed') !== muted) el.mute.setAttribute('aria-pressed', muted);
      updateOverlay();
    }

    // ---- layout ----
    var renderer = window.SparkRender.create(el.canvas, sim.MAZE, sim.W, sim.H);

    // ---- 3D view: view and camera state, persistence, controls ----
    function applyView(v) {
      viewMode = v;
      el.canvas.hidden = v === '3d';
      el.view3d.hidden = v !== '3d';
      el.viewToggle.setAttribute('aria-pressed', v === '3d' ? 'true' : 'false');
    }
    function setView(v) {
      if (v !== '2d' && v !== '3d') return;
      if (v === viewMode) return;
      applyView(v);
      lsSet('sparkrun.view', v);
      announce(v === '3d' ? '3D view' : '2D view');
    }
    function toggleView() { setView(viewMode === '2d' ? '3d' : '2d'); }

    function applyCamera(m) {
      cameraMode = m;
      view3d.setCameraMode(m);
      el.cameraCycle.setAttribute('data-camera', m);
      el.cameraCycle.textContent = 'Camera: ' + CAMERA_NAME[m] + ' (C)';
    }
    function setCamera(m) {
      if (CAMERAS.indexOf(m) < 0 || m === cameraMode) return;
      applyCamera(m);
      lsSet('sparkrun.camera', m);
      announce('Camera ' + CAMERA_NAME[m]);
    }
    function cycleCamera() {
      setCamera(CAMERAS[(CAMERAS.indexOf(cameraMode) + 1) % CAMERAS.length]);
    }

    var initialCamera = lsGet('sparkrun.camera');
    if (CAMERAS.indexOf(initialCamera) < 0) initialCamera = 'chase';
    var initialView = lsGet('sparkrun.view');
    if (initialView !== '2d' && initialView !== '3d') initialView = '2d';

    view3d = window.SparkView3D.create(el.view3d, s, sim.MAZE, sim.W, sim.H, initialCamera);
    applyCamera(initialCamera);
    applyView(initialView);

    function layout() {
      var vw = document.documentElement.clientWidth || window.innerWidth;
      var vh = window.innerHeight;
      var dpadH = (getComputedStyle(el.dpad).display !== 'none') ? el.dpad.offsetHeight + 4 : 0;
      var used = el.hud.offsetHeight + el.controls.offsetHeight + dpadH + 8 + 8 + 4;
      var availH = Math.max(58, vh - used);
      var availW = Math.max(54, vw - 8);
      var cssW = Math.floor(Math.min(availW, availH * 27 / 29));
      var cssH = Math.floor(cssW * 29 / 27);
      var dpr = window.devicePixelRatio || 1;
      renderer.resize(cssW, cssH, dpr);
      view3d.resize(cssW, cssH, dpr);
    }
    window.addEventListener('resize', layout);
    layout();

    // ---- input ----
    var PREVENT = { ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Space: 1 };
    function keyCode(code) {
      if (code === 'KeyV') toggleView();
      else if (code === 'KeyC') cycleCamera();
      else if (current === 'endless' && (code === 'Enter' || code === 'Space') && cur().phase === 'gameOver') toClassicTitle();
      else activeSim().key(code);
      updateHud();
    }
    window.addEventListener('keydown', function (ev) {
      audio.unlock();
      if (PREVENT[ev.code]) ev.preventDefault();
      // A focused control button keeps its own Enter/Space activation during play, but on the
      // title and game-over screens Enter/Space must start the game even if a button has focus
      // (e.g. after clicking #view-toggle), so the press is then consumed here.
      var startKey = ev.code === 'Enter' || ev.code === 'Space';
      if (startKey && ev.target && ev.target.tagName === 'BUTTON') {
        if (cur().phase !== 'title' && cur().phase !== 'gameOver') return;
        ev.preventDefault();
      }
      keyCode(ev.code);
    });

    var swipe = null;
    function swipeDown(ev) {
      audio.unlock();
      swipe = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
      try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    }
    function endSwipe(ev) {
      if (!swipe || swipe.id !== ev.pointerId) return;
      var dx = ev.clientX - swipe.x, dy = ev.clientY - swipe.y;
      swipe = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) activeSim().input(dx > 0 ? 'right' : 'left');
      else activeSim().input(dy > 0 ? 'down' : 'up');
    }
    [el.canvas, el.view3d].forEach(function (c) {
      c.addEventListener('pointerdown', swipeDown);
      c.addEventListener('pointerup', endSwipe);
      c.addEventListener('pointercancel', function () { swipe = null; });
    });
    window.addEventListener('pointerup', endSwipe);

    var dpadButtons = el.dpad.querySelectorAll('button[data-dir]');
    for (var i = 0; i < dpadButtons.length; i++) {
      (function (b) {
        b.addEventListener('pointerdown', function (ev) {
          audio.unlock();
          ev.preventDefault();
          activeSim().input(b.getAttribute('data-dir'));
        });
        b.addEventListener('click', function () { activeSim().input(b.getAttribute('data-dir')); });
      })(dpadButtons[i]);
    }
    el.mute.addEventListener('click', function () { audio.unlock(); sim.toggleMute(); updateHud(); });
    el.pause.addEventListener('click', function () { activeSim().togglePause(); updateHud(); });
    el.viewToggle.addEventListener('click', function () { toggleView(); updateHud(); });
    el.cameraCycle.addEventListener('click', function () { cycleCamera(); updateHud(); });

    // ---- test hook ----
    // In 3D view the scene is redrawn after every state-changing call, so the canvas never lags the state.
    function redraw3d() {
      if (viewMode === '3d') {
        try { view3d.render(); } catch (e) { /* rendering must never break the game */ }
      }
    }
    function wrap(fn) {
      return function () {
        var r = fn.apply(null, arguments);
        redraw3d();
        updateHud();
        return r;
      };
    }
    var debug = {};
    var debugNames = {};
    Object.keys(sim.debug).concat(Object.keys(endless.debug)).forEach(function (k) { debugNames[k] = true; });
    Object.keys(debugNames).forEach(function (k) {
      debug[k] = wrap(function () {
        var d = activeSim().debug;
        return d[k] ? d[k].apply(null, arguments) : undefined;
      });
    });
    window.SparkRun = {
      reset: function (opts) {
        var r;
        if (opts && opts.mode === 'endless') { current = 'endless'; r = endless.reset(opts); }
        else { current = 'classic'; r = sim.reset(opts); }
        view3d.snap();
        redraw3d();
        updateHud();
        return r;
      },
      step: function () {
        var r = activeSim().step.apply(null, arguments);
        if (viewMode === '3d') view3d.render();
        updateHud();
        return r;
      },
      input: wrap(function (d) { activeSim().input(d); }),
      key: wrap(keyCode),
      getState: function () { return activeSim().getState(); },
      endless: { tileAt: function (x, y) { return current === 'endless' ? endless.tileAt(x, y) : null; } },
      debug: debug,
      view3d: {
        getView: function () { return viewMode; },
        setView: function (v) { setView(v); },
        getCameraMode: function () { return cameraMode; },
        setCameraMode: function (m) { setCamera(m); },
        getCamera: function () { return view3d.getCamera(); },
        project: function (x, y, z) { return view3d.project(x, y, z); },
        render: function () { view3d.render(); },
        pixel: function (px, py) { return view3d.pixel(px, py); },
        stats: function () { return view3d.stats(); }
      },
      testMode: TEST_MODE
    };

    // ---- main loop ----
    var last = null, acc = 0, frame = 0;
    function loop(now) {
      frame++;
      if (!TEST_MODE) {
        if (last === null) last = now;
        var dt = now - last;
        last = now;
        if (dt < 0) dt = 0;
        if (dt > 250) dt = 250;
        acc += dt;
        var n = 0;
        while (acc >= TICK_MS && n < 10) { activeSim().step(1); acc -= TICK_MS; n++; }
        if (n >= 10 && acc > TICK_MS) acc = 0;
      }
      try { renderer.draw(s, frame); } catch (e) { /* rendering must never break the game */ }
      if (viewMode === '3d') {
        try { view3d.render(); } catch (e) { /* rendering must never break the game */ }
      }
      updateHud();
      window.requestAnimationFrame(loop);
    }

    updateHud();
    updateOverlay();
    announce('Title');
    window.requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
