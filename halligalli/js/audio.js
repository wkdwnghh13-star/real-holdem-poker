/* 할리갈리 픽셀 — Web Audio 합성 사운드 (외부 오디오 파일 없음) */
(function (global) {
  'use strict';
  var ctx = null, muted = false, master = null;

  function ac() {
    if (!ctx) {
      var A = global.AudioContext || global.webkitAudioContext;
      if (!A) return null;
      try { ctx = new A(); } catch (e) { return null; }
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    return ctx;
  }

  function tone(c, o) {
    var t0 = c.currentTime + (o.at || 0);
    var osc = c.createOscillator();
    var g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t0);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t0 + o.dur);
    var v = o.vol == null ? 0.2 : o.vol;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + (o.attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + o.dur + 0.03);
  }

  function noise(c, dur, vol, f0, f1) {
    var t0 = c.currentTime;
    var len = Math.max(1, Math.floor(c.sampleRate * dur));
    var buf = c.createBuffer(1, len, c.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = c.createBufferSource(); src.buffer = buf;
    var flt = c.createBiquadFilter(); flt.type = 'bandpass'; flt.Q.value = 1.1;
    flt.frequency.setValueAtTime(f0 || 1800, t0);
    if (f1) flt.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    var g = c.createGain();
    g.gain.setValueAtTime(vol == null ? 0.25 : vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(master);
    src.start(t0);
  }

  var api = {
    unlock: function () { ac(); },
    setMuted: function (m) { muted = !!m; },
    isMuted: function () { return muted; },
    // 금속 "딩!" — 내가 정타면 더 크고 밝게
    bell: function (mine) {
      var c = ac(); if (!c || muted) return;
      var parts = mine ? [2093, 3136, 4186, 5274, 6272, 7902] : [1976, 2960, 3950, 4980, 5920];
      var base = mine ? 0.46 : 0.24;
      for (var i = 0; i < parts.length; i++) {
        tone(c, { type: 'sine', f0: parts[i], dur: 0.55 + i * 0.06, vol: base / (i + 1.1), attack: 0.002 });
      }
      noise(c, 0.05, mine ? 0.4 : 0.2, 4200, 1200);
    },
    // 카드 스냅 플립 "츱!"
    flip: function () {
      var c = ac(); if (!c || muted) return;
      noise(c, 0.075, 0.3, 2400, 700);
      tone(c, { type: 'triangle', f0: 520, f1: 260, dur: 0.06, vol: 0.12 });
    },
    // 헛종 "뿌앙"
    wrong: function () {
      var c = ac(); if (!c || muted) return;
      tone(c, { type: 'square', f0: 190, f1: 110, dur: 0.22, vol: 0.22 });
      tone(c, { type: 'sawtooth', f0: 142, f1: 86, dur: 0.26, vol: 0.14, at: 0.03 });
    },
    // 5 등장 알림 "띠링" (짧은 종소리)
    five: function () {
      var c = ac(); if (!c || muted) return;
      tone(c, { type: 'triangle', f0: 1320, dur: 0.1, vol: 0.16 });
      tone(c, { type: 'triangle', f0: 1760, dur: 0.14, vol: 0.16, at: 0.07 });
    },
    lc: function () {
      var c = ac(); if (!c || muted) return;
      for (var i = 0; i < 3; i++) tone(c, { type: 'square', f0: 880, dur: 0.07, vol: 0.14, at: i * 0.1 });
    },
    win: function () {
      var c = ac(); if (!c || muted) return;
      var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      for (var i = 0; i < notes.length; i++) tone(c, { type: 'square', f0: notes[i], dur: 0.16, vol: 0.16, at: i * 0.085 });
    },
    lose: function () {
      var c = ac(); if (!c || muted) return;
      var notes = [392, 349.2, 293.7, 220];
      for (var i = 0; i < notes.length; i++) tone(c, { type: 'triangle', f0: notes[i], dur: 0.22, vol: 0.18, at: i * 0.14 });
    },
    tick: function () {
      var c = ac(); if (!c || muted) return;
      tone(c, { type: 'square', f0: 1200, dur: 0.03, vol: 0.08 });
    },
    ui: function () {
      var c = ac(); if (!c || muted) return;
      tone(c, { type: 'square', f0: 760, f1: 980, dur: 0.05, vol: 0.1 });
    },
    buzz: function () {
      var c = ac(); if (!c || muted) return;
      tone(c, { type: 'square', f0: 120, dur: 0.09, vol: 0.16 });
    },
    vibrate: function (pattern) {
      try { if (navigator.vibrate && !muted) navigator.vibrate(pattern); } catch (e) {}
    }
  };
  global.HGAudio = api;
})(window);
