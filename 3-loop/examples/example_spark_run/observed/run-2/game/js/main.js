/* SPARK RUN page controller: DOM, input, audio, real-time loop and the test hook (SPEC sections 3, 6, 9). */
(function (root) {
  'use strict';

  var TEST_MODE = /(^|[?&])test=1(&|#|$)/.test(root.location.search);
  var TICK_MS = 1000 / 60;
  var MAX_TICKS_PER_FRAME = 10;

  var core = root.SparkCore.createGame();
  var render = root.SparkRender;

  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('game');
  var ctx = canvas.getContext('2d');
  var overlay = $('overlay');
  var overlayText = $('overlay-text');
  var startBtn = $('start-classic');
  var endlessBtn = $('start-endless');
  var continueBtn = $('continue');
  var announcer = $('announcer');
  var livesEl = $('lives');
  var pauseBtn = $('pause');
  var muteBtn = $('mute');
  var dpad = $('dpad');
  var stage = $('stage');
  var view3dCanvas = $('view3d');
  var viewToggle = $('view-toggle');
  var cameraBtn = $('camera-cycle');
  var view3d = root.SparkView3D.create({
    canvas: view3dCanvas,
    getState: function () { return core.getState(); },
    endlessTileAt: function (c, r) { return core.endlessTileAt(c, r); }
  });
  var VIEW_WORDS = { '2d': '2D view', '3d': '3D view' };
  var CAMERA_WORDS = { chase: 'Camera chase', first: 'Camera first person', top: 'Camera top' };

  var cssW = 0;
  var cssH = 0;
  var lastLevelAnnounced = null;
  var pointerStart = null;

  // ----- Audio (Web Audio, created only after a user gesture) -----
  var audioCtx = null;
  var SFX_NOTES = {
    bit: [880, 0.04, 'square'],
    core: [520, 0.25, 'triangle'],
    droneEaten: [1200, 0.12, 'square'],
    death: [160, 0.6, 'sawtooth'],
    bonus: [1046, 0.2, 'triangle'],
    extraLife: [1318, 0.35, 'triangle'],
    levelComplete: [784, 0.4, 'triangle']
  };

  function ensureAudio() {
    if (!core.audio.available) return;
    try {
      if (!audioCtx) {
        var AC = root.AudioContext || root.webkitAudioContext;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) {
      core.audio.available = false;
      audioCtx = null;
    }
  }

  function playSfx(name) {
    if (!audioCtx || !SFX_NOTES[name]) return;
    try {
      var n = SFX_NOTES[name];
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = n[2];
      osc.frequency.value = n[0];
      gain.gain.value = 0.05;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      var t = audioCtx.currentTime;
      gain.gain.setValueAtTime(0.05, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + n[1]);
      osc.start(t);
      osc.stop(t + n[1] + 0.02);
    } catch (e) {
      /* audio is optional */
    }
  }

  core.onSfx = playSfx;

  // ----- Announcer and phase hooks -----
  var PHASE_WORDS = { title: 'Title', paused: 'Paused', gameOver: 'Game over', levelComplete: 'Level complete' };

  core.onPhase = function (phase) {
    var s = core.getState();
    var text = null;
    if (phase === 'ready') {
      // A new game (no level announced yet) says Ready; a later level says Level N.
      if (lastLevelAnnounced !== null && lastLevelAnnounced !== s.level) {
        text = 'Level ' + s.level;
      } else {
        text = 'Ready';
      }
      lastLevelAnnounced = s.level;
    } else if (phase === 'gameOver' && s.gameMode === 'endless' && s.endless) {
      // 14.9: an endless game over announces its distance.
      text = 'Distance ' + s.endless.distance;
    } else if (PHASE_WORDS[phase]) {
      text = PHASE_WORDS[phase];
    }
    if (phase === 'title') lastLevelAnnounced = null;
    if (text !== null) announcer.textContent = text;
  };

  // 14.6: an overflow (chain reaching 256) announces itself.
  core.onOverflow = function () {
    announcer.textContent = 'Overflow';
  };

  // 14.7: a pickup announces its power-up, capitalised (for example Laser).
  core.onPowerup = function (type) {
    announcer.textContent = type.charAt(0).toUpperCase() + type.slice(1);
  };

  // ----- Layout -----
  function coarsePointer() {
    try { return root.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; }
  }

  function resizeCanvas() {
    var hud = $('hud').offsetHeight;
    var pad = coarsePointer() ? dpad.offsetHeight : 0;
    var availH = root.innerHeight - hud - pad - 16;
    var availW = root.innerWidth - 16;
    var h = Math.max(120, Math.min(availH, availW * 29 / 27));
    var w = h * 27 / 29;
    cssW = Math.floor(w);
    cssH = Math.floor(cssW * 29 / 27);
    var dpr = root.devicePixelRatio || 1;
    sizeCanvas(canvas, dpr);
    sizeCanvas(view3dCanvas, dpr);
    ctx.setTransform(canvas.width / cssW, 0, 0, canvas.height / cssH, 0, 0);
  }

  function sizeCanvas(c, dpr) {
    c.style.width = cssW + 'px';
    c.style.height = cssH + 'px';
    c.width = Math.round(cssW * dpr);
    c.height = Math.round(cssH * dpr);
  }

  // ----- View and camera (SPEC section 13) -----
  var CAMERA_ORDER = ['chase', 'first', 'top'];

  function applyView() {
    var is3d = view3d.getView() === '3d';
    canvas.hidden = is3d;
    view3dCanvas.hidden = !is3d;
    viewToggle.setAttribute('aria-pressed', is3d ? 'true' : 'false');
    if (is3d) view3d.render();
  }

  function changeView(v) {
    var before = view3d.getView();
    var after = view3d.setView(v);
    applyView();
    if (after !== before) announcer.textContent = VIEW_WORDS[after];
    return after;
  }

  function applyCamera() {
    var m = view3d.getCameraMode();
    cameraBtn.setAttribute('data-camera', m);
    cameraBtn.textContent = 'Camera: ' + m;
  }

  function changeCamera(m) {
    var before = view3d.getCameraMode();
    var after = view3d.setCameraMode(m);
    applyCamera();
    if (after !== before) announcer.textContent = CAMERA_WORDS[after];
    return after;
  }

  function nextCamera() {
    var i = CAMERA_ORDER.indexOf(view3d.getCameraMode());
    return CAMERA_ORDER[(i + 1) % CAMERA_ORDER.length];
  }

  // KeyV / KeyC never reach the simulation. Returns true when the code was a view key.
  function viewKey(code) {
    if (code === 'KeyV') { changeView(view3d.getView() === '3d' ? '2d' : '3d'); return true; }
    if (code === 'KeyC') { changeCamera(nextCamera()); return true; }
    return false;
  }

  // Advances the simulation n ticks; the camera glides once per simulated tick (13.4).
  function advanceTicks(n) {
    var s = null;
    for (var i = 0; i < n; i++) {
      s = core.step(1);
      view3d.glide(s);
    }
    return s === null ? core.getState() : s;
  }

  // ----- DOM updates -----
  var lastLivesRendered = -1;

  function updateDOM() {
    var s = core.getState();
    $('score').textContent = String(s.score);
    $('high-score').textContent = String(s.highScore);
    $('level').textContent = String(s.level);
    // 14.8: chain and distance HUD, visible only in the endless game.
    var endlessHud = s.gameMode === 'endless' && !!s.endless;
    ['hud-chain', 'hud-chain-label', 'hud-distance', 'hud-distance-label'].forEach(function (id) {
      $(id).hidden = !endlessHud;
    });
    if (endlessHud) {
      $('hud-chain').textContent = String(s.endless.chain);
      $('hud-distance').textContent = String(s.endless.distance);
    }
    livesEl.setAttribute('data-lives', String(s.lives));
    if (lastLivesRendered !== s.lives) {
      lastLivesRendered = s.lives;
      livesEl.textContent = '';
      for (var i = 0; i < Math.max(0, s.lives); i++) {
        var icon = document.createElement('span');
        icon.className = 'life';
        icon.setAttribute('aria-hidden', 'true');
        livesEl.appendChild(icon);
      }
    }

    var phase = s.phase;
    var show = phase === 'title' || phase === 'ready' || phase === 'paused' || phase === 'gameOver';
    overlay.hidden = !show;
    var endlessOver = phase === 'gameOver' && s.gameMode === 'endless' && !!s.endless;
    if (phase === 'title') {
      // 14.9: title hints and the stored best distance (shown only when above 0).
      var lines = ['SPARK RUN', 'Press ENTER to play', 'OVERFLOW: press E'];
      if (s.bestDistance > 0) lines.push('BEST DISTANCE ' + s.bestDistance);
      overlayText.textContent = lines.join('\n');
    }
    else if (phase === 'ready') overlayText.textContent = 'READY';
    else if (phase === 'paused') overlayText.textContent = 'PAUSED';
    else if (endlessOver) overlayText.textContent = 'GAME OVER\nDISTANCE ' + s.endless.distance + '\nSCORE ' + s.score;
    else if (phase === 'gameOver') overlayText.textContent = 'GAME OVER';
    else overlayText.textContent = '';
    startBtn.hidden = phase !== 'title';
    endlessBtn.hidden = phase !== 'title';
    continueBtn.hidden = phase !== 'gameOver';

    var paused = phase === 'paused';
    pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    muteBtn.setAttribute('aria-pressed', s.audio.muted ? 'true' : 'false');
    muteBtn.textContent = s.audio.muted ? 'Unmute' : 'Mute';
  }

  function drawFrame(now) {
    var s = core.getState();
    ctx.setTransform(canvas.width / cssW, 0, 0, canvas.height / cssH, 0, 0);
    render.draw(ctx, s, cssW, cssH, now, function (c, r) { return core.endlessTileAt(c, r); });
    if (view3d.getView() === '3d') view3d.render();
  }

  // ----- Input -----
  function afterInput() {
    ensureAudio();
    updateDOM();
  }

  function keyAction(code) {
    ensureAudio();
    if (viewKey(code)) { updateDOM(); return; }
    core.key(code);
    updateDOM();
  }

  root.addEventListener('keydown', function (e) {
    // A focused button turns Enter/Space into a click on that button; handle it there only,
    // so one press does not act twice (for example gameOver -> title -> new game).
    if ((e.code === 'Enter' || e.code === 'Space') && e.target && e.target.tagName === 'BUTTON') return;
    switch (e.code) {
      case 'ArrowUp': case 'ArrowDown': case 'ArrowLeft': case 'ArrowRight': case 'Space':
        e.preventDefault();
        break;
      default:
        break;
    }
    keyAction(e.code);
  });

  var SWIPE_MIN = 24;
  [canvas, view3dCanvas].forEach(function (surface) {
    surface.style.touchAction = 'none';
    surface.addEventListener('pointerdown', function (e) {
      pointerStart = { x: e.clientX, y: e.clientY };
      ensureAudio();
    });
    surface.addEventListener('pointerup', function (e) {
      if (!pointerStart) return;
      var dx = e.clientX - pointerStart.x;
      var dy = e.clientY - pointerStart.y;
      pointerStart = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) return;
      var dir;
      if (Math.abs(dx) >= Math.abs(dy)) dir = dx > 0 ? 'right' : 'left';
      else dir = dy > 0 ? 'down' : 'up';
      core.input(dir);
      afterInput();
    });
    surface.addEventListener('pointercancel', function () { pointerStart = null; });
  });

  viewToggle.addEventListener('click', function () { changeView(view3d.getView() === '3d' ? '2d' : '3d'); });
  cameraBtn.addEventListener('click', function () { changeCamera(nextCamera()); });

  Array.prototype.forEach.call(dpad.querySelectorAll('button[data-dir]'), function (btn) {
    var dir = btn.getAttribute('data-dir');
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      core.input(dir);
      afterInput();
    });
    btn.addEventListener('click', function () {
      core.input(dir);
      afterInput();
    });
  });

  startBtn.addEventListener('click', function () { keyAction('Enter'); });
  endlessBtn.addEventListener('click', function () { keyAction('KeyE'); });
  continueBtn.addEventListener('click', function () { keyAction('Enter'); });
  pauseBtn.addEventListener('click', function () { keyAction('KeyP'); });
  muteBtn.addEventListener('click', function () { keyAction('KeyM'); });

  // ----- Test hook (SPEC section 6) -----
  function afterHook() {
    updateDOM();
    if (view3d.getView() === '3d') view3d.render();
  }

  var hook = {
    reset: function (options) {
      lastLevelAnnounced = null;
      var s = core.reset(options);
      view3d.snap(s);
      updateDOM();
      if (view3d.getView() === '3d') view3d.render();
      return s;
    },
    step: function (n) {
      var s = advanceTicks(n === undefined ? 1 : (n | 0));
      afterHook();
      return s;
    },
    view3d: {
      getView: function () { return view3d.getView(); },
      setView: function (v) { changeView(v); return view3d.getView(); },
      getCameraMode: function () { return view3d.getCameraMode(); },
      setCameraMode: function (m) { changeCamera(m); return view3d.getCameraMode(); },
      getCamera: function () { return view3d.getCamera(); },
      project: function (x, y, z) { return view3d.project(x, y, z); },
      render: function () { view3d.render(); },
      pixel: function (px, py) { return view3d.pixel(px, py); },
      stats: function () { return view3d.stats(); }
    },
    input: function (dir) {
      core.input(dir);
      afterHook();
      return core.getState();
    },
    key: function (code) {
      var s = viewKey(code) ? core.getState() : core.key(code);
      afterHook();
      return s;
    },
    getState: function () {
      return core.getState();
    },
    endless: {
      tileAt: function (x, y) { return core.endlessTileAt(x, y); }
    },
    debug: {
      setGlitch: function (y) {
        core.debug.setGlitch(y);
        afterHook();
      },
      setChain: function (n) {
        core.debug.setChain(n);
        afterHook();
      },
      givePower: function (type) {
        core.debug.givePower(type);
        afterHook();
      },
      setPlayer: function (tileX, tileY, dir) {
        core.debug.setPlayer(tileX, tileY, dir);
        afterHook();
      },
      setDrone: function (name, props) {
        core.debug.setDrone(name, props);
        afterHook();
      },
      clearDrones: function () {
        core.debug.clearDrones();
        afterHook();
      },
      spawnDrone: function (name, tileX, tileY, dir, state) {
        var id = core.debug.spawnDrone(name, tileX, tileY, dir, state);
        afterHook();
        return id;
      },
      setMode: function (mode) {
        core.debug.setMode(mode);
        afterHook();
      },
      eatBits: function (n) {
        core.debug.eatBits(n);
        afterHook();
      },
      setScore: function (n) {
        core.debug.setScore(n);
        afterHook();
      },
      setFlags: function (flags) {
        core.debug.setFlags(flags);
        afterHook();
      },
      kill: function () {
        core.debug.kill();
        afterHook();
      }
    }
  };

  root.SparkRun = hook;

  // ----- Real-time loop (SPEC A4, A7) -----
  var lastNow = null;
  var accumulator = 0;

  function frame(now) {
    if (!TEST_MODE) {
      if (lastNow === null) lastNow = now;
      accumulator += Math.min(now - lastNow, 250);
      lastNow = now;
      var ran = 0;
      while (accumulator >= TICK_MS && ran < MAX_TICKS_PER_FRAME) {
        advanceTicks(1);
        accumulator -= TICK_MS;
        ran++;
      }
      if (accumulator >= TICK_MS) accumulator = 0;
      if (ran > 0) updateDOM();
    }
    drawFrame(now);
    root.requestAnimationFrame(frame);
  }

  function init() {
    if (!ctx) return;
    try {
      muteBtn.setAttribute('aria-pressed', core.getState().audio.muted ? 'true' : 'false');
    } catch (e) { /* ignore */ }
    resizeCanvas();
    updateDOM();
    applyCamera();
    applyView();
    root.addEventListener('resize', function () { resizeCanvas(); });
    root.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
