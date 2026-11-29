/* SPARK RUN — browser layer: HUD, overlay, announcer, controls, sound and the real-time loop (SPEC §9, A4, A7). */
(function () {
  'use strict';

  var core = window.SparkCore;
  var RUN = window.SparkRun;
  var TICK_MS = 1000 / 60;

  function byId(id) { return document.getElementById(id); }

  var els = {
    stage: byId('stage'),
    canvas: byId('game'),
    view3d: byId('view3d'),
    score: byId('score'),
    highScore: byId('high-score'),
    level: byId('level'),
    lives: byId('lives'),
    hudChain: byId('hud-chain'),
    hudDistance: byId('hud-distance'),
    overlay: byId('overlay'),
    overlayInner: byId('overlay-inner'),
    announcer: byId('announcer'),
    pause: byId('pause'),
    mute: byId('mute'),
    dpad: byId('dpad')
  };

  // ---------------------------------------------------------------- announcer
  function announce(text) {
    els.announcer.textContent = text;
  }

  var ANNOUNCE = {
    title: 'Title',
    paused: 'Paused',
    gameOver: 'Game over',
    dying: 'Life lost',
    levelComplete: 'Level complete',
    playing: ''
  };

  core.hooks.onPhase = function (phase, announceLevel) {
    var raw = core.raw();
    if (phase === 'ready') {
      var lvl = raw.level;
      announce(announceLevel ? 'Level ' + lvl + '. Ready' : 'Ready');
    } else if (phase === 'gameOver' && raw.gameMode === 'endless' && raw.endless) {
      // 14.9: an endless game announces its distance when it ends.
      announce('Distance ' + raw.endless.distance);
    } else {
      announce(ANNOUNCE[phase] || '');
    }
  };

  // ---------------------------------------------------------------- overlay and HUD
  var overlayKey = null;

  var OVERLAYS = {
    ready: '<p class="big">READY</p>',
    paused: '<p class="big">PAUSED</p><p>PRESS P OR ESC</p>',
    gameOver: '<p class="big">GAME OVER</p><p>PRESS ENTER OR SPACE</p>'
  };

  // 14.9: the title offers the classic game (Enter, Space) and OVERFLOW (E), with the stored best distance.
  function titleContent() {
    var best = core.bestDistance();
    return '<h1>SPARK RUN</h1><p>PRESS ENTER OR SPACE</p>' +
      '<p>OVERFLOW: PRESS E</p>' +
      (best > 0 ? '<p>BEST DISTANCE ' + best + '</p>' : '');
  }

  function overlayFor(S) {
    if (S.phase === 'title') return titleContent();
    if (S.phase === 'gameOver' && S.gameMode === 'endless' && S.endless) {
      return '<p class="big">GAME OVER</p><p>DISTANCE ' + S.endless.distance + '</p>' +
        '<p>SCORE ' + S.score + '</p><p>PRESS ENTER OR SPACE</p>';
    }
    return OVERLAYS[S.phase] || null;
  }

  function updateOverlay(S) {
    var content = overlayFor(S);
    var key = content ? content : null;
    if (key !== overlayKey) {
      overlayKey = key;
      if (content) {
        els.overlayInner.innerHTML = content;
        els.overlay.hidden = false;
      } else {
        els.overlayInner.innerHTML = '';
        els.overlay.hidden = true;
      }
    }
  }

  var lastLives = -1;

  // Endless-only HUD items (14.9): shown during an endless game, hidden in the classic game.
  function setEndlessItem(el, on, text) {
    el.hidden = !on;
    el.parentNode.hidden = !on;
    if (on) el.textContent = text;
  }

  var lastOverflows = 0;
  var seenPowerTick = -1;

  // 14.7: each new powerup event announces its power-up type with a capital letter (for example Laser).
  function announcePowerups(S) {
    if (S.tick < seenPowerTick) seenPowerTick = -1;   // a new game restarts the tick count
    (S.events || []).forEach(function (ev) {
      if (ev.type === 'powerup' && ev.tick > seenPowerTick) {
        announce(String(ev.power).charAt(0).toUpperCase() + String(ev.power).slice(1));
        seenPowerTick = ev.tick;
      }
    });
  }

  function updateHud(S) {
    var endless = S.gameMode === 'endless' && !!S.endless && S.phase !== 'title';
    // 14.6: an overflow announces itself once per overflow count change.
    var overflows = endless ? S.endless.overflows : 0;
    if (overflows > lastOverflows) announce('Overflow');
    lastOverflows = overflows;
    announcePowerups(S);
    setEndlessItem(els.hudChain, endless, endless ? String(S.endless.chain) : '');
    setEndlessItem(els.hudDistance, endless, endless ? String(S.endless.distance) : '');
    els.score.textContent = String(S.score);
    els.highScore.textContent = String(S.highScore);
    els.level.textContent = String(S.level);
    var lives = Math.max(0, S.lives);
    if (lastLives !== lives) {
      lastLives = lives;
      els.lives.textContent = '';
      for (var i = 0; i < lives; i++) {
        var icon = document.createElement('span');
        icon.className = 'life';
        icon.setAttribute('aria-hidden', 'true');
        els.lives.appendChild(icon);
      }
    }
    els.lives.setAttribute('data-lives', String(S.lives));
    els.pause.setAttribute('aria-pressed', S.phase === 'paused' ? 'true' : 'false');
    els.mute.setAttribute('aria-pressed', S.audio.muted ? 'true' : 'false');
    updateOverlay(S);
    els.canvas.setAttribute('data-phase', S.phase);
  }

  core.hooks.onStep = function () {
    updateHud(core.raw());
    window.SparkView3D.frame();
  };

  // ---------------------------------------------------------------- sound (Web Audio, created after a gesture)
  var audioCtx = null;
  var audioFailed = false;

  function ensureAudio() {
    if (audioCtx || audioFailed) return;
    var Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) { audioFailed = true; core.raw().audio.available = false; return; }
    try {
      audioCtx = new Ctor();
    } catch (e) {
      audioFailed = true;
      core.raw().audio.available = false;
    }
  }

  var TONES = {
    bit: [880, 0.04, 'square'],
    core: [440, 0.25, 'sawtooth'],
    droneEaten: [660, 0.2, 'square'],
    death: [220, 0.6, 'sawtooth'],
    bonus: [1100, 0.2, 'triangle'],
    extraLife: [990, 0.4, 'triangle'],
    levelComplete: [660, 0.5, 'triangle']
  };

  core.hooks.sfx = function (name) {
    ensureAudio();
    if (!audioCtx) return;
    var tone = TONES[name];
    if (!tone) return;
    try {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = tone[2];
      osc.frequency.value = tone[0];
      gain.gain.value = 0.05;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      var now = audioCtx.currentTime;
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tone[1]);
      osc.start(now);
      osc.stop(now + tone[1]);
    } catch (e) {
      core.raw().audio.available = false;
    }
  };

  // ---------------------------------------------------------------- layout
  function layout() {
    if (!els.canvas || !els.stage) return;
    var size = window.SparkRender.resize(els.canvas, els.stage);
    window.SparkView3D.resize(els.view3d, size);
    window.SparkRender.draw(core.raw());
    window.SparkView3D.frame();
  }

  // ---------------------------------------------------------------- input
  var KEY_PREVENT = /^(Arrow(Up|Down|Left|Right)|Space)$/;

  window.addEventListener('keydown', function (e) {
    if (!core.keyCodeIsGame(e.code)) return;
    // Ctrl/Cmd/Alt + V or C are clipboard shortcuts, not view keys.
    if ((e.ctrlKey || e.metaKey || e.altKey) && /^Key[VC]$/.test(e.code)) return;
    ensureAudio();
    if (KEY_PREVENT.test(e.code)) e.preventDefault();
    if (e.repeat && !/^Arrow|^Key[WASD]$/.test(e.code)) return;
    RUN.key(e.code);
  });

  els.pause.addEventListener('click', function () { RUN.key('KeyP'); });
  els.mute.addEventListener('click', function () { RUN.key('KeyM'); });

  els.dpad.querySelectorAll('button[data-dir]').forEach(function (btn) {
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      ensureAudio();
      RUN.input(btn.getAttribute('data-dir'));
    });
  });

  // Swipe detection on a game canvas (Pointer Events, any pointer type).
  function bindSwipe(el) {
    var swipe = null;
    el.addEventListener('pointerdown', function (e) {
      ensureAudio();
      swipe = { x: e.clientX, y: e.clientY };
    });
    el.addEventListener('pointerup', function (e) {
      if (!swipe) return;
      var dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
      swipe = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      var dir;
      if (Math.abs(dx) >= Math.abs(dy)) dir = dx > 0 ? 'right' : 'left';
      else dir = dy > 0 ? 'down' : 'up';
      RUN.input(dir);
    });
    el.addEventListener('pointercancel', function () { swipe = null; });
  }

  bindSwipe(els.canvas);
  bindSwipe(els.view3d);

  window.addEventListener('resize', layout);

  // ---------------------------------------------------------------- startup and loop
  var gameSize = window.SparkRender.init(els.canvas, els.stage);
  window.SparkView3D.init({
    game: els.canvas,
    view3d: els.view3d,
    toggle: byId('view-toggle'),
    cycle: byId('camera-cycle'),
    announce: announce
  }, gameSize);
  announce(ANNOUNCE.title);
  updateHud(core.raw());

  var last = null;
  var acc = 0;

  function frame(now) {
    if (last === null) last = now;
    var dt = Math.min(now - last, 250);
    last = now;
    if (!core.testMode) {
      acc += dt;
      var n = 0;
      while (acc >= TICK_MS && n < 10) {
        core.advance(1);
        acc -= TICK_MS;
        n++;
      }
      if (n === 10) acc = 0;
    }
    var S = core.raw();
    window.SparkRender.draw(S);
    window.SparkView3D.frame();
    updateHud(S);
    window.requestAnimationFrame(frame);
  }

  window.requestAnimationFrame(frame);
})();
