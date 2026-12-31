/* CLEANER v0.1 — 게임 상태·로직 (이동·전투·적·쓰레기·콤보·초대형 시그니처 2종) */
(function (global) {
  'use strict';
  const W = 360, H = 640;
  const COMBO_TIME = 2.5;
  const COMBO_MAX = 30;          // 콤보 30 = 게이지 100%
  const CLEAN_GOAL = 300;
  const MAX_ENEMIES = 40;
  const MAX_TRASH = 120;

  const UI = {
    pause: { x: 334, y: 0, w: 26, h: 18 },
    toggle: { x: 196, y: 468, w: 96, h: 22 },
    atk: { x: 306, y: 566, r: 30 },
    sig: { x: 244, y: 516, r: 24 },
    joyHome: { x: 58, y: 556, r: 30 },
    home: {
      region: [{ x: 28, y: 324, w: 146, h: 40 }, { x: 186, y: 324, w: 146, h: 40 }],
      sig: [{ x: 28, y: 388, w: 146, h: 36 }, { x: 186, y: 388, w: 146, h: 36 }],
      start: { x: 50, y: 440, w: 260, h: 58 }
    },
    pauseMenu: { resume: { x: 60, y: 326, w: 240, h: 48 }, home: { x: 60, y: 390, w: 240, h: 44 } },
    resultMenu: { again: { x: 40, y: 404, w: 132, h: 48 }, home: { x: 188, y: 404, w: 132, h: 48 } }
  };

  const DEF = {
    park: {
      student: { pat: 'chase', hp: 30, spd: 55, dmg: 6, r: 6 },
      litterer: { pat: 'throw', hp: 26, spd: 60, dmg: 5, r: 6 },
      drunk: { pat: 'chase', hp: 45, spd: 45, dmg: 8, r: 6 },
      cyclist: { pat: 'charge', hp: 55, spd: 105, dmg: 10, r: 8, dashSpd: 235 },
      vandal: { pat: 'throwS', hp: 35, spd: 0, dmg: 5, r: 6 },
      thug: { pat: 'chase', hp: 40, spd: 62, dmg: 8, r: 6 },
      lady: { pat: 'chase', hp: 24, spd: 72, dmg: 5, r: 6 }
    },
    street: {
      student: { pat: 'chase', hp: 30, spd: 58, dmg: 6, r: 6 },
      litterer: { pat: 'throw', hp: 26, spd: 60, dmg: 5, r: 6 },
      drunk: { pat: 'chase', hp: 45, spd: 45, dmg: 8, r: 6 },
      flyer: { pat: 'throw', hp: 24, spd: 62, dmg: 5, r: 6 },
      pee: { pat: 'throwS', hp: 40, spd: 0, dmg: 5, r: 6 },
      biker: { pat: 'charge', hp: 55, spd: 130, dmg: 12, r: 8, dashSpd: 320 },
      biker2: { pat: 'charge', hp: 55, spd: 125, dmg: 12, r: 8, dashSpd: 300 },
      lady: { pat: 'chase', hp: 24, spd: 70, dmg: 5, r: 6 }
    }
  };

  /* ------------------------------------------------------------------ 상태 */
  const G = {
    phase: 'boot',          // boot | home | play | pause | result
    ready: false,
    realT: 0,
    frozen: false,
    regionKey: 'park',
    sigType: 'tornado',     // tornado | bulldozer
    maps: null,
    map: null,
    S: null,                // 스프라이트
    cam: { x: 0, y: 0 },
    camLocked: false,
    trauma: 0, shakeX: 0, shakeY: 0,
    flash: 0, flashColor: '#ffffff',
    timeScale: 1,
    hitstop: 0,
    player: null,
    enemies: [], trash: [], pickups: [], projs: [], particles: [], floaters: [], slashes: [], shocks: [],
    sig: null,
    banner: null,
    combo: 0, comboTimer: 0, comboPop: 0, gauge: 0, maxCombo: 0,
    hp: 100, maxhp: 100, coins: 0, cleaned: 0, kills: 0,
    timeLeft: 180, elapsed: 0,
    spawnTimer: 0, trashTimer: 0, wave: 0, waveTimer: 45,
    cleanGoal: CLEAN_GOAL,
    stats: { sigUsed: 0, sigCaptured: 0, sigKills: 0, sig_tornado: 0, sig_bulldozer: 0, hits: 0, swings: 0 },
    spikes: null,
    result: null,
    input: {
      keys: {}, ax: 0, ay: 0,        // 키보드 이동 (-1..1)
      joy: { active: false, ax: 0, ay: 0, x: 0, y: 0, kx: 0, ky: 0 },
      ptrAtk: 0,
      dashQueued: false, dashX: 0, dashY: 0
    },
    home: { region: 'park', sig: 'tornado' },
    lastJoyTapT: 0,
    lastJoyTapX: 0, lastJoyTapY: 0,
    readyChimed: false
  };

  /* ------------------------------------------------------------------ 유틸 */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - (1 - t) * (1 - t); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
  function fmtComma(n) { return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function fmtTime(s) {
    s = Math.max(0, Math.ceil(s));
    const m = Math.floor(s / 60), r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  /* ------------------------------------------------------------------ 파티클·이펙트 */
  function addParticle(p) {
    if (G.particles.length > 420) return;
    p.t = 0; if (p.life == null) p.life = 0.35;
    G.particles.push(p);
  }
  function burstSparks(x, y, n, spread, speed, colors) {
    colors = colors || ['#fffcd6', '#ffec82', '#ffcc3c', '#e88e14'];
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(speed * 0.35, speed);
      addParticle({ kind: 'spark', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 120, drag: 3.2,
        life: rand(0.18, 0.42), size: rand(1.5, 3), color: colors[(Math.random() * colors.length) | 0] });
    }
  }
  function burstDebris(x, y, n, colors, speed, grav) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(speed * 0.3, speed);
      addParticle({ kind: 'debris', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30, g: grav == null ? 240 : grav, drag: 1.6,
        life: rand(0.28, 0.55), size: rand(2, 4), color: colors[(Math.random() * colors.length) | 0] });
    }
  }
  function addFloater(x, y, text, kind, opt) {
    if (G.floaters.length > 90) G.floaters.shift();
    const jx = kind === 'dmg' ? rand(-16, 16) : (kind === 'dmg2' ? rand(-10, 10) : 0);
    const jy = kind === 'dmg' ? rand(-10, 6) : 0;
    let fx = x + jx, fy = y + jy;
    // 가까운 곳에 이미 숫자가 떠 있으면 겹치지 않게 위로 밀어 올린다
    if (kind === 'dmg' || kind === 'dmg2') {
      for (let tries = 0; tries < 4; tries++) {
        let hit = false;
        for (let i = 0; i < G.floaters.length; i++) {
          const o = G.floaters[i];
          if (o.kind !== 'dmg' && o.kind !== 'dmg2' && o.kind !== 'bomb') continue;
          if (Math.abs(o.x - fx) < 46 && Math.abs(o.y - fy) < 15) { hit = true; break; }
        }
        if (!hit) break;
        fy -= 15;
      }
    }
    const f = { x: fx, y: fy, text: String(text), kind: kind || 'dmg', t: 0,
      life: kind === 'bomb' ? 1.25 : (kind === 'dmg' ? 0.7 : (kind === 'dmg2' ? 0.55 : (kind === 'time' ? 0.85 : 0.6))),
      vx: opt && opt.vx != null ? opt.vx : rand(-6, 6), vy: opt && opt.vy != null ? opt.vy : (kind === 'bomb' ? -12 : -30) };
    G.floaters.push(f);
    return f;
  }
  function addShock(x, y, o) {
    o = o || {};
    G.shocks.push({ x: x, y: y, t: 0, dur: o.dur || 0.30, r0: o.r0 || 12, r1: o.r1 || 90,
      rays: o.rays || 0, dir: o.dir == null ? null : o.dir, spread: o.spread || Math.PI,
      rings: o.rings == null ? 5 : o.rings, color: o.color || 'gold', dirDeg: o.dirDeg || 0 });
    if (G.shocks.length > 26) G.shocks.shift();
  }
  function addSlash(x, y, dir, arc, range, step) {
    G.slashes.push({ x: x, y: y, dir: dir, arc: arc, range: range, step: step, t: 0, dur: step === 3 ? 0.19 : 0.14 });
    if (G.slashes.length > 10) G.slashes.shift();
  }
  function showBanner(text, life) {
    G.banner = { text: text, t: 0, life: life || 1.8 };
  }
  function screenToWorld(sx, sy) { return { x: sx + G.cam.x, y: sy + G.cam.y }; }
  function worldToScreen(x, y) { return { x: x - G.cam.x, y: y - G.cam.y }; }

  /* ------------------------------------------------------------------ 맵 충돌 */
  function resolveCollision(o, r) {
    const m = G.map, b = m.bounds;
    if (o.x < b.x0 + r) o.x = b.x0 + r; if (o.x > b.x1 - r) o.x = b.x1 - r;
    if (o.y < b.y0 + r) o.y = b.y0 + r; if (o.y > b.y1 - r) o.y = b.y1 - r;
    for (let i = 0; i < m.circles.length; i++) {
      const c = m.circles[i], dx = o.x - c.x, dy = o.y - c.y;
      const rr = c.r + r, d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.0001) {
        const d = Math.sqrt(d2), push = (rr - d);
        o.x += dx / d * push; o.y += dy / d * push;
      }
    }
    for (let i = 0; i < m.rects.length; i++) {
      const rc = m.rects[i];
      const cx = clamp(o.x, rc.x, rc.x + rc.w), cy = clamp(o.y, rc.y, rc.y + rc.h);
      const dx = o.x - cx, dy = o.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < r * r) {
        if (d2 > 0.0001) {
          const d = Math.sqrt(d2), push = r - d;
          o.x += dx / d * push; o.y += dy / d * push;
        } else {
          // 사각형 안쪽에 들어간 경우 가장 가까운 변으로 밀어낸다
          const dl = o.x - rc.x, dr = rc.x + rc.w - o.x, dt = o.y - rc.y, db = rc.y + rc.h - o.y;
          const mn = Math.min(dl, dr, dt, db);
          if (mn === dl) o.x = rc.x - r; else if (mn === dr) o.x = rc.x + rc.w + r;
          else if (mn === dt) o.y = rc.y - r; else o.y = rc.y + rc.h + r;
        }
      }
    }
  }

  /* ------------------------------------------------------------------ 시작·리셋 */
  function newPlayer(x, y) {
    return {
      x: x, y: y, r: 5, hp: G.maxhp, speed: 90, face: Math.PI / 2, dir: 'down',
      moving: false, walkT: 0, walkF: 0, dashT: 0, dashCd: 0, dashDx: 0, dashDy: 0,
      invuln: 0, flash: 0, hitCdFlash: 0, trail: [],
      atk: { active: false, step: 0, t: 0, dur: 0, dir: Math.PI / 2, hitDone: false, lastStep: 0 }
    };
  }

  function buildSpawnTable(regionKey) {
    const t = [];
    const keys = G.map.enemyKeys;
    for (const k of keys) {
      const w = DEF[regionKey][k].pat === 'charge' ? 1 : 2;
      for (let i = 0; i < w; i++) t.push(k);
    }
    return t;
  }

  function spawnEnemy(key, x, y) {
    const d = DEF[G.regionKey][key];
    const spr = G.S.enemies[G.regionKey][key];
    const e = {
      key: key, def: d, spr: spr, x: x, y: y, hp: d.hp, maxhp: d.hp, spd: d.spd, dmg: d.dmg, r: d.r,
      pat: d.pat, state: 'approach', st: 0, face: 1, walkT: Math.random() * 4, flash: 0, stun: 0,
      kx: 0, ky: 0, atkCd: rand(0.4, 1.8), hitCd: 0, captured: false, dead: false, tele: 0,
      homeX: x, homeY: y, wob: Math.random() * 6.28, chargeDir: 0, bob: Math.random() * 6
    };
    G.enemies.push(e);
    return e;
  }

  function spawnEnemyAround(key, minR, maxR) {
    const m = G.map, b = m.bounds;
    for (let tries = 0; tries < 14; tries++) {
      const a = rand(0, Math.PI * 2), r = rand(minR, maxR);
      const x = G.cam.x + 180 + Math.cos(a) * r, y = G.cam.y + 320 + Math.sin(a) * r * 0.9;
      if (x < b.x0 + 12 || x > b.x1 - 12 || y < b.y0 + 12 || y > b.y1 - 12) continue;
      const sx = x - G.cam.x, sy = y - G.cam.y;
      if (sx > -18 && sx < W + 18 && sy > -18 && sy < H + 18) continue;   // 화면 밖에서만 등장
      if (G.player && Math.hypot(x - G.player.x, y - G.player.y) < 150) continue;
      return spawnEnemy(key, x, y);
    }
    return null;
  }

  function pickKey() {
    return G.spikes[(Math.random() * G.spikes.length) | 0];
  }

  function spawnTrashNear(x, y, spread) {
    const m = G.map, b = m.bounds;
    for (let tries = 0; tries < 8; tries++) {
      const tx = x + rand(-spread, spread), ty = y + rand(-spread, spread);
      if (tx < b.x0 + 6 || tx > b.x1 - 6 || ty < b.y0 + 6 || ty > b.y1 - 6) continue;
      const keys = ['can', 'paper', 'cup', 'bottle', 'leaf', 'wrap'];
      const k = keys[(Math.random() * keys.length) | 0];
      const t = { key: k, img: G.S.trash[k], x: tx, y: ty, cleaned: false, captured: false, wob: Math.random() * 6.28 };
      G.trash.push(t);
      return t;
    }
    return null;
  }

  function startGame(regionKey) {
    if (regionKey && G.maps[regionKey]) G.regionKey = regionKey;
    else G.regionKey = G.home.region;
    G.map = G.maps[G.regionKey];
    G.sigType = G.home.sig;
    G.spikes = buildSpawnTable(G.regionKey);

    G.enemies = []; G.trash = []; G.pickups = []; G.projs = [];
    G.particles = []; G.floaters = []; G.slashes = []; G.shocks = [];
    G.combo = 0; G.comboTimer = 0; G.comboPop = 0; G.gauge = 0; G.maxCombo = 0;
    G.hp = G.maxhp; G.coins = 0; G.cleaned = 0; G.kills = 0;
    G.timeLeft = 180; G.elapsed = 0;
    G.spawnTimer = 0; G.trashTimer = 5; G.wave = 0; G.waveTimer = 45;
    G.trauma = 0; G.shakeX = 0; G.shakeY = 0; G.flash = 0; G.timeScale = 1; G.hitstop = 0;
    G.camLocked = false; G.readyChimed = false; G.banner = null; G.result = null;
    G.stats = { sigUsed: 0, sigCaptured: 0, sigKills: 0, sig_tornado: 0, sig_bulldozer: 0, hits: 0, swings: 0 };
    G.sig = { active: false, type: 'tornado', t: 0, cam0: { x: 0, y: 0 }, grow: 0, burst: false,
      cx: 180, cy: 318, R: 0, captured: [], capTrash: [], pileCount: 0, exploded: false, swept: false,
      bannerShown: false, dozerX: -300, dozerY: 402, dozerGone: false, slowT: 0, pulseT: 0, sweepT: 0 };

    // 플레이어
    G.player = newPlayer(G.map.spawn.x, G.map.spawn.y);
    G.hp = G.maxhp;
    // 카메라 즉시 스냅
    G.cam.x = clamp(G.player.x - 180, 0, G.map.W - W);
    G.cam.y = clamp(G.player.y - H * 0.52, 0, G.map.H - H);
    // 입력 초기화
    G.input.ax = 0; G.input.ay = 0; G.input.ptrAtk = 0;
    G.input.joy.active = false; G.input.joy.x = 0; G.input.joy.y = 0;
    G.input.dashQueued = false;

    // 쓰레기 70개 선배치
    for (let i = 0; i < 70; i++) spawnTrashNear(G.player.x, G.player.y, 430);
    // 적 26마리 선스폰 (화면 안팎 가까이 — 금세 30~40마리 밀집)
    for (let i = 0; i < 16; i++) spawnEnemyAround(pickKey(), 140, 290);
    for (let i = 0; i < 10; i++) spawnEnemyAround(pickKey(), 290, 390);

    G.phase = 'play';
  }

  /* ------------------------------------------------------------------ 콤보·처치 */
  function addCombo(n) {
    G.combo += n;
    G.comboTimer = COMBO_TIME;
    G.comboPop = 0.12;
    if (G.combo > G.maxCombo) G.maxCombo = G.combo;
    const was = G.gauge;
    G.gauge = Math.min(100, Math.round(G.combo * (100 / COMBO_MAX)));
    if (G.gauge >= 100 && was < 100 && !G.readyChimed) {
      G.readyChimed = true;
      if (global.CLEANERA) global.CLEANERA.ready();
    }
    if (G.combo < COMBO_MAX) G.readyChimed = false;
  }

  function dropCoins(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(20, 70);
      G.pickups.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, t: 0 });
    }
  }

  function killEnemy(e, source, step, isPrimary) {
    if (e.dead) return;
    e.dead = true;
    G.kills++; G.cleaned++;
    if (source === 'broom') {
      addCombo(1);
      const add = step === 3 ? 1.5 : 0.5;
      G.timeLeft = Math.min(360, G.timeLeft + add);
      addFloater(e.x, e.y - 36, '+' + add.toFixed(1) + 's', 'time');
    }
    dropCoins(e.x, e.y, 1 + ((Math.random() < 0.5) ? 1 : 0));
    const cols = e.captured ? ['#ffcc3c', '#ffec82', '#fffcd6'] : ['#e8e2d0', '#c8442f', '#5a86b8', '#e8c33c', '#7bb34e'];
    burstDebris(e.x, e.y - 8, 9, cols, 130, 260);
    burstSparks(e.x, e.y - 8, 5, 1, 150);
    if (global.CLEANERA) global.CLEANERA.kill();
  }

  function cleanTrash(t, source, silent) {
    if (t.cleaned) return;
    t.cleaned = true;
    G.cleaned++; G.coins += 1;
    if (source === 'broom') addCombo(1);
    const cols = ['#f2efe2', '#e8c33c', '#7bb34e', '#4aa5c9', '#c25b3f'];
    burstDebris(t.x, t.y, 4, cols, 70, 200);
    if (!silent && global.CLEANERA) global.CLEANERA.coin();
    if (!silent) addFloater(t.x, t.y - 14, '+1', 'coin');
  }

  /* ------------------------------------------------------------------ 빗자루 공격 */
  function startSwing() {
    const p = G.player, a = p.atk;
    const step = (a.lastStep % 3) + 1;
    a.lastStep = step;
    a.step = step; a.active = true; a.t = 0; a.hitDone = false;
    a.dur = step === 3 ? 0.33 : 0.20;
    // 방향: 입력 방향 → 근처 적 자동 조준
    let dir = p.face;
    const inp = inputVector();
    if (inp.len > 0.1) dir = Math.atan2(inp.y, inp.x);
    let best = null, bestScore = 1e9;
    for (const e of G.enemies) {
      if (e.dead || e.captured) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d > 64) continue;
      const ang = Math.atan2(dy, dx);
      const da = Math.abs(angDiff(ang, dir));
      if (d > 38 && da > Math.PI / 4) continue;            // 입력 방향 ±45°
      const score = d - (da < 0.3 ? 20 : 0);
      if (score < bestScore) { bestScore = score; best = ang; }
    }
    if (best != null) dir = best;
    a.dir = dir;
    p.face = dir;
    G.stats.swings++;
    if (global.CLEANERA) global.CLEANERA.swing(step);
  }

  function resolveSwing() {
    const p = G.player, a = p.atk, step = a.step;
    const range = step === 3 ? 38 : 30, half = (step === 3 ? 90 : 60) * Math.PI / 180;
    const dmg = step === 3 ? 24 : (step === 2 ? 12 : 10);
    const kb = step === 3 ? 260 : (step === 2 ? 150 : 120);
    const maxT = step === 3 ? 7 : 4;
    const stunT = step === 3 ? 0.26 : 0.12;
    const hits = [];
    for (const e of G.enemies) {
      if (e.dead || e.captured) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d > range + e.r) continue;
      const ang = Math.atan2(dy, dx);
      if (Math.abs(angDiff(ang, a.dir)) > half && d > 15) continue;
      hits.push({ e: e, d: d });
    }
    hits.sort(function (u, v) { return u.d - v.d; });
    const use = hits.slice(0, maxT);
    for (let i = 0; i < use.length; i++) {
      const e = use[i].e;
      e.hp -= dmg;
      e.flash = 0.10; e.stun = stunT; e.state = e.pat === 'charge' ? 'rest' : e.state; e.st = 0;
      const ang = Math.atan2(e.y - p.y, e.x - p.x);
      e.kx += Math.cos(ang) * kb; e.ky += Math.sin(ang) * kb;
      // 여러 마리가 한꺼번에 맞을 때 숫자가 서로 겹치지 않게 바깥쪽으로 흩어 놓는다
      const offX = i === 0 ? 0 : Math.cos(ang) * (12 + i * 3);
      const offY = i === 0 ? 0 : Math.sin(ang) * 8 - i * 5;
      addFloater(e.x + offX, e.y - 26 + offY, dmg + '!', i === 0 ? 'dmg' : 'dmg2');
      burstSparks(e.x, e.y - 8, 6, 1, 170);
      if (i === 0) addShock(e.x, e.y - 8, { r0: 8, r1: 44, rays: 16, dur: 0.28, rings: 4 });
      if (e.hp <= 0) killEnemy(e, 'broom', step, i === 0);
    }
    // 쓰레기 청소
    for (const t of G.trash) {
      if (t.cleaned || t.captured) continue;
      const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy);
      if (d > range + 4) continue;
      if (Math.abs(angDiff(Math.atan2(dy, dx), a.dir)) <= half || d < 14) cleanTrash(t, 'broom', false);
    }
    addSlash(p.x, p.y - 9, a.dir, half * 2, range + 12, step);
    G.stats.hits += use.length;
    if (global.CLEANERA) global.CLEANERA.hit(step);
    G.trauma = Math.min(1, G.trauma + (step === 3 ? 0.15 : 0.04));
    if (use.length > 0) G.hitstop = Math.max(G.hitstop, (step === 3 ? 0.07 : 0.04) + (use.length >= 3 ? 0.01 : 0));
  }

  /* ------------------------------------------------------------------ 피격 */
  function hurtPlayer(dmg) {
    const p = G.player;
    if (p.invuln > 0 || G.sig.active || G.phase !== 'play') return;
    G.hp = Math.max(0, G.hp - dmg);
    p.invuln = 0.75; p.flash = 0.16;
    G.combo = Math.floor(G.combo * 0.5);
    G.comboTimer = G.combo > 0 ? COMBO_TIME : 0;
    G.gauge = Math.min(100, Math.round(G.combo * (100 / COMBO_MAX)));
    G.readyChimed = G.gauge >= 100;
    G.trauma = Math.min(1, G.trauma + 0.25);
    if (global.CLEANERA) global.CLEANERA.hurt();
    if (G.hp <= 0) endGame(false);
  }

  function endGame(win) {
    if (G.phase !== 'play' && G.phase !== 'pause') return;
    G.phase = 'result';
    G.camLocked = false;
    G.sig.active = false; G.timeScale = 1;
    G.result = {
      win: win, kills: G.kills, cleaned: G.cleaned,
      pct: Math.min(100, Math.round(G.cleaned / G.cleanGoal * 100)),
      coins: G.coins, maxCombo: G.maxCombo, time: G.elapsed,
      sigUsed: G.stats.sigUsed, sigCaptured: G.stats.sigCaptured
    };
    if (global.CLEANERA) { if (win) global.CLEANERA.win(); else global.CLEANERA.lose(); }
  }

  /* ------------------------------------------------------------------ 초대형 시그니처 */
  function fireSignature() {
    if (G.phase !== 'play' || G.sig.active || G.gauge < 100) return false;
    const s = G.sig;
    s.active = true; s.type = G.sigType; s.t = 0;
    s.cam0 = { x: G.cam.x, y: G.cam.y };
    s.grow = 0; s.burst = false; s.exploded = false; s.swept = false; s.bannerShown = false;
    s.captured = []; s.capTrash = []; s.pileCount = 0;
    s.dozerX = -300; s.dozerY = 402; s.dozerGone = false; s.slowT = 0; s.pulseT = 0; s.sweepT = 0;
    G.gauge = 0; G.combo = 0; G.comboTimer = 0; G.readyChimed = false;
    G.camLocked = true;
    G.player.atk.active = false;
    G.player.invuln = 4;
    G.player.dashT = 0;
    G.trauma = 1;
    G.flash = 0.14; G.flashColor = '#fff2c0';
    G.stats.sigUsed++;
    G.stats['sig_' + s.type]++;
    // 진동 (안드로이드 앱은 브리지, 웹은 navigator.vibrate)
    try {
      if (global.Android && typeof global.Android.vibrate === 'function') global.Android.vibrate(120);
      else if (global.navigator && global.navigator.vibrate) global.navigator.vibrate(120);
    } catch (e) { }
    if (s.type === 'tornado') {
      s.slowT = 0.25; G.timeScale = 0.25;
      if (global.CLEANERA) global.CLEANERA.tornado();
    } else {
      captureForDozer();
      if (global.CLEANERA) global.CLEANERA.bulldozer();
    }
    return true;
  }

  function tornadoCenter(t) {
    const u = t - 0.30;
    return { x: 180 + Math.sin(u * 2.3) * 62, y: 314 + Math.sin(u * 3.1 + 0.6) * 46 };
  }

  function captureForTornado(afterBurst) {
    const s = G.sig, c0 = s.cam0;
    for (const e of G.enemies) {
      if (e.captured || e.dead) continue;
      const sx = e.x - c0.x, sy = e.y - c0.y;
      if (sx < -30 || sx > 390 || sy < -40 || sy > 680) continue;
      e.captured = true; e.capKind = 'tornado';
      const i = s.captured.length;
      e.sx0 = sx; e.sy0 = sy;
      e.orbAng = Math.atan2(sy - 318, sx - 180);
      e.orbR = 34 + ((i * 37) % 116);
      e.orbSpd = 250 + ((i * 53) % 270);
      e.orbDir = (i % 2) ? 1 : -1;
      e.orbLift = 40 + ((i * 29) % 210);
      e.capT = s.t; e.capDelay = (i % 5) * 0.045;
      s.captured.push(e);
      G.stats.sigCaptured++;
    }
    for (const t of G.trash) {
      if (t.cleaned || t.captured) continue;
      const sx = t.x - c0.x, sy = t.y - c0.y;
      if (sx < -20 || sx > 380 || sy < -20 || sy > 660) continue;
      t.captured = true; t.capKind = 'tornado';
      const i = s.capTrash.length;
      t.sx0 = sx; t.sy0 = sy;
      t.orbAng = Math.atan2(sy - 318, sx - 180);
      t.orbR = 22 + ((i * 31) % 132);
      t.orbSpd = 300 + ((i * 47) % 300);
      t.orbDir = (i % 2) ? -1 : 1;
      t.orbLift = 30 + ((i * 23) % 225);
      t.capT = s.t; t.capDelay = (i % 4) * 0.03;
      s.capTrash.push(t);
      G.stats.sigCaptured++;
    }
    s.capturedCount = s.captured.length + s.capTrash.length;
  }

  function updateTornadoCaptured() {
    const s = G.sig, cen = { x: s.cx, y: s.cy };
    const angMul = Math.PI / 180;
    for (let i = 0; i < s.captured.length; i++) {
      const e = s.captured[i];
      const u = Math.max(0, s.t - e.capT - e.capDelay);
      const k = clamp(u / 0.34, 0, 1), ke = easeOut(k);
      const d0 = Math.hypot(e.sx0 - 180, e.sy0 - 318);
      const rad = lerp(d0, e.orbR, ke);
      const ang = e.orbAng + e.orbDir * u * (0.4 + 0.6 * ke) * e.orbSpd * angMul;
      const lift = e.orbLift * ke;
      e.sx = cen.x + Math.cos(ang) * rad;
      e.sy = cen.y + Math.sin(ang) * rad * 0.5 - lift + Math.sin(s.t * 9 + i) * 2.5;
      e.orbX = rad; e.orbA = ang;
    }
    for (let i = 0; i < s.capTrash.length; i++) {
      const t = s.capTrash[i];
      const u = Math.max(0, s.t - t.capT - t.capDelay);
      const k = clamp(u / 0.3, 0, 1), ke = easeOut(k);
      const d0 = Math.hypot(t.sx0 - 180, t.sy0 - 318);
      const rad = lerp(d0, t.orbR, ke);
      const ang = t.orbAng + t.orbDir * u * (0.4 + 0.6 * ke) * t.orbSpd * angMul;
      t.sx = cen.x + Math.cos(ang) * rad;
      t.sy = cen.y + Math.sin(ang) * rad * 0.5 - t.orbLift * ke + Math.sin(s.t * 11 + i) * 3;
    }
  }

  function pickSpread(list, key) {
    // 터뜨릴 때 화면에 겹치지 않게 한 축(key) 순으로 큰 숫자 3개·작은 숫자 몇 개를 골라 낸다
    key = key || 'sx';
    const big = new Set(), small = new Set();
    const n = list.length;
    if (!n) return { big: big, small: small };
    const order = list.map(function (e, i) { return { i: i, x: e[key] }; }).sort(function (a, b) { return a.x - b.x; });
    const at = function (f) { return order[Math.min(n - 1, Math.max(0, Math.round((n - 1) * f)))].i; };
    big.add(at(0.10)); big.add(at(0.50)); big.add(at(0.90));
    for (let k = 1; k <= 5; k++) { const idx = at(k / 6); if (!big.has(idx)) small.add(idx); }
    return { big: big, small: small };
  }

  function tornadoExplode() {
    const s = G.sig, c0 = s.cam0;
    s.exploded = true;
    let total = 0;
    const n = s.captured.length;
    const sp = pickSpread(s.captured);
    let timeN = 0;
    for (let i = 0; i < n; i++) {
      const e = s.captured[i];
      if (e.dead) continue;
      const dmg = 240 + ((i * 131 + 37) % 640);
      total += dmg;
      if (sp.big.has(i)) {
        addFloater(c0.x + e.sx, c0.y + e.sy - 14, dmg + '!', 'dmg');
        timeN++;
        if (timeN <= 4) {
          const add = 2 + ((i * 3) % 6) * 0.5;
          G.timeLeft = Math.min(360, G.timeLeft + add);
          addFloater(c0.x + e.sx, c0.y + e.sy + 22, '+' + add.toFixed(1) + 's', 'time');
        }
      } else if (sp.small.has(i)) {
        addFloater(c0.x + e.sx, c0.y + e.sy - 10, dmg + '!', 'dmg2');
      }
      e.dead = true; G.kills++; G.cleaned++; G.stats.sigKills++;
      G.coins += 2;
      burstDebris(c0.x + e.sx, c0.y + e.sy, 6, ['#ffcc3c', '#ffec82', '#fffcd6', '#e8e2d0'], 190, 200);
      burstSparks(c0.x + e.sx, c0.y + e.sy, 6, 1, 230);
    }
    for (const t of s.capTrash) {
      if (t.cleaned) continue;
      t.cleaned = true; G.cleaned++; G.coins += 1;
      burstSparks(c0.x + t.sx, c0.y + t.sy, 4, 1, 160);
    }
    // 화면 전체 금빛 폭발
    addShock(c0.x + s.cx, c0.y + s.cy, { r0: 26, r1: 260, rays: 60, dur: 0.6, rings: 5 });
    addShock(c0.x + s.cx, c0.y + s.cy, { r0: 10, r1: 150, rays: 40, dur: 0.42, rings: 4 });
    burstSparks(c0.x + s.cx, c0.y + s.cy, 70, 1, 380);
    burstDebris(c0.x + s.cx, c0.y + s.cy, 40, ['#ffcc3c', '#ffec82', '#fffcd6'], 320, 180);
    if (total > 0) addFloater(c0.x + s.cx, c0.y + s.cy - 52, fmtComma(total) + '!', 'bomb');
    G.trauma = 1;
    G.flash = 0.20; G.flashColor = '#fff6c8';
    if (global.CLEANERA) global.CLEANERA.explosion();
    s.captured = []; s.capTrash = [];
  }

  function updateTornado(realDt) {
    const s = G.sig;
    s.t += realDt;
    if (s.t < 0.30) {
      // ① 바람이 모인다 — 플레이어 주위로 나선 수렴
      for (let k = 0; k < 2; k++) {
        const a = rand(0, Math.PI * 2), r = rand(70, 130);
        const px = 180 + Math.cos(a) * r, py = 318 + Math.sin(a) * r;
        const w = screenToWorld(px, py);
        const p0 = worldToScreen(G.player.x, G.player.y);
        addParticle({ kind: 'spark', x: w.x, y: w.y, vx: (p0.x - px) * 3.2 + Math.cos(a + 1.5) * 90, vy: (p0.y - py) * 3.2 + Math.sin(a + 1.5) * 90,
          g: 0, drag: 1.2, life: 0.3, size: 2, color: k ? '#bfe8ff' : '#ffec82' });
      }
    } else {
      if (!s.burst) {
        s.burst = true;
        const pp = worldToScreen(G.player.x, G.player.y);
        addShock(G.player.x, G.player.y - 8, { r0: 34, r1: 150, rays: 44, dur: 0.55, rings: 5 });
        burstSparks(G.player.x, G.player.y - 6, 46, 1, 300);
        G.flash = 0.16; G.flashColor = '#fff2c0';
        if (global.CLEANERA) global.CLEANERA.hit(3);
      }
      const prevGrow = s.grow;
      s.grow = Math.min(1, s.grow + realDt / 0.22);
      const c = tornadoCenter(s.t);
      s.cx = c.x; s.cy = c.y; s.R = 172 * s.grow;
      if (s.t < 2.30) {
        captureForTornado();
        updateTornadoCaptured();
        // 바닥 먼지가 휘말린다
        if (Math.random() < 0.55) {
          const ww = screenToWorld(s.cx + rand(-80, 80), s.cy + 196 + rand(-10, 12));
          addParticle({ kind: 'dust', x: ww.x, y: ww.y, vx: rand(-90, 90), vy: rand(-34, -6), g: -10, drag: 1.2,
            life: rand(0.3, 0.6), size: rand(10, 20), color: '#c2b8a2' });
        }
        if (s.t > 1.02 && !s.bannerShown) {
          s.bannerShown = true;
          showBanner('PERFECT CLEAN!', 1.9);
          if (global.CLEANERA) global.CLEANERA.banner();
        }
      } else {
        if (!s.exploded) tornadoExplode();
        // 폭발 뒤 잔류 회오리: 빠르게 옅어짐
        const fade = clamp(1 - (s.t - 2.30) / 0.7, 0, 1);
        s.grow = Math.min(s.grow, fade);
      }
      if (s.t >= 2.9) G.camLocked = false;
      if (s.t >= 3.8) { s.active = false; G.timeScale = 1; }
    }
  }

  /* ---------------- 불도저 ---------------- */
  const DOZER_BLADE = 252;   // 이미지 안 밀판 앞면 x 오프셋
  const DOZER_W = 279, DOZER_H = 177;

  function addPileSlot(o) {
    const s = G.sig, i = s.pileCount++;
    const ang = i * 2.399963;
    const rr = Math.min(1, Math.sqrt((i + 0.5) / 46));
    o.slotX = 54 + Math.cos(ang) * rr * 50 + (i % 3) * 2;
    o.slotY = -8 + Math.sin(ang) * rr * 74 + (i % 2) * 4;
    o.slotI = i;
  }

  function captureForDozer() {
    const s = G.sig, c0 = s.cam0;
    for (const e of G.enemies) {
      if (e.captured || e.dead) continue;
      const sx = e.x - c0.x, sy = e.y - c0.y;
      if (sx < -30 || sx > 395 || sy < -30 || sy > 670) continue;
      e.captured = true; e.capKind = 'dozer';
      e.sx0 = sx; e.sy0 = sy; e.capT = s.t; e.flash = 0.12;
      addPileSlot(e);
      s.captured.push(e);
      G.stats.sigCaptured++;
    }
    for (const t of G.trash) {
      if (t.cleaned || t.captured) continue;
      const sx = t.x - c0.x, sy = t.y - c0.y;
      if (sx < -20 || sx > 380 || sy < -20 || sy > 660) continue;
      t.captured = true; t.capKind = 'dozer';
      t.sx0 = sx; t.sy0 = sy; t.capT = s.t;
      addPileSlot(t);
      s.capTrash.push(t);
      G.stats.sigCaptured++;
    }
  }

  function updateDozerPile() {
    const s = G.sig;
    const bladeX = s.dozerX + DOZER_BLADE;
    const all = s.captured.concat(s.capTrash);
    for (let i = 0; i < all.length; i++) {
      const o = all[i];
      const u = Math.max(0, s.t - o.capT);
      const k = easeOut(clamp(u / 0.18, 0, 1));
      const wob = Math.sin(s.t * 26 + o.slotI * 1.7) * 2.2 * k;
      const tx = bladeX + o.slotX + wob;
      const ty = s.dozerY + o.slotY + Math.cos(s.t * 22 + o.slotI) * 2.0 * k;
      o.sx = lerp(o.sx0, tx, k);
      o.sy = lerp(o.sy0, ty, k);
    }
  }

  function dozerSweepOff() {
    const s = G.sig, c0 = s.cam0;
    const bladeX = s.dozerX + DOZER_BLADE;
    s.swept = true; s.sweepT = s.t;
    let total = 0;
    const n = s.captured.length;
    const sp = pickSpread(s.captured, 'sy');
    const cols = [88, 272, 180];
    let bi = 0, si = 0, timeN = 0;
    for (let i = 0; i < n; i++) {
      const e = s.captured[i];
      if (e.dead) continue;
      const dmg = 240 + ((i * 157 + 51) % 640);
      total += dmg;
      const yy = clamp(e.sy, 190, 430);
      if (sp.big.has(i)) {
        const col = cols[bi % 3]; bi++;
        addFloater(c0.x + col, c0.y + yy - 26 - (bi - 1) * 10, dmg + '!', 'dmg');
        timeN++;
        if (timeN <= 4) {
          const add = 2 + ((i * 3) % 6) * 0.5;
          G.timeLeft = Math.min(360, G.timeLeft + add);
          addFloater(c0.x + col, c0.y + yy + 16, '+' + add.toFixed(1) + 's', 'time');
        }
      } else if (sp.small.has(i)) {
        const col = 120 + ((si * 71) % 130); si++;
        addFloater(c0.x + col, c0.y + yy - 14, dmg + '!', 'dmg2');
      }
      e.dead = true; G.kills++; G.cleaned++; G.stats.sigKills++;
      G.coins += 2;
      // 오른쪽 화면 밖으로 날아가는 파편
      for (let k = 0; k < 3; k++) {
        addParticle({ kind: 'debris', x: c0.x + e.sx, y: c0.y + e.sy, vx: rand(260, 520), vy: rand(-120, 60),
          g: 160, drag: 0.7, life: rand(0.3, 0.5), size: rand(2, 4), color: ['#ffcc3c', '#ffec82', '#fffcd6', '#e8e2d0'][k % 4] });
      }
    }
    for (const t of s.capTrash) {
      if (t.cleaned) continue;
      t.cleaned = true; G.cleaned++; G.coins += 1;
      addParticle({ kind: 'debris', x: c0.x + t.sx, y: c0.y + t.sy, vx: rand(240, 460), vy: rand(-100, 40), g: 160, drag: 0.8,
        life: 0.35, size: 2, color: '#efece0' });
    }
    addShock(c0.x + bladeX + 4, c0.y + s.dozerY, { r0: 24, r1: 190, rays: 40, dur: 0.45, rings: 4, dirDeg: 0, spread: Math.PI * 0.95 });
    burstSparks(c0.x + bladeX - 40, c0.y + s.dozerY, 46, 1, 340);
    if (total > 0) addFloater(c0.x + 262, c0.y + 292, fmtComma(total) + '!', 'bomb');
    showBanner('CLEAN SWEEP!', 1.9);
    G.trauma = 1; G.flash = 0.18; G.flashColor = '#fff2c0';
    if (global.CLEANERA) { global.CLEANERA.explosion(); global.CLEANERA.banner(); }
    s.captured = []; s.capTrash = [];
  }

  function updateDozer(realDt) {
    const s = G.sig;
    s.t += realDt;
    if (s.t < 0.35) {
      // 경고: 왼쪽에서 먼지가 몰아친다
      for (let k = 0; k < 2; k++) {
        const w = screenToWorld(rand(0, 40), rand(300, 520));
        addParticle({ kind: 'dust', x: w.x, y: w.y, vx: rand(120, 260), vy: rand(-20, 20), g: -10, drag: 1.4,
          life: rand(0.25, 0.45), size: rand(8, 16), color: '#b9b1a0' });
      }
      return;
    }
    const T_TRAVEL = 1.6;
    const p = (s.t - 0.35) / T_TRAVEL;
    s.dozerX = -300 + 780 * p;
    const bladeX = s.dozerX + DOZER_BLADE;
    captureForDozer();
    updateDozerPile();

    // 밀판 앞 충격파 펄스
    s.pulseT -= realDt;
    if (s.pulseT <= 0 && bladeX > -20 && bladeX < 380) {
      s.pulseT = 0.16;
      const w = screenToWorld(bladeX + 2, s.dozerY);
      addShock(w.x, w.y, { r0: 14, r1: 104, rays: 22, dur: 0.3, rings: 3, dirDeg: 0, spread: Math.PI * 0.92 });
    }
    // 먼지 벽 + 스파크
    for (let k = 0; k < 2; k++) {
      const w = screenToWorld(bladeX - rand(0, 30) + rand(-150, 20), s.dozerY + rand(-70, 78));
      addParticle({ kind: 'dust', x: w.x, y: w.y, vx: rand(-90, -10), vy: rand(-30, 10), g: -14, drag: 1.5,
        life: rand(0.3, 0.6), size: rand(9, 18), color: (k % 2) ? '#b9b1a0' : '#9ea3a8' });
    }
    if (Math.random() < 0.7) {
      const w = screenToWorld(bladeX - 6, s.dozerY + rand(-60, 66));
      addParticle({ kind: 'spark', x: w.x, y: w.y, vx: rand(120, 360), vy: rand(-160, -20), g: 420, drag: 1.2,
        life: rand(0.15, 0.3), size: 2, color: (k => k)(Math.random() < 0.5 ? '#fffcd6' : '#ffcc3c') });
    }

    if (!s.swept && bladeX >= 350) dozerSweepOff();
    if (s.dozerX > 470) s.dozerGone = true;
    if (s.t >= 2.2) G.camLocked = false;
    if (s.t >= 3.4) { s.active = false; G.timeScale = 1; }
  }

  /* ------------------------------------------------------------------ 업데이트: 플레이어 */
  function inputVector() {
    let x = G.input.ax, y = G.input.ay;
    const j = G.input.joy;
    if (j.active) { x += j.x; y += j.y; }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x: x, y: y, len: Math.min(1, len) };
  }

  function updatePlayer(dt) {
    const p = G.player;
    if (p.invuln > 0) p.invuln -= dt;
    if (p.flash > 0) p.flash -= dt;
    if (p.dashCd > 0) p.dashCd -= dt;

    const inp = inputVector();
    const sigActive = G.sig.active;

    // 대시 시작
    if (G.input.dashQueued) {
      G.input.dashQueued = false;
      if (p.dashCd <= 0 && !sigActive) {
        let dx = G.input.dashX, dy = G.input.dashY;
        if (!dx && !dy) { if (inp.len > 0.15) { dx = inp.x; dy = inp.y; } else { dx = Math.cos(p.face); dy = Math.sin(p.face); } }
        const l = Math.hypot(dx, dy) || 1;
        p.dashDx = dx / l; p.dashDy = dy / l;
        p.dashT = 0.14; p.dashCd = 0.8; p.invuln = Math.max(p.invuln, 0.15);
        if (global.CLEANERA) global.CLEANERA.dash();
      }
    }

    // 이동
    let vx = 0, vy = 0;
    if (p.dashT > 0) {
      p.dashT -= dt;
      vx = p.dashDx * 280; vy = p.dashDy * 280;
      p.face = Math.atan2(p.dashDy, p.dashDx);
      p.trail.push({ x: p.x, y: p.y, dir: p.dir, t: 0.18 });
    } else if (inp.len > 0.12) {
      const spd = p.speed * (p.atk.active ? 0.74 : 1) * (sigActive ? 0.72 : 1);
      vx = inp.x * spd; vy = inp.y * spd;
      p.face = Math.atan2(inp.y, inp.x);
    }
    if (vx || vy) {
      p.x += vx * dt; p.y += vy * dt;
      resolveCollision(p, p.r);
      p.moving = true;
      p.walkT += dt * (p.dashT > 0 ? 16 : 10);
    } else {
      p.moving = false;
      p.walkT += dt * 2.2;
    }
    p.walkF = (Math.floor(p.walkT) % 4 + 4) % 4;
    // 바라보는 방향 스프라이트
    p.dir = dirFromAngle(p.face);

    // 잔상 타이머
    for (const tr of p.trail) tr.t -= dt;
    p.trail = p.trail.filter(function (tr) { return tr.t > 0; });

    // 공격
    const a = p.atk;
    const attackHeld = (G.input.keys['Space'] || G.input.keys['KeyJ']) || G.input.ptrAtk > 0;
    if (sigActive) {
      a.active = false;
    } else {
      if (a.active) {
        a.t += dt;
        if (!a.hitDone && a.t >= a.dur * 0.32) { a.hitDone = true; resolveSwing(); }
        if (a.t >= a.dur) { a.active = false; }
      }
      if (!a.active && attackHeld) {
        startSwing();
      }
    }
  }

  function dirFromAngle(a) {
    const c = Math.cos(a), s = Math.sin(a);
    if (Math.abs(c) >= Math.abs(s) * 0.9) return c >= 0 ? 'right' : 'left';
    return s >= 0 ? 'down' : 'up';
  }

  /* ------------------------------------------------------------------ 업데이트: 적 */
  function updateEnemies(dt) {
    const p = G.player;
    const list = G.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead || e.captured) continue;
      if (e.flash > 0) e.flash -= dt;
      if (e.hitCd > 0) e.hitCd -= dt;
      e.walkT += dt * (e.pat === 'charge' && e.state === 'dash' ? 14 : 7);

      if (e.stun > 0) {
        e.stun -= dt;
      } else {
        const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
        const nx = dx / d, ny = dy / d;
        if (e.pat === 'chase') {
          e.x += nx * e.spd * dt; e.y += ny * e.spd * dt;
          e.face = nx >= 0 ? 1 : -1;
        } else if (e.pat === 'throw') {
          if (d > 118) { e.x += nx * e.spd * dt; e.y += ny * e.spd * dt; }
          else if (d < 46) { e.x -= nx * e.spd * 0.6 * dt; e.y -= ny * e.spd * 0.6 * dt; }
          e.face = nx >= 0 ? 1 : -1;
          e.atkCd -= dt;
          if (e.atkCd <= 0 && d < 132) {
            e.atkCd = 1.8;
            throwProj(e, nx, ny);
          }
        } else if (e.pat === 'throwS') {
          // 제자리 근처만 어슬렁
          e.wob += dt * 1.3;
          e.x = e.homeX + Math.cos(e.wob) * 14; e.y = e.homeY + Math.sin(e.wob * 1.7) * 8;
          e.face = nx >= 0 ? 1 : -1;
          e.atkCd -= dt;
          if (e.atkCd <= 0 && d < 150) { e.atkCd = 1.8; throwProj(e, nx, ny); }
        } else if (e.pat === 'charge') {
          if (e.state === 'approach') {
            e.x += nx * e.spd * dt; e.y += ny * e.spd * dt;
            e.face = nx >= 0 ? 1 : -1;
            if (d < 96) { e.state = 'warn'; e.st = 0; e.tele = 0.8; e.chargeDir = Math.atan2(dy, dx); e.face = nx >= 0 ? 1 : -1; }
          } else if (e.state === 'warn') {
            e.st += dt; e.tele -= dt;
            e.chargeDir = Math.atan2(dy, dx);
            if (e.st >= 0.8) { e.state = 'dash'; e.st = 0; }
          } else if (e.state === 'dash') {
            e.st += dt;
            const sp = (e.def.dashSpd || 240);
            e.x += Math.cos(e.chargeDir) * sp * dt; e.y += Math.sin(e.chargeDir) * sp * dt;
            if (e.st >= 1.2) { e.state = 'rest'; e.st = 0; }
          } else { // rest
            e.st += dt;
            if (e.st >= 1.6) { e.state = 'approach'; e.st = 0; }
          }
        }
      }
      // 넉백 속도
      if (e.kx || e.ky) {
        e.x += e.kx * dt; e.y += e.ky * dt;
        const mag = Math.hypot(e.kx, e.ky), dec = 900 * dt;
        if (mag <= dec) { e.kx = 0; e.ky = 0; }
        else { const k = (mag - dec) / mag; e.kx *= k; e.ky *= k; }
      }
      // 벽·소품 충돌 (가볍게)
      const bx = G.map.bounds;
      e.x = clamp(e.x, bx.x0 + 4, bx.x1 - 4); e.y = clamp(e.y, bx.y0 + 4, bx.y1 - 4);

      // 접촉 피해
      const dd = Math.hypot(p.x - e.x, p.y - e.y);
      if (dd < e.r + 7 && e.hitCd <= 0) {
        e.hitCd = 0.7;
        hurtPlayer(e.dmg);
      }
      // 플레이어와 600px 이상 → 회수
      if (dd > 640) e.dead = true;
    }
    // 적끼리 겹침 분리
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dead || a.captured) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dead || b.captured) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy, min = 11;
        if (d2 < min * min && d2 > 0.01) {
          const d = Math.sqrt(d2), push = (min - d) * 0.5;
          const ux = dx / d, uy = dy / d;
          a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
        }
      }
    }
    G.enemies = list.filter(function (e) { return !e.dead; });
  }

  function throwProj(e, nx, ny) {
    const p = G.player;
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    G.projs.push({ x: e.x, y: e.y - 10, vx: dx / d * 115, vy: dy / d * 115, t: 0, dmg: 5, r: 4 });
  }

  function updateProjs(dt) {
    const p = G.player;
    for (const q of G.projs) {
      q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt;
      if (Math.hypot(q.x - p.x, q.y - p.y) < q.r + 6) {
        q.dead = true; hurtPlayer(q.dmg);
        burstDebris(q.x, q.y, 4, ['#efece0', '#c9c4b0'], 70, 180);
      }
      if (q.t > 3) q.dead = true;
      const b = G.map.bounds;
      if (q.x < b.x0 || q.x > b.x1 || q.y < b.y0 || q.y > b.y1) q.dead = true;
    }
    G.projs = G.projs.filter(function (q) { return !q.dead; });
  }

  /* ------------------------------------------------------------------ 업데이트: 잡동사니 */
  function updatePickups(dt) {
    const p = G.player;
    for (const c of G.pickups) {
      c.t += dt;
      if (c.t < 0.22) { c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= Math.exp(-4 * dt); c.vy *= Math.exp(-4 * dt); }
      else {
        const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy) || 1;
        const sp = Math.min(360, 60 + (c.t - 0.22) * 700);
        c.x += dx / d * sp * dt; c.y += dy / d * sp * dt;
        if (d < 8) { c.dead = true; G.coins++; if (global.CLEANERA) global.CLEANERA.coin(); }
      }
      if (c.t > 4) c.dead = true;
    }
    G.pickups = G.pickups.filter(function (c) { return !c.dead; });
  }

  function updateEffects(realDt, simDt) {
    // 파티클 (연출은 실시간)
    for (const pa of G.particles) {
      pa.t += realDt;
      pa.x += pa.vx * realDt; pa.y += pa.vy * realDt;
      if (pa.g) pa.vy += pa.g * realDt;
      if (pa.drag) { const k = Math.exp(-pa.drag * realDt); pa.vx *= k; pa.vy *= k; }
    }
    G.particles = G.particles.filter(function (pa) { return pa.t < pa.life; });
    // 플로터
    for (const f of G.floaters) {
      f.t += realDt;
      f.x += f.vx * realDt; f.y += (f.vy * (1 - Math.min(1, f.t / f.life)) ) * realDt;
    }
    G.floaters = G.floaters.filter(function (f) { return f.t < f.life; });
    // 슬래시
    for (const s of G.slashes) s.t += realDt;
    G.slashes = G.slashes.filter(function (s) { return s.t < s.dur; });
    // 충격파
    for (const s of G.shocks) s.t += realDt;
    G.shocks = G.shocks.filter(function (s) { return s.t < s.dur; });
    // 배너
    if (G.banner) { G.banner.t += realDt; if (G.banner.t > G.banner.life) G.banner = null; }
    // 화면 플래시
    if (G.flash > 0) G.flash = Math.max(0, G.flash - realDt * 1.2);
    // 트라우마 → 흔들림
    G.trauma = Math.max(0, G.trauma - 1.6 * realDt);
    const sh = 5.5 * G.trauma * G.trauma * (G.trauma > 0.02 ? 1 : 0);
    G.shakeX = (Math.random() * 2 - 1) * sh;
    G.shakeY = (Math.random() * 2 - 1) * sh;
  }

  /* ------------------------------------------------------------------ 업데이트: 메인 */
  function update(realDt) {
    if (G.phase !== 'play') {
      if (G.phase === 'home') { G.realT += realDt; }
      if (G.banner) { G.banner.t += realDt; if (G.banner.t > G.banner.life) G.banner = null; }
      return;
    }
    G.elapsed += realDt;

    // 슬로모션 복귀
    const s = G.sig;
    if (s.active && s.slowT > 0) {
      s.slowT -= realDt;
      if (s.slowT <= 0) G.timeScale = 1;
    }

    let dt = realDt * G.timeScale;
    if (G.hitstop > 0) {
      G.hitstop -= realDt;
      if (G.hitstop < 0) G.hitstop = 0;
      dt = 0;                        // 히트스톱: 세계 정지, 연출은 계속
      updateEffects(realDt, dt);
    }

    if (dt > 0) {
      if (s.active) {
        updatePlayer(dt);
        if (s.type === 'tornado') updateTornado(realDt); else updateDozer(realDt);
        // 시그니처 중에도 다른 비캡처 적의 이동은 유지(화면 밖 위주)
        updateEnemies(dt);
      } else {
        updatePlayer(dt);
        updateEnemies(dt);
        // 스포너
        G.spawnTimer -= dt;
        if (G.spawnTimer <= 0) {
          G.spawnTimer = Math.max(0.26, 0.45 - G.wave * 0.04);
          let active = 0;
          for (const e of G.enemies) if (!e.captured) active++;
          for (let k = 0; k < 4 && active < MAX_ENEMIES; k++) {
            if (spawnEnemyAround(pickKey(), 300, 420)) active++;
          }
        }
        // 웨이브 (45초마다)
        G.waveTimer -= dt;
        if (G.waveTimer <= 0) { G.waveTimer = 45; G.wave = Math.min(7, G.wave + 1); }
        // 쓰레기 보충 (5초마다 6개)
        G.trashTimer -= dt;
        if (G.trashTimer <= 0) {
          G.trashTimer = 5;
          let cnt = 0;
          for (const t of G.trash) if (!t.cleaned) cnt++;
          if (cnt < MAX_TRASH - 6) {
            for (let k = 0; k < 6; k++) spawnTrashNear(G.player.x + rand(-260, 260), G.player.y + rand(-260, 260), 60);
          }
        }
        // 콤보 타이머
        if (G.combo > 0) {
          G.comboTimer -= dt;
          if (G.comboTimer <= 0) {
            G.combo = 0; G.gauge = 0; G.readyChimed = false;
          }
        }
        // 타이머
        G.timeLeft -= dt;
        if (G.timeLeft <= 0) {
          G.timeLeft = 0;
          if (G.hp > 0) endGame(true);
        }
      }
      updateProjs(dt);
      updatePickups(dt);
      if (G.comboPop > 0) G.comboPop -= realDt;

      // 카메라 (시그니처 동안 고정)
      if (!G.camLocked) {
        const p = G.player;
        const tx = clamp(p.x - W / 2, 0, G.map.W - W);
        const ty = clamp(p.y - H * 0.52, 0, G.map.H - H);
        const k = 1 - Math.exp(-8 * dt);
        G.cam.x += (tx - G.cam.x) * k;
        G.cam.y += (ty - G.cam.y) * k;
      }
      if (G.hitstop <= 0) updateEffects(realDt, dt);
      G.enemies = G.enemies.filter(function (e) { return !e.dead; });
      G.trash = G.trash.filter(function (t) { return !t.cleaned; });
      G.hp = G.player ? G.hp : G.hp;
    }
  }

  /* ------------------------------------------------------------------ 입력: 포인터 */
  function inRect(px, py, r) { return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h; }
  function dist2(px, py, cx, cy) { const dx = px - cx, dy = py - cy; return dx * dx + dy * dy; }

  const ptrs = {};   // pointerId → role
  function pointerDown(id, x, y) {
    if (G.phase === 'boot') return;
    if (G.phase === 'home') {
      const h = UI.home;
      if (inRect(x, y, h.region[0])) { G.home.region = 'park'; if (global.CLEANERA) global.CLEANERA.select(); return; }
      if (inRect(x, y, h.region[1])) { G.home.region = 'street'; if (global.CLEANERA) global.CLEANERA.select(); return; }
      if (inRect(x, y, h.sig[0])) { G.home.sig = 'tornado'; if (global.CLEANERA) global.CLEANERA.select(); return; }
      if (inRect(x, y, h.sig[1])) { G.home.sig = 'bulldozer'; if (global.CLEANERA) global.CLEANERA.select(); return; }
      if (inRect(x, y, h.start)) { if (global.CLEANERA) global.CLEANERA.unlock(); if (global.CLEANERA) global.CLEANERA.ui(); startGame(G.home.region); return; }
      return;
    }
    if (G.phase === 'pause') {
      if (inRect(x, y, UI.pauseMenu.resume)) { G.phase = 'play'; return; }
      if (inRect(x, y, UI.pauseMenu.home)) { G.phase = 'home'; return; }
      return;
    }
    if (G.phase === 'result') {
      if (inRect(x, y, UI.resultMenu.again)) { startGame(G.regionKey); return; }
      if (inRect(x, y, UI.resultMenu.home)) { G.phase = 'home'; return; }
      return;
    }
    // play
    if (inRect(x, y, UI.pause)) { G.phase = 'pause'; return; }
    if (inRect(x, y, UI.toggle)) { toggleSig(); return; }
    if (dist2(x, y, UI.sig.x, UI.sig.y) <= 30 * 30) {
      ptrs[id] = 'sig';
      fireSignature();
      return;
    }
    if (dist2(x, y, UI.atk.x, UI.atk.y) <= 38 * 38) {
      ptrs[id] = 'atk'; G.input.ptrAtk++;
      return;
    }
    // 캔버스 밖 검은 여백(레터박스) 터치는 캔버스 좌표로 마무리해 영역을 정한다
    const zx = clamp(x, 0, W), zy = clamp(y, 0, H);
    if (zy > 290 && zx < 200) {
      // 플로팅 조이스틱 — 실제 누른 지점을 중심으로 (검은 여백에서 시작해도 그대로)
      const ax = clamp(x, -140, 152), ay = clamp(y, 360, 606);
      ptrs[id] = 'joy';
      G.input.joy.active = true; G.input.joy.ax = ax; G.input.joy.ay = ay;
      G.input.joy.kx = x; G.input.joy.ky = y; G.input.joy.x = 0; G.input.joy.y = 0;
      // 더블탭 대시
      const now = G.realT;
      if (now - G.lastJoyTapT < 0.30 && Math.hypot(x - G.lastJoyTapX, y - G.lastJoyTapY) < 60) {
        G.input.dashQueued = true; G.input.dashX = 0; G.input.dashY = 0;
        G.lastJoyTapT = 0;
      } else { G.lastJoyTapT = now; G.lastJoyTapX = x; G.lastJoyTapY = y; }
      return;
    }
    if (zx >= 200 && zy > 380) { ptrs[id] = 'atk'; G.input.ptrAtk++; return; }
    ptrs[id] = 'none';
  }

  function pointerMove(id, x, y) {
    if (G.phase !== 'play') return;
    if (ptrs[id] === 'joy') {
      const j = G.input.joy;
      let dx = x - j.ax, dy = y - j.ay;
      const max = 30, len = Math.hypot(dx, dy);
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      const dead = 0.20;
      const nx = dx / max, ny = dy / max, nl = Math.hypot(nx, ny);
      if (nl < dead) { j.x = 0; j.y = 0; }
      else { const k = (nl - dead) / (1 - dead) / nl; j.x = nx * k; j.y = ny * k; }
      j.kx = x; j.ky = y;
    }
  }

  function pointerUp(id) {
    const role = ptrs[id];
    if (role === 'atk') G.input.ptrAtk = Math.max(0, G.input.ptrAtk - 1);
    if (role === 'joy') {
      G.input.joy.active = false; G.input.joy.x = 0; G.input.joy.y = 0;
    }
    delete ptrs[id];
  }
  function pointerCancelAll() {
    for (const id in ptrs) pointerUp(id);
    G.input.ptrAtk = 0;
    G.input.joy.active = false; G.input.joy.x = 0; G.input.joy.y = 0;
  }

  function toggleSig() {
    G.sigType = G.sigType === 'tornado' ? 'bulldozer' : 'tornado';
    G.home.sig = G.sigType;
    if (global.CLEANERA) global.CLEANERA.select();
  }

  /* ------------------------------------------------------------------ 입력: 키보드 */
  const MOVE_KEYS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
  let lastMoveTap = { code: '', t: 0 };

  function keyDown(code, ev) {
    if (ev && ev.preventDefault && (code === 'Space' || code.startsWith('Arrow'))) ev.preventDefault();
    if (G.input.keys[code]) return;   // 오토리피트 무시
    G.input.keys[code] = true;
    if (MOVE_KEYS[code]) {
      const now = performance.now() / 1000;
      if (lastMoveTap.code === code && now - lastMoveTap.t < 0.28 && G.phase === 'play') {
        G.input.dashQueued = true; G.input.dashX = MOVE_KEYS[code][0]; G.input.dashY = MOVE_KEYS[code][1];
        lastMoveTap.t = 0;
      } else { lastMoveTap.code = code; lastMoveTap.t = now; }
      recalcKeys();
      return;
    }
    if (code === 'KeyK' || code === 'ShiftLeft' || code === 'ShiftRight') {
      if (G.phase === 'play') fireSignature();
      return;
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (G.phase === 'play') G.phase = 'pause';
      else if (G.phase === 'pause') G.phase = 'play';
      return;
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      if (G.phase === 'home') { if (global.CLEANERA) global.CLEANERA.ui(); startGame(G.home.region); }
      else if (G.phase === 'result') startGame(G.regionKey);
      return;
    }
    if (code === 'KeyT') { toggleSig(); return; }
    if (G.phase === 'home') {
      if (code === 'KeyQ') { G.home.region = 'park'; }
      if (code === 'KeyE') { G.home.region = 'street'; }
      if (code === 'KeyZ') { G.home.sig = 'tornado'; }
      if (code === 'KeyX') { G.home.sig = 'bulldozer'; }
    }
  }
  function keyUp(code) {
    delete G.input.keys[code];
    if (MOVE_KEYS[code]) recalcKeys();
  }
  function recalcKeys() {
    let x = 0, y = 0;
    for (const c in MOVE_KEYS) if (G.input.keys[c]) { x += MOVE_KEYS[c][0]; y += MOVE_KEYS[c][1]; }
    G.input.ax = x; G.input.ay = y;
  }

  /* ------------------------------------------------------------------ 테스트·디버그 API */
  function setCombo(n) {
    G.combo = n; G.comboTimer = COMBO_TIME; G.comboPop = 0.1;
    G.gauge = Math.min(100, Math.round(n * (100 / COMBO_MAX)));
    G.readyChimed = G.gauge >= 100;
    if (n > G.maxCombo) G.maxCombo = n;
  }
  function spawnBurst(n, minR, maxR) {
    n = n || 30;
    minR = minR == null ? 60 : minR; maxR = maxR == null ? 260 : maxR;
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = (i * 2.399963) % (Math.PI * 2);
      const r = minR + (maxR - minR) * Math.sqrt((i + 0.5) / n);
      let x = G.player.x + Math.cos(a) * r, y = G.player.y + Math.sin(a) * r * 0.85;
      const b = G.map.bounds;
      x = clamp(x, b.x0 + 10, b.x1 - 10); y = clamp(y, b.y0 + 10, b.y1 - 10);
      if (Math.hypot(x - G.player.x, y - G.player.y) < 34) { x += 40; }
      out.push(spawnEnemy(pickKey(), x, y));
    }
    return out.length;
  }
  function enemiesInView(margin) {
    margin = margin || 0;
    let n = 0;
    for (const e of G.enemies) {
      if (e.dead || e.captured) continue;
      const sx = e.x - G.cam.x, sy = e.y - G.cam.y;
      if (sx >= -margin && sx <= W + margin && sy >= -margin && sy <= H + margin) n++;
    }
    return n;
  }
  function trashInView() {
    let n = 0;
    for (const t of G.trash) {
      if (t.cleaned) continue;
      const sx = t.x - G.cam.x, sy = t.y - G.cam.y;
      if (sx >= 0 && sx <= W && sy >= 0 && sy <= H) n++;
    }
    return n;
  }

  global.CLEANER = {
    W: W, H: H, UI: UI,
    state: G,
    start: startGame,
    toHome: function () { G.phase = 'home'; G.sig.active = false; G.timeScale = 1; G.camLocked = false; },
    pause: function () { if (G.phase === 'play') G.phase = 'pause'; },
    resume: function () { if (G.phase === 'pause') G.phase = 'play'; },
    toggleSig: toggleSig,
    setSigType: function (t) { G.sigType = t === 'bulldozer' ? 'bulldozer' : 'tornado'; G.home.sig = G.sigType; },
    setRegion: function (k) { G.home.region = k === 'street' ? 'street' : 'park'; },
    fireSignature: fireSignature,
    setCombo: setCombo,
    spawnBurst: spawnBurst,
    enemiesInView: enemiesInView,
    trashInView: trashInView,
    freeze: function (b) { G.frozen = !!b; },
    pointerDown: pointerDown, pointerMove: pointerMove, pointerUp: pointerUp, pointerCancelAll: pointerCancelAll,
    keyDown: keyDown, keyUp: keyUp,
    update: update,
    killAllOnScreen: function () { for (const e of G.enemies) if (!e.captured) killEnemy(e, 'broom', 3, false); }
  };
})(window);
