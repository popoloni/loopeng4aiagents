/* SPARK RUN — synthesised sound effects (Web Audio API, no files). */
(function () {
  'use strict';
  var Ctor = null;
  try { Ctor = window.AudioContext || window.webkitAudioContext || null; } catch (e) { Ctor = null; }
  var available = typeof Ctor === 'function';
  var ctx = null;

  var SFX = {
    bit: [[880, 0.04, 'square', 0.05]],
    core: [[440, 0.08, 'sawtooth', 0.08], [660, 0.1, 'sawtooth', 0.08]],
    droneEaten: [[300, 0.06, 'square', 0.08], [600, 0.06, 'square', 0.08], [1200, 0.1, 'square', 0.08]],
    death: [[600, 0.12, 'triangle', 0.12], [400, 0.12, 'triangle', 0.12], [200, 0.3, 'triangle', 0.12]],
    bonus: [[1000, 0.06, 'sine', 0.1], [1500, 0.12, 'sine', 0.1]],
    extraLife: [[523, 0.1, 'square', 0.08], [659, 0.1, 'square', 0.08], [784, 0.2, 'square', 0.08]],
    levelComplete: [[523, 0.12, 'triangle', 0.1], [784, 0.12, 'triangle', 0.1], [1046, 0.25, 'triangle', 0.1]]
  };

  function unlock() {
    if (!available) return;
    try {
      if (!ctx) ctx = new Ctor();
      if (ctx.state === 'suspended' && ctx.resume) {
        var p = ctx.resume();
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {
      ctx = null;
      available = false;
      api.available = false;
    }
  }

  function play(name, muted) {
    if (muted || !ctx || ctx.state !== 'running') return;
    var seq = SFX[name];
    if (!seq) return;
    try {
      var t = ctx.currentTime;
      for (var i = 0; i < seq.length; i++) {
        var n = seq[i];
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = n[2];
        osc.frequency.setValueAtTime(n[0], t);
        gain.gain.setValueAtTime(n[3], t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + n[1]);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + n[1] + 0.02);
        t += n[1];
      }
    } catch (e) { /* ignore audio failures */ }
  }

  var api = { available: available, unlock: unlock, play: play };
  window.SparkAudio = api;
})();
