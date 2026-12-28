/* 할리갈리 픽셀 — 앱 UI·입력·세션 관리 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var HC = window.HGCore, AU = window.HGAudio, NET = window.HGNet, AI = window.HGAI;
  var FRUIT_IMG = ['fruit_banana.svg', 'fruit_strawberry.svg', 'fruit_lime.svg', 'fruit_plum.svg'];
  var FRUIT_COLOR = ['#e59a05', '#e03152', '#49a82e', '#7a3fd0'];
  var FRUIT_KO = ['바나나', '딸기', '라임', '자두'];

  var app = {
    screen: 'home',
    mode: null,        // 'host' | 'guest' | 'ai'
    me: 1,
    off: 0,            // hostPerf - guestPerf (호스트/로컬은 0)
    view: null,
    game: null,
    ai: null,
    net: null,
    code: null,
    diff: 'normal',
    ping: null,
    connected: false,  // 게스트: welcome 받음 / 호스트: guest 있음
    everConnected: false,
    display: { tops: [null, null], shownKey: null, pending: null },
    timers: {},
    lastActivityAt: 0,
    lastPongAt: 0,
    predicted: null,   // {epoch}
    sound: true,
    lockShown: 0,
    fbMode: 'flip'     // 'flip' | 'bell' (5 공개 순간 플립 자리가 종 버튼으로 바뀐다)
  };

  // ───────────────────────── 유틸 ─────────────────────────
  function offNow() { return (app.mode === 'guest' && app.net) ? (app.net.off || 0) : 0; }
  function nowHost() { return performance.now() + offNow(); }
  function fmtSec(ms) { return ms == null ? '—' : (Math.round(ms) / 1000).toFixed(2) + 's'; }
  function clearT(k) { if (app.timers[k]) { clearTimeout(app.timers[k]); app.timers[k] = null; } }

  function showScreen(name) {
    app.screen = name;
    ['home', 'wait', 'game'].forEach(function (n) { $('scr-' + n).classList.toggle('hidden', n !== name); });
  }
  function showToast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearT('toast'); app.timers.toast = setTimeout(function () { t.classList.add('hidden'); }, 1800);
  }
  function copyText(text, okMsg) {
    function ok() { showToast(okMsg || '복사됨!'); AU.ui(); }
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.focus(); ta.select();
        document.execCommand('copy'); document.body.removeChild(ta); ok();
      } catch (e) { showToast('복사 실패 — 길게 눌러 복사해줘'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok).catch(fallback);
    } else fallback();
  }
  function inviteLink() {
    var base = (location.origin && location.origin !== 'null') ? (location.origin + location.pathname) : location.href.split('?')[0].split('#')[0];
    return base + '?room=' + app.code;
  }
  function updateRoomLabel() {
    var txt;
    if (app.mode === 'ai') txt = 'SOLO · ' + AI.DIFF[app.diff].name;
    else txt = 'ROOM: ' + (app.code || '----');
    $('room-label').textContent = txt;
  }

  // ───────────────────────── 입력(초저지연 pointerdown) ─────────────────────────
  function bindPress(el, fn) {
    var last = 0;
    function go(e) {
      var t = Date.now();
      if (t - last < 35) return;
      last = t;
      if (e.cancelable) e.preventDefault();
      fn(e);
    }
    if (window.PointerEvent) el.addEventListener('pointerdown', go);
    el.addEventListener('touchstart', go, { passive: false });
    el.addEventListener('click', function (e) { e.preventDefault(); });
  }
  function flash(el, cls, ms) {
    if (!el) return;
    el.classList.add(cls);
    setTimeout(function () { el.classList.remove(cls); }, ms || 160);
  }
  function shake(el) {
    if (!el) return;
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
    setTimeout(function () { el.classList.remove('shake'); }, 240);
  }

  // ───────────────────────── 세션 정리 ─────────────────────────
  function cleanupSession() {
    clearT('flip'); clearT('over'); clearT('banner'); clearT('guestTimeout'); clearT('lcHide');
    if (app.ai) { app.ai.destroy(); app.ai = null; }
    if (app.net) { try { app.net.close(); } catch (e) {} app.net = null; }
    app.game = null;
    app.view = null;
    app.connected = false; app.everConnected = false;
    app.display = { tops: [null, null], shownKey: null, pending: null };
    app.predicted = null;
    app.ping = null;
    hideConn();
    $('ov-result').classList.add('hidden');
    hideBanner(); hideLC();
  }
  function goHome() {
    cleanupSession();
    app.mode = null; app.code = null; app.off = 0; app.me = 1;
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    $('btn-copy2').classList.remove('hidden');
    $('wait-hint').innerHTML = '카톡에 링크를 붙여 보내면<br>친구는 누르기만 하면 돼!';
    showScreen('home');
  }

  // ───────────────────────── 호스트 ─────────────────────────
  function makeHostGame() {
    return new HC.HostGame({
      timers: {
        setTimeout: function (fn, ms) {
          return setTimeout(function () { try { fn(); } finally { hostPump(); } }, Math.max(0, ms));
        },
        clearTimeout: function (id) { clearTimeout(id); }
      }
    });
  }
  function hostPump() {
    if (!app.game) return;
    var evs = app.game.drain();
    handleEvents(evs);
    if (app.ai) app.ai.poke(evs);
    var view = app.game.view();
    if (app.mode === 'host' && app.net) app.net.sendToGuest({ t: 'sync', v: view, ev: evs });
    applyView(view, evs, true);
  }
  function hostAction(fn) {
    if (!app.game) return;
    var r = fn();
    hostPump();
    return r;
  }

  function startHost(code, attempt) {
    cleanupSession();
    app.mode = 'host'; app.me = 0; app.off = 0; app.code = code;
    $('wait-room-label').textContent = 'ROOM: ' + code;
    $('wait-code').textContent = code;
    setWaitStatus('방을 여는 중…');
    $('btn-copy2').classList.remove('hidden');
    $('wait-hint').innerHTML = '카톡에 링크를 붙여 보내면<br>친구는 누르기만 하면 돼!';
    showScreen('wait');
    app.net = new NET.HostNet({
      code: code,
      onCodeTaken: function () {
        if (app.mode !== 'host') return;
        try { app.net && app.net.close(); } catch (e) {}
        app.net = null;
        if (attempt < 4) startHost(NET.newCode(), attempt + 1);
        else { showToast('방 코드를 만들지 못했어 ㅠ'); goHome(); }
      },
      onGuest: function (chan, gid) { onGuestJoined(chan, gid); },
      onMessage: function (chan, msg) { onHostMsg(chan, msg); },
      onActivity: function () { app.lastActivityAt = performance.now(); },
      onStatus: function (st) { onHostStatus(st); }
    });
  }

  function onHostStatus(st) {
    if (app.mode !== 'host') return;
    app.ping = st.ping != null ? st.ping : app.ping;
    if (app.screen === 'wait') {
      if (st.p2p === 'listening' || st.relay === 'open') setWaitStatus('친구가 들어오는 중…');
      else setWaitStatus('방을 여는 중…');
    }
  }

  function onGuestJoined(chan, gid) {
    if (app.mode !== 'host') return;
    app.lastActivityAt = performance.now();
    app.connected = true; app.everConnected = true;
    if (!app.game || app.game.state.phase === 'idle') {
      app.game = makeHostGame();
      app.game.startMatch();
      var evs = app.game.drain();
      handleEvents(evs);
      var view = app.game.view();
      app.net.sendOn(chan, { t: 'welcome', to: gid, v: view, ev: evs });
      applyView(view, evs, true);
    } else {
      // 재접속: 현재 판 상태 그대로
      var v2 = app.game.view();
      app.net.sendOn(chan, { t: 'welcome', to: gid, v: v2, ev: [] });
      applyView(v2, [], true);
      if (app.game.state.phase === 'over') scheduleResultAt(app.game.state.endAt);
    }
    hideConn();
    if (app.screen !== 'game') { showScreen('game'); updateRoomLabel(); }
  }

  function onHostMsg(chan, msg) {
    if (app.mode !== 'host' || !app.game) return;
    app.lastActivityAt = performance.now();
    switch (msg.t) {
      case 'ping':
        app.net.sendOn(chan, { t: 'pong', c: msg.c, h: performance.now() });
        break;
      case 'flip':
        hostAction(function () { app.game.flip(1, performance.now()); });
        break;
      case 'bell': {
        // 시계 보정이 아직 안 됐으면 도착 시각으로 대신한다 (오프셋 0으로 잘못 계산하는 것 방지)
        var pressHost = (typeof msg.p === 'number' && isFinite(msg.p) && app.net.clockSynced)
          ? msg.p + app.net.offGuest : performance.now();
        var tol = Math.max(120, Math.round((app.net.ping || 0) / 2) + 80); // 핑에 맞춘 허용 지연
        hostAction(function () { app.game.bell(1, pressHost, performance.now(), tol); });
        break;
      }
      case 'rematch':
        hostAction(function () { app.game.rematch(performance.now()); });
        break;
      case 'bye':
        onGuestLeft();
        break;
    }
  }

  function onGuestLeft() {
    // 게스트가 나감 → 호스트는 다시 대기 화면 (새 게임 대비)
    if (app.ai) { app.ai.destroy(); app.ai = null; }
    if (app.game) {
      var pend = app.game.state.pend; if (pend) {}
    }
    app.game = null; app.view = null;
    clearT('over'); clearT('flip'); clearT('banner');
    $('ov-result').classList.add('hidden'); hideConn(); hideBanner(); hideLC();
    app.display = { tops: [null, null], shownKey: null, pending: null };
    app.connected = false;
    setWaitStatus('친구가 나갔어요 — 새 친구를 기다리는 중…');
    showScreen('wait');
  }

  // ───────────────────────── 게스트 ─────────────────────────
  function startGuest(code) {
    cleanupSession();
    app.mode = 'guest'; app.me = 1; app.off = 0; app.code = code;
    app.lastPongAt = performance.now();
    $('wait-room-label').textContent = 'ROOM: ' + code;
    $('wait-code').textContent = code;
    setWaitStatus('방에 입장하는 중…');
    $('btn-copy2').classList.add('hidden');
    $('wait-hint').innerHTML = '호스트가 방을 열어두면<br>자동으로 시작돼!';
    showScreen('wait');
    app.net = new NET.GuestNet({
      code: code,
      onMessage: function (chan, msg) { onGuestMsg(chan, msg); },
      onStatus: function (st) { onGuestStatus(st); },
      onActivity: function () { app.lastActivityAt = performance.now(); },
      onBye: function () { onHostBye(); }
    });
    clearT('guestTimeout');
    app.timers.guestTimeout = setTimeout(function () {
      if (app.mode === 'guest' && !app.connected) {
        setWaitStatus('방을 찾을 수 없어요 — 코드를 확인해줘');
        $('wait-hint').innerHTML = '같은 코드인지 확인하거나<br>방장에게 링크를 다시 받아!';
      }
    }, 9000);
  }

  function onGuestMsg(chan, msg) {
    if (app.mode !== 'guest') return;
    if (msg.t === 'welcome' || msg.t === 'sync') {
      if (!msg.v) return;
      if (!app.connected) {
        app.connected = true; app.everConnected = true;
        clearT('guestTimeout');
        showScreen('game'); hideConn(); updateRoomLabel();
      }
      applyView(msg.v, msg.ev || [], false);
    }
  }

  function onGuestStatus(st) {
    if (app.mode !== 'guest') return;
    if (st.ping != null) { app.ping = st.ping; app.lastPongAt = performance.now(); }
    if (app.screen === 'wait' && !app.connected) {
      if (st.p2p === 'open' || st.relay === 'open') setWaitStatus('호스트를 찾는 중…');
    }
    if (app.connected) {
      if (!st.connected) showConn('연결 끊김', '상대 연결이 끊겼어요.<br>다시 연결하는 중…', true);
      else hideConn();
    }
  }

  function onHostBye() {
    if (app.mode !== 'guest') return;
    showConn('방 종료', '호스트가 방을 나갔어요.', false);
    $('btn-conn-leave').textContent = '확인';
  }
  function setWaitStatus(t) { $('wait-status').textContent = t; }

  // ───────────────────────── 뷰 적용 / 렌더 ─────────────────────────
  // 화면 버전 비교: (세트 roundNo, 판 비움 epoch, 플립 seq) 순서. 이보다 '옛' 뷰는 늦게 도착한 sync로 보고 버린다.
  function viewAtLeast(view, cur) {
    if (!cur) return true;
    if (view.roundNo !== cur.roundNo) return view.roundNo > cur.roundNo;
    if (view.epoch !== cur.epoch) return view.epoch > cur.epoch;
    return view.seq >= cur.seq;
  }

  function applyView(view, evs, eventsDone) {
    if (!view) return;
    if (!viewAtLeast(view, app.view)) return;   // 순서가 뒤바뀌어 늦게 도착한 옛 sync는 최신 화면을 되돌리지 않는다
    if (!eventsDone) handleEvents(evs || []);
    app.view = view;
    scheduleFlip(view);
    syncFromView(view);
    renderChrome(view);
  }

  function keyOf(view, lf) { return view.roundNo + ':' + lf.seq; }

  function scheduleFlip(view) {
    var lf = view.lastFlip;
    if (!lf) return;
    var key = keyOf(view, lf);
    if (key === app.display.shownKey) return;
    if (app.display.pending && app.display.pending.key === key) return;
    var delay = (lf.revealAt - offNow()) - performance.now();
    if (delay <= 0) { applyFlip(view, lf, false); return; }
    app.display.pending = { key: key, lf: lf, view: view };
    clearT('flip');
    app.timers.flip = setTimeout(function () { applyFlip(view, lf, true); }, delay);
  }

  function applyFlip(view, lf, animate) {
    if (app.display.pending && app.display.pending.key === keyOf(view, lf)) app.display.pending = null;
    else app.display.pending = null;
    var key = keyOf(view, lf);
    if (app.display.shownKey === key) return;
    app.display.shownKey = key;
    app.display.tops[lf.player] = lf.card;
    renderCardSlot(lf.player, lf.card, animate);
    AU.flip(); AU.vibrate(8);
    if (liveSum().five) AU.five();
    renderSum();
    updateHotUI();
  }

  // 판 비움/재동기화: 표시된 카드가 권위 뷰와 다르면 맞춘다 (플립 대기 중엔 건너뜀)
  function syncFromView(view) {
    if (app.display.pending) return;
    var changed = false;
    for (var p = 0; p < 2; p++) {
      var vt = view.tops[p], cur = app.display.tops[p];
      var same = (vt === cur) || (vt && cur && vt.f === cur.f && vt.n === cur.n);
      if (!same) {
        app.display.tops[p] = vt ? { f: vt.f, n: vt.n } : null;
        renderCardSlot(p, app.display.tops[p], false);
        changed = true;
      }
    }
    if (changed) { renderSum(); updateHotUI(); }
  }

  function renderCardSlot(p, card, animate) {
    var el = p === app.me ? $('card-bot') : $('card-top');
    if (!el) return;
    if (!card) { el.classList.add('empty'); el.classList.remove('snap', 'is5'); el.style.removeProperty('--fc'); el.innerHTML = ''; return; }
    el.classList.remove('empty');
    el.style.setProperty('--fc', FRUIT_COLOR[card.f] || '#e8c890');
    var html = '<div class="card-face count-' + card.n + '">';
    for (var i = 0; i < card.n; i++) html += '<img class="pip" src="assets/' + FRUIT_IMG[card.f] + '" alt="">';
    html += '</div>';
    el.innerHTML = html;
    if (animate) { el.classList.remove('snap'); void el.offsetWidth; el.classList.add('snap'); }
  }

  function renderSum() {
    var el = $('sum-line');
    var a = app.display.tops[0], b = app.display.tops[1];
    if (!a && !b) { el.classList.remove('on', 'five'); el.innerHTML = ''; return; }
    var counts = [0, 0, 0, 0];
    if (a) counts[a.f] += a.n;
    if (b) counts[b.f] += b.n;
    var parts = [], other = [], five = false, fiveHtml = '';
    for (var f = 0; f < 4; f++) {
      if (!counts[f]) continue;
      var chip = '<img src="assets/' + FRUIT_IMG[f] + '" alt="">';
      if (counts[f] === 5) { five = true; fiveHtml = chip + ' 5 = <b>5!</b>'; }
      else other.push(chip + ' ' + counts[f]);
    }
    var html;
    if (five) html = fiveHtml + (other.length ? ' <span class="sep">·</span> ' + other.join(' / ') : '');
    else html = other.join(' + ');
    el.innerHTML = html;
    el.classList.add('on');
    el.classList.toggle('five', five);
  }

  // 화면에 실제로 공개된 카드 기준의 합계 (revealAt 이전엔 새 카드가 아직 안 보임)
  function liveSum() {
    var a = app.display.tops[0], b = app.display.tops[1];
    var counts = [0, 0, 0, 0];
    if (a) counts[a.f] += a.n;
    if (b) counts[b.f] += b.n;
    var fruit = -1;
    for (var i = 0; i < 4; i++) if (counts[i] === 5) fruit = i;
    return { counts: counts, five: fruit >= 0, fruit: fruit };
  }
  function updateHotUI() {
    var v = app.view; if (!v) return;
    var lc = v.lc;
    var hot = liveSum().five && v.phase === 'playing' && !(lc && lc.stage === 'window' && lc.zero !== app.me);
    $('bell').classList.toggle('glow', hot);
    $('card-top').classList.toggle('is5', hot);
    $('card-bot').classList.toggle('is5', hot);
    var tip = $('tip');
    tip.classList.toggle('hot', hot);
    tip.textContent = hot ? '지금이다!! 종 울려!!' : '같은 과일 5개면 종!';
    refreshFlipBtn(v, hot);
  }

  // 플립 자리 = FLIP 버튼 자리. 5가 공개돼 '지금 내가 뒤집을 수 없는' 순간(반응 배틀 창·판정 중·상대 차례)엔
  // 같은 버튼이 종 버튼(BELL!)으로 바뀌어, 손을 옮기지 않고 바로 칠 수 있다. 판정은 종과 완전히 같은 onBellPress.
  function flipBellMode(v, hot) {
    if (!v || !hot) return false;
    var lc = v.lc;
    if (lc && lc.stage === 'window' && lc.zero !== app.me) return false; // 내가 칠 수 없는 창
    return !canIFlip(v);
  }
  function refreshFlipBtn(v, hot) {
    var fb = $('btn-flip'); if (!fb || !v) return;
    if (hot == null) hot = $('bell').classList.contains('glow');
    var mode = flipBellMode(v, hot);
    var ready = mode ? false : canIFlip(v);
    fb.classList.toggle('bellmode', mode);
    fb.classList.toggle('ready', ready);
    fb.classList.toggle('wait', !mode && !ready);
    fb.setAttribute('aria-label', mode ? '종 치기 (BELL)' : '카드 뒤집기 (FLIP)');
    app.fbMode = mode ? 'bell' : 'flip';
  }

  function renderChrome(v) {
    var me = app.me, op = 1 - me;
    // 카드 수
    $('opp-cards').textContent = 'CARDS: ' + v.deckN[op];
    $('deck-count').textContent = 'CARDS: ' + v.deckN[me];
    $('deck').classList.toggle('empty-deck', v.deckN[me] === 0);
    // 하트
    var oh = $('opp-hearts'); oh.innerHTML = '';
    for (var i = 0; i < v.hearts[op]; i++) oh.innerHTML += '<img src="assets/heart.svg" alt="">';
    $('opp-hearts-n').textContent = 'x' + v.hearts[op];
    var mh = $('me-hearts'); mh.innerHTML = '';
    for (var j = 0; j < v.hearts[me]; j++) mh.innerHTML += '<img src="assets/heart.svg" alt="">';
    // 상태 점 / 핑
    var st = $('opp-status');
    if (app.mode === 'ai') { st.textContent = '● BOT ' + AI.DIFF[app.diff].name; st.classList.remove('off'); }
    else if (app.mode === 'host') {
      var on = app.connected && (performance.now() - app.lastActivityAt < 6000);
      st.textContent = on ? ('● ' + (app.ping != null ? app.ping + 'ms' : 'ONLINE')) : '● OFFLINE';
      st.classList.toggle('off', !on);
    } else if (app.mode === 'guest') {
      var on2 = app.connected && (performance.now() - app.lastPongAt < 6000);
      st.textContent = on2 ? ('● ' + (app.ping != null ? app.ping + 'ms' : 'ONLINE')) : '● OFFLINE';
      st.classList.toggle('off', !on2);
    }
    // 턴 칩
    var chip = $('turn-chip');
    var lc = v.lc;
    if (v.phase === 'over') { chip.textContent = 'SET OVER'; chip.className = 'turn-chip opp'; }
    else if (lc && lc.stage === 'window') {
      chip.textContent = lc.zero === me ? '벨 찬스!' : 'CHIPPY 찬스…';
      chip.className = 'turn-chip ' + (lc.zero === me ? 'mine' : 'opp');
    } else if (v.ringWindowUntil && nowHost() < v.ringWindowUntil) {
      chip.textContent = '⚡ 5! 벨!'; chip.className = 'turn-chip mine';
    } else if (v.turn === me) {
      chip.textContent = 'YOUR TURN!'; chip.className = 'turn-chip mine';
    } else {
      chip.textContent = 'CHIPPY…'; chip.className = 'turn-chip opp';
    }
    // FLIP 버튼(5 공개 시 BELL로 전환) + 벨 글로우 / 합 5 표시 (공개된 카드 기준)
    updateHotUI();
    renderDynamic();
  }

  // 100ms 마다: 잠금 카운트다운·연결 점 갱신
  function renderDynamic() {
    var v = app.view; if (!v) return;
    var me = app.me;
    var now = nowHost();
    var remain = Math.max(0, (v.lockUntil[me] || 0) - now);
    var bell = $('bell'), lockEl = $('bell-lock');
    if (remain > 0 && v.phase === 'playing') {
      bell.classList.add('locked');
      lockEl.classList.remove('hidden');
      lockEl.textContent = '🔒 ' + (remain / 1000).toFixed(1) + 's';
    } else {
      bell.classList.remove('locked');
      lockEl.classList.add('hidden');
    }
    // 반응 배틀 창(5 공개 직후)이 끝나거나 5가 보이는 동안 FLIP↔BELL 전환·턴 칩 갱신
    if (v.phase === 'playing') {
      var hotNow = $('bell').classList.contains('glow');
      var wantMode = flipBellMode(v, hotNow) ? 'bell' : 'flip';
      var readyNow = wantMode === 'flip' && canIFlip(v);
      var fb = $('btn-flip');
      if (app.fbMode !== wantMode || fb.classList.contains('ready') !== readyNow) {
        refreshFlipBtn(v, hotNow);
        var chip = $('turn-chip');
        var lc2 = v.lc;
        if (lc2 && lc2.stage === 'window') { /* 유지 */ }
        else if (readyNow) { chip.textContent = 'YOUR TURN!'; chip.className = 'turn-chip mine'; }
        else if (v.turn === app.me) { /* 창 대기 중 */ }
        else { chip.textContent = 'CHIPPY…'; chip.className = 'turn-chip opp'; }
      }
    }
    // 상태 점도 주기 갱신 (ping 표시)
    if (app.screen === 'game' && app.mode !== 'ai') {
      var st = $('opp-status');
      var alive;
      if (app.mode === 'host') alive = app.connected && (performance.now() - app.lastActivityAt < 6000);
      else alive = app.connected && (performance.now() - app.lastPongAt < 6000);
      st.textContent = alive ? ('● ' + (app.ping != null ? app.ping + 'ms' : 'ONLINE')) : '● OFFLINE';
      st.classList.toggle('off', !alive);
    }
  }

  function canIFlip(v) {
    if (!v || v.phase !== 'playing') return false;
    if (v.turn !== app.me) return false;
    if (v.lc && v.lc.stage === 'window') return false;
    if (v.pend) return false;
    if (v.ringWindowUntil && nowHost() < v.ringWindowUntil) return false;
    if (v.deckN[app.me] <= 0) return false;
    return true;
  }

  // ───────────────────────── 이펙트(배너/사운드) ─────────────────────────
  function hideBanner() { $('banner').classList.add('hidden'); }
  function hideLC() { $('lc-banner').classList.add('hidden'); }
  function showBanner(kind, ev) {
    var b = $('banner'), me = app.me, op = 1 - me;
    var html = '';
    if (kind === 'ring') {
      var mine = ev.winner === me;
      var rMe = ev.reacts ? ev.reacts[me] : null;
      var rOp = ev.reacts ? ev.reacts[op] : null;
      html += '<div class="bn-title">' + (mine ? '⚡ ' + (app.mode === 'ai' ? 'YOU 정타!' : 'YOU 정타!') : 'CHIPPY 정타!') + '</div>';
      if (ev.fight) {
        html += '<div class="bn-times">YOU <b>' + fmtSec(rMe) + '</b> vs CHIPPY <b>' + fmtSec(rOp) + '</b></div>';
        html += '<div class="bn-diff">' + (ev.diff <= 12 ? '거의 동시! ' : '차이 ') + Math.round(ev.diff) + 'ms · ' + (mine ? '내가 ' : 'CHIPPY가 ') + Math.round(ev.diff) + 'ms 빨라!</div>';
      } else {
        var who = ev.winner === me ? 'YOU' : 'CHIPPY';
        html += '<div class="bn-times">' + who + ' <b>' + fmtSec(ev.winner === me ? rMe : rOp) + '</b> · 상대 반응 없음</div>';
        html += '<div class="bn-diff">+' + ev.potN + '장 획득</div>';
      }
      b.className = 'banner';
    } else if (kind === 'wrong') {
      var p = ev.player != null ? ev.player : me;
      var mine2 = p === me;
      html += '<div class="bn-title">' + (mine2 ? '❌ 헛종!' : 'CHIPPY 헛종!') + '</div>';
      html += '<div class="bn-times">' + (mine2 ? '합 5가 아니야! 카드 1장 → CHIPPY' : '합 5가 아니야! 카드 1장 받음') + '</div>';
      html += '<div class="bn-diff">' + (mine2 ? '벨 0.6초 잠금' : 'CHIPPY 벨 0.6초 잠금') + '</div>';
      b.className = 'banner wrong';
    }
    b.innerHTML = html;
    b.classList.remove('hidden');
    // 재팝 애니메이션
    b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
    clearT('banner');
    app.timers.banner = setTimeout(function () { hideBanner(); }, kind === 'ring' ? 1900 : 1500);
  }

  function handleEvents(evs) {
    (evs || []).forEach(function (ev) {
      switch (ev.type) {
        case 'setstart': onSetStart(ev); break;
        case 'ring': onRing(ev); break;
        case 'wrong': onWrong(ev); break;
        case 'lastchance': onLC(ev); break;
        case 'setover': onSetOver(ev); break;
        case 'matchreset': onMatchReset(ev); break;
      }
    });
  }

  function onMatchReset() {
    // 매치 리셋 후 setstart가 이어서 온다
  }

  function onSetStart() {
    clearT('flip'); clearT('over'); clearT('banner');
    app.display = { tops: [null, null], shownKey: null, pending: null };
    app.predicted = null;
    renderCardSlot(0, null, false); renderCardSlot(1, null, false); renderSum();
    $('ov-result').classList.add('hidden');
    hideBanner(); hideLC();
    $('btn-conn-leave').textContent = '나가기';
  }

  function onRing(ev) {
    var mine = ev.winner === app.me;
    var wasPred = app.predicted && app.view && app.predicted.epoch === app.view.epoch;
    if (wasPred) { if (!mine) AU.bell(false); }
    else AU.bell(mine);
    AU.vibrate(mine ? [16, 30, 16] : 18);
    app.predicted = null;
    hideLC();
    showBanner('ring', ev);
  }

  function onWrong(ev) {
    var mine = ev.player === app.me;
    var wasPred = app.predicted && app.view && app.predicted.epoch === app.view.epoch && mine;
    if (!wasPred) AU.wrong();
    if (!mine) AU.buzz();
    AU.vibrate(mine ? [45, 30, 45] : 14);
    flash($('bell'), 'locked', 320);
    app.predicted = null;
    hideLC();
    showBanner('wrong', ev);
  }

  function onLC(ev) {
    var lb = $('lc-banner'), txt = $('lc-text'), bar = $('lc-bar');
    var me = app.me;
    if (ev.stage === 'awaitFlip') {
      lb.classList.remove('hidden'); lb.classList.add('small');
      $('lc-bar').parentNode.style.display = 'none';
      txt.textContent = ev.zero === me ? '💀 마지막 1회 기회! 상대가 뒤집는 카드에 5가 나오면 벨!' : '😈 CHIPPY의 마지막 기회 — 5가 나오면 빨리 눌러!';
      AU.buzz();
    } else if (ev.stage === 'window') {
      lb.classList.remove('hidden'); lb.classList.remove('small');
      $('lc-bar').parentNode.style.display = '';
      txt.textContent = ev.zero === me ? '🚨 LAST CHANCE! 지금 벨 눌러라!!' : 'CHIPPY가 갈 수 있다! 막아라!';
      var remain = Math.max(0, ev.until - nowHost());
      bar.style.transition = 'none'; bar.style.width = '100%';
      void bar.offsetWidth;
      bar.style.transition = 'width ' + remain + 'ms linear';
      bar.style.width = '0%';
      AU.lc();
    }
  }

  function onSetOver(ev) {
    hideLC();
    scheduleResultAt(ev.endAt);
  }
  function scheduleResultAt(endAt) {
    clearT('over');
    var delay = Math.max(0, endAt - nowHost());
    app.timers.over = setTimeout(showResult, delay);
  }

  function showResult() {
    var v = app.view;
    if (!v || v.phase !== 'over') return;
    var me = app.me, op = 1 - me, mine = v.winner === me;
    var title = v.matchWinner !== null ? (mine ? 'MATCH WIN!' : 'CHIPPY MATCH!') : (mine ? 'YOU WIN!' : 'CHIPPY WINS!');
    $('res-title').textContent = title;
    $('res-title').classList.toggle('lose', !mine);
    $('res-crown').style.visibility = mine ? 'visible' : 'hidden';
    // 하트
    var rh = $('res-hearts');
    var h = '';
    h += '<span class="rh"><span class="rl">YOU</span>'; for (var i = 0; i < v.hearts[me]; i++) h += '<img src="assets/heart.svg" alt="">'; h += '</span>';
    h += '<span class="rh"><span class="rl">CHIPPY</span>'; for (var j = 0; j < v.hearts[op]; j++) h += '<img src="assets/heart.svg" alt="">'; h += '</span>';
    rh.innerHTML = h;
    // 지표
    var st = v.stats;
    function avg(arr) { if (!arr || !arr.length) return null; var s = 0; for (var k = 0; k < arr.length; k++) s += arr[k]; return s / arr.length; }
    function min(arr) { if (!arr || !arr.length) return null; var m = arr[0]; for (var k = 0; k < arr.length; k++) if (arr[k] < m) m = arr[k]; return m; }
    var aMe = avg(st.react[me]), aOp = avg(st.react[op]);
    var fMe = min(st.react[me]), fOp = min(st.react[op]);
    function pair(x, y) { return '<b>' + fmtSec(x) + '</b> : <b>' + fmtSec(y) + '</b>'; }
    var rows = [
      ['평균 반응 (YOU : CHIPPY)', pair(aMe, aOp)],
      ['최고 반응 (YOU : CHIPPY)', pair(fMe, fOp)],
      ['정타', '<b>' + st.hits[me] + '</b> : <b>' + st.hits[op] + '</b>'],
      ['헛종', '<b>' + st.wrong[me] + '</b> : <b>' + st.wrong[op] + '</b>']
    ];
    var html = '';
    rows.forEach(function (r) { html += '<span class="k">' + r[0] + '</span><span class="v">' + r[1] + '</span>'; });
    $('res-stats').innerHTML = html;
    $('ov-result').classList.remove('hidden');
    if (mine) AU.win(); else AU.lose();
    AU.vibrate(mine ? [20, 40, 20, 40, 70] : 45);
    hideLC(); hideBanner();
  }

  // ───────────────────────── 입력 액션 ─────────────────────────
  function onBellPress() {
    AU.unlock();
    var v = app.view;
    if (!v || v.phase !== 'playing' || app.screen !== 'game') return;
    var p = performance.now();
    var hostP = p + offNow();
    if (hostP < (v.lockUntil[app.me] || 0)) { AU.buzz(); AU.vibrate(20); flash($('bell'), 'locked', 300); return; }
    if (v.lc && v.lc.stage === 'window' && v.lc.zero !== app.me) { AU.buzz(); return; }
    // 즉시 로컬 피드백 (공개된 카드 기준)
    var live = liveSum();
    app.predicted = { epoch: v.epoch };
    if (live.five) { AU.bell(true); AU.vibrate(18); }
    else {
      AU.wrong(); AU.vibrate([45, 30, 45]);
      flash($('bell'), 'locked', 300);
      if (app.screen === 'game') showBanner('wrong', { player: app.me });
    }
    flash($('bell'), 'pressed', 90);
    if (app.mode === 'guest') app.net.sendToHost({ t: 'bell', p: p });
    else hostAction(function () { app.game.bell(app.me, p, performance.now()); });
  }

  function onFlipPress() {
    AU.unlock();
    var v = app.view;
    if (!v || v.phase !== 'playing' || app.screen !== 'game') return;
    // 5 공개 순간에는 플립 자리가 종 버튼 → 종과 똑같이 onBellPress로 판정
    if (app.fbMode === 'bell' || $('btn-flip').classList.contains('bellmode')) { onBellPress(); return; }
    if (!canIFlip(v)) { AU.buzz(); shake($('btn-flip')); return; }
    AU.ui();
    if (app.mode === 'guest') app.net.sendToHost({ t: 'flip' });
    else hostAction(function () { app.game.flip(app.me, performance.now()); });
  }

  function onRematch() {
    if (!app.view || app.view.phase !== 'over') return;
    AU.unlock(); AU.ui();
    $('ov-result').classList.add('hidden');
    if (app.mode === 'guest') app.net.sendToHost({ t: 'rematch' });
    else hostAction(function () { app.game.rematch(performance.now()); });
  }

  function onLeave() {
    if (app.mode === 'host' && app.net) { try { app.net.sendToGuest({ t: 'bye' }); } catch (e) {} }
    else if (app.mode === 'guest' && app.net) { try { app.net.sendToHost({ t: 'bye' }); } catch (e) {} }
    setTimeout(function () { goHome(); }, 60);
  }

  // ───────────────────────── 오버레이 ─────────────────────────
  function showConn(title, msg, retry) {
    $('conn-title').textContent = title;
    $('conn-msg').innerHTML = msg;
    $('ov-conn').querySelector('.spinner').style.display = retry ? '' : 'none';
    $('btn-conn-leave').textContent = retry ? '나가기' : '확인';
    $('ov-conn').classList.remove('hidden');
  }
  function hideConn() { $('ov-conn').classList.add('hidden'); }

  // ───────────────────────── 시작 ─────────────────────────
  function startAI(diff) {
    cleanupSession();
    app.mode = 'ai'; app.me = 1; app.off = 0; app.code = null; app.diff = diff; app.ping = null;
    app.connected = true;
    app.game = makeHostGame();
    app.ai = new AI.AI(app.game, diff);
    app.ai.onChange = hostPump;
    app.game.startMatch();
    hostPump();
    showScreen('game'); updateRoomLabel(); hideConn();
    AU.unlock();
  }

  function createRoom() {
    AU.unlock(); AU.ui();
    startHost(NET.newCode(), 0);
  }

  function joinFromInput() {
    var val = ($('inp-code').value || '').replace(/\D/g, '');
    if (val.length !== 4) { showToast('4자리 코드를 입력해줘'); shake($('inp-code')); return; }
    AU.unlock(); AU.ui();
    startGuest(val);
  }

  function inviteFromHome() {
    AU.unlock(); AU.ui();
    if (!app.code || app.mode !== 'host') {
      createRoom();
      // 방 코드가 만들어지면 바로 링크 복사
      var tries = 0;
      var wait = setInterval(function () {
        tries++;
        if (app.mode === 'host' && app.code && app.screen === 'wait') {
          clearInterval(wait);
          copyText(inviteLink(), '초대 링크 복사됨! 카톡에 붙여!');
        } else if (tries > 30) clearInterval(wait);
      }, 100);
    } else copyText(inviteLink(), '초대 링크 복사됨! 카톡에 붙여!');
  }

  function init() {
    // 소리 설정
    try {
      var s = localStorage.getItem('hg_sound');
      if (s === '0') app.sound = false;
    } catch (e) {}
    AU.setMuted(!app.sound);
    $('btn-sound').textContent = app.sound ? '🔊' : '🔇';

    $('btn-create').addEventListener('click', function () { AU.unlock(); createRoom(); });
    $('btn-join').addEventListener('click', joinFromInput);
    $('btn-invite').addEventListener('click', inviteFromHome);
    $('btn-copy2').addEventListener('click', function () { copyText(inviteLink(), '초대 링크 복사됨! 카톡에 붙여!'); });
    $('btn-cancel').addEventListener('click', function () { onLeave(); });
    $('btn-exit').addEventListener('click', function () { onLeave(); });
    $('btn-sound').addEventListener('click', function () {
      app.sound = !app.sound; AU.setMuted(!app.sound);
      $('btn-sound').textContent = app.sound ? '🔊' : '🔇';
      try { localStorage.setItem('hg_sound', app.sound ? '1' : '0'); } catch (e) {}
      if (app.sound) AU.ui();
    });
    var inp = $('inp-code');
    inp.addEventListener('input', function () {
      var v = inp.value.replace(/\D/g, '').slice(0, 4);
      if (v !== inp.value) inp.value = v;
      if (v.length === 4) joinFromInput();
    });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') joinFromInput(); });
    Array.prototype.forEach.call(document.querySelectorAll('.pxbtn.ai'), function (b) {
      b.addEventListener('click', function () { startAI(b.getAttribute('data-diff')); });
    });

    bindPress($('bell'), onBellPress);
    bindPress($('btn-flip'), onFlipPress);
    // 플립 자리(카드가 뒤집히는 상·하단 슬롯)를 눌러도 종이 울린다
    Array.prototype.forEach.call(document.querySelectorAll('.slot'), function (sl) { bindPress(sl, onBellPress); });
    $('btn-again').addEventListener('click', onRematch);
    $('btn-leave').addEventListener('click', onLeave);
    $('btn-conn-leave').addEventListener('click', function () {
      if (app.mode === 'guest' && app.connected) { onLeave(); } else goHome();
    });
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
    document.addEventListener('dblclick', function (e) { e.preventDefault(); });

    // 100ms 렌더 틱
    setInterval(function () {
      if (app.screen !== 'game' || !app.view) return;
      renderDynamic();
      // 게스트: 핑이 6초 넘게 안 오면 연결 끊김 안내
      if (app.mode === 'guest' && app.connected && !app.view === false) {
        var stale = performance.now() - app.lastPongAt > 6000;
        if (stale && $('ov-conn').classList.contains('hidden') && $('ov-result').classList.contains('hidden')) {
          showConn('연결 끊김', '상대 연결이 끊겼어요.<br>다시 연결하는 중…', true);
        }
      }
      if (app.mode === 'host' && app.connected && performance.now() - app.lastActivityAt > 6500) {
        if ($('ov-conn').classList.contains('hidden') && $('ov-result').classList.contains('hidden')) {
          showConn('연결 끊김', '상대 연결이 끊겼어요.<br>다시 연결을 기다리는 중…', true);
        }
      }
    }, 100);

    // URL ?room=1234 자동 입장
    var m = location.search.match(/[?&]room=(\d{4})\b/);
    if (m) {
      $('inp-code').value = m[1];
      startGuest(m[1]);
    } else {
      showScreen('home');
    }
    updateRoomLabel();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.__HGAPP = app; // 디버그/테스트용
  window.__HGDEBUG = { hostPump: hostPump, showResult: showResult, applyView: applyView, handleEvents: handleEvents };
})();
