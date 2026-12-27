/* 할리갈리 픽셀 — 혼자 AI 연습용 봇 (정직하게: 공개된 뒤에만 반응한다) */
(function (global) {
  'use strict';
  var DIFF = {
    easy: { name: '쉬움', flipMin: 820, flipMax: 1280, reactMin: 480, reactMax: 760, miss: 0.35, falseRing: 0.06 },
    normal: { name: '보통', flipMin: 560, flipMax: 880, reactMin: 330, reactMax: 520, miss: 0.16, falseRing: 0.03 },
    hard: { name: '어려움', flipMin: 380, flipMax: 620, reactMin: 205, reactMax: 330, miss: 0.05, falseRing: 0.0 }
  };

  function AI(game, difficulty, rng) {
    this.game = game;
    this.diffKey = DIFF[difficulty] ? difficulty : 'normal';
    this.cfg = DIFF[this.diffKey];
    this.rng = rng || Math.random;
    this.me = 0;
    this.timers = [];
  }

  AI.prototype._later = function (ms, fn) {
    var self = this;
    var id = setTimeout(function () {
      self.timers = self.timers.filter(function (x) { return x !== id; });
      if (self.dead) return;
      try { fn(); } finally { if (self.onChange) self.onChange(); }
    }, Math.max(0, ms));
    this.timers.push(id);
    return id;
  };
  AI.prototype.cancelAll = function () {
    this.timers.forEach(function (id) { clearTimeout(id); });
    this.timers = [];
  };
  AI.prototype.destroy = function () { this.dead = true; this.cancelAll(); };

  AI.prototype._rnd = function (a, b) { return a + this.rng() * (b - a); };

  // 상태가 바뀐 직후 호출 (이번에 새로 생긴 이벤트 목록)
  AI.prototype.poke = function (evs) {
    if (this.dead) return;
    var self = this, g = this.game, s = g.state, now = g.now();
    evs = evs || [];
    for (var i = 0; i < evs.length; i++) {
      var ev = evs[i];
      if (ev.type === 'setstart' || ev.type === 'matchreset' || ev.type === 'setover') {
        self.cancelAll();
      }
    }
    if (s.phase !== 'playing') return;

    // 정타 찬스: 방금 공개된 플립이 5를 만들었을 때만 반응한다
    for (var k = 0; k < evs.length; k++) {
      var e = evs[k];
      if (e.type === 'flip' && e.sum5) self._planRing(e.revealAt, now);
    }

    // 내 차례면 플립 예약 (10% 정도 헛종도 섞음)
    var lc = s.lc;
    var canFlip = (s.turn === self.me) && !s.pend && s.decks[self.me].length > 0 && !(lc && lc.stage === 'window');
    if (canFlip && !self._flipPlanned) {
      self._flipPlanned = true;
      if (self.rng() < self.cfg.falseRing) {
        var wrongAt = now + self._rnd(120, 380);
        self._later(wrongAt - now, function () {
          if (self.game.state.phase === 'playing' && self.game.state.turn === self.me) g.bell(self.me, wrongAt, g.now());
        });
      }
      var delay = self._rnd(self.cfg.flipMin, self.cfg.flipMax);
      self._later(delay, function () {
        self._flipPlanned = false;
        var st = self.game.state;
        if (st.phase !== 'playing') return;
        g.flip(self.me, g.now());
      });
    }
  };

  AI.prototype._planRing = function (revealAt, now) {
    var self = this, g = this.game, s = g.state;
    var lc = s.lc;
    if (lc && lc.stage === 'window' && lc.zero !== self.me) return; // 남의 마지막 기회 창에서는 칠 수 없음
    if (self.rng() < self.cfg.miss) return; // 보고도 놓침
    var react = self._rnd(self.cfg.reactMin, self.cfg.reactMax);
    var target = revealAt + react;
    if (lc && lc.stage === 'window' && lc.zero === self.me && target > lc.until - 30) target = lc.until - 30;
    self._later(target - now, function () {
      var st = self.game.state;
      if (st.phase !== 'playing') return;
      g.bell(self.me, target, g.now());
    });
  };

  global.HGAI = { AI: AI, DIFF: DIFF };
})(window);
