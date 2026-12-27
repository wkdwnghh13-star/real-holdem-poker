/* 할리갈리 픽셀 — 2인 온라인 연결 (서버 비용 0원)
 * 1순위: WebRTC P2P (PeerJS 무료 시그널링) — 지연 최소
 * 2순위: 무료 공개 MQTT(WSS) 릴레이 — NAT 통과 실패 시 자동 폴백
 * 호스트가 판정 권위자. 게스트는 타임스탬프만 보내고 호스트가 보정해 비교.
 */
(function (global) {
  'use strict';
  var NS = 'hgp1';
  var MQTT_URL = 'wss://broker.emqx.io:8084/mqtt';
  var ICE = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: 'stun:stun1.l.google.com:3478' }
    ]
  };

  function topics(code) { return { h2g: NS + '/' + code + '/h2g', g2h: NS + '/' + code + '/g2h' }; }
  function peerId(code) { return NS + '-' + code; }
  function rid(n) { var s = ''; for (var i = 0; i < n; i++) s += Math.floor(Math.random() * 36).toString(36); return s; }
  function newCode() { return String(1000 + Math.floor(Math.random() * 9000)); }

  // ---------- MQTT 채널 ----------
  function MqttChan(subTopic, pubTopic, onMsg, onState) {
    this.subTopic = subTopic; this.pubTopic = pubTopic; this.client = null; this.ok = false;
    if (!global.mqtt) { onState('error'); return; }
    var self = this;
    try {
      self.client = global.mqtt.connect(MQTT_URL, {
        clientId: 'hg_' + rid(10), reconnectPeriod: 3000, connectTimeout: 9000, keepalive: 25, clean: true
      });
    } catch (e) { onState('error'); return; }
    self.client.on('connect', function () {
      self.ok = true;
      self.client.subscribe(subTopic, { qos: 0 });
      onState('open');
    });
    self.client.on('message', function (t, p) {
      if (t !== subTopic) return;
      var m; try { m = JSON.parse(p.toString()); } catch (e) { return; }
      onMsg(m);
    });
    self.client.on('close', function () { self.ok = false; onState('closed'); });
    self.client.on('offline', function () { self.ok = false; onState('closed'); });
    self.client.on('error', function () { onState('error'); });
  }
  MqttChan.prototype.send = function (obj) {
    try {
      if (this.client && this.ok) { this.client.publish(this.pubTopic, JSON.stringify(obj), { qos: 0 }); return true; }
    } catch (e) {}
    return false;
  };
  MqttChan.prototype.close = function () { try { if (this.client) this.client.end(true); } catch (e) {} };

  // ---------- 호스트 ----------
  function HostNet(opts) {
    this.code = opts.code;
    this.cbs = opts;
    this.guestId = null;
    this.primary = null;
    this.offGuest = 0; this.clockSynced = false; this.ping = null; this.transport = null;
    this.closed = false;
    this._conn = null; this._peer = null;
    this.ch = { p2p: null, relay: null };
    this.state = { p2p: 'init', relay: 'init' };
    this._startP2P();
    this._startRelay();
  }
  HostNet.prototype._status = function () {
    if (this.cbs.onStatus) this.cbs.onStatus({
      transport: this.transport, ping: this.ping, p2p: this.state.p2p, relay: this.state.relay, guest: !!this.guestId
    });
  };
  HostNet.prototype._startP2P = function () {
    var self = this;
    if (!global.Peer) { self.state.p2p = 'error'; return; }
    var peer;
    try { peer = new global.Peer(peerId(self.code), { debug: 0, config: ICE }); }
    catch (e) { self.state.p2p = 'error'; return; }
    self._peer = peer;
    self.state.p2p = 'listening';
    peer.on('open', function () { self.state.p2p = 'listening'; self._status(); });
    peer.on('connection', function (conn) {
      if (self.closed) { try { conn.close(); } catch (e) {} return; }
      if (self._conn && self._conn.open) { try { conn.close(); } catch (e) {} return; }
      self._conn = conn;
      conn.on('open', function () {
        self.state.p2p = 'open';
        self.ch.p2p = {
          conn: conn,
          send: function (o) { try { if (conn.open) { conn.send(o); return true; } } catch (e) {} return false; },
          close: function () { try { conn.close(); } catch (e) {} }
        };
        self._status();
      });
      conn.on('data', function (d) { self._incoming('p2p', d); });
      conn.on('close', function () {
        if (self._conn === conn) self._conn = null;
        if (self.ch.p2p && self.ch.p2p.conn === conn) self.ch.p2p = null;
        self.state.p2p = 'listening';
        self._status();
      });
      conn.on('error', function () {});
    });
    peer.on('error', function (err) {
      var type = err && err.type;
      if (type === 'unavailable-id') { if (self.cbs.onCodeTaken) self.cbs.onCodeTaken(); }
      self.state.p2p = 'error'; self._status();
    });
    peer.on('disconnected', function () { try { if (!self.closed) peer.reconnect(); } catch (e) {} });
  };
  HostNet.prototype._startRelay = function () {
    var self = this, T = topics(self.code);
    self.ch.relay = new MqttChan(T.g2h, T.h2g,
      function (m) { self._incoming('relay', m); },
      function (st) { self.state.relay = st; if (st === 'open') self._status(); });
  };
  HostNet.prototype._incoming = function (chan, msg) {
    if (this.closed || !msg || typeof msg !== 'object') return;
    this.lastSeenAt = performance.now();
    if (this.cbs.onActivity) this.cbs.onActivity();
    if (msg.t === 'hello') {
      // 다른 게스트가 같은 코드로 끼어들어 자리를 빼앗지 못하게: 기존 게스트가 방금까지 활동 중이면 새 hello 무시
      if (this.guestId && msg.gid && msg.gid !== this.guestId && (performance.now() - (this.lastSeenAt || 0) < 2500)) return;
      this.lastSeenAt = performance.now();
      var isNew = (msg.gid !== this.guestId) || this.primary !== chan;
      if (msg.gid !== this.guestId) this.clockSynced = false; // 새 게스트 → 오프셋 다시 측정
      this.guestId = msg.gid || 'anon';
      this.primary = chan;
      this.transport = chan;
      this._status();
      if (this.cbs.onGuest) this.cbs.onGuest(chan, this.guestId, isNew);
      return;
    }
    if (this.guestId && msg.gid && msg.gid !== this.guestId) return;
    if (msg.t === 'clock') {
      if (typeof msg.off === 'number' && isFinite(msg.off)) { this.offGuest = msg.off; this.clockSynced = true; }
      if (typeof msg.rtt === 'number') this.ping = msg.rtt;
      this._status();
      return;
    }
    if (this.cbs.onMessage) this.cbs.onMessage(chan, msg);
  };
  HostNet.prototype.sendOn = function (chan, msg) {
    var c = this.ch[chan];
    return c ? c.send(msg) : false;
  };
  HostNet.prototype.sendToGuest = function (msg) {
    var c = this.primary && this.ch[this.primary];
    if (c && c.send(msg)) return true;
    var ok = false;
    for (var k in this.ch) if (this.ch[k]) ok = this.ch[k].send(msg) || ok;
    return ok;
  };
  HostNet.prototype.close = function () {
    this.closed = true;
    if (this.ch.p2p) this.ch.p2p.close();
    if (this.ch.relay) this.ch.relay.close();
    try { if (this._conn) this._conn.close(); } catch (e) {}
    try { if (this._peer) this._peer.destroy(); } catch (e) {}
  };

  // ---------- 게스트 ----------
  function GuestNet(opts) {
    this.code = opts.code;
    this.cbs = opts;
    this.gid = 'g' + rid(8);
    this.primary = null; this.transport = null;
    this.off = 0; this.ping = null;
    this.closed = false;
    this.ch = { p2p: null, relay: null };
    this.state = { p2p: 'init', relay: 'init' };
    this._samples = [];
    this._helloTimer = null; this._pingTimer = null; this._p2pRetry = null;
    this._bornAt = performance.now();
    this._startP2P();
    this._startRelay();
    this._startHello();
  }
  GuestNet.prototype._status = function () {
    if (this.cbs.onStatus) this.cbs.onStatus({
      transport: this.transport, ping: this.ping, p2p: this.state.p2p, relay: this.state.relay, connected: !!this.primary
    });
  };
  GuestNet.prototype._startP2P = function () {
    var self = this;
    if (!global.Peer) { self.state.p2p = 'error'; return; }
    var peer;
    try { peer = new global.Peer(null, { debug: 0, config: ICE }); }
    catch (e) { self.state.p2p = 'error'; return; }
    self._peer = peer;
    self.state.p2p = 'sig';
    peer.on('open', function () { self._connectPeer(); });
    peer.on('error', function (err) {
      var type = err && err.type;
      if (type === 'peer-unavailable') { self.state.p2p = 'na'; self._status(); self._scheduleP2PRetry(); }
    });
    peer.on('disconnected', function () { try { if (!self.closed) peer.reconnect(); } catch (e) {} });
  };
  GuestNet.prototype._scheduleP2PRetry = function () {
    var self = this;
    if (self._p2pRetry || self.closed) return;
    self._p2pRetry = setTimeout(function () {
      self._p2pRetry = null;
      if (self.closed || self.ch.p2p) return;
      try { if (self._peer && !self._peer.destroyed && self._peer.disconnected) self._peer.reconnect(); } catch (e) {}
      self._connectPeer();
    }, 2500);
  };
  GuestNet.prototype._connectPeer = function () {
    var self = this;
    if (self.closed || self.ch.p2p || !self._peer || self._peer.destroyed) return;
    var conn;
    try { conn = self._peer.connect(peerId(self.code), { reliable: true }); }
    catch (e) { return; }
    self.state.p2p = 'dial';
    conn.on('open', function () {
      if (self.closed) { try { conn.close(); } catch (e) {} return; }
      self.state.p2p = 'open';
      self.ch.p2p = {
        conn: conn,
        send: function (o) { try { if (conn.open) { conn.send(o); return true; } } catch (e) {} return false; },
        close: function () { try { conn.close(); } catch (e) {} }
      };
      self._status();
      self._sendHello();
    });
    conn.on('data', function (d) { self._incoming('p2p', d); });
    conn.on('close', function () {
      if (self.ch.p2p && self.ch.p2p.conn === conn) self.ch.p2p = null;
      if (self.state.p2p === 'open') self.state.p2p = 'closed';
      if (self.primary === 'p2p') { self.primary = null; self.transport = null; self._startHello(); }
      self._status();
      self._scheduleP2PRetry();
    });
    conn.on('error', function () {});
  };
  GuestNet.prototype._startRelay = function () {
    var self = this, T = topics(self.code);
    self.ch.relay = new MqttChan(T.h2g, T.g2h,
      function (m) { self._incoming('relay', m); },
      function (st) {
        self.state.relay = st;
        if (st === 'open' && !self.primary) self._sendHello();
        self._status();
      });
  };
  GuestNet.prototype._incoming = function (chan, msg) {
    if (this.closed || !msg || typeof msg !== 'object') return;
    if (msg.t === 'pong') { this._onPong(msg); return; }
    if (this.cbs.onActivity) this.cbs.onActivity();
    if (msg.t === 'welcome') {
      if (msg.to && msg.to !== this.gid) return;
      var changed = this.primary !== chan;
      this.primary = chan; this.transport = chan;
      this._stopHello(); this._startPing();
      this._status();
      if (this.cbs.onMessage) this.cbs.onMessage(chan, msg);
      return;
    }
    if (msg.t === 'bye') { if (this.cbs.onBye) this.cbs.onBye(); return; }
    // sync 등
    if (!this.primary) { this.primary = chan; this.transport = chan; this._stopHello(); this._startPing(); this._status(); }
    if (chan !== this.primary) return;
    if (this.cbs.onMessage) this.cbs.onMessage(chan, msg);
  };
  GuestNet.prototype._startHello = function () {
    var self = this;
    if (self._helloTimer || self.closed) return;
    self._helloTimer = setInterval(function () { if (!self.primary) self._sendHello(); }, 900);
    self._sendHello();
  };
  GuestNet.prototype._stopHello = function () {
    if (this._helloTimer) { clearInterval(this._helloTimer); this._helloTimer = null; }
  };
  GuestNet.prototype._sendHello = function () {
    var msg = { t: 'hello', gid: this.gid };
    var sent = false;
    // P2P가 열려 있으면 P2P로만 (지연 최소화). P2P가 없거나 1초 넘게 안 되면 릴레이로 폴백.
    if (this.ch.p2p && this.ch.p2p.send(msg)) return true;
    if (this.ch.relay && (performance.now() - this._bornAt) > 1100) {
      if (this.ch.relay.send(msg)) sent = true;
    }
    return sent;
  };
  GuestNet.prototype._startPing = function () {
    var self = this;
    if (self._pingTimer) return;
    var beat = function () { self.sendToHost({ t: 'ping', c: performance.now() }); };
    beat();
    self._pingTimer = setInterval(beat, 1500);
  };
  GuestNet.prototype._onPong = function (msg) {
    if (this.cbs.onActivity) this.cbs.onActivity();
    var now = performance.now();
    var rtt = now - msg.c;
    if (!(rtt >= 0 && rtt < 6000)) return;
    var off = msg.h + rtt / 2 - now; // hostPerf - guestPerf
    this._samples.push({ rtt: rtt, off: off });
    if (this._samples.length > 8) this._samples.shift();
    var best = this._samples[0];
    for (var i = 1; i < this._samples.length; i++) if (this._samples[i].rtt < best.rtt) best = this._samples[i];
    this.off = best.off;
    this.ping = Math.round(best.rtt);
    this.sendToHost({ t: 'clock', off: this.off, rtt: this.ping });
    this._status();
  };
  GuestNet.prototype.sendToHost = function (msg) {
    msg.gid = this.gid;
    var c = this.primary && this.ch[this.primary];
    if (c && c.send(msg)) return true;
    var ok = false;
    for (var k in this.ch) if (this.ch[k]) ok = this.ch[k].send(msg) || ok;
    return ok;
  };
  GuestNet.prototype.close = function () {
    this.closed = true;
    this._stopHello();
    if (this._pingTimer) clearInterval(this._pingTimer);
    if (this._p2pRetry) clearTimeout(this._p2pRetry);
    if (this.ch.p2p) this.ch.p2p.close();
    if (this.ch.relay) this.ch.relay.close();
    try { if (this._peer) this._peer.destroy(); } catch (e) {}
  };

  global.HGNet = { HostNet: HostNet, GuestNet: GuestNet, newCode: newCode, pid: peerId };
})(window);
