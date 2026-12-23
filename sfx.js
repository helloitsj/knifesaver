/* KnifeSaver demo sound effects: synthesized with Web Audio, no audio files.
   Browsers (iOS Safari especially) only start audio after a tap, so the context is created lazily on the first sound. */
(function (root) {
  'use strict';
  var KEY = 'knifesaver-demo-sound';
  var ctx = null, master = null;
  var prefs = { on: true, volume: 0.6 };
  var played = []; // names of sounds requested while enabled (used by tests)

  try { var s = JSON.parse(localStorage.getItem(KEY)); if (s) { prefs.on = s.on !== false; if (typeof s.volume === 'number') prefs.volume = Math.max(0, Math.min(1, s.volume)); } } catch (e) { /* defaults */ }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ } }

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
    var AC = root.AudioContext || root.webkitAudioContext; if (!AC) return null;
    try { ctx = new AC(); master = ctx.createGain(); master.gain.value = prefs.volume; master.connect(ctx.destination); } catch (e) { ctx = null; }
    return ctx;
  }
  function tone(freq, start, dur, type, gain, slideTo) {
    var t0 = ctx.currentTime + start, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain || 0.3, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(start, dur, gain, fromHz, toHz) { // filtered noise burst, used for the blade "shing"
    var t0 = ctx.currentTime + start, n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    var src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.Q.value = 6; f.frequency.setValueAtTime(fromHz, t0); f.frequency.exponentialRampToValueAtTime(toHz, t0 + dur);
    g.gain.value = gain; src.connect(f); f.connect(g); g.connect(master); src.start(t0);
  }

  var SOUNDS = {
    tap: function () { tone(520, 0, 0.05, 'triangle', 0.12); },
    sharpen: function () { noise(0, 0.38, 0.55, 2500, 9000); tone(1760, 0.04, 0.3, 'sine', 0.07, 3520); },
    xp: function () { tone(880, 0, 0.09, 'square', 0.1); tone(1320, 0.08, 0.2, 'square', 0.1); },
    level: function () { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, i * 0.11, 0.28, 'triangle', 0.22); }); tone(1318.5, 0.5, 0.5, 'sine', 0.18); },
    achievement: function () { [783.99, 987.77, 1174.66].forEach(function (f, i) { tone(f, i * 0.09, 0.45, 'sine', 0.2); }); tone(1567.98, 0.3, 0.6, 'sine', 0.14); },
    undo: function () { tone(440, 0, 0.1, 'triangle', 0.14, 330); },
    delete: function () { tone(300, 0, 0.18, 'sawtooth', 0.08, 120); },
    error: function () { tone(180, 0, 0.12, 'square', 0.1); tone(150, 0.11, 0.16, 'square', 0.1); },
    login: function () { [392, 523.25, 659.25].forEach(function (f, i) { tone(f, i * 0.08, 0.25, 'sine', 0.2); }); }
  };
  var HAPTIC = { sharpen: 30, level: [40, 50, 80], achievement: [30, 40, 60], delete: 40, error: [30, 40, 30] };

  function play(name) {
    if (!prefs.on || !SOUNDS[name]) return false;
    played.push(name); if (played.length > 200) played.shift();
    if (root.navigator && navigator.vibrate && HAPTIC[name]) { try { navigator.vibrate(HAPTIC[name]); } catch (e) { /* ignore */ } }
    if (!ensure()) return false;
    try { SOUNDS[name](); } catch (e) { return false; }
    return true;
  }
  root.SFX = {
    play: play, SOUNDS: Object.keys(SOUNDS), played: played,
    get on() { return prefs.on; }, get volume() { return prefs.volume; },
    get started() { return !!ctx; },
    setOn: function (v) { prefs.on = !!v; persist(); },
    setVolume: function (v) { prefs.volume = Math.max(0, Math.min(1, +v || 0)); if (master) master.gain.value = prefs.volume; persist(); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
