/* CLEANER v0.3 — 게임 상태·로직 (C. 하이브리드: 평소 청소 + 오염 폭주 위기 웨이브)
   · 평상시: 행인(NPC)은 플레이어를 추격하지 않는다. 각자 레인을 가로질러 걸어가며 쓰레기를 버리고,
     플레이어는 빗자루로 쓸어 콤보·게이지를 쌓고, 방금 쓰레기를 버린 무단투기범을 잡으면 BONUS!.
   · 위기 웨이브: 35/60/100/130/150초에 무단투기범 무리·오토바이 폭주족·혼합·대규모 오염 이벤트가 몰려온다.
     오염도 85% 이상이면 즉시 오염 폭주 웨이브 발동, 75% 이상이면 경고 연출. 웨이브를 모두 처리하면
     WAVE CLEAR!(오염도 감소·대량 코인·콤보), 시간 안에 못 하면 오염 급증.
   · 바닥 쓰레기가 한계(POLLUTION_MAX=110)에 닿으면 오염도 100% → 게임 오버. 시간 초과/목표 달성 → 클리어.
   · 콤보 30(게이지 100%) → 토네이도(1.7초)/불도저(1.6초) 필살기. */
(function (global) {
  'use strict';
  const W = 360, H = 640;
  const COMBO_TIME = 2.5;
  const COMBO_MAX = 30;          // 콤보 30 = 게이지 100%
  const CLEAN_GOAL = 300;
  const POLLUTION_MAX = 110;     // 바닥에 쌓인 쓰레기 수가 이 값에 도달하면 오염도 100% → 게임 오버
  const POLL_WARN = 0.75;        // 75% 이상: 오염 경고 연출
  const POLL_CRISIS = 0.85;      // 85% 이상: 즉시 오염 폭주 위기 웨이브
  const MAX_PEDS = 12;           // 평상시 동시 행인 상한 (6~8명에서 시작)
  const START_TRASH = 20;        // 시작 시 맵 곳곳 쓰레기 (+ 플레이어 주변 8개)
  const START_PEDS = [6, 8];
  const SHAKE_MAX = 9;           // 카메라 흔들림 최대 px (trauma = 1)
  const POLL_WAVE_COOLDOWN = 10; // 오염 폭주 웨이브가 끝난 뒤 다음 오염 트리거까지(초)

  /* 위기 웨이브 스케줄 (초, 시간 트리거) — 35초 1차 무단투기범 무리 → 60초 폭주족 → … → 150초 마지막 대규모 오염 */
  const WAVE_SCHEDULE = [
    { at: 35,  kind: 'gang1', name: '무단투기범 무리',    litterers: [3, 5], bikers: [0, 0], dur: 14, surge: 8,  reward: { coins: 25, combo: 8,  clean: 11, time: 3 } },
    { at: 60,  kind: 'bikers', name: '오토바이 폭주족',   litterers: [0, 0], bikers: [3, 5], dur: 14, surge: 8,  reward: { coins: 30, combo: 8,  clean: 11, time: 3 } },
    { at: 100, kind: 'gang2', name: '2차 오염 폭주',      litterers: [5, 7], bikers: [1, 2], dur: 16, surge: 10, reward: { coins: 35, combo: 10, clean: 11, time: 3 } },
    { at: 130, kind: 'mixed', name: '행인+폭주족 혼합',   litterers: [4, 5], bikers: [3, 4], dur: 16, surge: 10, reward: { coins: 40, combo: 10, clean: 11, time: 3 } },
    { at: 150, kind: 'final', name: '대규모 오염 이벤트', litterers: [7, 9], bikers: [3, 4], dur: 20, surge: 14, reward: { coins: 60, combo: 15, clean: 16, time: 4 } }
  ];
  const POLL_WAVE = { kind: 'pollution', name: '오염 폭주', litterers: [4, 5], bikers: [1, 2], dur: 15, surge: 8, reward: { coins: 30, combo: 10, clean: 13, time: 3 } };

  /* 필살기 타임라인 (실시간 초 — 60fps 프레임 기준) */
  const TOR = { PREP: 0.133, GROW: 0.417, SUCK: 1.100, BURST: 1.300, END: 1.700 };  // 8f / 25f / 66f / 79f / 102f
  const DOZ = { PREP: 0.167, RUSH: 0.467, SWEEP: 1.267, IMPACT: 1.417, END: 1.600 }; // 10f / 28f / 76f / 85f / 96f

  const UI = {
    pause: { x: 318, y: 6, w: 34, h: 34 },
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

  /* 행인 정의: pat 'walk' = 보행자, 'bike' = 오토바이(빠르게 지나가고 부딪히면 튕긴다)
     litter = 쓰레기를 버릴 성향(0~1) */
  const DEF = {
    park: {
      student: { pat: 'walk', spd: 38, r: 9, dmg: 0, litter: 0.75 },
      litterer: { pat: 'walk', spd: 34, r: 9, dmg: 0, litter: 1.0 },
      drunk: { pat: 'walk', spd: 24, r: 9, dmg: 0, litter: 0.9 },
      cyclist: { pat: 'bike', spd: 112, r: 13, dmg: 8, litter: 0 },
      vandal: { pat: 'walk', spd: 40, r: 9, dmg: 0, litter: 0.8 },
      thug: { pat: 'walk', spd: 44, r: 9, dmg: 0, litter: 0.7 },
      lady: { pat: 'walk', spd: 42, r: 9, dmg: 0, litter: 0.85 }
    },
    street: {
      student: { pat: 'walk', spd: 40, r: 9, dmg: 0, litter: 0.75 },
      litterer: { pat: 'walk', spd: 36, r: 9, dmg: 0, litter: 1.0 },
      drunk: { pat: 'walk', spd: 26, r: 9, dmg: 0, litter: 0.9 },
      flyer: { pat: 'walk', spd: 44, r: 9, dmg: 0, litter: 0.85 },
      pee: { pat: 'walk', spd: 30, r: 9, dmg: 0, litter: 0.9 },
      biker: { pat: 'bike', spd: 150, r: 13, dmg: 10, litter: 0 },
      biker2: { pat: 'bike', spd: 132, r: 13, dmg: 10, litter: 0 },
      lady: { pat: 'walk', spd: 42, r: 9, dmg: 0, litter: 0.85 }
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
    S: null,
    cam: { x: 0, y: 0 },
    camLocked: false,
    trauma: 0, shakeX: 0, shakeY: 0,
    flash: 0, flashColor: '#ffffff', flashDecay: 1.2,
    timeScale: 1,
    hitstop: 0,
    camZoom: 1,
    pollWarn: false, alarmCd: 0, alarmCount: 0,
    broomGhosts: [],
    waveState: { active: null, idx: 0, seq: 0, cleared: 0, failed: 0, pollCool: 0, lastKind: null, history: [] },
    litterMul: 1,
    player: null,
    enemies: [], trash: [], pickups: [], projs: [], particles: [], floaters: [], slashes: [], shocks: [], litterFx: [],
    sig: null,
    banner: null,
    combo: 0, comboTimer: 0, comboPop: 0, gauge: 0, maxCombo: 0,
    hp: 100, maxhp: 100, coins: 0, cleaned: 0, kills: 0,
    timeLeft: 180, elapsed: 0,
    spawnTimer: 0, trashTimer: 0,
    cleanGoal: CLEAN_GOAL, pollutionMax: POLLUTION_MAX,
    stats: { sigUsed: 0, sigCaptured: 0, sigKills: 0, sig_tornado: 0, sig_bulldozer: 0, hits: 0, swings: 0, caught: 0, littered: 0, bonus: 0,
             combo5Pops: 0, combo10Shakes: 0, highComboSwings: 0, wavesCleared: 0, wavesFailed: 0, waveKills: 0, alarms: 0 },
    spikes: null,
    result: null,
    input: {
      keys: {}, ax: 0, ay: 0,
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
  function pollutionPct() { return clamp(Math.round(G.trash.length / POLLUTION_MAX * 100), 0, 100); }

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
    if (kind === 'dmg' || kind === 'dmg2' || kind === 'bonus' || kind === 'combo5') {
      for (let tries = 0; tries < 4; tries++) {
        let hit = false;
        for (let i = 0; i < G.floaters.length; i++) {
          const o = G.floaters[i];
          if (o.kind !== 'dmg' && o.kind !== 'dmg2' && o.kind !== 'bomb' && o.kind !== 'bonus' && o.kind !== 'combo5') continue;
          if (Math.abs(o.x - fx) < 52 && Math.abs(o.y - fy) < 17) { hit = true; break; }
        }
        if (!hit) break;
        fy -= 16;
      }
    }
    const life = kind === 'bomb' ? 1.25 : (kind === 'dmg' ? 0.7 : (kind === 'dmg2' ? 0.55 : (kind === 'time' ? 0.85 : (kind === 'bonus' ? 0.9 : (kind === 'combo5' ? 0.85 : 0.6)))));
    const f = { x: fx, y: fy, text: String(text), kind: kind || 'dmg', t: 0, life: life,
      vx: opt && opt.vx != null ? opt.vx : rand(-6, 6), vy: opt && opt.vy != null ? opt.vy : (kind === 'bomb' ? -12 : (kind === 'bonus' ? -26 : (kind === 'combo5' ? -18 : -30))) };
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
  function showBanner(text, life, opt) {
    opt = opt || {};
    G.banner = { text: text, sub: opt.sub || null, tone: opt.tone || 'cyan', t: 0, life: life || 1.5 };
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
          const dl = o.x - rc.x, dr = rc.x + rc.w - o.x, dt = o.y - rc.y, db = rc.y + rc.h - o.y;
          const mn = Math.min(dl, dr, dt, db);
          if (mn === dl) o.x = rc.x - r; else if (mn === dr) o.x = rc.x + rc.w + r;
          else if (mn === dt) o.y = rc.y - r; else o.y = rc.y + rc.h + r;
        }
      }
    }
  }
  function inMap(o, pad) {
    const b = G.map.bounds;
    return !(o.x < b.x0 + pad || o.x > b.x1 - pad || o.y < b.y0 + pad || o.y > b.y1 - pad);
  }
  function hitsFountain(x, y, r) {
    const cs = G.map.circles;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (Math.hypot(x - c.x, y - c.y) < c.r + r) return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ 시작·리셋 */
  function newPlayer(x, y) {
    return {
      x: x, y: y, r: 6, hp: G.maxhp, speed: 104, face: Math.PI / 2, dir: 'down',
      moving: false, walkT: 0, walkF: 0, dashT: 0, dashCd: 0, dashDx: 0, dashDy: 0,
      invuln: 0, flash: 0, hitCdFlash: 0, trail: [],
      atk: { active: false, step: 0, t: 0, dur: 0, dir: Math.PI / 2, hitDone: false, lastStep: 0 }
    };
  }

  function buildSpawnTable(regionKey) {
    const t = [];
    const keys = G.map.enemyKeys;
    for (const k of keys) {
      const w = DEF[regionKey][k].pat === 'bike' ? 1 : 2;
      for (let i = 0; i < w; i++) t.push(k);
    }
    return t;
  }

  function makePed(key, x, y, dirX, laneY) {
    const d = DEF[G.regionKey][key];
    const spr = G.S.enemies[G.regionKey][key];
    if (!spr) return null;
    const ly = laneY != null ? laneY : y;
    const e = {
      key: key, def: d, spr: spr, x: x, y: ly + rand(-2, 2), laneY: ly,
      hp: 1, maxhp: 1, spd: d.spd * rand(0.88, 1.12), dmg: d.dmg || 0, r: d.r,
      pat: d.pat, dirX: dirX, face: dirX >= 0 ? 1 : -1,
      walkT: Math.random() * 4, flash: 0, stun: 0, kx: 0, ky: 0,
      litterer: d.pat === 'walk' && Math.random() < d.litter,
      litterT: rand(2.5, 3.5), recent: 0, tossT: 0, dead: false, captured: false,
      hitCd: 0, bob: Math.random() * 6.28, scale: 0.94 + Math.random() * 0.12,
      crisis: false, role: null, waveId: 0
    };
    G.enemies.push(e);
    return e;
  }
  function spawnPed(key, lane, dirX, x) {
    return makePed(key, x, lane.y, dirX, lane.y);
  }

  function pickKey() { return G.spikes[(Math.random() * G.spikes.length) | 0]; }

  /* 화면 밖 가장자리에서 새 행인이 걸어 들어온다 */
  function spawnFromEdge(allowVisible) {
    const lanes = G.map.lanes;
    const key = pickKey();
    const isBike = DEF[G.regionKey][key].pat === 'bike';
    const pool = lanes.filter(function (l) { return !!l.bike === isBike; });
    if (!pool.length) return null;
    const lane = pool[(Math.random() * pool.length) | 0];
    const dirX = Math.random() < 0.5 ? 1 : -1;
    let x;
    const outBy = isBike ? 34 : 26;
    if (allowVisible && Math.random() < 0.55) x = rand(30, W - 30);
    else x = dirX > 0 ? -outBy - rand(0, 8) : W + outBy + rand(0, 8);
    return spawnPed(key, lane, dirX, x);
  }

  function spawnTrashAt(x, y, key) {
    const keys = ['bag', 'can', 'box'];
    key = key || keys[(Math.random() * keys.length) | 0];
    const img = G.S.trash[key];
    if (!img) return null;
    const t = { key: key, img: img, x: x, y: y, cleaned: false, captured: false, wob: Math.random() * 6.28 };
    G.trash.push(t);
    return t;
  }

  function startGame(regionKey) {
    if (regionKey && G.maps[regionKey]) G.regionKey = regionKey;
    else G.regionKey = G.home.region;
    G.map = G.maps[G.regionKey];
    G.sigType = G.home.sig;
    G.spikes = buildSpawnTable(G.regionKey);

    G.enemies = []; G.trash = []; G.pickups = []; G.projs = [];
    G.particles = []; G.floaters = []; G.slashes = []; G.shocks = []; G.litterFx = [];
    G.broomGhosts = [];
    G.combo = 0; G.comboTimer = 0; G.comboPop = 0; G.gauge = 0; G.maxCombo = 0;
    G.hp = G.maxhp; G.coins = 0; G.cleaned = 0; G.kills = 0;
    G.timeLeft = 180; G.elapsed = 0;
    G.spawnTimer = 0.4; G.trashTimer = 5; G.litterMul = 1;
    G.trauma = 0; G.shakeX = 0; G.shakeY = 0; G.flash = 0; G.flashDecay = 1.2; G.timeScale = 1; G.hitstop = 0; G.camZoom = 1;
    G.pollWarn = false; G.alarmCd = 0; G.alarmCount = 0;
    G.waveState = { active: null, idx: 0, seq: 0, cleared: 0, failed: 0, pollCool: 0, lastKind: null, history: [] };
    G.camLocked = false; G.readyChimed = false; G.banner = null; G.result = null;
    G.cam.x = 0; G.cam.y = 0;
    G.stats = { sigUsed: 0, sigCaptured: 0, sigKills: 0, sig_tornado: 0, sig_bulldozer: 0, hits: 0, swings: 0, caught: 0, littered: 0, bonus: 0,
                combo5Pops: 0, combo10Shakes: 0, highComboSwings: 0, wavesCleared: 0, wavesFailed: 0, waveKills: 0, alarms: 0 };
    G.sig = { active: false, type: 'tornado', t: 0, cam0: { x: 0, y: 0 }, grow: 0, burst: false, fade: 1, bright: 1,
      cx: 180, cy: 318, R: 0, captured: [], capTrash: [], pileCount: 0, exploded: false, swept: false,
      bannerShown: false, spiralAcc: 0, sparkAcc: 0,
      dozerX: -400, dozerY: 432, dozerScale: 0.85, dozerGone: false, dozerH: 0, dozerW: 0, wheelRot: 0, shadowAlpha: 0,
      tracks: [], trackAcc: 0, band: null, slowT: 0, pulseT: 0, sweepT: 0 };

    G.player = newPlayer(G.map.spawn.x, G.map.spawn.y);
    G.input.ax = 0; G.input.ay = 0; G.input.ptrAtk = 0;
    G.input.joy.active = false; G.input.joy.x = 0; G.input.joy.y = 0;
    G.input.dashQueued = false;

    // 시작 쓰레기: 플레이어 주변 8개(시작하자마자 콤보가 터지게) + 맵 곳곳 20개
    const bb = G.map.bounds;
    let placed = 0;
    for (let i = 0; i < 120 && placed < 8; i++) {
      const a = rand(0, Math.PI * 2), d = rand(22, 54);
      const x = G.player.x + Math.cos(a) * d, y = G.player.y + Math.sin(a) * d * 0.8;
      if (x < bb.x0 + 14 || x > bb.x1 - 14 || y < bb.y0 + 14 || y > bb.y1 - 10) continue;
      if (hitsFountain(x, y, 12)) continue;
      spawnTrashAt(x, y); placed++;
    }
    for (let i = 0; i < START_TRASH; i++) {
      for (let tries = 0; tries < 12; tries++) {
        const x = rand(24, W - 24), y = rand(bb.y0 + 16, bb.y1 - 10);
        if (hitsFountain(x, y, 12)) continue;
        if (Math.hypot(x - G.player.x, y - G.player.y) < 36) continue;
        spawnTrashAt(x, y);
        break;
      }
    }
    // 0~30초 적응: 화면을 걷는 행인 6~8명으로 시작
    const nStart = START_PEDS[0] + ((Math.random() * (START_PEDS[1] - START_PEDS[0] + 1)) | 0);
    for (let i = 0; i < nStart; i++) spawnFromEdge(true);

    G.phase = 'play';
  }

  /* ------------------------------------------------------------------ 콤보·청소·보너스 */
  function addCombo(n) {
    const prev = G.combo;
    G.combo += n;
    G.comboTimer = COMBO_TIME;
    G.comboPop = 0.12;
    if (G.combo > G.maxCombo) G.maxCombo = G.combo;
    // 5콤보마다 금색 숫자 팝업 강조
    if (G.combo >= 5 && Math.floor(G.combo / 5) > Math.floor(prev / 5)) {
      G.stats.combo5Pops++;
      if (G.player) addFloater(G.player.x, G.player.y - 50, G.combo + ' COMBO!', 'combo5');
      if (global.CLEANERA) global.CLEANERA.combo(G.combo);
    }
    // 10콤보마다 짧은 화면 흔들림
    if (G.combo >= 10 && Math.floor(G.combo / 10) > Math.floor(prev / 10)) {
      G.stats.combo10Shakes++;
      G.trauma = Math.min(1, Math.max(G.trauma, 0.55));
    }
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

  /* 위기 웨이브 적(무단투기범 무리·폭주족)은 빗자루 한 번에 잡힌다 — 웨이브 처치 수 반영 */
  function defeatCrisis(e, strength, primary) {
    if (e.dead || e.captured) return;
    e.dead = true; e.flash = 0.12;
    G.kills++; G.stats.caught++; G.stats.bonus++; G.stats.waveKills++;
    const w = G.waveState.active;
    if (w && e.waveId === w.id) w.killed++;
    const coins = 8 + (strength >= 1.5 ? 4 : 0);
    G.coins += coins;
    addCombo(2);
    G.timeLeft = Math.min(360, G.timeLeft + 1);
    addFloater(e.x, e.y - 46, 'BONUS!', 'bonus');
    addFloater(e.x + rand(-8, 8), e.y - 24, '+' + coins, 'coin');
    burstSparks(e.x, e.y - 16, 12, 1, 220);
    burstDebris(e.x, e.y - 16, 8, ['#ffcc3c', '#ffec82', '#fffcd6'], 150, 240);
    if (primary) addShock(e.x, e.y - 14, { r0: 10, r1: 64, rays: 12, dur: 0.3, rings: 2 });
    G.trauma = Math.min(1, G.trauma + 0.18);
    if (global.CLEANERA) global.CLEANERA.kill();
  }

  /* 행인 잡기: 방금 쓰레기를 버린 무단투기범이면 큰 보너스 */
  function catchPed(e, source, strength, primary) {
    if (e.dead || e.captured) return;
    if (e.crisis) { defeatCrisis(e, strength, primary); return; }
    const bonus = e.recent > 0 && source !== 'sig';
    e.flash = 0.12;
    e.stun = Math.max(e.stun, bonus ? 0.85 : 0.22);
    e.kx += (e.dirX > 0 ? -1 : 1) * (bonus ? 190 : 80) * (strength || 1);
    if (bonus) {
      e.recent = 0; e.litterer = false; e.litterT = rand(3.5, 5.5);
      G.kills++; G.stats.caught++; G.stats.bonus++;
      const coins = 6 + (strength >= 1.5 ? 4 : 0);
      G.coins += coins;
      addCombo(3);
      const add = 2 + Math.random();
      G.timeLeft = Math.min(360, G.timeLeft + add);
      addFloater(e.x, e.y - 46, 'BONUS!', 'bonus');
      addFloater(e.x + rand(-8, 8), e.y - 24, '+' + coins, 'coin');
      addFloater(e.x + rand(10, 20), e.y - 58, '+' + add.toFixed(1) + 's', 'time');
      burstSparks(e.x, e.y - 16, 12, 1, 220);
      burstDebris(e.x, e.y - 16, 8, ['#ffcc3c', '#ffec82', '#fffcd6'], 150, 240);
      if (primary) addShock(e.x, e.y - 14, { r0: 10, r1: 64, rays: 20, dur: 0.32, rings: 4 });
      G.trauma = Math.min(1, G.trauma + 0.18);
      if (global.CLEANERA) global.CLEANERA.kill();
    } else {
      // 그냥 스쳤을 때: 잔코인만 톡
      G.coins += 1;
      addFloater(e.x, e.y - 34, '+1', 'coin');
      burstSparks(e.x, e.y - 14, 4, 1, 120, ['#d7f0ff', '#ffffff', '#9ad4ff']);
      if (global.CLEANERA) global.CLEANERA.hit(1, G.combo >= 20 ? 1 : 0);
    }
  }

  function cleanTrash(t, source, silent) {
    if (t.cleaned) return;
    t.cleaned = true;
    G.cleaned++; G.coins += 1;
    if (source === 'broom') addCombo(1);
    const cols = ['#f2efe2', '#e8c33c', '#7bb34e', '#4aa5c9', '#c25b3f'];
    burstDebris(t.x, t.y, 5, cols, 80, 200);
    burstSparks(t.x, t.y - 4, 3, 1, 90, ['#eaf7ff', '#ffffff', '#b9e6ff']);
    // 쓰레기 제거 순간 작은 먼지 폭발
    for (let i = 0; i < 6; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(18, 64);
      addParticle({ kind: 'dust', x: t.x, y: t.y - 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6 - 16, g: -12, drag: 2.6,
        life: rand(0.22, 0.42), size: rand(4, 8), color: i % 2 ? '#efe9d6' : '#cfc6b0' });
    }
    if (!silent && global.CLEANERA) global.CLEANERA.coin();
    if (!silent) addFloater(t.x, t.y - 14, '+1', 'coin');
    if (G.cleaned >= G.cleanGoal && G.phase === 'play') endGame(true, 'goal');
  }

  /* ------------------------------------------------------------------ 빗자루 공격 */
  function startSwing() {
    const p = G.player, a = p.atk;
    const step = (a.lastStep % 3) + 1;
    a.lastStep = step;
    a.step = step; a.active = true; a.t = 0; a.hitDone = false;
    a.dur = step === 3 ? 0.33 : 0.20;
    let dir = p.face;
    const inp = inputVector();
    if (inp.len > 0.1) dir = Math.atan2(inp.y, inp.x);
    // 근처 쓰레기·행인 쪽으로 살짝 자동 조준
    let best = null, bestScore = 1e9;
    function consider(x, y, bias) {
      const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
      if (d > 58) return;
      const ang = Math.atan2(dy, dx);
      const da = Math.abs(angDiff(ang, dir));
      if (d > 30 && da > Math.PI / 4) return;
      const score = d - (da < 0.3 ? 16 : 0) - bias;
      if (score < bestScore) { bestScore = score; best = ang; }
    }
    for (const t of G.trash) { if (!t.cleaned && !t.captured) consider(t.x, t.y, 8); }
    for (const e of G.enemies) { if (!e.dead && !e.captured && (e.recent > 0 || e.crisis)) consider(e.x, e.y, 10); }
    if (best != null) dir = best;
    a.dir = dir;
    p.face = dir;
    G.stats.swings++;
    const hi = G.combo >= 20;
    if (hi) {
      // 20콤보 이상: 빗자루 잔상 + 타격음 강화(피치·레이어)
      G.stats.highComboSwings++;
      G.broomGhosts.push({ x: p.x, y: p.y, face: dir, step: step, t: 0, life: 0.18 });
      if (G.broomGhosts.length > 8) G.broomGhosts.shift();
    }
    if (global.CLEANERA) global.CLEANERA.swing(step, hi ? 1 : 0);
  }

  function resolveSwing() {
    const p = G.player, a = p.atk, step = a.step;
    const range = step === 3 ? 44 : 34, half = (step === 3 ? 92 : 62) * Math.PI / 180;
    const maxT = step === 3 ? 8 : 5;
    // 행인 잡기 (무단투기범 = 큰 보너스)
    const hits = [];
    for (const e of G.enemies) {
      if (e.dead || e.captured) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d > range + e.r) continue;
      const ang = Math.atan2(dy, dx);
      if (Math.abs(angDiff(ang, a.dir)) > half && d > 18) continue;
      hits.push({ e: e, d: d, w: (e.recent > 0 || e.crisis) ? -100 : 0 });
    }
    hits.sort(function (u, v) { return (u.d + u.w) - (v.d + v.w); });
    const use = hits.slice(0, maxT);
    for (let i = 0; i < use.length; i++) catchPed(use[i].e, 'broom', step === 3 ? 1.5 : 1, i === 0);
    // 쓰레기 청소
    for (const t of G.trash) {
      if (t.cleaned || t.captured) continue;
      const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy);
      if (d > range + 5) continue;
      if (Math.abs(angDiff(Math.atan2(dy, dx), a.dir)) <= half || d < 16) cleanTrash(t, 'broom', false);
    }
    addSlash(p.x, p.y - 12, a.dir, half * 2, range + 12, step);
    G.stats.hits += use.length;
    if (global.CLEANERA) global.CLEANERA.hit(step, G.combo >= 20 ? 1 : 0);
    G.trauma = Math.min(1, G.trauma + (step === 3 ? 0.14 : 0.04));
    if (use.length > 0) G.hitstop = Math.max(G.hitstop, (step === 3 ? 0.06 : 0.035));
  }

  /* ------------------------------------------------------------------ 피격 */
  function hurtPlayer(dmg) {
    const p = G.player;
    if (p.invuln > 0 || G.sig.active || G.phase !== 'play') return;
    G.hp = Math.max(0, G.hp - dmg);
    p.invuln = 0.85; p.flash = 0.16;
    G.combo = Math.floor(G.combo * 0.5);
    G.comboTimer = G.combo > 0 ? COMBO_TIME : 0;
    G.gauge = Math.min(100, Math.round(G.combo * (100 / COMBO_MAX)));
    G.readyChimed = G.gauge >= 100;
    G.trauma = Math.min(1, G.trauma + 0.3);
    if (global.CLEANERA) global.CLEANERA.hurt();
    addFloater(p.x, p.y - 48, '!' + dmg, 'dmg2');
    if (G.hp <= 0) endGame(false, 'hp');
  }

  function endGame(win, reason) {
    if (G.phase !== 'play' && G.phase !== 'pause') return;
    G.phase = 'result';
    G.camLocked = false;
    G.sig.active = false; G.timeScale = 1; G.camZoom = 1;
    G.result = {
      win: win, reason: reason || (win ? 'time' : 'hp'),
      kills: G.kills, cleaned: G.cleaned, caught: G.stats.caught,
      pct: Math.min(100, Math.round(G.cleaned / G.cleanGoal * 100)),
      coins: G.coins, maxCombo: G.maxCombo, time: G.elapsed,
      littered: G.stats.littered, pollution: pollutionPct(),
      sigUsed: G.stats.sigUsed, sigCaptured: G.stats.sigCaptured,
      wavesCleared: G.stats.wavesCleared, wavesFailed: G.stats.wavesFailed
    };
    if (global.CLEANERA) { if (win) global.CLEANERA.win(); else global.CLEANERA.lose(); }
  }

  /* ------------------------------------------------------------------ 필살기: 공통 */
  function fireSignature() {
    if (G.phase !== 'play' || G.sig.active || G.gauge < 100) return false;
    const s = G.sig;
    s.active = true; s.type = G.sigType; s.t = 0;
    s.cam0 = { x: G.cam.x, y: G.cam.y };
    s.grow = 0; s.burst = false; s.exploded = false; s.swept = false; s.bannerShown = false;
    s.fade = 1; s.bright = 1; s.spiralAcc = 0; s.sparkAcc = 0;
    s.captured = []; s.capTrash = []; s.pileCount = 0;
    s.dozerGone = false; s.wheelRot = 0; s.shadowAlpha = 0; s.tracks = []; s.trackAcc = 0; s.band = null;
    s.slowT = 0; s.pulseT = 0; s.sweepT = 0;
    G.gauge = 0; G.combo = 0; G.comboTimer = 0; G.readyChimed = false;
    G.camLocked = true;
    G.player.atk.active = false;
    G.player.invuln = 4;
    G.player.dashT = 0;
    G.camZoom = 1;
    G.stats.sigUsed++;
    G.stats['sig_' + s.type]++;
    try {
      if (global.Android && typeof global.Android.vibrate === 'function') global.Android.vibrate(120);
      else if (global.navigator && global.navigator.vibrate) global.navigator.vibrate(120);
    } catch (e) { }
    if (s.type === 'tornado') {
      // 발동 준비 0~8f: 0.3× 슬로우 · 밝기 0.75→1.15 · 흔들림 3px
      s.slowT = TOR.PREP; G.timeScale = 0.3; s.bright = 0.75;
      G.trauma = 0.58;
      if (global.CLEANERA) global.CLEANERA.tornado();
    } else {
      // 시동 0~10f: 0.15× 정지감 · 그림자 먼저 등장 · 흔들림 2px · 차체는 화면 높이 22%로 축소
      s.slowT = 0.12; G.timeScale = 0.15;
      s.dozerH = Math.round(H * 0.22);
      s.dozerW = Math.round(s.dozerH * 279 / 177);
      s.dozerScale = 0.85;
      s.dozerX = -(s.dozerW * 0.85 + 4);
      G.trauma = 0.47;
      if (global.CLEANERA) global.CLEANERA.bulldozer();
    }
    return true;
  }

  /* ---------------- 토네이도 (1.7초 = 102프레임) ---------------- */
  function tornadoCenter(t) {
    const u = t - 0.30;
    return { x: 180 + Math.sin(u * 2.3) * 54, y: 318 + Math.sin(u * 3.1 + 0.6) * 40 };
  }

  function captureForTornado() {
    const s = G.sig, c0 = s.cam0;
    for (const e of G.enemies) {
      if (e.captured || e.dead) continue;
      const sx = e.x - c0.x, sy = e.y - c0.y;
      if (sx < -30 || sx > 390 || sy < -40 || sy > 680) continue;
      e.captured = true; e.capKind = 'tornado';
      const i = s.captured.length;
      e.sx0 = sx; e.sy0 = sy;
      e.orbAng = Math.atan2((sy - 318) / 0.5, sx - 180);
      e.orbR = 30 + ((i * 41) % 120);          // 원형으로 고르게 분산
      e.orbSpd = 220 + ((i * 53) % 260);       // 들어오는 궤적 속도 제각각
      e.orbDir = (i % 2) ? 1 : -1;
      e.orbLift = 26 + ((i * 29) % 196);
      e.orbTilt = 0.40 + (i % 5) * 0.035;
      e.suckK = 0;
      e.capT = s.t; e.capDelay = (i % 5) * 0.03;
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
      t.orbAng = Math.atan2((sy - 318) / 0.5, sx - 180);
      t.orbR = 26 + ((i * 31) % 126);
      t.orbSpd = 280 + ((i * 47) % 300);
      t.orbDir = (i % 2) ? -1 : 1;
      t.orbLift = 30 + ((i * 23) % 225);
      t.suckK = 0;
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
      const k = clamp(u / 0.32, 0, 1), ke = easeOut(k);
      e.suckK = ke;                               // 스케일 1.0 → 0.65 (렌더에서 사용)
      const d0 = Math.hypot(e.sx0 - 180, (e.sy0 - 318) / 0.5);
      const rad = lerp(d0, e.orbR, ke);
      const ang = e.orbAng + e.orbDir * u * (0.4 + 0.6 * ke) * e.orbSpd * angMul;
      const lift = e.orbLift * ke;
      e.sx = cen.x + Math.cos(ang) * rad;
      e.sy = cen.y + Math.sin(ang) * rad * e.orbTilt - lift + Math.sin(s.t * 9 + i) * 2.5;
      e.orbX = rad; e.orbA = ang; e.orbLiftK = ke;
    }
    for (let i = 0; i < s.capTrash.length; i++) {
      const t = s.capTrash[i];
      const u = Math.max(0, s.t - t.capT - t.capDelay);
      const k = clamp(u / 0.30, 0, 1), ke = easeOut(k);
      t.suckK = ke;
      const d0 = Math.hypot(t.sx0 - 180, (t.sy0 - 318) / 0.5);
      const rad = lerp(d0, t.orbR, ke);
      const ang = t.orbAng + t.orbDir * u * (0.4 + 0.6 * ke) * t.orbSpd * angMul;
      t.sx = cen.x + Math.cos(ang) * rad;
      t.sy = cen.y + Math.sin(ang) * rad * 0.5 - t.orbLift * ke + Math.sin(s.t * 11 + i) * 3;
    }
  }

  function pickSpread(list, key) {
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

  const BIG_SPOTS = [[112, 208], [252, 182], [150, 356]];
  const SMALL_SPOTS = [[56, 300], [304, 300], [228, 420], [64, 420], [300, 400]];

  function countWaveKill(e) {
    if (!e.crisis) return;
    G.stats.waveKills++;
    const w = G.waveState.active;
    if (w && e.waveId === w.id) w.killed++;
  }

  /* 대폭발(66~78f): 흰 플래시 4프레임 · 금색 원형 충격파 2개 · 먼지 파편 65개 · 흔들림 9px · 전부 제거 */
  function tornadoExplode() {
    const s = G.sig, c0 = s.cam0;
    s.exploded = true;
    let total = 0;
    const n = s.captured.length;
    const sp = pickSpread(s.captured);
    let bi = 0, si = 0, timeN = 0;
    for (let i = 0; i < n; i++) {
      const e = s.captured[i];
      if (e.dead) continue;
      const dmg = 240 + ((i * 131 + 37) % 640);
      total += dmg;
      if (sp.big.has(i)) {
        const spot = BIG_SPOTS[bi % 3]; bi++;
        addFloater(c0.x + spot[0], c0.y + spot[1], dmg + '!', 'dmg');
        timeN++;
        if (timeN <= 3) {
          const add = 2 + ((i * 3) % 6) * 0.5;
          G.timeLeft = Math.min(360, G.timeLeft + add);
          addFloater(c0.x + spot[0] + 2, c0.y + spot[1] + 40, '+' + add.toFixed(1) + 's', 'time');
        }
      } else if (sp.small.has(i) && si < SMALL_SPOTS.length) {
        const spot = SMALL_SPOTS[si]; si++;
        addFloater(c0.x + spot[0], c0.y + spot[1], dmg + '!', 'dmg2');
      }
      e.dead = true; G.kills++; G.stats.sigKills++;
      countWaveKill(e);
      G.coins += 4;
      burstDebris(c0.x + e.sx, c0.y + e.sy, 4, ['#ffcc3c', '#ffec82', '#fffcd6', '#9ad4ff'], 190, 200);
      burstSparks(c0.x + e.sx, c0.y + e.sy, 4, 1, 230, ['#ffffff', '#bff0ff', '#8fd4ff', '#ffe680']);
    }
    for (const t of s.capTrash) {
      if (t.cleaned) continue;
      t.cleaned = true; G.cleaned++; G.coins += 1;
      burstSparks(c0.x + t.sx, c0.y + t.sy, 3, 1, 160, ['#ffffff', '#bff0ff', '#8fd4ff']);
    }
    // 금색 원형 충격파 2개 (동심원 링 2겹씩, 방사형 광선 없음)
    addShock(c0.x + s.cx, c0.y + s.cy, { r0: 26, r1: 250, rays: 0, rings: 2, dur: 0.48 });
    addShock(c0.x + s.cx, c0.y + s.cy, { r0: 10, r1: 140, rays: 0, rings: 2, dur: 0.34 });
    // 먼지 파편 65개
    for (let i = 0; i < 65; i++) {
      const a = rand(0, Math.PI * 2), spd = rand(90, 360);
      addParticle({ kind: 'dust', x: c0.x + s.cx + Math.cos(a) * rand(6, 30), y: c0.y + s.cy + Math.sin(a) * rand(6, 30),
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd * 0.7 - 40, g: -20, drag: 1.8,
        life: rand(0.3, 0.7), size: rand(6, 14), color: ['#e8f4ff', '#cfe9ff', '#ffffff', '#ffe9a0'][i % 4] });
    }
    burstSparks(c0.x + s.cx, c0.y + s.cy, 36, 1, 380, ['#ffffff', '#bfe8ff', '#7fd0ff', '#ffe680']);
    if (total > 0) addFloater(c0.x + 180, c0.y + 292, fmtComma(total) + '!', 'bomb');
    G.trauma = 1;                                   // 흔들림 9px
    G.flash = 0.30; G.flashColor = '#ffffff'; G.flashDecay = 4.5;   // 흰 플래시 4프레임
    if (global.CLEANERA) global.CLEANERA.explosion();
    s.captured = []; s.capTrash = [];
  }

  function spawnSpiralParticle(s) {
    const a = rand(0, Math.PI * 2), rr = rand(60, 190), lift = rand(0, 30);
    const x = s.cx + Math.cos(a) * rr, y = s.cy + Math.sin(a) * rr * 0.4 - lift;
    const w = screenToWorld(x, y);
    const inward = 0.55 + Math.random() * 0.5;
    addParticle({ kind: 'spark', x: w.x, y: w.y, vx: -Math.sin(a) * 150 * inward - Math.cos(a) * 90, vy: Math.cos(a) * 90 * inward - 60,
      g: 0, drag: 0.9, life: rand(0.25, 0.5), size: rand(1.5, 3), color: ['#ffffff', '#bfe8ff', '#ffe680', '#8fd4ff'][(Math.random() * 4) | 0] });
  }

  function updateTornado(realDt) {
    const s = G.sig;
    s.t += realDt;
    if (s.t < TOR.PREP) {
      // 0~8f 발동 준비: 밝기 0.75→1.15, 플레이어 주변 60px 흰색 섬광, 수렴 먼지
      s.bright = lerp(0.75, 1.15, clamp(s.t / TOR.PREP, 0, 1));
      const p0 = worldToScreen(G.player.x, G.player.y);
      for (let k = 0; k < 2; k++) {
        const a = rand(0, Math.PI * 2), r = rand(60, 110);
        const px = p0.x + Math.cos(a) * r, py = p0.y + Math.sin(a) * r;
        const w = screenToWorld(px, py);
        addParticle({ kind: 'spark', x: w.x, y: w.y, vx: (p0.x - px) * 5 + Math.cos(a + 1.5) * 60, vy: (p0.y - py) * 5 + Math.sin(a + 1.5) * 60,
          g: 0, drag: 0.8, life: 0.16, size: 2, color: k ? '#bfe8ff' : '#ffec82' });
      }
      return;
    }
    if (!s.burst) {
      s.burst = true;
      // 9~25f 소용돌이 생성: 바닥 먼지 입자 35개
      const c0 = tornadoCenter(s.t);
      s.cx = c0.x; s.cy = c0.y;
      for (let i = 0; i < 35; i++) {
        const a = rand(0, Math.PI * 2), rr = rand(20, 150);
        const w = screenToWorld(s.cx + Math.cos(a) * rr, s.cy + 200 + Math.sin(a) * rr * 0.28);
        addParticle({ kind: 'dust', x: w.x, y: w.y, vx: -Math.cos(a) * rand(20, 70), vy: rand(-60, -18), g: -10, drag: 1.3,
          life: rand(0.3, 0.6), size: rand(8, 18), color: '#c8e6ff' });
      }
      G.trauma = Math.max(G.trauma, 0.3);
    }
    const growK = clamp((s.t - TOR.PREP) / (TOR.GROW - TOR.PREP), 0, 1);
    s.grow = easeOut(growK);
    const c = tornadoCenter(s.t);
    s.cx = c.x; s.cy = c.y; s.R = 172 * s.grow;
    s.bright = s.t < TOR.GROW ? lerp(1.15, 1.0, growK) : 1.0;
    // 카메라 줌: 1.0 → 1.12 (9~25f) 유지, 1.12 → 1.0 (79~102f)
    if (s.t < TOR.GROW) G.camZoom = lerp(1.0, 1.12, easeOut(growK));
    else if (s.t < TOR.BURST) G.camZoom = 1.12;
    else G.camZoom = lerp(1.12, 1.0, clamp((s.t - TOR.BURST) / (TOR.END - TOR.BURST), 0, 1));

    if (s.t < TOR.SUCK) {
      // 26~65f 흡입: 적은 원형으로 분산돼 각자 다른 궤적으로 빨려 들어간다
      captureForTornado();
      updateTornadoCaptured();
      // 나선형 입자 50개
      s.spiralAcc += realDt * 52;
      while (s.spiralAcc >= 1) { s.spiralAcc -= 1; spawnSpiralParticle(s); }
      if (Math.random() < 0.5) {
        const ww = screenToWorld(s.cx + rand(-70, 70), s.cy + 196 + rand(-10, 12));
        addParticle({ kind: 'dust', x: ww.x, y: ww.y, vx: rand(-90, 90), vy: rand(-34, -6), g: -10, drag: 1.2,
          life: rand(0.3, 0.6), size: rand(10, 18), color: '#c8e6ff' });
      }
    } else {
      if (!s.exploded) tornadoExplode();
      // 79~102f 청소 완료: 금색 반짝이 30개
      if (s.t < TOR.END - 0.12) {
        s.sparkAcc += realDt * 62;
        while (s.sparkAcc >= 1) {
          s.sparkAcc -= 1;
          const a = rand(0, Math.PI * 2), rr = rand(20, 190), w = screenToWorld(s.cx + Math.cos(a) * rr, s.cy + Math.sin(a) * rr * 0.55);
          addParticle({ kind: 'spark', x: w.x, y: w.y, vx: rand(-20, 20), vy: rand(-70, -20), g: 40, drag: 0.8,
            life: rand(0.25, 0.45), size: rand(2, 3.5), color: Math.random() < 0.5 ? '#ffe680' : '#fff6c0' });
        }
      }
      if (!s.bannerShown && s.t >= TOR.BURST) {
        s.bannerShown = true;
        showBanner('PERFECT CLEAN!', 1.35, { tone: 'cyan' });
        if (global.CLEANERA) global.CLEANERA.banner();
      }
    }
    s.fade = s.t >= TOR.SUCK ? clamp(1 - (s.t - TOR.SUCK) / (TOR.END - TOR.SUCK), 0, 1) : 1;
    if (s.t >= TOR.END) { s.active = false; G.timeScale = 1; G.camZoom = 1; G.camLocked = false; }
  }

  /* ---------------- 불도저 (1.6초 = 96프레임) ---------------- */
  const DOZER_BLADE_K = 0.94;   // PNG 폭 기준 밀판 앞면 위치

  function addPileSlot(o) {
    const s = G.sig, i = s.pileCount++;
    const ang = i * 2.399963;
    const rr = Math.min(1, Math.sqrt((i + 0.5) / 40));
    o.slotX = 8 + (Math.cos(ang) * rr * 0.5 + 0.5) * 44;   // 밀판 앞 8~52px
    o.slotY = -56 + (Math.sin(ang) * rr + 0.5) * 104 + (i % 3) * 2;
    o.slotI = i;
  }

  /* 밀판이 지나간(bladeX 이하) 적·쓰레기만 흡수해 밀판 앞에 쌓는다 */
  function captureForDozer(bladeX) {
    const s = G.sig, c0 = s.cam0;
    const reach = bladeX + 6;
    for (const e of G.enemies) {
      if (e.captured || e.dead) continue;
      const sx = e.x - c0.x, sy = e.y - c0.y;
      if (sx < -30 || sx > 395 || sy < -30 || sy > 670) continue;
      if (sx > reach) continue;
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
      if (sx > reach) continue;
      t.captured = true; t.capKind = 'dozer';
      t.sx0 = sx; t.sy0 = sy; t.capT = s.t;
      addPileSlot(t);
      s.capTrash.push(t);
      G.stats.sigCaptured++;
    }
  }

  function updateDozerPile(bladeX) {
    const s = G.sig;
    const all = s.captured.concat(s.capTrash);
    for (let i = 0; i < all.length; i++) {
      const o = all[i];
      const u = Math.max(0, s.t - o.capT);
      const k = easeOut(clamp(u / 0.16, 0, 1));
      const wob = Math.sin(s.t * 26 + o.slotI * 1.7) * 2.2 * k;
      const tx = bladeX + o.slotX + wob;
      const ty = s.dozerY - 26 + o.slotY + Math.cos(s.t * 22 + o.slotI) * 2.0 * k;
      o.sx = lerp(o.sx0, tx, k);
      o.sy = lerp(o.sy0, ty, k);
    }
  }

  /* 최종 충격(76~85f): 마지막 적·쓰레기 제거 · 금색 충격파 1회 · 흔들림 8px · 흰 플래시 3프레임 */
  function dozerSweepOff() {
    const s = G.sig, c0 = s.cam0;
    const bladeX = s.dozerX + s.dozerW * DOZER_BLADE_K;
    s.swept = true; s.sweepT = s.t;
    let total = 0;
    const n = s.captured.length;
    const sp = pickSpread(s.captured, 'sy');
    let bi = 0, si = 0, timeN = 0;
    for (let i = 0; i < n; i++) {
      const e = s.captured[i];
      if (e.dead) continue;
      const dmg = 240 + ((i * 157 + 51) % 640);
      total += dmg;
      if (sp.big.has(i)) {
        const spot = BIG_SPOTS[bi % 3]; bi++;
        addFloater(c0.x + spot[0], c0.y + spot[1] - 20, dmg + '!', 'dmg');
        timeN++;
        if (timeN <= 3) {
          const add = 2 + ((i * 3) % 6) * 0.5;
          G.timeLeft = Math.min(360, G.timeLeft + add);
          addFloater(c0.x + spot[0] + 2, c0.y + spot[1] + 20, '+' + add.toFixed(1) + 's', 'time');
        }
      } else if (sp.small.has(i) && si < SMALL_SPOTS.length) {
        const spot = SMALL_SPOTS[si]; si++;
        addFloater(c0.x + spot[0], c0.y + spot[1] - 12, dmg + '!', 'dmg2');
      }
      e.dead = true; G.kills++; G.stats.sigKills++;
      countWaveKill(e);
      G.coins += 4;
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
    // 금색 충격파 1회
    addShock(c0.x + Math.min(340, Math.max(30, bladeX - 40)), c0.y + s.dozerY - 40, { r0: 20, r1: 170, rays: 0, rings: 2, dur: 0.36 });
    burstSparks(c0.x + bladeX - 30, c0.y + s.dozerY - 40, 24, 1, 300, ['#fffcd6', '#ffec82', '#ffcc3c', '#e88e14']);
    if (total > 0) addFloater(c0.x + 180, c0.y + 292, fmtComma(total) + '!', 'bomb');
    showBanner('CLEAN SWEEP!', 1.35, { tone: 'gold' });
    G.trauma = 0.94; G.flash = 0.26; G.flashColor = '#ffffff'; G.flashDecay = 4.5;
    if (global.CLEANERA) { global.CLEANERA.explosion(); global.CLEANERA.banner(); }
    s.captured = []; s.capTrash = [];
  }

  function updateDozer(realDt) {
    const s = G.sig;
    s.t += realDt;
    const w = s.dozerW, h = s.dozerH;

    // 0~10f 시동: 바닥 그림자 먼저 등장, 차체는 아직 화면 밖
    if (s.t < DOZ.PREP) {
      s.shadowAlpha = clamp(s.t / 0.12, 0, 1);
      s.dozerX = -(w * 0.85 + 4);
      s.dozerScale = 0.85;
      for (let k = 0; k < 2; k++) {
        const ww = screenToWorld(rand(0, 46), rand(s.dozerY - 10, s.dozerY + 14));
        addParticle({ kind: 'dust', x: ww.x, y: ww.y, vx: rand(120, 240), vy: rand(-26, 6), g: -10, drag: 1.4,
          life: rand(0.25, 0.45), size: rand(8, 16), color: '#b9b1a0' });
      }
      return;
    }
    s.shadowAlpha = 1;
    // 11~75f 돌진·전면 청소: 왼쪽 밖 → 오른쪽(밀판이 화면 오른쪽 끝에 닿는 76f까지)
    const xEnd = W - w * DOZER_BLADE_K;
    if (s.t < DOZ.SWEEP) {
      const k = clamp((s.t - DOZ.PREP) / (DOZ.SWEEP - DOZ.PREP), 0, 1);
      s.dozerX = lerp(-(w * 0.85 + 4), xEnd, k);
    } else {
      // 86~96f 퇴장: 오른쪽 밖으로 빠르게 빠져나간다
      const k = clamp((s.t - DOZ.SWEEP) / (DOZ.END - DOZ.SWEEP), 0, 1);
      s.dozerX = lerp(xEnd, W + 30, k);
    }
    // 돌진 구간(11~28f) 스케일 0.85→1.0
    s.dozerScale = lerp(0.85, 1.0, easeOut(clamp((s.t - DOZ.PREP) / (DOZ.RUSH - DOZ.PREP), 0, 1)));
    // 바퀴 회전 속도 상승
    s.wheelRot += realDt * (6 + 30 * clamp((s.t - DOZ.PREP) / (DOZ.SWEEP - DOZ.PREP), 0, 1));
    const sc = s.dozerScale;
    const curW = w * sc, curH = h * sc;
    const bladeX = s.dozerX + curW * DOZER_BLADE_K;
    const scl = (h * sc) / 177;   // PNG 좌표 → 화면 배율

    // 타이어 자국 (0.6초 유지) — 뒤·앞 바퀴 중심
    s.trackAcc += realDt;
    if (s.trackAcc >= 0.03 && s.t < DOZ.IMPACT) {
      s.trackAcc = 0;
      const wy = s.dozerY - curH + 6 + 146 * scl;
      s.tracks.push({ x: s.dozerX + 52 * scl, y: wy, t: 0, life: 0.6 });
      s.tracks.push({ x: s.dozerX + 151 * scl, y: wy, t: 0, life: 0.6 });
      if (s.tracks.length > 120) s.tracks.splice(0, s.tracks.length - 120);
    }
    // 지나간 자리 깨끗한 띠 (0.5초 유지 — 충격 뒤부터 페이드)
    if (bladeX > 10) {
      if (!s.band) s.band = { x0: 0, x1: 0, y: s.dozerY - 40, t: 0, life: 0.5 };
      s.band.x1 = Math.max(s.band.x1, Math.min(W, bladeX));
      s.band.x0 = Math.max(0, s.dozerX + curW * 0.12);
    }

    // 밀판이 지나간 적·쓰레기 흡수 → 밀판 앞에 쌓기
    if (s.t < DOZ.SWEEP) captureForDozer(bladeX);
    updateDozerPile(bladeX);

    // 바퀴 뒤 먼지 구름 + 밀판 잔불티
    for (let k2 = 0; k2 < 2; k2++) {
      const ww = screenToWorld(s.dozerX + rand(-8, 44) * sc, s.dozerY + rand(-36, 6));
      addParticle({ kind: 'dust', x: ww.x, y: ww.y, vx: rand(-110, -20), vy: rand(-40, 8), g: -14, drag: 1.4,
        life: rand(0.3, 0.55), size: rand(9, 17), color: k2 % 2 ? '#b9b1a0' : '#9ea3a8' });
    }
    if (Math.random() < 0.7) {
      const ww = screenToWorld(bladeX - 4, s.dozerY - 40 + rand(-46, 40));
      addParticle({ kind: 'spark', x: ww.x, y: ww.y, vx: rand(100, 300), vy: rand(-150, -20), g: 420, drag: 1.2,
        life: rand(0.14, 0.28), size: 2, color: Math.random() < 0.5 ? '#fffcd6' : '#ffcc3c' });
    }
    // 진행 방향 흔들림 (작게)
    G.trauma = Math.max(G.trauma, 0.30);
    // 76f 최종 충격
    if (!s.swept && s.t >= DOZ.SWEEP) dozerSweepOff();
    // 96f 종료
    if (s.t >= DOZ.END) { s.active = false; G.timeScale = 1; G.camLocked = false; s.dozerGone = true; }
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

    let vx = 0, vy = 0;
    if (p.dashT > 0) {
      p.dashT -= dt;
      vx = p.dashDx * 290; vy = p.dashDy * 290;
      p.face = Math.atan2(p.dashDy, p.dashDx);
      p.trail.push({ x: p.x, y: p.y, dir: p.dir, t: 0.18 });
    } else if (inp.len > 0.12) {
      const spd = p.speed * (p.atk.active ? 0.76 : 1) * (sigActive ? 0.72 : 1);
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
    p.dir = dirFromAngle(p.face);

    for (const tr of p.trail) tr.t -= dt;
    p.trail = p.trail.filter(function (tr) { return tr.t > 0; });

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
      if (!a.active && attackHeld) startSwing();
    }
  }

  function dirFromAngle(a) {
    const c = Math.cos(a), s = Math.sin(a);
    if (Math.abs(c) >= Math.abs(s) * 0.9) return c >= 0 ? 'right' : 'left';
    return s >= 0 ? 'down' : 'up';
  }

  /* ------------------------------------------------------------------ 업데이트: 행인 (보행·무단투기·오토바이) + 위기 웨이브 적 */
  function updateCrisisLitterer(e, dt) {
    const p = G.player, b = G.map.bounds;
    if (e.stun > 0) { e.stun -= dt; return; }
    e.walkT += dt * e.spd / 5;
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    e.face = dx >= 0 ? 1 : -1; e.dirX = e.face;
    if (d > 60) {
      // 플레이어 쪽으로 적극 접근
      e.x += dx / d * e.spd * dt; e.y += dy / d * e.spd * dt;
    } else {
      // 가까워지면 주위를 맴돌며 쓰레기를 던진다
      e.x += -dy / d * e.strDir * 16 * dt; e.y += dx / d * e.strDir * 16 * dt;
    }
    e.x = clamp(e.x, b.x0 + 8, b.x1 - 8); e.y = clamp(e.y, b.y0 + 10, b.y1 - 6);
    e.throwT -= dt;
    if (e.throwT <= 0) {
      e.throwT = rand(1.3, 1.9) / (G.litterMul || 1);
      const tx = clamp(p.x + rand(-28, 28), 20, W - 20), ty = clamp(p.y + rand(10, 40), 40, H - 8);
      const keys = ['bag', 'can', 'box'], key = keys[(Math.random() * 3) | 0], img = G.S.trash[key];
      if (img) {
        e.tossT = 0.36; e.recent = 4.0;
        G.litterFx.push({ key: key, img: img, x0: e.x, y0: e.y - 18, x1: tx, y1: ty, t: 0, dur: 0.36, dirX: e.face >= 0 ? 1 : -1, land: false });
      }
    }
  }

  function updateCrisisBiker(e, dt) {
    if (e.stun > 0) { e.stun -= dt; return; }
    const p = G.player, b = G.map.bounds;
    e.walkT += dt * 18;
    const want = Math.atan2(p.y - e.y, p.x - e.x);
    e.ang = e.ang == null ? want : e.ang + angDiff(want, e.ang) * Math.min(1, dt * 2.0);
    e.age += dt;
    const sp = e.spd * Math.min(1, 0.45 + e.age * 1.5);
    e.x += Math.cos(e.ang) * sp * dt; e.y += Math.sin(e.ang) * sp * dt;
    e.face = Math.cos(e.ang) >= 0 ? 1 : -1; e.dirX = e.face;
    if (e.x < b.x0 + 12) { e.x = b.x0 + 12; e.ang = Math.PI - e.ang; }
    if (e.x > b.x1 - 12) { e.x = b.x1 - 12; e.ang = Math.PI - e.ang; }
    if (e.y < b.y0 + 12) { e.y = b.y0 + 12; e.ang = -e.ang; }
    if (e.y > b.y1 - 12) { e.y = b.y1 - 12; e.ang = -e.ang; }
  }

  function updatePedestrians(dt) {
    const p = G.player, list = G.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead || e.captured) continue;
      if (e.flash > 0) e.flash -= dt;
      if (e.hitCd > 0) e.hitCd -= dt;
      if (e.recent > 0) e.recent -= dt;

      // 넉백
      if (e.kx) {
        e.x += e.kx * dt;
        e.kx *= Math.exp(-6 * dt);
        if (Math.abs(e.kx) < 4) e.kx = 0;
      }

      if (e.crisis) {
        // 위기 웨이브: 적극 접근·방해 (평상시 행인과 완전히 다른 AI)
        if (e.role === 'biker') updateCrisisBiker(e, dt); else updateCrisisLitterer(e, dt);
      } else {
        e.walkT += dt * (e.pat === 'bike' ? 16 : e.spd / 5.5);
        if (e.stun > 0) {
          e.stun -= dt;
        } else {
          // 자기 갈 길을 간다 (좌→우 / 우→좌)
          e.dirX = e.face >= 0 ? 1 : -1;
          e.x += e.dirX * e.spd * dt;
          e.y += (e.laneY - e.y) * Math.min(1, dt * 5);
          // 무단투기: 일정 간격으로 발밑에 쓰레기를 툭 버린다 (위기 중엔 1.4배 자주)
          if (e.litterer) {
            e.litterT -= dt;
            if (e.litterT <= 0) {
              e.litterT = rand(2.5, 3.5) / (G.litterMul || 1);
              dropLitter(e);
            }
          }
        }
      }
      // 오토바이 충돌: 잠깐 튕겨나가고 HP가 깎인다
      if (e.pat === 'bike') {
        const dd = Math.hypot(p.x - e.x, p.y - e.y);
        if (dd < e.r + 9 && e.hitCd <= 0) {
          e.hitCd = 1.2;
          if (p.invuln <= 0 && !G.sig.active) {
            hurtPlayer(e.dmg || 8);
            const ang = Math.atan2(p.y - e.y, p.x - e.x);
            p.x += Math.cos(ang) * 18; p.y += Math.sin(ang) * 18;
            resolveCollision(p, p.r);
            e.stun = 0.5; e.kx = -e.dirX * 90;
          }
        }
      }
      // 화면 밖으로 나가면 퇴장 (평상시 행인만 — 위기 적은 플레이어를 쫓는다)
      if (!e.crisis && (e.x < -46 || e.x > W + 46)) e.dead = true;
    }
    // 행인끼리 살짝 겹치면 좌우로 비켜선다 (오토바이는 간격을 더 넓게)
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dead || a.captured) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dead || b.captured) continue;
        const bike = a.pat === 'bike' || b.pat === 'bike';
        const dy = b.y - a.y;
        if (Math.abs(dy) > (bike ? 8 : 4)) continue;
        const dx = b.x - a.x, min = bike ? 50 : 22;
        if (Math.abs(dx) < min) {
          const push = (min - Math.abs(dx)) * 0.5 * (dx >= 0 ? 1 : -1);
          a.x -= push * 0.6; b.x += push * 0.6;
        }
      }
    }
    G.enemies = list.filter(function (e) { return !e.dead; });
  }

  /* ------------------------------------------------------------------ 위기 웨이브 (오염 폭주) */
  function randInt(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }

  function countWaveAlive(id) {
    let n = 0;
    for (const e of G.enemies) if (e.waveId === id && !e.dead && !e.captured) n++;
    return n;
  }

  function spawnWaveEnemy(role, w) {
    const b = G.map.bounds, p = G.player;
    let key, x, y, dirX = 1;
    if (role === 'litterer') {
      const walkKeys = G.map.enemyKeys.filter(function (k) { const d = DEF[G.regionKey][k]; return d.pat === 'walk' && d.litter >= 0.7; });
      key = walkKeys.length ? walkKeys[(Math.random() * walkKeys.length) | 0] : 'litterer';
      // 화면 가장자리(맵 테두리)에서 등장
      const side = (Math.random() * 4) | 0;
      if (side === 0) { x = b.x0 + 8; y = rand(b.y0 + 20, b.y1 - 12); }
      else if (side === 1) { x = b.x1 - 8; y = rand(b.y0 + 20, b.y1 - 12); }
      else if (side === 2) { x = rand(b.x0 + 16, b.x1 - 16); y = b.y0 + 12; }
      else { x = rand(b.x0 + 16, b.x1 - 16); y = b.y1 - 8; }
      dirX = x < p.x ? 1 : -1;
    } else {
      const bikeKeys = G.map.enemyKeys.filter(function (k) { return DEF[G.regionKey][k].pat === 'bike'; });
      key = bikeKeys.length ? bikeKeys[(Math.random() * bikeKeys.length) | 0] : 'biker';
      const left = Math.random() < 0.5;
      x = left ? b.x0 + 10 : b.x1 - 10;
      y = rand(b.y0 + 30, b.y1 - 24);
      dirX = left ? 1 : -1;
    }
    const e = makePed(key, x, y, dirX, y);
    if (!e) return null;
    e.crisis = true; e.role = role; e.waveId = w.id;
    e.litterT = 999; e.litterer = false; e.recent = 0;
    if (role === 'litterer') {
      e.spd = rand(46, 60);
      e.throwT = rand(0.5, 1.1);
      e.strDir = Math.random() < 0.5 ? 1 : -1;
      e.dmg = 0;
    } else {
      e.spd = rand(92, 120);
      e.dmg = 12;
      e.ang = Math.atan2(p.y - y, p.x - x);
      e.age = 0; e.hitCd = 0; e.stun = 0; e.kx = 0;
    }
    return e;
  }

  function startWave(spec, isPollution) {
    const ws = G.waveState;
    if (ws.active) return null;
    const nL = randInt(spec.litterers[0], spec.litterers[1]);
    const nB = randInt(spec.bikers[0], spec.bikers[1]);
    const w = { id: ++ws.seq, kind: spec.kind, name: spec.name, t: 0, dur: spec.dur, total: nL + nB,
      killed: 0, alive: nL + nB, isPollution: !!isPollution, reward: spec.reward, surge: spec.surge };
    ws.active = w; ws.lastKind = spec.kind;
    for (let i = 0; i < nL; i++) spawnWaveEnemy('litterer', w);
    for (let i = 0; i < nB; i++) spawnWaveEnemy('biker', w);
    showBanner('오염 폭주!', 1.5, { tone: 'red', sub: (isPollution ? '오염도 85% 돌파' : spec.name) + ' · 무리 ' + (nL + nB) + '명 돌입!' });
    G.trauma = Math.min(1, Math.max(G.trauma, 0.5));
    if (global.CLEANERA) global.CLEANERA.wave();
    ws.history.push({ kind: spec.kind, start: Math.round(G.elapsed * 10) / 10, total: nL + nB });
    return w;
  }

  /* 오염도 보너스 감소: 쓰레기 n개를 연출과 함께 치운다 */
  function reduceTrash(n) {
    let removed = 0;
    for (let i = G.trash.length - 1; i >= 0 && removed < n; i--) {
      const t = G.trash[i];
      if (t.cleaned || t.captured) continue;
      t.cleaned = true; removed++;
      burstSparks(t.x, t.y - 6, 3, 1, 120, ['#ffffff', '#bfe8ff', '#ffe680']);
    }
    return removed;
  }

  function waveCleared(w) {
    const ws = G.waveState;
    const rw = w.reward;
    const removed = reduceTrash(rw.clean);
    G.coins += rw.coins;
    G.timeLeft = Math.min(360, G.timeLeft + rw.time);
    addCombo(rw.combo);
    ws.cleared++; ws.active = null; ws.pollCool = POLL_WAVE_COOLDOWN;
    G.stats.wavesCleared++;
    G.litterMul = 1;
    showBanner('WAVE CLEAR!', 1.5, { tone: 'green', sub: '오염도 -' + Math.round(removed / POLLUTION_MAX * 100) + '% · +' + rw.coins + '코인 · +' + rw.combo + '콤보' });
    if (global.CLEANERA) global.CLEANERA.waveClear();
    burstSparks(G.player.x, G.player.y - 20, 30, 1, 260, ['#ffffff', '#ffe680', '#b8ff86', '#ffec82']);
    G.trauma = Math.min(1, Math.max(G.trauma, 0.4));
  }

  function surgePollution(n) {
    let added = 0;
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 12; tries++) {
        const x = rand(24, W - 24), y = rand(40, H - 14);
        if (hitsFountain(x, y, 12)) continue;
        spawnTrashAt(x, y); added++; break;
      }
    }
    return added;
  }

  function waveFailed(w) {
    const ws = G.waveState;
    // 남은 위기 무리는 도망가고 오염도가 급증한다
    for (const e of G.enemies) {
      if (e.waveId === w.id && !e.dead && !e.captured) {
        e.dead = true;
        burstDebris(e.x, e.y - 10, 5, ['#7a6a5a', '#b9b2a0', '#5a5a5a'], 80, 160);
      }
    }
    ws.failed++; ws.active = null; ws.pollCool = POLL_WAVE_COOLDOWN;
    G.stats.wavesFailed++;
    G.litterMul = 1;
    const add = surgePollution(w.surge);
    showBanner('오염 급증!', 1.4, { tone: 'red', sub: '무리를 놓쳤어요 · 쓰레기 +' + add });
    G.trauma = Math.min(1, Math.max(G.trauma, 0.7));
    if (global.CLEANERA) global.CLEANERA.hurt();
    if (G.trash.length >= POLLUTION_MAX) endGame(false, 'pollution');
  }

  /* 시간 트리거(35/60/100/130/150초) + 오염도 85% 이상 즉시 트리거 */
  function updateWaves(dt) {
    const ws = G.waveState;
    if (ws.pollCool > 0) ws.pollCool = Math.max(0, ws.pollCool - dt);
    if (!ws.active) {
      const next = WAVE_SCHEDULE[ws.idx];
      if (next && G.elapsed >= next.at) { ws.idx++; startWave(next, false); }
      else if (G.trash.length / POLLUTION_MAX >= POLL_CRISIS && ws.pollCool <= 0) startWave(POLL_WAVE, true);
    } else {
      const w = ws.active;
      w.t += dt;
      const alive = countWaveAlive(w.id);
      w.alive = alive;
      if (alive === 0) waveCleared(w);
      else if (w.t >= w.dur) waveFailed(w);
    }
    G.litterMul = ws.active ? 1.4 : 1;
  }

  function dropLitter(e) {
    const keys = ['bag', 'can', 'box'];
    const key = keys[(Math.random() * keys.length) | 0];
    const img = G.S.trash[key];
    if (!img) return;
    const dirX = e.dirX || (e.face >= 0 ? 1 : -1);
    const x0 = e.x + dirX * 8, y0 = e.y - 18;
    const x1 = clamp(e.x + dirX * rand(6, 16) + rand(-4, 4), 16, W - 16);
    const y1 = clamp(e.y + rand(2, 10), 40, H - 10);
    e.tossT = 0.36; e.recent = 4.0;
    G.litterFx.push({ key: key, img: img, x0: x0, y0: y0, x1: x1, y1: y1, t: 0, dur: 0.36, dirX: dirX, land: false });
  }

  function updateLitterFx(dt) {
    for (const f of G.litterFx) {
      f.t += dt;
      if (!f.land && f.t >= f.dur) {
        f.land = true;
        if (G.phase === 'play') {
          G.stats.littered++;
          spawnTrashAt(f.x1, f.y1, f.key);
          // 작게 톡 떨어지는 먼지
          burstDebris(f.x1, f.y1 - 2, 3, ['#d9d4c4', '#b9b2a0'], 50, 160);
          if (G.trash.length >= POLLUTION_MAX) endGame(false, 'pollution');
        }
      }
    }
    G.litterFx = G.litterFx.filter(function (f) { return f.t < f.dur + 0.12; });
  }

  function throwProj() { /* v0.3: 위기 웨이브 무단투기범의 투척은 litterFx 로 처리한다 */ }
  function updateProjs(dt) { G.projs.length = 0; }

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

  function updateEffects(realDt) {
    for (const pa of G.particles) {
      pa.t += realDt;
      pa.x += pa.vx * realDt; pa.y += pa.vy * realDt;
      if (pa.g) pa.vy += pa.g * realDt;
      if (pa.drag) { const k = Math.exp(-pa.drag * realDt); pa.vx *= k; pa.vy *= k; }
    }
    G.particles = G.particles.filter(function (pa) { return pa.t < pa.life; });
    for (const f of G.floaters) {
      f.t += realDt;
      f.x += f.vx * realDt; f.y += (f.vy * (1 - Math.min(1, f.t / f.life))) * realDt;
    }
    G.floaters = G.floaters.filter(function (f) { return f.t < f.life; });
    for (const s of G.slashes) s.t += realDt;
    G.slashes = G.slashes.filter(function (s) { return s.t < s.dur; });
    for (const s of G.shocks) s.t += realDt;
    G.shocks = G.shocks.filter(function (s) { return s.t < s.dur; });
    if (G.banner) { G.banner.t += realDt; if (G.banner.t > G.banner.life) G.banner = null; }
    if (G.flash > 0) { G.flash = Math.max(0, G.flash - realDt * G.flashDecay); if (G.flash === 0) G.flashDecay = 1.2; }
    // 필살기 바닥 데칼: 타이어 자국 0.6초 · 깨끗한 띠 0.5초(충격 뒤부터 페이드)
    if (G.sig) {
      if (G.sig.tracks && G.sig.tracks.length) {
        for (const tk of G.sig.tracks) tk.t += realDt;
        G.sig.tracks = G.sig.tracks.filter(function (tk) { return tk.t < tk.life; });
      }
      if (G.sig.band && G.sig.swept) {
        G.sig.band.t += realDt;
        if (G.sig.band.t >= G.sig.band.life) G.sig.band = null;
      }
    }
    if (G.broomGhosts.length) {
      for (const gh of G.broomGhosts) gh.t += realDt;
      G.broomGhosts = G.broomGhosts.filter(function (gh) { return gh.t < gh.life; });
    }
    G.trauma = Math.max(0, G.trauma - 1.6 * realDt);
    const sh = SHAKE_MAX * G.trauma * G.trauma * (G.trauma > 0.02 ? 1 : 0);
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

    const s = G.sig;
    if (s.active && s.slowT > 0) {
      s.slowT -= realDt;
      if (s.slowT <= 0) G.timeScale = 1;
    }

    let dt = realDt * G.timeScale;
    if (G.hitstop > 0) {
      G.hitstop -= realDt;
      if (G.hitstop < 0) G.hitstop = 0;
      dt = 0;
      updateEffects(realDt);
    }

    if (dt > 0) {
      if (s.active) {
        updatePlayer(dt);
        if (s.type === 'tornado') updateTornado(realDt); else updateDozer(realDt);
        updatePedestrians(dt);
      } else {
        updatePlayer(dt);
        updatePedestrians(dt);
        // 새 행인 등장 — 평상시 12명 이하 유지
        G.spawnTimer -= dt;
        if (G.spawnTimer <= 0) {
          G.spawnTimer = Math.max(0.55, 1.0 - G.waveState.idx * 0.08);
          let active = 0;
          for (const e of G.enemies) if (!e.captured && !e.crisis) active++;
          if (active < MAX_PEDS) spawnFromEdge(false);
        }
        updateWaves(dt);
        if (G.combo > 0) {
          G.comboTimer -= dt;
          if (G.comboTimer <= 0) { G.combo = 0; G.gauge = 0; G.readyChimed = false; }
        }
        G.timeLeft -= dt;
        if (G.timeLeft <= 0) {
          G.timeLeft = 0;
          if (G.hp > 0) endGame(true, 'time');
        }
      }
      updateLitterFx(dt);
      updateProjs(dt);
      updatePickups(dt);
      if (G.comboPop > 0) G.comboPop -= realDt;

      if (!G.camLocked) {
        const p = G.player;
        const tx = clamp(p.x - W / 2, 0, G.map.W - W);
        const ty = clamp(p.y - H * 0.52, 0, G.map.H - H);
        const k = 1 - Math.exp(-8 * dt);
        G.cam.x += (tx - G.cam.x) * k;
        G.cam.y += (ty - G.cam.y) * k;
      }
      if (G.hitstop <= 0) updateEffects(realDt);
      G.enemies = G.enemies.filter(function (e) { return !e.dead; });
      G.trash = G.trash.filter(function (t) { return !t.cleaned; });
    }

    // 오염 경고(75% 이상): 경고 상태 + 주기적 경보음
    const polR = G.trash.length / POLLUTION_MAX;
    G.pollWarn = polR >= POLL_WARN;
    if (G.pollWarn) {
      G.alarmCd -= realDt;
      if (G.alarmCd <= 0) {
        G.alarmCd = 1.15; G.alarmCount++; G.stats.alarms++;
        if (global.CLEANERA) global.CLEANERA.alarm();
      }
    } else { G.alarmCd = 0; }
  }

  /* ------------------------------------------------------------------ 입력: 포인터 */
  function inRect(px, py, r) { return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h; }
  function dist2(px, py, cx, cy) { const dx = px - cx, dy = py - cy; return dx * dx + dy * dy; }

  const ptrs = {};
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
    if (dist2(x, y, UI.sig.x, UI.sig.y) <= 32 * 32) {
      ptrs[id] = 'sig';
      fireSignature();
      return;
    }
    if (dist2(x, y, UI.atk.x, UI.atk.y) <= 40 * 40) {
      ptrs[id] = 'atk'; G.input.ptrAtk++;
      return;
    }
    const zx = clamp(x, 0, W), zy = clamp(y, 0, H);
    if (zy > 290 && zx < 200) {
      const ax = clamp(x, -140, 152), ay = clamp(y, 360, 606);
      ptrs[id] = 'joy';
      G.input.joy.active = true; G.input.joy.ax = ax; G.input.joy.ay = ay;
      G.input.joy.kx = x; G.input.joy.ky = y; G.input.joy.x = 0; G.input.joy.y = 0;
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
    if (G.input.keys[code]) return;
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
      x = clamp(x, b.x0 + 14, b.x1 - 14); y = clamp(y, b.y0 + 14, b.y1 - 14);
      if (Math.hypot(x - G.player.x, y - G.player.y) < 34) x = clamp(x + 40, b.x0 + 14, b.x1 - 14);
      const key = pickKey();
      const lane = { y: y };
      const e = spawnPed(key, lane, 1, x);
      if (e) { e.litterT = 99; out.push(e); }
    }
    return out.length;
  }
  function spawnTrashBurst(n) {
    n = n || 20;
    for (let i = 0; i < n; i++) {
      const b = G.map.bounds;
      spawnTrashAt(rand(b.x0 + 12, b.x1 - 12), rand(b.y0 + 14, b.y1 - 8));
    }
    return G.trash.length;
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

  /* 위기 웨이브 전체 처치(테스트 훅) — 남은 위기 적을 모두 빗자루로 잡은 것으로 처리 */
  function killWave() {
    const w = G.waveState.active;
    if (!w) return 0;
    let n = 0;
    for (const e of G.enemies) {
      if (e.waveId === w.id && !e.dead && !e.captured) { defeatCrisis(e, 1.5, n === 0); n++; }
    }
    return n;
  }

  global.CLEANER = {
    W: W, H: H, UI: UI,
    state: G,
    POLLUTION_MAX: POLLUTION_MAX, CLEAN_GOAL: CLEAN_GOAL,
    POLL_WARN: POLL_WARN, POLL_CRISIS: POLL_CRISIS, SHAKE_MAX: SHAKE_MAX,
    WAVE_SCHEDULE: WAVE_SCHEDULE, POLL_WAVE: POLL_WAVE, TOR: TOR, DOZ: DOZ,
    start: startGame,
    toHome: function () { G.phase = 'home'; G.sig.active = false; G.timeScale = 1; G.camLocked = false; G.camZoom = 1; },
    pause: function () { if (G.phase === 'play') G.phase = 'pause'; },
    resume: function () { if (G.phase === 'pause') G.phase = 'play'; },
    toggleSig: toggleSig,
    setSigType: function (t) { G.sigType = t === 'bulldozer' ? 'bulldozer' : 'tornado'; G.home.sig = G.sigType; },
    setRegion: function (k) { G.home.region = k === 'street' ? 'street' : 'park'; },
    fireSignature: fireSignature,
    setCombo: setCombo,
    addCombo: addCombo,
    killWave: killWave,
    spawnBurst: spawnBurst,
    spawnTrashBurst: spawnTrashBurst,
    enemiesInView: enemiesInView,
    trashInView: trashInView,
    pollutionPct: pollutionPct,
    freeze: function (b) { G.frozen = !!b; },
    pointerDown: pointerDown, pointerMove: pointerMove, pointerUp: pointerUp, pointerCancelAll: pointerCancelAll,
    keyDown: keyDown, keyUp: keyUp,
    update: update,
    killAllOnScreen: function () { for (const e of G.enemies) if (!e.captured) { e.recent = 3; catchPed(e, 'broom', 1.5, false); } }
  };
})(window);
