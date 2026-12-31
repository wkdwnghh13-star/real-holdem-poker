/* CLEANER v0.1 — Web Audio 합성 효과음 (파일 없음, 전부 절차적) */
(function (global) {
  'use strict';
  let ctx = null, master = null, noiseBuf = null;
  let lastPlay = {};

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
      const len = Math.floor(ctx.sampleRate * 1.5);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
    return ctx;
  }
  function ok() { return ctx && ctx.state === 'running'; }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!ok()) return;
    const t0 = ctx.currentTime + (delay || 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(Math.max(30, freq), t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol || 0.15, t0 + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol, filterType, f0, f1, q, delay) {
    if (!ok()) return;
    const t0 = ctx.currentTime + (delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = filterType || 'bandpass';
    flt.Q.value = q == null ? 1 : q;
    flt.frequency.setValueAtTime(Math.max(40, f0), t0);
    if (f1) flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol || 0.2, t0 + Math.min(0.02, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  function gate(name, ms) {
    const now = performance.now();
    if (lastPlay[name] && now - lastPlay[name] < ms) return false;
    lastPlay[name] = now;
    return true;
  }

  const A = {
    unlock: function () { const c = ensure(); if (c && c.state === 'suspended') c.resume(); },
    resume: function () { const c = ensure(); if (c && c.state === 'suspended') c.resume(); },
    suspend: function () { if (ctx && ctx.state === 'running') ctx.suspend(); },
    isRunning: function () { return ok(); },

    ui: function () { tone(660, 0.06, 'square', 0.10); tone(990, 0.08, 'square', 0.08, null, 0.04); },
    select: function () { tone(520, 0.05, 'square', 0.09); },
    swing: function (step, lvl) {
      if (!gate('swing', 40)) return;
      const hi = lvl ? 1.14 : 1;      // 20콤보 이상: 피치·레이어 강화
      const up = (step === 3 ? 1.5 : 1.0) * hi;
      noise(0.11, 0.16 * up, 'bandpass', 900 * up, 2400 * up, 1.2);
      tone(300 * up, 0.06, 'triangle', 0.05, 520 * up);
      if (lvl) { noise(0.09, 0.07, 'highpass', 2600, 4200, 0.8); tone(620, 0.05, 'square', 0.035, 900); }
    },
    hit: function (step, lvl) {
      if (!gate('hit', 30)) return;
      const hi = lvl ? 1.12 : 1;
      const v = step === 3 ? 1.35 : 1;
      noise(0.07, 0.26 * v, 'lowpass', 1400 * hi, 240 * hi, 0.7);
      tone(150 * hi, 0.09, 'square', 0.14 * v, 60 * hi);
      tone(1250 * hi, 0.04, 'square', 0.05 * v);
      if (lvl) { tone(1880, 0.06, 'triangle', 0.06, 1320); noise(0.05, 0.12, 'bandpass', 3200, 1800, 1.4); }
    },
    combo: function (n) {
      if (!gate('combo', 90)) return;
      const base = 760 + Math.min(6, Math.floor((n || 5) / 5)) * 60;
      tone(base, 0.06, 'square', 0.08);
      tone(base * 1.5, 0.10, 'square', 0.08, null, 0.055);
    },
    alarm: function () {
      if (!gate('alarm', 300)) return;
      tone(760, 0.12, 'square', 0.09, 620);
      tone(760, 0.12, 'square', 0.09, 620, 0.18);
    },
    wave: function () {
      if (!gate('wave', 400)) return;
      tone(330, 0.22, 'sawtooth', 0.10, 520);
      tone(520, 0.22, 'sawtooth', 0.10, 330, 0.22);
      tone(330, 0.22, 'sawtooth', 0.10, 520, 0.44);
      noise(0.5, 0.10, 'lowpass', 300, 600, 0.8, 0.1);
    },
    waveClear: function () {
      [660, 880, 1100, 1320].forEach(function (f, i) { tone(f, 0.13, 'square', 0.11, null, i * 0.07); });
      tone(1760, 0.28, 'square', 0.10, null, 0.28);
    },
    kill: function () {
      if (!gate('kill', 40)) return;
      noise(0.14, 0.16, 'bandpass', 1800, 420, 0.8);
      tone(520, 0.07, 'triangle', 0.09, 260);
      tone(780, 0.08, 'triangle', 0.07, 390, 0.05);
    },
    coin: function () {
      if (!gate('coin', 55)) return;
      tone(1180, 0.05, 'square', 0.07);
      tone(1560, 0.10, 'square', 0.07, null, 0.05);
    },
    hurt: function () {
      if (!gate('hurt', 120)) return;
      noise(0.18, 0.3, 'lowpass', 700, 120, 0.8);
      tone(220, 0.22, 'sawtooth', 0.16, 70);
    },
    dash: function () { noise(0.14, 0.14, 'highpass', 1200, 3000, 0.6); },
    ready: function () {
      tone(660, 0.09, 'square', 0.10); tone(880, 0.09, 'square', 0.10, null, 0.08); tone(1320, 0.16, 'square', 0.11, null, 0.16);
    },
    banner: function () {
      tone(523, 0.12, 'square', 0.11); tone(659, 0.12, 'square', 0.11, null, 0.1);
      tone(784, 0.12, 'square', 0.11, null, 0.2); tone(1046, 0.30, 'square', 0.12, null, 0.3);
    },
    tornado: function () {
      noise(2.6, 0.30, 'bandpass', 240, 900, 2.2);
      noise(2.6, 0.20, 'bandpass', 700, 1700, 3.5, 0.1);
      tone(140, 2.4, 'sawtooth', 0.07, 320);
      tone(90, 0.35, 'square', 0.18, 40);
      noise(0.5, 0.30, 'highpass', 1800, 600, 0.7);
    },
    bulldozer: function () {
      // 사이렌 + 엔진 굉음
      tone(440, 0.45, 'sawtooth', 0.10, 880);
      tone(880, 0.45, 'sawtooth', 0.07, 440, 0.45);
      noise(1.9, 0.34, 'lowpass', 180, 420, 0.8, 0.2);
      tone(58, 1.8, 'sawtooth', 0.22, 82, 0.2);
      tone(84, 1.8, 'square', 0.08, 120, 0.2);
    },
    explosion: function () {
      noise(0.7, 0.42, 'lowpass', 2400, 90, 0.7);
      tone(160, 0.5, 'square', 0.22, 36);
      tone(80, 0.8, 'sine', 0.3, 30);
      noise(0.9, 0.14, 'highpass', 2400, 500, 0.6, 0.05);
    },
    win: function () {
      [523, 659, 784, 1046, 1318].forEach(function (f, i) { tone(f, 0.22, 'square', 0.11, null, i * 0.13); });
    },
    lose: function () {
      [392, 330, 262, 196].forEach(function (f, i) { tone(f, 0.3, 'sawtooth', 0.11, f * 0.8, i * 0.18); });
    }
  };

  global.CLEANERA = A;
})(window);
