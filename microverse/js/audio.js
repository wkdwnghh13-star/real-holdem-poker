/* MICROVERSE — WebAudio 간단 환경음 (바람·밤 패드·효과음) */
(function () {
  'use strict';
  var MV = (window.MV = window.MV || {});
  var A = MV.Audio = { ctx: null, master: null, on: true, ready: false, nightGain: null, windGain: null, waterGain: null, _nBuf: null };

  A.init = function () {
    if (A.ready) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      A.ctx = new AC();
      A.master = A.ctx.createGain(); A.master.gain.value = 0.55; A.master.connect(A.ctx.destination);
      /* 노이즈 버퍼 2초 */
      var len = A.ctx.sampleRate * 2, buf = A.ctx.createBuffer(1, len, A.ctx.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      A._nBuf = buf;
      /* 바람 */
      var w = A.ctx.createBufferSource(); w.buffer = buf; w.loop = true;
      var wf = A.ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 420; wf.Q.value = 0.6;
      A.windGain = A.ctx.createGain(); A.windGain.gain.value = 0.075;
      w.connect(wf); wf.connect(A.windGain); A.windGain.connect(A.master); w.start();
      var lfo = A.ctx.createOscillator(); lfo.frequency.value = 0.11;
      var lg = A.ctx.createGain(); lg.gain.value = 0.035; lfo.connect(lg); lg.connect(A.windGain.gain); lfo.start();
      /* 연못 물소리 */
      var wa = A.ctx.createBufferSource(); wa.buffer = buf; wa.loop = true;
      var bf = A.ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 1100; bf.Q.value = 1.2;
      A.waterGain = A.ctx.createGain(); A.waterGain.gain.value = 0.0;
      wa.connect(bf); bf.connect(A.waterGain); A.waterGain.connect(A.master); wa.start();
      /* 밤 패드 (신비한 화음) */
      A.nightGain = A.ctx.createGain(); A.nightGain.gain.value = 0;
      [110, 164.8, 220.5, 329.6].forEach(function (f, k) {
        var o = A.ctx.createOscillator(); o.type = k % 2 ? 'sine' : 'triangle'; o.frequency.value = f;
        var g = A.ctx.createGain(); g.gain.value = 0.07 / (1 + k * 0.5);
        var tr = A.ctx.createOscillator(); tr.frequency.value = 0.07 + k * 0.03;
        var tg = A.ctx.createGain(); tg.gain.value = 0.03 / (1 + k * 0.5);
        tr.connect(tg); tg.connect(g.gain); tr.start();
        o.connect(g); g.connect(A.nightGain); o.start();
      });
      A.nightGain.connect(A.master);
      A.ready = true;
    } catch (e) { A.ready = false; }
  };
  A.setEnv = function (night, pondProx) {
    if (!A.ready) return;
    var t = A.ctx.currentTime;
    try {
      A.nightGain.gain.setTargetAtTime(night * 0.5, t, 0.8);
      if (A.waterGain) A.waterGain.gain.setTargetAtTime(pondProx * 0.085, t, 0.5);
      if (A.windGain) A.windGain.gain.setTargetAtTime(0.04 + (1 - night) * 0.05, t, 0.8);
    } catch (e) { }
  };
  function tone(freq, dur, type, vol, slideTo) {
    if (!A.ready || !A.on) return;
    try {
      var t = A.ctx.currentTime, o = A.ctx.createOscillator(), g = A.ctx.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.15, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(A.master); o.start(t); o.stop(t + dur + 0.03);
    } catch (e) { }
  }
  function noiseBurst(dur, freq, vol, type) {
    if (!A.ready || !A.on || !A._nBuf) return;
    try {
      var t = A.ctx.currentTime, s = A.ctx.createBufferSource(); s.buffer = A._nBuf;
      var f = A.ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq || 800; f.Q.value = 0.8;
      var g = A.ctx.createGain(); g.gain.setValueAtTime(vol || 0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(A.master); s.start(t); s.stop(t + dur + 0.02);
    } catch (e) { }
  }
  A.collect = function () { tone(740, 0.14, 'sine', 0.14, 1100); setTimeout(function () { tone(1180, 0.18, 'sine', 0.1); }, 70); noiseBurst(0.08, 2400, 0.05, 'highpass'); };
  A.eat = function () { noiseBurst(0.16, 480, 0.14); tone(220, 0.12, 'triangle', 0.1, 160); };
  A.jump = function () { tone(200, 0.16, 'sine', 0.09, 360); };
  A.step = function () { noiseBurst(0.05, 260, 0.035); };
  A.relic = function () { tone(523, 0.5, 'sine', 0.12); setTimeout(function () { tone(784, 0.6, 'sine', 0.1); }, 160); setTimeout(function () { tone(1046, 0.9, 'sine', 0.09); }, 320); };
  A.splash = function () { noiseBurst(0.25, 1700, 0.12); tone(900, 0.15, 'sine', 0.07, 1400); };
  A.toggle = function () { A.on = !A.on; if (A.master) A.master.gain.value = A.on ? 0.55 : 0; return A.on; };
})();
