/* 할리갈리 픽셀 — 게임 코어 (순수 규칙 + 호스트 권위 판정)
 * 브라우저(window.HGCore)와 테스트 하네스에서 같이 쓴다.
 * 시간은 전부 호스트의 performance.now() 기준(ms)이다.
 */
(function (global) {
  'use strict';

  var FRUITS = ['banana', 'strawberry', 'lime', 'plum'];
  var VALUE_COUNTS = { 1: 5, 2: 3, 3: 3, 4: 2, 5: 1 }; // 과일당 14장 × 4 = 56장

  var C = {
    DECK_SIZE: 56,
    HAND_SIZE: 28,
    HEARTS: 3,
    LOCK_MS: 600,        // 헛종 후 벨 잠금
    GRACE_MS: 450,       // 첫 정타 도착 후 상대 정타를 기다리는 유예
    LC_WINDOW_MS: 1500,  // 마지막 1회 기회: 5가 됐을 때 벨 칠 수 있는 시간
    LC_GRACE_MS: 150,    // 창 만료 처리 전 네트워크 여유
    MERCY_MS: 150,       // 정타 판정 직후 늦게 도착한 벨은 벌점 없이 무시
    LEAD_MS: 40,         // 플립 공개 예약 리드
    RING_WINDOW_MS: 750, // 5가 공개된 직후 다음 플립을 잠그는 반응 배틀 창
    END_DELAY_MS: 520,   // 세트 종료 오버레이 지연
    PRESS_TOL_MS: 250    // 과거 시각 위조 방지: 이보다 오래된 press 타임스탬프는 now-tol로 당긴다
  };

  // ---------- 덱 ----------
  function buildDeck() {
    var deck = [], id = 0;
    for (var f = 0; f < FRUITS.length; f++) {
      for (var n = 1; n <= 5; n++) {
        for (var k = 0; k < VALUE_COUNTS[n]; k++) {
          deck.push({ id: 'c' + (id++), f: f, n: n });
        }
      }
    }
    return deck;
  }

  function shuffle(arr, rng) {
    rng = rng || Math.random;
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  // 보이는 윗카드(각 플레이어의 가장 최근 중앙 카드)로 5 개수 판정
  function visibleTops(center) {
    var t = [null, null];
    for (var i = center.length - 1; i >= 0; i--) {
      var c = center[i];
      if (t[c.owner] === null) t[c.owner] = c;
      if (t[0] !== null && t[1] !== null) break;
    }
    return t;
  }

  function sumInfo(center) {
    var t = visibleTops(center);
    var counts = [0, 0, 0, 0];
    for (var p = 0; p < 2; p++) if (t[p]) counts[t[p].f] += t[p].n;
    var fruit = -1;
    for (var i = 0; i < 4; i++) if (counts[i] === 5) fruit = i;
    return { counts: counts, sum5: fruit >= 0, fruit: fruit, tops: t };
  }

  function cardBrief(c) { return c ? { f: c.f, n: c.n } : null; }

  function HostGame(opts) {
    opts = opts || {};
    this.rng = opts.rng || Math.random;
    this.now = opts.now || function () { return performance.now(); };
    this.timers = opts.timers || {
      setTimeout: function (fn, ms) { return setTimeout(fn, ms); },
      clearTimeout: function (id) { clearTimeout(id); }
    };
    this.state = this._blankState();
    this._ev = [];
    this._timers = {};
    this._tid = 0;
  }

  HostGame.prototype._blankState = function () {
    return {
      phase: 'idle',           // idle | playing | lastchance | over
      roundNo: 1,
      hearts: [C.HEARTS, C.HEARTS],
      turn: 0,
      decks: [[], []],         // top = 배열 끝(pop)
      center: [],              // {id,f,n,owner} — 놓인 순서대로
      seq: 0,
      epoch: 0,                // 정타로 판이 비워질 때마다 +1
      timeline: [],            // {seq, t(revealAt), sum5, fruit, epoch}
      lockUntil: [0, 0],
      mercyUntil: 0,
      lastResolveAt: -1e9,
      ringWindowUntil: 0,
      pend: null,              // {epoch, presses:[{player,time,base}], resolveAt}
      lc: null,                // {zero, stage:'awaitFlip'|'window', until}
      winner: null,
      endAt: 0,
      matchWinner: null,
      lastResult: null,
      lastFlip: null,
      stats: { react: [[], []], wrong: [0, 0], hits: [0, 0] }
    };
  };

  HostGame.prototype._emit = function (ev) {
    ev.t = this.now();
    this._ev.push(ev);
    return ev;
  };
  HostGame.prototype.drain = function () {
    var e = this._ev; this._ev = []; return e;
  };
  HostGame.prototype._setTimer = function (fn, ms) {
    var self = this, id = ++this._tid;
    this._timers[id] = this.timers.setTimeout(function () {
      delete self._timers[id];
      fn();
    }, Math.max(0, ms));
    return id;
  };
  HostGame.prototype._clearTimer = function (id) {
    if (id == null) return;
    if (this._timers[id] != null) {
      this.timers.clearTimeout(this._timers[id]);
      delete this._timers[id];
    }
  };

  // ---------- 세트/매치 시작 ----------
  HostGame.prototype.startMatch = function () {
    var now = this.now();
    this.state = this._blankState();
    this._emit({ type: 'matchstart' });
    this._startSet(now);
  };

  HostGame.prototype._startSet = function (now) {
    var s = this.state;
    var deck = shuffle(buildDeck(), this.rng);
    s.decks = [deck.slice(0, C.HAND_SIZE), deck.slice(C.HAND_SIZE)];
    s.center = [];
    s.seq = 0; s.epoch = 0;
    s.timeline = [];
    s.lockUntil = [0, 0];
    s.mercyUntil = 0;
    s.lastResolveAt = -1e9;
    s.ringWindowUntil = 0;
    s.pend = null;
    s.lc = null;
    s.winner = null;
    s.endAt = 0;
    s.lastResult = null;
    s.lastFlip = null;
    s.phase = 'playing';
    s.turn = (s.roundNo % 2 === 0) ? 1 : 0; // 1세트 선공 CHIPPY(0), 2세트 YOU(1) … 교대
    s.stats = { react: [[], []], wrong: [0, 0], hits: [0, 0] };
    this._emit({ type: 'setstart', roundNo: s.roundNo, turn: s.turn, hearts: s.hearts.slice() });
  };

  // ---------- 플립 ----------
  HostGame.prototype.flip = function (player, now) {
    if (now == null) now = this.now();
    var s = this.state;
    if (s.phase !== 'playing' && s.phase !== 'lastchance') return { ok: false, reason: 'phase' };
    if (s.turn !== player) return { ok: false, reason: 'turn' };
    if (s.lc && s.lc.stage === 'window') return { ok: false, reason: 'window' };
    if (s.pend) return { ok: false, reason: 'pending' }; // 정타 판정 중에는 다음 플립 잠시 대기
    if (now < s.ringWindowUntil) return { ok: false, reason: 'ringwindow' }; // 5 공개 직후 반응 배틀 창
    if (s.decks[player].length === 0) return { ok: false, reason: 'empty' };

    var card = s.decks[player].pop();
    s.center.push({ id: card.id, f: card.f, n: card.n, owner: player });
    s.seq++;
    var revealAt = now + C.LEAD_MS;
    var info = sumInfo(s.center);
    s.ringWindowUntil = info.sum5 ? revealAt + C.RING_WINDOW_MS : 0;
    s.timeline.push({ seq: s.seq, t: revealAt, sum5: info.sum5, fruit: info.fruit, epoch: s.epoch });
    // 오래된 타임라인 정리(최근 6초만)
    while (s.timeline.length > 40 && s.timeline[0].t < now - 6000) s.timeline.shift();

    var wasLC = !!(s.lc && s.lc.stage === 'awaitFlip');
    var lcEvent = null;

    s.lastFlip = { seq: s.seq, player: player, revealAt: revealAt, card: cardBrief(card), sum5: info.sum5, fruit: info.fruit };
    this._emit({ type: 'flip', player: player, card: cardBrief(card), revealAt: revealAt, seq: s.seq, sum5: info.sum5, fruit: info.fruit, potN: s.center.length });

    if (wasLC) {
      var zero = s.lc.zero;
      if (info.sum5) {
        s.lc.stage = 'window';
        s.lc.until = revealAt + C.LC_WINDOW_MS;
        lcEvent = { zero: zero, stage: 'window', until: s.lc.until };
        this._setTimer(function () { this._onWindowExpire(s.seq); }.bind(this), C.LC_WINDOW_MS + C.LC_GRACE_MS);
      } else {
        s.lc.stage = 'done';
        this._endSet(1 - zero, revealAt + C.END_DELAY_MS, 'lastchance');
      }
    } else {
      s.turn = 1 - player;
      if (s.decks[player].length === 0) {
        // 방금 마지막 카드를 뒤집음 → 상대의 마지막 1회 기회 단계
        s.lc = { zero: player, stage: 'awaitFlip', until: 0 };
        lcEvent = { zero: player, stage: 'awaitFlip', until: 0 };
      }
    }
    if (lcEvent) this._emit({ type: 'lastchance', zero: lcEvent.zero, stage: lcEvent.stage, until: lcEvent.until });
    return { ok: true, revealAt: revealAt, sum5: info.sum5 };
  };

  // ---------- 벨 ----------
  HostGame.prototype.bell = function (player, pressHost, now, tolMs) {
    if (now == null) now = this.now();
    var s = this.state;
    if (s.phase !== 'playing' && s.phase !== 'lastchance') return { ok: false, reason: 'phase' };
    // 타임스탬프 위조 방지: 미래(+5ms)로는 못 미루고, 너무 오래된 과거는 도착 시각 기준 tol 안으로 당긴다
    pressHost = Math.min(pressHost, now + 5);
    var tol = (tolMs != null && isFinite(tolMs)) ? Math.max(0, tolMs) : C.PRESS_TOL_MS;
    if (pressHost < now - tol) pressHost = now - tol;
    if (pressHost < s.lockUntil[player]) return { ok: false, reason: 'locked' };
    // 정산 직후 150ms 안에 누른 벨(반응이 늦어 뒤따라온 벨)은 벌점 없이 무시
    if (pressHost >= s.lastResolveAt && pressHost < s.lastResolveAt + C.MERCY_MS) return { ok: false, reason: 'mercy' };

    // press 시각의 테이블 상태(timeline에서 t <= pressHost 인 마지막 항목)
    var e = null;
    for (var i = s.timeline.length - 1; i >= 0; i--) {
      if (s.timeline[i].t <= pressHost) { e = s.timeline[i]; break; }
    }

    if (!e || !e.sum5 || e.epoch !== s.epoch) {
      // 옛 판(이미 정산된 epoch)의 정타 창을 가리키는 '늦게 도착한' 벨은 벌점 없이 무시.
      // 단, 정산 시각 이후에 누른 벨이면 지금 테이블은 5가 아니므로 헛종이다.
      if (e && e.sum5 && e.epoch !== s.epoch && pressHost < s.lastResolveAt) return { ok: false, reason: 'stale' };
      return this._wrongRing(player, pressHost, now);
    }

    if (s.lc && s.lc.stage === 'window') {
      if (s.lc.zero !== player) return { ok: false, reason: 'window-other' };
      if (pressHost > s.lc.until) return { ok: false, reason: 'window-late' };
    }

    if (!s.pend) {
      var pend = { epoch: s.epoch, presses: [], resolveAt: now + C.GRACE_MS, timerId: null };
      s.pend = pend;
      pend.timerId = this._setTimer(function () { this._resolvePend(); }.bind(this), C.GRACE_MS);
    }
    var p = s.pend;
    for (var k = 0; k < p.presses.length; k++) if (p.presses[k].player === player) return { ok: false, reason: 'dup' };
    p.presses.push({ player: player, time: pressHost, base: e.t });
    if (p.presses.length >= 2) {
      this._clearTimer(p.timerId);
      this._resolvePend();
    }
    return { ok: true, pending: true };
  };

  HostGame.prototype._wrongRing = function (player, pressHost, now) {
    var s = this.state;
    s.lockUntil[player] = Math.max(s.lockUntil[player], now + C.LOCK_MS);
    var given = false;
    if (s.decks[player].length > 0) {
      var c = s.decks[player].pop();
      s.decks[1 - player].unshift(c); // 상대 덱 맨 아래로
      given = true;
    }
    s.stats.wrong[player]++;
    s.lastResult = { kind: 'wrong', player: player, at: pressHost, given: given, lockUntil: s.lockUntil[player] };
    this._emit({ type: 'wrong', player: player, at: pressHost, given: given, lockUntil: s.lockUntil[player] });
    // 페널티로 카드가 오가며 0장/복귀가 바뀔 수 있으니 마지막 기회 상태를 다시 맞춘다
    // (단, 마지막 기회 창(window)이 열려 있으면 그 창은 건드리지 않는다)
    if (s.phase === 'playing' && !(s.lc && s.lc.stage === 'window')) {
      var z0 = s.decks[0].length === 0, z1 = s.decks[1].length === 0;
      if (z0 || z1) {
        var zero = z0 ? 0 : 1;
        if (!s.lc || s.lc.zero !== zero || s.lc.stage !== 'awaitFlip') {
          s.lc = { zero: zero, stage: 'awaitFlip', until: 0 };
          s.turn = 1 - zero;
          this._emit({ type: 'lastchance', zero: zero, stage: 'awaitFlip', until: 0 });
        } else {
          s.turn = 1 - zero;
        }
      } else if (s.lc) {
        s.lc = null; // 0장이던 사람이 카드를 받아 복귀
      }
    }
    return { ok: true, wrong: true };
  };

  HostGame.prototype._resolvePend = function () {
    var s = this.state;
    var p = s.pend;
    if (!p) return;
    s.pend = null;
    if (s.phase !== 'playing' && s.phase !== 'lastchance') return;

    p.presses.sort(function (a, b) { return a.time - b.time || a.player - b.player; });
    var win = p.presses[0];
    var times = [null, null], reacts = [null, null];
    for (var i = 0; i < p.presses.length; i++) {
      var pr = p.presses[i];
      times[pr.player] = pr.time;
      reacts[pr.player] = pr.time - pr.base;
    }
    var winner = win.player, loser = 1 - winner;
    var diff = (times[0] != null && times[1] != null) ? Math.abs(times[0] - times[1]) : null;

    var pot = s.center.splice(0, s.center.length);
    shuffle(pot, this.rng);
    // 이긴 사람 덱 맨 아래로 (top = 배열 끝 → unshift가 맨 아래)
    var arr = hotPotToDeck(pot);
    s.decks[winner].unshift.apply(s.decks[winner], arr);
    s.epoch++;
    s.ringWindowUntil = 0;
    s.turn = winner;

    s.stats.hits[winner]++;
    if (reacts[winner] != null) s.stats.react[winner].push(reacts[winner]);
    if (reacts[loser] != null) s.stats.react[loser].push(reacts[loser]);

    var wasWindow = !!(s.lc && s.lc.stage === 'window');
    if (wasWindow) {
      s.lc = null;   // 마지막 기회 성공 → 계속
    }
    s.mercyUntil = this.now() + C.MERCY_MS;
    s.lastResolveAt = this.now();

    s.lastResult = {
      kind: 'ring', winner: winner, times: times, reacts: reacts, diff: diff,
      fight: p.presses.length === 2, potN: pot.length, seq: s.seq
    };
    this._emit({
      type: 'ring', winner: winner, reacts: reacts, diff: diff,
      fight: p.presses.length === 2, potN: pot.length
    });

    // 패자가 0장이면 상대(승자)가 다음에 뒤집을 카드가 마지막 1회 기회
    if (s.phase !== 'over' && !s.lc && s.decks[loser].length === 0) {
      s.lc = { zero: loser, stage: 'awaitFlip', until: 0 };
      this._emit({ type: 'lastchance', zero: loser, stage: 'awaitFlip', until: 0 });
    }
  };

  function hotPotToDeck(pot) {
    var out = [];
    for (var i = 0; i < pot.length; i++) out.push({ id: pot[i].id, f: pot[i].f, n: pot[i].n });
    return out;
  }

  HostGame.prototype._onWindowExpire = function (seq) {
    var s = this.state;
    if (!s.lc || s.lc.stage !== 'window') return;
    if (s.pend) return; // 정산 대기 중이면 _resolvePend가 처리
    if (s.phase === 'over') return;
    this._endSet(1 - s.lc.zero, this.now() + 60, 'timeout');
  };

  HostGame.prototype._endSet = function (winner, endAt, reason) {
    var s = this.state;
    if (s.phase === 'over') return;
    s.phase = 'over';
    s.winner = winner;
    s.endAt = endAt;
    s.lc = null;
    if (s.pend) { this._clearTimer(s.pend.timerId); s.pend = null; }
    var loser = 1 - winner;
    s.hearts[loser] = Math.max(0, s.hearts[loser] - 1);
    if (s.hearts[loser] === 0) s.matchWinner = winner;
    s.lastResult = Object.assign({}, s.lastResult || {}, { kind: 'setover', winner: winner, reason: reason || 'normal', matchWinner: s.matchWinner });
    this._emit({ type: 'setover', winner: winner, hearts: s.hearts.slice(), matchWinner: s.matchWinner, endAt: endAt, reason: reason || 'normal' });
  };

  // 다시 하기(원탭): over 상태에서만
  HostGame.prototype.rematch = function (now) {
    if (now == null) now = this.now();
    var s = this.state;
    if (s.phase !== 'over') return { ok: false, reason: 'phase' };
    if (now < s.endAt - 200) return { ok: false, reason: 'endAt' }; // 오버레이 뜨기 전 오조작 방지
    if (s.matchWinner !== null) {
      var keep = s.matchWinner;
      s.matchWinner = null;
      s.hearts = [C.HEARTS, C.HEARTS];
      s.roundNo++;
      s.winner = null;
      s.lastResult = null;
      this._emit({ type: 'matchreset', prevWinner: keep, roundNo: s.roundNo });
      this._startSet(now);
    } else {
      s.roundNo++;
      s.winner = null;
      s.lastResult = null;
      this._startSet(now);
    }
    return { ok: true };
  };

  // 게스트에게 보내는 공개 뷰 (덱 내용 제외)
  HostGame.prototype.view = function (now) {
    if (now == null) now = this.now();
    var s = this.state;
    var info = sumInfo(s.center);
    return {
      v: 1, ts: now,
      phase: s.phase, roundNo: s.roundNo, seq: s.seq, epoch: s.epoch, turn: s.turn,
      hearts: s.hearts.slice(),
      deckN: [s.decks[0].length, s.decks[1].length],
      tops: [cardBrief(info.tops[0]), cardBrief(info.tops[1])],
      counts: info.counts.slice(), sum5: info.sum5, fruit: info.fruit,
      potN: s.center.length,
      lockUntil: s.lockUntil.slice(),
      lc: s.lc ? { zero: s.lc.zero, stage: s.lc.stage, until: s.lc.until } : null,
      winner: s.winner, endAt: s.endAt, matchWinner: s.matchWinner,
      lastResult: s.lastResult,
      lastFlip: s.lastFlip,
      pend: !!s.pend,
      ringWindowUntil: s.ringWindowUntil,
      stats: { react: [s.stats.react[0].slice(), s.stats.react[1].slice()], wrong: s.stats.wrong.slice(), hits: s.stats.hits.slice() }
    };
  };

  var api = {
    FRUITS: FRUITS, VALUE_COUNTS: VALUE_COUNTS, C: C,
    buildDeck: buildDeck, shuffle: shuffle, sumInfo: sumInfo, visibleTops: visibleTops,
    HostGame: HostGame
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.HGCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
