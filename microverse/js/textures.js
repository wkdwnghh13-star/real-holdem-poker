/* MICROVERSE — 절차적 텍스처 (외부 이미지 파일 0, 전부 canvas로 생성) */
(function () {
  'use strict';
  var MV = (window.MV = window.MV || {});

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function mkCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function tex(canvas, srgb) {
    var t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    var px = !!(window.MV && MV.PIXEL);
    t.magFilter = px ? THREE.NearestFilter : THREE.LinearFilter;   // 픽셀 룩 옵션에서만 텍셀 또렷
    t.minFilter = THREE.LinearMipmapLinearFilter;
    if (srgb !== false) t.encoding = THREE.sRGBEncoding;
    t.anisotropy = px ? 1 : 4;
    t.needsUpdate = true;
    return t;
  }
  /* 타일링 가능한(가장자리 랩) 원형 블롭 */
  function blob(ctx, W, H, x, y, r, col, alpha) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) {
      var px = x + ox * W, py = y + oy * H;
      if (px + r < 0 || px - r > W || py + r < 0 || py - r > H) continue;
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function hexToRgb(h) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  function rgba(h, a) { var c = hexToRgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

  /* ─────────── 이끼 지형 텍스처 ─────────── */
  function makeMoss() {
    var W = 512, H = 512, c = mkCanvas(W, H), x = c.getContext('2d'), r = rng(1337);
    x.fillStyle = '#2c5a34'; x.fillRect(0, 0, W, H);
    var pal = ['#153a2a', '#23512f', '#3a7a3c', '#4f9240', '#66a648', '#1c4a40', '#3f6f2a', '#7db64d', '#0f3126'];
    for (var i = 0; i < 520; i++) {
      blob(x, W, H, r() * W, r() * H, 10 + r() * 46, rgba(pal[(r() * pal.length) | 0], 1), 0.16 + r() * 0.30);
    }
    /* 솔잎·이끼결 디테일 */
    for (i = 0; i < 2600; i++) {
      var px = r() * W, py = r() * H, a = 0.06 + r() * 0.16, len = 1 + r() * 4, ang = r() * Math.PI;
      x.strokeStyle = r() < 0.55 ? 'rgba(170,220,110,' + a + ')' : 'rgba(6,26,18,' + (a + 0.08) + ')';
      x.lineWidth = 0.7 + r() * 1.0;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len); x.stroke();
    }
    /* 작은 이끼 꽃·포자(황금 점) */
    for (i = 0; i < 60; i++) {
      blob(x, W, H, r() * W, r() * H, 3 + r() * 5, '#f0d070', 0.35 + r() * 0.35);
    }
    var t = tex(c);
    t.repeat.set(21, 21);
    return t;
  }

  /* ─────────── 바위 텍스처 ─────────── */
  function makeRock() {
    var W = 256, H = 256, c = mkCanvas(W, H), x = c.getContext('2d'), r = rng(4242);
    x.fillStyle = '#565c5a'; x.fillRect(0, 0, W, H);
    var pal = ['#3a403f', '#6a716d', '#7d8580', '#4a514c', '#2e3532', '#8b938c'];
    for (var i = 0; i < 130; i++) blob(x, W, H, r() * W, r() * H, 8 + r() * 34, rgba(pal[(r() * pal.length) | 0], 1), 0.25 + r() * 0.35);
    for (i = 0; i < 70; i++) blob(x, W, H, r() * W, r() * H, 8 + r() * 26, rgba(['#3f7a3a', '#5c9842', '#2d5a3c'][(r() * 3) | 0], 1), 0.25 + r() * 0.3);
    /* 균열 */
    x.strokeStyle = 'rgba(14,18,18,.5)'; x.lineWidth = 1.2;
    for (i = 0; i < 16; i++) {
      var px = r() * W, py = r() * H, ang = r() * 6.28;
      x.beginPath(); x.moveTo(px, py);
      for (var k = 0; k < 5; k++) { ang += (r() - 0.5) * 1.2; px += Math.cos(ang) * (6 + r() * 12); py += Math.sin(ang) * (6 + r() * 12); x.lineTo(px, py); }
      x.stroke();
    }
    for (i = 0; i < 900; i++) { x.fillStyle = r() < 0.5 ? 'rgba(210,220,200,.07)' : 'rgba(0,0,0,.12)'; x.fillRect(r() * W, r() * H, 1.5, 1.5); }
    return tex(c);
  }

  /* ─────────── 나무껍질 텍스처 ─────────── */
  function makeBark() {
    var W = 256, H = 512, c = mkCanvas(W, H), x = c.getContext('2d'), r = rng(777);
    x.fillStyle = '#4a3324'; x.fillRect(0, 0, W, H);
    var pal = ['#2e1f15', '#5d412c', '#755338', '#3a281b', '#8a6644', '#241811'];
    for (var i = 0; i < 240; i++) {
      var px = r() * W, w = 2 + r() * 10, col = pal[(r() * pal.length) | 0];
      x.globalAlpha = 0.35 + r() * 0.5;
      x.fillStyle = col;
      var y0 = r() * H, hh = 40 + r() * 220;
      for (var oy = -1; oy <= 1; oy++) {
        x.beginPath();
        x.ellipse(px, y0 + oy * H, w, hh, (r() - 0.5) * 0.08, 0, Math.PI * 2);
        x.fill();
      }
    }
    x.globalAlpha = 1;
    for (i = 0; i < 40; i++) blob(x, W, H, r() * W, r() * H, 8 + r() * 20, '#4f8a3e', 0.22 + r() * 0.2);
    for (i = 0; i < 1400; i++) { x.fillStyle = r() < 0.5 ? 'rgba(200,170,120,.08)' : 'rgba(0,0,0,.16)'; x.fillRect(r() * W, r() * H, 1.4, 3 + r() * 6); }
    var t = tex(c); t.repeat.set(2, 2);
    return t;
  }

  /* ─────────── 잎사귀 텍스처 (RGBA, 잎 모양 알파) ─────────── */
  function makeLeaf(variant) {
    var W = 256, H = 512, c = mkCanvas(W, H), x = c.getContext('2d'), r = rng(900 + variant * 37);
    x.clearRect(0, 0, W, H);
    /* 잎 실루엣: 밑동(128,505) → 끝(128,8) */
    var half = [
      [128, 505], [70, 470], [30, 380], [26, 280], [48, 170], [86, 80], [128, 8],
      [170, 80], [208, 170], [230, 280], [226, 380], [186, 470]
    ];
    function leafPath(scale) {
      x.beginPath();
      var s = scale || 1;
      for (var i = 0; i < half.length; i++) {
        var px = 128 + (half[i][0] - 128) * s, py = 256 + (half[i][1] - 256) * s;
        if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
      }
      x.closePath();
    }
    var palG = [
      ['#144a2c', '#2d7d3d', '#63b148', '#c8d860'],
      ['#0f4436', '#1f7a5a', '#4fae62', '#a9dc7a'],
      ['#3a5a1c', '#6b8a2c', '#b0a83c', '#f0d060']
    ][variant % 3];
    var g = x.createLinearGradient(0, 512, 0, 0);
    g.addColorStop(0, palG[0]); g.addColorStop(0.45, palG[1]); g.addColorStop(0.82, palG[2]); g.addColorStop(1, palG[3]);
    leafPath(0.985); x.fillStyle = g; x.fill();
    /* 좌우 반쪽 명암 */
    x.save(); leafPath(0.985); x.clip();
    var g2 = x.createLinearGradient(0, 0, 256, 0);
    g2.addColorStop(0, 'rgba(0,20,10,.34)'); g2.addColorStop(0.5, 'rgba(255,255,255,.06)'); g2.addColorStop(1, 'rgba(0,20,10,.26)');
    x.fillStyle = g2; x.fillRect(0, 0, 256, 512);
    /* 얼룩 */
    for (var i = 0; i < 26; i++) blob(x, 9999, 9999, 40 + r() * 176, 40 + r() * 430, 14 + r() * 30, r() < 0.5 ? '#0d3a26' : '#d4e070', 0.12 + r() * 0.14);
    /* 잎맥: 중앙 + 곁맥 */
    x.strokeStyle = 'rgba(226,236,150,.85)'; x.lineWidth = 5; x.lineCap = 'round';
    x.beginPath(); x.moveTo(128, 500); x.quadraticCurveTo(124, 260, 128, 22); x.stroke();
    x.lineWidth = 2.6; x.strokeStyle = 'rgba(214,230,140,.62)';
    for (var k = 0; k < 8; k++) {
      var y0 = 455 - k * 52, y1 = y0 - 60, wid = 26 + Math.sin((k + 0.6) / 8 * Math.PI) * 78;
      x.beginPath(); x.moveTo(127, y0); x.quadraticCurveTo(127 - wid * 0.6, y0 - 24, 127 - wid, y1); x.stroke();
      x.beginPath(); x.moveTo(129, y0); x.quadraticCurveTo(129 + wid * 0.6, y0 - 24, 129 + wid, y1); x.stroke();
    }
    /* 잔잔한 광택 점 */
    for (i = 0; i < 40; i++) { x.fillStyle = 'rgba(255,255,220,.10)'; x.fillRect(40 + r() * 176, 60 + r() * 400, 2, 2); }
    x.restore();
    /* 외곽선 */
    leafPath(0.99); x.strokeStyle = 'rgba(10,40,24,.4)'; x.lineWidth = 3; x.stroke();
    var t = tex(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  /* ─────────── 버섯 갓 텍스처 + 발광맵 ─────────── */
  function makeMushroom(kind) {
    // kind 0: 보랏빛 갓 + 청록 발광 점 / 1: 청록 갓 + 호박색 점 / 2: 호박 갓 + 연금 점
    var W = 256, H = 256, c = mkCanvas(W, H), x = c.getContext('2d'), r = rng(50 + kind * 101);
    var gmap = mkCanvas(W, H), gx = gmap.getContext('2d');
    var base = [
      ['#2a1e5c', '#4a2f8e', '#7a4fc0', '#c8a0ff'],
      ['#0f3a44', '#17606a', '#2e9a8f', '#9ff0d0'],
      ['#5a2a10', '#8a4a14', '#c07a22', '#ffd27a']
    ][kind % 3];
    var glowC = ['#5ff2ff', '#ffc24a', '#ffe9a8'][kind % 3];
    var g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, base[2]); g.addColorStop(0.5, base[1]); g.addColorStop(1, base[0]);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    gx.fillStyle = '#000'; gx.fillRect(0, 0, W, H);
    for (var i = 0; i < 90; i++) blob(x, W, H, r() * W, r() * H, 8 + r() * 30, rgba(r() < 0.5 ? base[3] : base[0], 1), 0.14 + r() * 0.22);
    /* 갓 무늬(주름) */
    x.strokeStyle = 'rgba(255,255,255,.06)'; x.lineWidth = 1.2;
    for (i = 0; i < 40; i++) {
      var px = r() * W, py = r() * H;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - 0.5) * 60, py + r() * 80); x.stroke();
    }
    /* 점무늬 (발광) */
    var spots = [];
    for (i = 0; i < 26; i++) {
      var sx = r() * W, sy = 18 + r() * (H - 60), sr = 4 + r() * 15;
      if (spots.some(function (s) { return Math.hypot(s[0] - sx, s[1] - sy) < s[2] + sr + 8; })) continue;
      spots.push([sx, sy, sr]);
      blob(x, W, H, sx, sy, sr * 1.3, '#fff0d0', 0.85);
      blob(gx, W, H, sx, sy, sr * 1.7, glowC, 0.95);
      blob(gx, W, H, sx, sy, sr * 0.8, '#ffffff', 0.95);
    }
    var out = { map: tex(c), glow: tex(gmap) };
    return out;
  }

  /* 버섯 기둥 */
  function makeStem() {
    var W = 128, H = 256, c = mkCanvas(W, H), x = c.getContext('2d'), r = rng(311);
    var g = x.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#8c8068'); g.addColorStop(0.45, '#e6dcc0'); g.addColorStop(1, '#8a7f68');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (var i = 0; i < 90; i++) {
      x.strokeStyle = r() < 0.5 ? 'rgba(90,80,60,.22)' : 'rgba(255,250,230,.18)';
      x.lineWidth = 1 + r() * 2;
      var px = r() * W, py = r() * H, hh = 20 + r() * 80;
      x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + (r() - 0.5) * 6, py + hh / 2, px + (r() - 0.5) * 8, py + hh); x.stroke();
    }
    for (i = 0; i < 24; i++) blob(x, W, H, r() * W, r() * H, 6 + r() * 18, '#7a8a5a', 0.15 + r() * 0.15);
    return tex(c);
  }

  /* ─────────── 빛무리 스프라이트 ─────────── */
  function makeGlow() {
    var S = 128, c = mkCanvas(S, S), x = c.getContext('2d');
    var g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,255,255,.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
  }

  /* ─────────── 유리(문명 흔적) 텍스처 ─────────── */
  function makeGlass() {
    var S = 128, c = mkCanvas(S, S), x = c.getContext('2d'), r = rng(88);
    x.fillStyle = '#8fe8d8'; x.fillRect(0, 0, S, S);
    for (var i = 0; i < 40; i++) {
      x.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,.35)' : 'rgba(20,90,90,.25)';
      x.lineWidth = 1 + r() * 2;
      x.beginPath(); x.moveTo(r() * S, r() * S); x.lineTo(r() * S, r() * S); x.stroke();
    }
    return tex(c);
  }
  /* 장난감 플라스틱: 빨강·노랑·파랑 줄무늬 */
  function makeToy() {
    var S = 128, c = mkCanvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#c8322a'; x.fillRect(0, 0, S, S);
    x.fillStyle = '#e8c23a'; x.fillRect(0, 40, S, 14); x.fillRect(0, 84, S, 10);
    x.fillStyle = '#2a5a9a'; x.fillRect(0, 56, S, 8);
    return tex(c);
  }
  /* 나무결(떨어진 잎/통나무 단면) */
  function makeWoodCut() {
    var S = 128, c = mkCanvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#c8a468'; x.fillRect(0, 0, S, S);
    for (var i = 0; i < 14; i++) {
      x.strokeStyle = 'rgba(110,70,30,.35)'; x.lineWidth = 1 + (i % 3);
      x.beginPath(); x.arc(S / 2, S / 2, 4 + i * 4.5, 0, Math.PI * 2); x.stroke();
    }
    return tex(c);
  }

  /* ─────────── 버섯 아가미 텍스처 (방사형 주름) ─────────── */
  function makeGills() {
    var S = 512, c = mkCanvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#b8a888'; x.fillRect(0, 0, S, S);
    /* 중심에서 바깥으로 방사하는 주름: 위에서 본 원판 */
    x.translate(S / 2, S / 2);
    for (var i = 0; i < 150; i++) {
      var a = (i / 150) * Math.PI * 2 + (i % 3) * 0.004;
      var wdt = (i % 4 === 0) ? 3.2 : 1.6;
      x.strokeStyle = (i % 2) ? 'rgba(70,55,35,.55)' : 'rgba(245,238,215,.5)';
      x.lineWidth = wdt;
      x.beginPath(); x.moveTo(Math.cos(a) * S * 0.10, Math.sin(a) * S * 0.10);
      x.lineTo(Math.cos(a) * S * 0.5, Math.sin(a) * S * 0.5); x.stroke();
    }
    var g = x.createRadialGradient(0, 0, S * 0.05, 0, 0, S * 0.5);
    g.addColorStop(0, 'rgba(240,225,190,.35)'); g.addColorStop(0.7, 'rgba(150,130,95,0)'); g.addColorStop(1, 'rgba(30,20,10,.4)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, S * 0.5, 0, Math.PI * 2); x.fill();
    var t = tex(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  var cache = null;
  MV.getTextures = function () {
    if (cache) return cache;
    cache = {
      moss: makeMoss(),
      rock: makeRock(),
      bark: makeBark(),
      leaf: [makeLeaf(0), makeLeaf(1), makeLeaf(2)],
      mush: [makeMushroom(0), makeMushroom(1), makeMushroom(2)],
      stem: makeStem(),
      glow: makeGlow(),
      glass: makeGlass(),
      toy: makeToy(),
      woodCut: makeWoodCut(),
      gills: makeGills()
    };
    return cache;
  };

  /* ═══════════ AI 실사 텍스처 (assets/tex/*.jpg — 알베도/노멀/러프니스/발광) ═══════════ */
  var AI_ROOT = 'assets/tex/';
  MV.aiTex = {};
  MV._aiWaiters = [];
  MV.aiLoaded = false;
  MV.AI_KEYS = {
    moss: { glow: false }, bark: { glow: false }, rock: { glow: false }, stem: { glow: false },
    chitin: { glow: false }, leaf: { glow: false }, cap0: { glow: true }, cap1: { glow: true }, cap2: { glow: true }
  };
  function aiLoadOne(loader, url, srgb, cb) {
    loader.load(url, function (t) {
      t.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = 4;
      t.needsUpdate = true;
      cb(t);
    }, undefined, function () { cb(null); });
  }
  function aiFlush(key) {
    for (var i = 0; i < MV._aiWaiters.length; i++) {
      var w = MV._aiWaiters[i];
      if (w.key === key && !w.applied) {
        w.applied = true;
        try { w.fn(MV.aiTex[key]); } catch (e) { console.warn('aiTex apply failed', key, e); }
      }
    }
  }
  MV.onAITex = function (key, fn) {
    var rec = MV.aiTex[key];
    if (rec && rec.ready) { try { fn(rec); } catch (e) { console.warn(e); } return; }
    MV._aiWaiters.push({ key: key, fn: fn, applied: !!(rec && rec.ready) });
  };
  MV.aiRepeat = function (t, rx, ry, rot) {
    var c = t.clone();
    c.needsUpdate = true;
    c.wrapS = c.wrapT = THREE.RepeatWrapping;
    c.repeat.set(rx, ry === undefined ? rx : ry);
    if (rot) { c.rotation = rot; }
    return c;
  };
  /* 재질에 AI 텍스처 적용(알베도·노멀·러프니스·발광). opt: {repeat, normalScale, rough(false|true), roughMul, color, glow} */
  MV.applyAI = function (mat, key, opt) {
    opt = opt || {};
    MV.onAITex(key, function (t) {
      if (!t.ready) return;
      var rp = opt.repeat, rx, ry;
      if (typeof rp === 'number') { rx = ry = rp; }
      else if (rp && rp.length) { rx = rp[0]; ry = rp[1]; }
      else if (mat.map && mat.map.repeat) { rx = mat.map.repeat.x; ry = mat.map.repeat.y; }
      else { rx = ry = 1; }
      var rot = opt.rotation || (mat.map && mat.map.rotation) || 0;
      var ns = opt.normalScale === undefined ? 1.0 : opt.normalScale;
      mat.map = MV.aiRepeat(t.albedo, rx, ry, rot);
      if (t.normal) { mat.normalMap = MV.aiRepeat(t.normal, rx, ry, rot); mat.normalScale.set(ns, ns); }
      if (t.rough && opt.rough !== false) { mat.roughnessMap = MV.aiRepeat(t.rough, rx, ry, rot); mat.roughness = opt.roughMul === undefined ? 1.0 : opt.roughMul; }
      if (t.glow && opt.glow) mat.emissiveMap = MV.aiRepeat(t.glow, rx, ry, rot);
      if (opt.color !== undefined && opt.color !== null) mat.color.set(opt.color);
      if (mat.envMapIntensity !== undefined) mat.envMapIntensity = opt.envI === undefined ? 0.6 : opt.envI;
      mat.needsUpdate = true;
    });
  };
  MV.loadAITextures = function (done) {
    var loader = new THREE.TextureLoader();
    /* file:// (더블클릭 실행)에서도 이미지가 차단되지 않도록 crossorigin 을 요구하지 않음 */
    if (loader.setCrossOrigin) loader.setCrossOrigin('');
    var keys = Object.keys(MV.AI_KEYS);
    var total = 0, doneCount = 0, finished = false;
    function texUrl(name) {
      /* file:// (더블클릭 실행)에서는 로컬 이미지가 taint 되므로 미리 묶어 둔 data URL 사용 */
      if (location.protocol === 'file:' && window.MV_TEXDATA && window.MV_TEXDATA[name]) return window.MV_TEXDATA[name];
      return AI_ROOT + name + '.jpg';
    }
    function tick() {
      doneCount++;
      if (doneCount >= total && !finished) {
        finished = true;
        MV.aiLoaded = true;
        keys.forEach(aiFlush);
        if (done) done();
      }
    }
    keys.forEach(function (k) {
      var def = MV.AI_KEYS[k];
      var rec = MV.aiTex[k] = { ready: false, albedo: null, normal: null, rough: null, glow: null };
      var mate = ['albedo', 'normal', 'rough'].concat(def.glow ? ['glow'] : []);
      var left = mate.length;
      function one() { if (--left === 0) { rec.ready = !!(rec.albedo && rec.normal); if (rec.ready) aiFlush(k); } }
      total += mate.length;
      aiLoadOne(loader, texUrl(k + '_albedo'), true, function (t) { rec.albedo = t; one(); tick(); });
      aiLoadOne(loader, texUrl(k + '_normal'), false, function (t) { rec.normal = t; one(); tick(); });
      aiLoadOne(loader, texUrl(k + '_rough'), false, function (t) { rec.rough = t; one(); tick(); });
      if (def.glow) aiLoadOne(loader, texUrl(k + '_glow'), true, function (t) { rec.glow = t; one(); tick(); });
    });
  };

  MV.rng = rng;
  MV.hexToRgb = hexToRgb;
})();
