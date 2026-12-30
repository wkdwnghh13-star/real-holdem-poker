/* MICROVERSE v0.8.3 — 임시 웹 플레이 테스트판 (WebGL / three r128) · Traveler (리깅 + Idle/Walk/Run/Jump) · 이끼 숲 개편
   Honest WebGL playtest build: NOT an Unreal Engine 5.9 render.
   World data: world_spec.json (version 0.8.3, schemaVersion 8) — single source of truth.
   v0.8.3: 달리기 5.5 / 걷기 1.8 m/s(애니 배속 = 속도/보폭), HDRI 하늘 돔 + 빛줄기, 숲 밀도(고사리·풀·이끼·덤불·바위·나무 수백 그루), 버섯 갓·아가미 개편.
   v0.8.2: player{characterId:'traveler', characters[{id, glb, nativeHeightM, nativeCentered, clips{idle,walk,run,jump}}]}.
           GLB 내장 4클립(30fps) + crossFade 전환 + 보폭↔속도 동기화(timeScale = 속도 / nativeSpeedMps) + 접지 그림자 블롭.
           glb 가 비어 있으면 요청 없이 26파츠 절차 탐험가(폴백) 그대로.
   UE coordinate system: Z-up, cm. Three.js: Y-up, m.  Mapping: THREE(x, z, y) = UE(x, y, z)/100. */
(function () {
  'use strict';
  var DEG = Math.PI / 180, TAU = Math.PI * 2;
  var $ = function (id) { return document.getElementById(id); };
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function C01(arr) { return new THREE.Color().setRGB(arr[0], arr[1], arr[2]).convertSRGBToLinear(); }
  function V(x, y, z) { return new THREE.Vector3(x, z, y); } // UE(x,y,z) m -> THREE
  function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
  function dampAngle(cur, target, lambda, dt) { return cur + wrapAngle(target - cur) * (1 - Math.exp(-lambda * dt)); }

  var SAVE_KEY = 'mavor_web_save_v070';
  var RESET_CONFIRM_MS = 6000;
  var CAPSULE_HALF = 0.88, CAPSULE_RADIUS = 0.34;
  // v0.8.3: 이동 속도 — 걷기 1.8 / 달리기 5.5 m/s (world_spec.json player.walkSpeedMps / sprintSpeedMps 가 있으면 그 값).
  //   애니 배속 = 현재 속도 / 클립 고유 속도(Walk 1.49 · Run 3.21 m/s → 1.21 / 1.71 배).
  var WALK_SPEED = 1.8, SPRINT_SPEED = 5.5, JUMP_VEL = 4.7, GRAVITY = 9.8;
  var EYE_HEIGHT = 1.55; // camera focus height above capsule centre is 0 (UE boom attaches to capsule)
  var CAM_DIST = 4.0, CAM_FOV = 70;

  var spec = null, scene, camera, renderer, sun, hemi, fill, skyMesh, skyUniforms, glowTex, barkTex, groundTex;
  var hills = [], mCaps = [], trunks = [], mushrooms = [], glowLights = [], glowSprites = [], pickups = [], plants = [];
  var charRig = null, ant = null, customChar = null, shadowBlob = null;
  var ready = false, started = false, paused = false, menuOpen = false, menuSel = 0, resetConfirmTime = -1e9, menuMsgTimer = 0;
  var lastFrame = 0, autosaveAcc = 0, hudCache = {};
  var keys = {}, jumpQueued = false, sprintToggle = false;
  var joy = { active: false, id: -1, cx: 0, cy: 0, r: 64, x: 0, y: 0 };
  var look = { id: -1, x: 0, y: 0, mouse: false };
  var toastTimer = 0;

  /* ── CC0 scan assets (Poly Haven, local cache in assets/) ── */
  var ASSET = { tex: {}, models: {}, alpha: {}, hdr: null, envRT: null, envMats: [], missing: [], tris: 0, draws: 0, perModel: {}, counts: {} };
  var waterMat = null, waterNormal = null, spores = null, sporeData = null, canopyMat = null;

  var state = null;
  function freshState() {
    return {
      pos: { x: 0, y: -4, z: 18.9 }, vel: { x: 0, y: 0, z: 0 },
      yaw: -95 * DEG, pitch: 12 * DEG, facing: -95 * DEG, grounded: true,
      survival: { temp: 36.8, water: 72, hunger: 64, tox: 0 },
      hotbar: [2, 5, 1, 0], selected: 1, codexMask: 0, lantern: true, seeds: 0,
      planted: [], collected: [], dayTime: 0,
      touchLook: 0.16, quality: 1, timeScale: 1, elapsed: 0, tickAcc: 0,
      anim: { phase: 0, blend: 0, gather: 0, land: 0, time: 0 },
      launchCd: 0, scanHeld: false, scanProgress: 0, scanTarget: -1
    };
  }

  /* ══════════════════════ procedural textures ══════════════════════ */
  function makeGlowTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,.55)');
    gr.addColorStop(0.45, 'rgba(255,255,255,.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    var t = new THREE.CanvasTexture(c); return t;
  }
  function makeGroundTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 256; var g = c.getContext('2d');
    g.fillStyle = '#334736'; g.fillRect(0, 0, 256, 256);
    var rng = mulberry32(1337), i;
    for (i = 0; i < 520; i++) {
      var x = rng() * 256, y = rng() * 256, r = 3 + rng() * 22;
      var t = rng(); g.fillStyle = t < 0.42 ? 'rgba(72,99,61,.35)' : (t < 0.78 ? 'rgba(38,56,44,.42)' : 'rgba(92,122,68,.26)');
      g.beginPath(); g.ellipse(x, y, r, r * (0.5 + rng() * 0.5), rng() * 3, 0, TAU); g.fill();
      if (x < 30) { g.beginPath(); g.ellipse(x + 256, y, r, r * .6, 0, 0, TAU); g.fill(); }
      if (y < 30) { g.beginPath(); g.ellipse(x, y + 256, r, r * .6, 0, 0, TAU); g.fill(); }
    }
    for (i = 0; i < 240; i++) { // moss speckles
      g.fillStyle = 'rgba(140,178,98,' + (0.05 + rng() * 0.12) + ')';
      g.fillRect(rng() * 256, rng() * 256, 1 + rng() * 2.5, 1 + rng() * 2.5);
    }
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; return t;
  }
  function makeBarkTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 256; var g = c.getContext('2d');
    g.fillStyle = '#5a4a36'; g.fillRect(0, 0, 256, 256);
    var rng = mulberry32(4242), i;
    for (i = 0; i < 380; i++) {
      var x = rng() * 256, w = 1 + rng() * 6;
      g.fillStyle = rng() < 0.5 ? 'rgba(40,30,20,' + (0.15 + rng() * 0.3) + ')' : 'rgba(120,98,70,' + (0.1 + rng() * 0.25) + ')';
      g.fillRect(x, 0, w, 256);
      g.fillStyle = 'rgba(30,24,16,.35)'; g.fillRect(x + w, (rng() * 256) | 0, 1.5, 20 + rng() * 70);
    }
    for (i = 0; i < 140; i++) { g.fillStyle = 'rgba(78,107,63,' + (0.08 + rng() * 0.22) + ')'; g.beginPath(); g.ellipse(rng() * 256, rng() * 256, 4 + rng() * 14, 3 + rng() * 10, rng() * 3, 0, TAU); g.fill(); }
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; return t;
  }

  /* ══════════════════════ CC0 scan assets (Poly Haven — local cache in assets/) ══════════════════════ */
  var SCAN_IDS = ['fern_02', 'grass_medium_01', 'grass_medium_02', 'shrub_02', 'rock_moss_set_01', 'rock_moss_set_02', 'dead_tree_trunk_02', 'tree_stump_01',
    'moss_01', 'nettle_plant', 'boulder_01', 'single_root'];   // v0.8.3: UE 와 같은 CC0 12종
  var ALPHA_IDS = ['fern_02', 'grass_medium_01', 'grass_medium_02', 'shrub_02', 'moss_01', 'nettle_plant'];

  function loadHDR(url) {
    return new Promise(function (res, rej) {
      new THREE.RGBELoader().load(url, function (t) { res(t); }, undefined, function () { rej(new Error('hdr ' + url)); });
    });
  }

  /* split a gltf scene into single meshes with their pivot moved to the base centre (y=0 at the bottom) */
  function extractParts(g) {
    g.updateMatrixWorld(true);
    var parts = {}, n = 0;
    g.traverse(function (o) {
      if (!o.isMesh) return;
      var geo = o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      geo.computeBoundingBox();
      var bb = geo.boundingBox;
      var cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
      geo.translate(-cx, -bb.min.y, -cz);
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      var size = bb.getSize(new THREE.Vector3());
      var mat = o.material;
      mat.envMapIntensity = 0.55;
      if (mat.map) mat.map.anisotropy = 4;
      var nm = (o.name || ('mesh' + n)).replace(/\s+/g, '_') + '_' + (n++);
      parts[nm] = { name: nm, geo: geo, mat: mat, size: size, tris: 0 };
    });
    return parts;
  }

  function loadAllAssets() {
    var jobs = [];
    var tl = new THREE.TextureLoader(), gl = new THREE.GLTFLoader();
    function tex(url, opts) {
      return new Promise(function (res, rej) {
        tl.load(url, function (t) { if (opts) for (var k in opts) t[k] = opts[k]; res(t); }, undefined, function () { rej(new Error('tex ' + url)); });
      });
    }
    SCAN_IDS.forEach(function (id) {
      jobs.push(new Promise(function (res, rej) {
        gl.load('assets/models/' + id + '/' + id + '_1k.gltf', res, undefined, function () { rej(new Error('gltf ' + id)); });
      }).then(function (g) { ASSET.models[id] = extractParts(g.scene); }).catch(function () { ASSET.missing.push(id); }));
    });
    ALPHA_IDS.forEach(function (id) {
      jobs.push(tex('assets/models/' + id + '/textures/' + id + '_alpha_1k.png').then(function (t) { ASSET.alpha[id] = t; }).catch(function () { ASSET.missing.push(id + ':alpha'); }));
    });
    [['groundDiff', 'assets/textures/ground/ground_diff.jpg', { encoding: THREE.sRGBEncoding }],
     ['groundNor', 'assets/textures/ground/ground_nor.jpg', null],
     ['groundArm', 'assets/textures/ground/ground_arm.jpg', null],
     ['barkDiff', 'assets/textures/bark/bark_diff.jpg', { encoding: THREE.sRGBEncoding }],
     ['barkNor', 'assets/textures/bark/bark_nor.jpg', null],
     ['barkArm', 'assets/textures/bark/bark_arm.jpg', null]
    ].forEach(function (d) {
      jobs.push(tex(d[1], d[2]).then(function (t) { ASSET.tex[d[0]] = t; }).catch(function () { ASSET.missing.push(d[0]); }));
    });
    jobs.push(loadHDR('assets/hdri/mossy_forest_2k.hdr').then(function (t) { ASSET.hdr = t; }).catch(function () { ASSET.missing.push('hdr'); return loadHDR('assets/hdri/mossy_forest_1k.hdr').then(function (t2) { ASSET.hdr = t2; }); }).catch(function () { ASSET.missing.push('hdr'); }));

    return Promise.all(jobs).then(function () {
      // vegetation: the Poly Haven gltf points alphaMode MASK at a jpg without alpha → wire the alpha png by hand
      ALPHA_IDS.forEach(function (id) {
        var parts = ASSET.models[id], at = ASSET.alpha[id];
        if (!parts || !at) return;
        at.flipY = false; at.wrapS = at.wrapT = THREE.ClampToEdgeWrapping;
        for (var k in parts) {
          var m = parts[k].mat;
          m.alphaMap = at; m.alphaTest = 0.42; m.transparent = false; m.depthWrite = true;
          m.side = THREE.DoubleSide; m.roughness = 0.92; m.metalness = 0; m.envMapIntensity = 0.6;
        }
      });
      SCAN_IDS.forEach(function (id) {
        var parts = ASSET.models[id]; if (!parts) return;
        for (var k in parts) {
          var p = parts[k];
          p.tris = Math.round(p.geo.index ? p.geo.index.count / 3 : p.geo.attributes.position.count / 3);
          if (p.mat.normalMap) p.mat.normalMap.anisotropy = 4;
        }
      });
    });
  }

  function setupEnvironment() {
    if (!ASSET.hdr) return;
    try {
      ASSET.hdr.mapping = THREE.EquirectangularReflectionMapping;
      var pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      var envRT = pmrem.fromEquirectangular(ASSET.hdr);
      scene.environment = envRT.texture;
      ASSET.envRT = envRT;
      pmrem.dispose();
      ASSET.hdr.encoding = THREE.LinearEncoding;
      try { ASSET.hdr.generateMipmaps = true; ASSET.hdr.minFilter = THREE.LinearMipmapLinearFilter; ASSET.hdr.magFilter = THREE.LinearFilter; ASSET.hdr.needsUpdate = true; } catch (e) {}
      if (skyUniforms) { skyUniforms.uHdr.value = ASSET.hdr; skyUniforms.uHdrOn.value = 1; }   // v0.8.3: HDRI 하늘 돔
    } catch (err) { ASSET.missing.push('pmrem'); }
  }

  function regEnv(mat, base) {
    mat.envMapIntensity = base;
    ASSET.envMats.push({ m: mat, base: base });
    return mat;
  }

  function prepTex(t, rx, ry) {
    if (!t) return null;
    var c = t.clone(); c.needsUpdate = true;
    c.wrapS = c.wrapT = THREE.RepeatWrapping;
    c.repeat.set(rx, ry === undefined ? rx : ry);
    c.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return c;
  }

  function latheProfile(pts, seg) {
    return new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), seg || 32);
  }

  function makeRingTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 256; var g = c.getContext('2d');
    g.fillStyle = '#6b543a'; g.fillRect(0, 0, 256, 256);
    var rng = mulberry32(777), r;
    for (r = 124; r > 6; r -= 2 + rng() * 5) {
      g.strokeStyle = rng() < 0.5 ? 'rgba(58,42,26,' + (0.25 + rng() * 0.35) + ')' : 'rgba(150,124,86,' + (0.12 + rng() * 0.25) + ')';
      g.lineWidth = 0.8 + rng() * 1.8; g.beginPath(); g.arc(128, 128, r, 0, TAU); g.stroke();
    }
    for (var i = 0; i < 26; i++) {
      var a = rng() * TAU, r0 = 18 + rng() * 40, r1 = 60 + rng() * 64;
      g.strokeStyle = 'rgba(30,20,12,' + (0.25 + rng() * 0.3) + ')'; g.lineWidth = 0.8 + rng() * 1.4;
      g.beginPath(); g.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0); g.lineTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1); g.stroke();
    }
    var gr = g.createRadialGradient(128, 128, 112, 128, 128, 128);
    gr.addColorStop(0, 'rgba(20,14,8,0)'); gr.addColorStop(1, 'rgba(20,14,8,0.8)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
  }

  var GILL_TEX = {};
  function hexRgb(hex) {
    var h = hex.replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function makeGillTexture(glowHex) {
    var SZ = 512, c = document.createElement('canvas'); c.width = c.height = SZ; var g = c.getContext('2d');
    var cx = SZ / 2, cy = SZ / 2, r = SZ / 2, rgb = hexRgb(glowHex);
    function col(k, w) {
      var R = Math.round(clamp((rgb[0] * (1 - w) + 255 * w) * k, 0, 255));
      var G = Math.round(clamp((rgb[1] * (1 - w) + 255 * w) * k, 0, 255));
      var B = Math.round(clamp((rgb[2] * (1 - w) + 255 * w) * k, 0, 255));
      return 'rgb(' + R + ',' + G + ',' + B + ')';
    }
    var gr = g.createRadialGradient(cx, cy, r * 0.02, cx, cy, r);
    gr.addColorStop(0.0, col(0.42, 0.10));
    gr.addColorStop(0.16, col(0.86, 0.16));
    gr.addColorStop(0.42, col(1.0, 0.10));
    gr.addColorStop(0.72, col(0.88, 0.02));
    gr.addColorStop(0.93, col(0.62, 0));
    gr.addColorStop(1.0, col(0.34, 0));
    g.fillStyle = gr; g.fillRect(0, 0, SZ, SZ);
    var N = 120;
    for (var i = 0; i < N; i++) {
      var a0 = (i / N) * TAU, a1 = ((i + 0.52) / N) * TAU;
      g.fillStyle = 'rgba(0,0,0,0.30)';
      g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, a0, a1); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(cx + Math.cos(a1) * r * 0.10, cy + Math.sin(a1) * r * 0.10);
      g.lineTo(cx + Math.cos(a1) * r * 0.99, cy + Math.sin(a1) * r * 0.99); g.stroke();
    }
    var vg = g.createRadialGradient(cx, cy, r * 0.78, cx, cy, r);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = vg; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
  }

  var GILL_RIB = {};
  function makeGillRibTexture(glowHex) {
    // v0.8.3: 갓 아랫면(원뿔 라테)용 방사형 주름 텍스처 — u = 둘레(주름 120장), v = 반지름(0 줄기 안쪽 → 1 갓 가장자리)
    var W = 1024, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; var g = c.getContext('2d');
    var rgb = hexRgb(glowHex);
    function col(k, w) {
      var R = Math.round(clamp((rgb[0] * (1 - w) + 255 * w) * k, 0, 255));
      var G = Math.round(clamp((rgb[1] * (1 - w) + 255 * w) * k, 0, 255));
      var B = Math.round(clamp((rgb[2] * (1 - w) + 255 * w) * k, 0, 255));
      return 'rgb(' + R + ',' + G + ',' + B + ')';
    }
    var gr = g.createLinearGradient(0, 0, 0, H);   // y=0(top) = v=1 = 바깥 가장자리
    gr.addColorStop(0.00, col(0.52, 0.02));
    gr.addColorStop(0.10, col(1.00, 0.16));
    gr.addColorStop(0.38, col(1.00, 0.10));
    gr.addColorStop(0.70, col(0.80, 0.04));
    gr.addColorStop(0.92, col(0.50, 0.00));
    gr.addColorStop(1.00, col(0.30, 0.00));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    var N = 120;
    for (var i = 0; i < N; i++) {
      var x0 = (i / N) * W, pw = W / N;
      // lamella plate: bright blade + dark groove
      var lg = g.createLinearGradient(x0, 0, x0 + pw, 0);
      lg.addColorStop(0.00, 'rgba(0,0,0,0.55)');
      lg.addColorStop(0.30, 'rgba(255,255,255,0.10)');
      lg.addColorStop(0.62, 'rgba(255,255,255,0.26)');
      lg.addColorStop(0.85, 'rgba(255,255,255,0.08)');
      lg.addColorStop(1.00, 'rgba(0,0,0,0.55)');
      g.fillStyle = lg; g.fillRect(x0, 0, pw + 1, H);
    }
    var vg = g.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, 'rgba(0,0,0,0.35)'); vg.addColorStop(0.35, 'rgba(0,0,0,0)');
    vg.addColorStop(0.85, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t;
  }

  /* ══════════════════════ renderer / scene ══════════════════════ */
  function setupRenderer() {
    var canvas = $('scene');
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(C(0x5c8672).getHex(), 0.0026);
    camera = new THREE.PerspectiveCamera(CAM_FOV, window.innerWidth / window.innerHeight, 0.15, 4200);

    glowTex = makeGlowTexture();
    groundTex = makeGroundTexture();
    barkTex = makeBarkTexture();
  }

  function buildSky() {
    // (published values of world_spec lighting.* drive the day/night curve in updateSun)
    skyUniforms = {
      uTop: { value: new THREE.Color('#4d8580') }, uHor: { value: new THREE.Color('#d9cf9c') },
      uGround: { value: new THREE.Color('#33463a') }, uSunDir: { value: new THREE.Vector3(0, 0.3, -1) },
      uSunCol: { value: new THREE.Color('#ffd9a0') }, uDay: { value: 1 }, uNight: { value: 0 },
      // v0.8.3: CC0 HDRI(mossy_forest) 하늘 돔 — 낮이면 HDRI, 밤이면 절차 그라디언트+별
      uHdr: { value: null }, uHdrOn: { value: 0 }, uSkyYaw: { value: 0.0 }, uHdrExp: { value: 0.62 },
      uFogCol: { value: new THREE.Color('#5c8672') }
    };
    var mat = new THREE.ShaderMaterial({
      uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: [
        'varying vec3 vDir; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uGround; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uDay; uniform float uNight;',
        'uniform sampler2D uHdr; uniform float uHdrOn; uniform float uSkyYaw; uniform float uHdrExp; uniform vec3 uFogCol;',
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }',
        'vec3 hdrSample(vec3 d){',
        '  vec2 uv; uv.y = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5;',
        '  uv.x = atan(d.z, d.x) / 6.2831853 + 0.5 + uSkyYaw;',
        '  return texture2D(uHdr, uv).rgb;',
        '}',
        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float h = d.y;',
        '  vec3 col = mix(uHor, uTop, pow(clamp(h,0.0,1.0), 0.55));',
        '  col = mix(col, uGround, clamp(-h*3.5,0.0,1.0));',
        '  float sd = max(dot(d, normalize(uSunDir)), 0.0);',
        '  col += uSunCol * (pow(sd, 1400.0)*4.0 + pow(sd, 40.0)*0.34 + pow(sd, 4.0)*0.12) * (0.2 + 0.8*uDay);',
        '  float star = step(0.9975, hash(floor(d.xz*260.0 + d.y*97.0))) * uNight * smoothstep(0.02, 0.3, h);',
        '  col += vec3(0.9,0.95,1.0) * star * 0.85;',
        '  if (uHdrOn > 0.5) {',
        '    vec3 hd = hdrSample(d) * uHdrExp * vec3(1.12, 1.02, 0.76);',
        '    hd = hd / (1.0 + hd);',
        '    hd = pow(max(hd, 0.0), vec3(0.4545));',
        '    float mist = smoothstep(0.30, 0.02, h);',
        '    hd = mix(hd, uFogCol, mist * 0.72);',
        '    hd = mix(hd, vec3(dot(hd, vec3(0.30, 0.52, 0.18))), 0.18);',
        '    col = mix(col, hd, uHdrOn * smoothstep(0.10, 0.55, uDay));',
        '  }',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'].join('\n')
    });
    skyMesh = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 16), mat);
    skyMesh.renderOrder = -10; skyMesh.frustumCulled = false;
    scene.add(skyMesh);

    sun = new THREE.DirectionalLight(C(0xffd096), 2.5);
    sun.position.set(-120, 160, 260); sun.target.position.set(0, 0, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -110; sun.shadow.camera.right = 110; sun.shadow.camera.top = 110; sun.shadow.camera.bottom = -110;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 900; sun.shadow.bias = -0.0009;
    scene.add(sun); scene.add(sun.target);

    hemi = new THREE.HemisphereLight(C(0xbfe6d6), C(0x1c2a16), 0.62);
    scene.add(hemi);
    scene.add(new THREE.AmbientLight(C(0x2b3a2e), 0.10));
    fill = new THREE.DirectionalLight(C(0x9fc3d8), 0.38);
    fill.position.set(60, 70, 140);
    scene.add(fill);
  }

  /* ══════════════════════ world geometry helpers ══════════════════════ */
  var GEO = {};
  function initGeo() {
    GEO.sphere = new THREE.SphereGeometry(0.5, 26, 16);
    GEO.sphereLo = new THREE.SphereGeometry(0.5, 14, 10);
    GEO.cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 20, 1);
    GEO.cylLo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1);
    GEO.cone = new THREE.ConeGeometry(0.5, 1, 14, 1);
    GEO.coneLo = new THREE.ConeGeometry(0.5, 1, 6, 1);
    GEO.box = new THREE.BoxGeometry(1, 1, 1);
  }
  function stdMat(hex, rough, emissive, emInt) {
    var m = new THREE.MeshStandardMaterial({ color: C(hex), roughness: rough === undefined ? 0.85 : rough, metalness: 0.0 });
    if (emissive) { m.emissive = C(emissive); m.emissiveIntensity = emInt || 1.0; }
    return m;
  }

  function computeHills() {
    var Rng = mulberry32(spec.mossHills.seed >>> 0);
    var h = spec.mossHills, out = [];
    for (var i = 0; i < h.attempts; i++) {
      var angle = h.angleRangeDeg[0] + Rng() * (h.angleRangeDeg[1] - h.angleRangeDeg[0]);
      var dist = h.distRangeM[0] + Rng() * (h.distRangeM[1] - h.distRangeM[0]);
      var Rm = h.radiusRangeM[0] + Rng() * (h.radiusRangeM[1] - h.radiusRangeM[0]);
      var Hm = Rm * h.heightFactor;
      var P = { x: dist * Math.cos(angle * DEG), y: dist * Math.sin(angle * DEG) };
      var nearLog = (Math.abs(P.x) - Rm < h.excludeLogHalfWidthM) && (P.y + Rm > h.excludeLogYMinM) && (P.y - Rm < h.excludeLogYMaxM);
      var dsx = P.x - h.excludeStartCenterM[0], dsy = P.y - h.excludeStartCenterM[1];
      var nearStart = Math.sqrt(dsx * dsx + dsy * dsy) < (Rm + h.excludeStartClearanceM);
      if (nearLog || nearStart) continue;
      var blocked = false;
      for (var m = 0; m < h.heroMushroomCount; m++) {
        var Mu = spec.mushrooms[m];
        var minDist = Mu.capRadius * h.stemClearanceFactor + Rm + h.stemClearanceExtraM;
        if (Math.hypot(P.x - Mu.x, P.y - Mu.y) < minDist) { blocked = true; break; }
      }
      if (blocked) continue;
      out.push({ x: P.x, y: P.y, R: Rm, H: Hm, tint: Rng() });
    }
    return out;
  }

  function buildTerrain() {
    var pal = spec.palette;
    var S = spec.ground.sizeM, SEG = 72;
    var geo = new THREE.PlaneGeometry(S, S, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    var cMoss = C('#6fa455'), cGrass = C('#3d6b42'), cDry = C('#776c48'), cWet = C('#25463c');   // v0.8.3: 이끼 숲 톤 (짙은 초록)
    var tmp = new THREE.Color();
    var fbm = (window.MV && MV.tex && MV.tex.fbm) ? MV.tex.fbm : function () { return 0.5; };
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var n1 = fbm(x * 0.006 + 3.1, z * 0.006 + 1.7, 7, 4);
      var n2 = fbm(x * 0.024 + 8.3, z * 0.024 + 2.2, 19, 4);
      var n3 = fbm(x * 0.09 + 1.3, z * 0.09 + 4.7, 31, 3);
      tmp.copy(cGrass).lerp(cMoss, clamp((n1 - 0.42) * 2.6, 0, 1));
      tmp.lerp(cDry, clamp((n2 - 0.52) * 2.2, 0, 1) * 0.45);
      var wet = 1 - clamp((Math.abs(z - spec.creek.centerYM) - spec.creek.widthM * 0.38) / 16, 0, 1);
      tmp.lerp(cWet, wet * 0.8);
      var k = 0.72 + 0.42 * n3 + 0.22 * (n2 - 0.5);
      col[i * 3] = tmp.r * k; col[i * 3 + 1] = tmp.g * k; col[i * 3 + 2] = tmp.b * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv2', new THREE.BufferAttribute(geo.attributes.uv.array.slice(), 2));

    var tDiff = prepTex(ASSET.tex.groundDiff, 260), tNor = prepTex(ASSET.tex.groundNor, 260), tArm = prepTex(ASSET.tex.groundArm, 260);
    var groundMat;
    if (tDiff) {
      groundMat = new THREE.MeshStandardMaterial({
        map: tDiff, normalMap: tNor, roughnessMap: tArm, aoMap: tArm, vertexColors: true,
        roughness: 1.0, metalness: 0.0, color: 0xffffff, normalScale: new THREE.Vector2(1.1, 1.1)
      });
    } else {
      var gTex = groundTex.clone(); gTex.needsUpdate = true; gTex.repeat.set(230, 230);
      groundMat = new THREE.MeshStandardMaterial({ color: C(pal.ground), map: gTex, roughness: 0.95, metalness: 0, vertexColors: true });
    }
    regEnv(groundMat, 0.30);
    var ground = new THREE.Mesh(geo, groundMat);
    ground.receiveShadow = true;
    scene.add(ground);

    // creek — PBR water: HDRI reflection + animated ripple normal map
    waterNormal = (window.MV && MV.tex) ? MV.tex.waterNormal() : null;
    if (waterNormal) { waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping; waterNormal.repeat.set(300, 2.6); waterNormal.anisotropy = 4; }
    waterMat = new THREE.MeshStandardMaterial({
      color: C(pal.water), roughness: 0.07, metalness: 0.35, normalMap: waterNormal, normalScale: new THREE.Vector2(0.5, 0.5),
      transparent: true, opacity: 0.94, emissive: C('#07231f'), emissiveIntensity: 0.3
    });
    regEnv(waterMat, 1.1);
    var creek = new THREE.Mesh(new THREE.PlaneGeometry(S, spec.creek.widthM, 1, 1), waterMat);
    creek.rotation.x = -Math.PI / 2; creek.position.set(0, spec.creek.heightM, spec.creek.centerYM);
    creek.receiveShadow = true;
    scene.add(creek);

    // log bridge — pine bark PBR (CC0 scan)
    var lb = spec.logBridge, LR = lb.diameterM / 2;
    var logMat;
    if (ASSET.tex.barkDiff) {
      logMat = new THREE.MeshStandardMaterial({
        map: prepTex(ASSET.tex.barkDiff, 10, 14), normalMap: prepTex(ASSET.tex.barkNor, 10, 14), roughnessMap: prepTex(ASSET.tex.barkArm, 10, 14),
        roughness: 1.0, metalness: 0, color: C('#d6cab4'), normalScale: new THREE.Vector2(1.3, 1.3)
      });
    } else {
      var bTex = barkTex.clone(); bTex.needsUpdate = true; bTex.repeat.set(6, 3);
      logMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: bTex, roughness: 0.9, metalness: 0 });
    }
    regEnv(logMat, 0.35);
    var logGeo = new THREE.CylinderGeometry(LR, LR, lb.lengthM, 48, 1);
    logGeo.setAttribute('uv2', new THREE.BufferAttribute(logGeo.attributes.uv.array.slice(), 2));
    var log = new THREE.Mesh(logGeo, logMat);
    log.rotation.x = Math.PI / 2;
    log.position.copy(V(lb.centerM[0], lb.centerM[1], lb.centerM[2]));
    log.castShadow = true; log.receiveShadow = true;
    scene.add(log);

    // end-cap growth rings (procedural canvas)
    var ringTex = makeRingTexture();
    var capMat = new THREE.MeshStandardMaterial({ map: ringTex, roughness: 0.92, metalness: 0, color: C('#cfc0a6') });
    regEnv(capMat, 0.25);
    [-1, 1].forEach(function (s) {
      var cap = new THREE.Mesh(new THREE.CircleGeometry(LR * 0.995, 48), capMat);
      cap.position.copy(V(lb.centerM[0], lb.centerM[1] + s * (lb.lengthM / 2 + 0.02), lb.centerM[2]));
      cap.rotation.y = s > 0 ? 0 : Math.PI;
      cap.receiveShadow = true;
      scene.add(cap);
    });

    // moss cushions on the log (spec logMoss.*)
    var lm = spec.logMoss, Rng = mulberry32((spec.mossHills.seed >>> 0) ^ 0x51ab);
    var mossCol = C(pal.logMoss);
    for (var mi = 0; mi < lm.count; mi++) {
      var xcm = lm.xRangeCm[0] + Rng() * (lm.xRangeCm[1] - lm.xRangeCm[0]);
      var ycm = lm.yRangeCm[0] + Rng() * (lm.yRangeCm[1] - lm.yRangeCm[0]);
      var Rm = lm.radiusRangeM[0] + Rng() * (lm.radiusRangeM[1] - lm.radiusRangeM[0]);
      var yaw = Rng() * 360;
      var xm = xcm / 100, ym = ycm / 100;
      var top = lb.centerM[2] + Math.sqrt(Math.max(0, LR * LR - xm * xm));
      var Hm = Rm * lm.heightFactor;
      var mossMat = new THREE.MeshStandardMaterial({ color: mossCol.clone().multiplyScalar(0.85 + Rng() * 0.45), roughness: 1.0, metalness: 0 });
      regEnv(mossMat, 0.25);
      var mesh = new THREE.Mesh(GEO.sphereLo, mossMat);
      mesh.scale.set(Rm, Hm * 0.5, Rm);
      mesh.position.set(xm, top + Hm * 0.05, ym);
      mesh.rotation.y = yaw * DEG;
      mesh.receiveShadow = true; mesh.castShadow = false;
      scene.add(mesh);
    }
  }

  function buildHills() {
    hills = computeHills();
    var hMap = ASSET.tex.groundDiff ? prepTex(ASSET.tex.groundDiff, 4, 2) : null;
    var hNor = ASSET.tex.groundNor ? prepTex(ASSET.tex.groundNor, 4, 2) : null;
    var matLow = new THREE.MeshStandardMaterial({ color: C('#4f7444'), roughness: 1.0, metalness: 0, map: hMap, normalMap: hNor, normalScale: new THREE.Vector2(0.8, 0.8) });
    var matHigh = new THREE.MeshStandardMaterial({ color: C('#6b8c48'), roughness: 1.0, metalness: 0, map: hMap, normalMap: hNor, normalScale: new THREE.Vector2(0.8, 0.8) });
    regEnv(matLow, 0.3); regEnv(matHigh, 0.3);
    hills.forEach(function (h) {
      var mat = (h.tint > 0.5 ? matHigh : matLow);
      var mesh = new THREE.Mesh(GEO.sphere, mat);
      // FIX (v2): the gameplay surface hillsSurfaceZ() is an ellipsoid centred at -H with vertical semi-axis 2H
      //   → unit-sphere diameter scale must be 4H (was 2H → every hill sat half-buried with its top exactly at ground level)
      mesh.scale.set(h.R, h.H * 4, h.R); // three: x=R, y(up)=4H (diameter), z=R
      mesh.position.set(h.x, -h.H, h.y);
      mesh.receiveShadow = true;
      scene.add(mesh);
    });
  }

  var CAP_COLORS = {
    amber: { base: '#1c130f', mid: '#3a2313', rim: '#6f4520', edge: '#c99a5c', spot: '#f1dfb8', stemBottom: '#6b614c', stemMid: '#a3947a', stemTop: '#cfc2a3' },
    cyan: { base: '#0c191b', mid: '#16302f', rim: '#28574b', edge: '#79c6ae', spot: '#dcf1e6', stemBottom: '#56655c', stemMid: '#8e958a', stemTop: '#b9c4b8' }
  };
  var CAP_TEX = {}, STEM_TEX = {};

  function buildMushrooms() {
    var heroCount = spec.mossHills.heroMushroomCount;
    spec.mushrooms.forEach(function (M, idx) {
      var kind = (M.kind === 'cyan') ? 'cyan' : 'amber';
      var c = CAP_COLORS[kind];
      var H = M.stemHeight, R = M.capRadius, Hc = 0.25 * R, stemR = 0.13 * R;
      var glowHex = M.glow || spec.mushroomPalette[kind].glow;
      var glowCol = C(glowHex);
      var boost = M.glowBoost || 0.6;
      var hero = idx < heroCount;
      var g = new THREE.Group(); g.position.copy(V(M.x, M.y, 0));

      if (!CAP_TEX[kind]) {
        CAP_TEX[kind] = MV.tex.capTextures({ seed: kind === 'cyan' ? 7 : 3, base: c.base, mid: c.mid, rim: c.rim, edge: c.edge, spot: c.spot, glow: glowHex, spots: 62 });
        STEM_TEX[kind] = MV.tex.stemTextures({ seed: kind === 'cyan' ? 7 : 3, bottom: c.stemBottom, mid: c.stemMid, top: c.stemTop });
      }
      var capT = CAP_TEX[kind], stemT = STEM_TEX[kind];

      var capMat = new THREE.MeshStandardMaterial({
        map: capT.map, normalMap: capT.normalMap, emissiveMap: capT.emissiveMap, emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.20 + 0.50 * boost, roughness: 0.44, metalness: 0, normalScale: new THREE.Vector2(1.35, 1.35)
      });   // v0.8.3: 갓 윗면 = 젖은 듯 낮은 러프니스(빗물 하이라이트)
      var stemMat = new THREE.MeshStandardMaterial({
        map: stemT.map, normalMap: stemT.normalMap, roughness: 0.82, metalness: 0, normalScale: new THREE.Vector2(1.1, 1.1)
      });
      stemMat.emissive = glowCol.clone(); stemMat.emissiveIntensity = 0.10 + 0.16 * boost;   // v0.8.3: 갓에서 새는 빛이 줄기 윗동을 은은하게 물들인다
      regEnv(capMat, 0.85); regEnv(stemMat, 0.45);
      var seg = hero ? 40 : 22;

      // 1) stem — lathe: base flare → tapered shaft → flare into the cap
      var sp = [
        [stemR * 1.85, -0.6], [stemR * 1.62, 0], [stemR * 1.36, H * 0.045], [stemR * 1.10, H * 0.13],
        [stemR * 0.87, H * 0.30], [stemR * 0.78, H * 0.54], [stemR * 0.81, H * 0.78],
        [stemR * 0.93, H * 0.92], [stemR * 1.12, H * 0.975], [stemR * 1.20, H]
      ];
      var stem = new THREE.Mesh(latheProfile(sp, seg), stemMat);
      stem.castShadow = hero; stem.receiveShadow = hero;
      g.add(stem);

      // 2) skirt ring under the cap (spec 0.915H)
      var sk = [[stemR * 0.88, H * 0.915], [stemR * 1.10, H * 0.902], [stemR * 1.38, H * 0.872], [stemR * 1.24, H * 0.852], [stemR * 0.92, H * 0.868]];
      var skirt = new THREE.Mesh(latheProfile(sk, seg), stemMat);
      skirt.castShadow = false;
      g.add(skirt);

      // 3) cap — lathe dome whose top follows the gameplay ellipsoid (centre H+0.05R, half-height 0.25R → top H+0.30R)
      var capG = new THREE.Group(); capG.position.set(0, H + 0.05 * R, 0); g.add(capG);
      var pts = [[0.90 * R, -0.055 * R], [0.955 * R, -0.040 * R], [0.992 * R, -0.018 * R], [1.0 * R, 0]];
      for (var q = 0; q <= 18; q++) {
        var tt = 0.994 * (1 - q / 18);
        pts.push([tt * R, Hc * Math.sqrt(Math.max(0, 1 - tt * tt))]);
      }
      pts.push([0, Hc]);
      var cap = new THREE.Mesh(latheProfile(pts, hero ? 48 : 24), capMat);
      cap.castShadow = hero; cap.receiveShadow = true;
      capG.add(cap);

      // 4) v0.8.3 glowing gills — a bowl-shaped underside (lathe cone) covered by the 120-rib lamella texture,
      //    emissive in the mushroom's own glow colour (amber #ffa63c / cyan #5fe8d0) so the bloom reads as real lamellae.
      var ribTex = GILL_RIB[glowHex] || (GILL_RIB[glowHex] = makeGillRibTexture(glowHex));
      var gillMat = new THREE.MeshStandardMaterial({
        map: ribTex, emissive: new THREE.Color(0xffffff), emissiveMap: ribTex, emissiveIntensity: 0.55 + 0.85 * boost,
        roughness: 0.88, metalness: 0, side: THREE.DoubleSide
      });
      regEnv(gillMat, 0.25);
      var gprof = [[stemR * 1.04, -0.235 * R], [stemR * 1.55, -0.195 * R], [0.30 * R, -0.150 * R], [0.55 * R, -0.100 * R], [0.80 * R, -0.052 * R], [0.988 * R, -0.012 * R]];
      var gills = new THREE.Mesh(latheProfile(gprof, hero ? 48 : 22), gillMat);
      gills.castShadow = false; gills.receiveShadow = false;
      capG.add(gills);

      // 5) soft halo sprite under the cap
      var haloMat = new THREE.SpriteMaterial({ map: glowTex, color: glowCol, transparent: true, opacity: 0.16 * boost + 0.06, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      var halo = new THREE.Sprite(haloMat);
      halo.scale.set(2.1 * R, 1.35 * R, 1); halo.position.set(0, -0.10 * R, 0);
      capG.add(halo);
      glowSprites.push({ mat: haloMat, base: haloMat.opacity, hero: hero });

      // 6) point light for hero mushrooms (same contract as before: userData.base)
      var pl = null;
      if (hero) {
        var dist = spec.lighting.mushroomGlowLight.radiusFactor * R + spec.lighting.mushroomGlowLight.radiusExtraM;
        pl = new THREE.PointLight(glowCol, 1.15 * boost, dist, 1.6);
        pl.position.set(0, H - 0.25 * R, 0);
        pl.userData.base = pl.intensity; pl.userData.glowColor = glowCol;
        g.add(pl); glowLights.push(pl);
      }
      scene.add(g);
      mushrooms.push({ group: g, light: pl, spr: haloMat, idx: idx, R: R, H: H, pulse: 0 });
      mCaps.push({ x: M.x, y: M.y, R: R, H: H, centerZ: H + 0.05 * R, topZ: H + 0.30 * R, name: M.name, idx: idx });
    });
  }

  function buildTrees() {
    var bMap = ASSET.tex.barkDiff ? prepTex(ASSET.tex.barkDiff, 6, 14) : null;
    var bNor = ASSET.tex.barkNor ? prepTex(ASSET.tex.barkNor, 6, 14) : null;
    var bArm = ASSET.tex.barkArm ? prepTex(ASSET.tex.barkArm, 6, 14) : null;
    var mat = new THREE.MeshStandardMaterial({
      color: bMap ? C('#8f8a7a') : C(spec.palette.bark), map: bMap, normalMap: bNor, roughnessMap: bArm,
      roughness: 1.0, metalness: 0, normalScale: new THREE.Vector2(1.2, 1.2)
    });
    if (!bMap) mat.map = barkTex;
    regEnv(mat, 0.3);
    canopyMat = new THREE.MeshStandardMaterial({ color: C('#1c3125'), roughness: 1.0, metalness: 0, flatShading: true, emissive: C('#08150e'), emissiveIntensity: 0.4 });
    regEnv(canopyMat, 0.2);
    var rng = mulberry32(9917);
    spec.trees.forEach(function (T, ti) {
      var H = T.height, r0 = T.baseDiameter / 2;
      var prof = [[r0 * 1.55, 0], [r0 * 1.18, H * 0.025], [r0 * 0.98, H * 0.07], [r0 * 0.86, H * 0.20], [r0 * 0.72, H * 0.55], [r0 * 0.60, H]];
      var trunk = new THREE.Mesh(latheProfile(prof, 20), mat);
      trunk.position.copy(V(T.x, T.y, 0));
      trunk.rotation.y = ti * 1.3;
      trunk.castShadow = false; trunk.receiveShadow = false;
      scene.add(trunk);
      trunks.push({ x: T.x, y: T.y, r: r0 });
      // dark canopy mass high above (leaf clumps)
      for (var c = 0; c < 6; c++) {
        var a = rng() * TAU, rd = (0.2 + rng() * 0.7) * H * 0.15;
        var rad = (0.16 + rng() * 0.15) * H;
        var blob = new THREE.Mesh(GEO.sphereLo, canopyMat);
        blob.position.set(T.x + Math.cos(a) * rd, H * (0.80 + rng() * 0.16), T.y + Math.sin(a) * rd);
        blob.scale.set(rad * 1.3, rad * 0.62, rad * 1.3);
        blob.rotation.y = rng() * 3;
        blob.castShadow = false; blob.receiveShadow = false;
        scene.add(blob);
      }
    });
    // v0.8.3: 미드 스케일 거대 나무 줄기 18그루 — 숲의 앞뒤 레이어 (38~168 m 거리, 높이 65~160 m), 시드 고정
    var midRng = mulberry32(0x7ee5), midCount = 0, tries = 0;
    while (midCount < 18 && tries < 600) {
      tries++;
      var ang = midRng() * TAU, dist = 34 + Math.pow(midRng(), 0.8) * 135;
      var mx = Math.cos(ang) * dist, my = Math.sin(ang) * dist - 18;
      if (Math.abs(mx) < 15 && my > -18 && my < 72) continue;              // 통나무 다리 자리 비움
      if (Math.hypot(mx, my + 4) < 24) continue;                            // 시작 클리어링 비움
      var blocked = false;
      for (var mi = 0; mi < spec.mushrooms.length; mi++) { var Mm = spec.mushrooms[mi]; if (Math.hypot(mx - Mm.x, my - Mm.y) < 0.60 * Mm.capRadius + 4) { blocked = true; break; } }
      if (blocked) continue;
      var mr = 2.4 + midRng() * 4.8, mH = 65 + midRng() * 95;
      var mprof = [[mr * 1.75, 0], [mr * 1.26, mH * 0.03], [mr * 0.98, mH * 0.09], [mr * 0.84, mH * 0.26], [mr * 0.70, mH * 0.62], [mr * 0.52, mH]];
      var mt = new THREE.Mesh(latheProfile(mprof, 16), mat);
      mt.position.copy(V(mx, my, 0)); mt.rotation.y = midRng() * 6.28;
      mt.castShadow = false; mt.receiveShadow = false;
      scene.add(mt);
      trunks.push({ x: mx, y: my, r: mr * 1.1 });
      for (var c2 = 0; c2 < 3; c2++) {
        var aa = midRng() * TAU, rd2 = (0.2 + midRng() * 0.6) * mH * 0.10;
        var rad2 = (0.17 + midRng() * 0.15) * mH;
        var blob2 = new THREE.Mesh(GEO.sphereLo, canopyMat);
        blob2.position.set(mx + Math.cos(aa) * rd2, mH * (0.82 + midRng() * 0.14), my + Math.sin(aa) * rd2);
        blob2.scale.set(rad2 * 1.3, rad2 * 0.58, rad2 * 1.3);
        blob2.rotation.y = midRng() * 3;
        scene.add(blob2);
      }
      midCount++;
    }
  }

  /* ══════════════════════ CC0 scan vegetation / moss rocks / deadfall ══════════════════════ */
  function partListOf(id) {
    var parts = ASSET.models[id]; if (!parts) return [];
    var out = []; for (var k in parts) out.push(parts[k]);
    out.sort(function (a, b) { return a.tris - b.tris; });
    return out;
  }

  function placeInstances(id, pts, opts) {
    opts = opts || {};
    var list = partListOf(id); if (!list.length || !pts.length) return 0;
    if (opts.maxTris) { var f = list.filter(function (p) { return p.tris <= opts.maxTris; }); if (f.length) list = f; }
    var buckets = list.map(function () { return []; });
    var rng = opts.rng || Math.random;
    for (var i = 0; i < pts.length; i++) {
      var bi = Math.min(buckets.length - 1, Math.floor(Math.pow(rng(), 1.55) * buckets.length));
      buckets[bi].push(pts[i]);
    }
    for (var b = 0; b < buckets.length; b++) {
      var arr = buckets[b]; if (!arr.length) continue;
      var part = list[b];
      var im = new THREE.InstancedMesh(part.geo, part.mat, arr.length);
      var dummy = new THREE.Object3D();
      for (var j = 0; j < arr.length; j++) {
        var p = arr[j];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
        dummy.scale.setScalar(p.s);
        dummy.updateMatrix(); im.setMatrixAt(j, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      im.castShadow = !!opts.castShadow; im.receiveShadow = true;
      scene.add(im);
      ASSET.tris += arr.length * part.tris;
      ASSET.perModel[id] = (ASSET.perModel[id] || 0) + arr.length * part.tris;
    }
    ASSET.draws += 1;
    ASSET.counts[id] = (ASSET.counts[id] || 0) + pts.length;
    return pts.length;
  }

  /* ══════════════════════ v0.8.3: 빛줄기 — 숲 캐노피 사이로 내려오는 황금빛 갓레이 (가산 평면, 카메라 쪽으로 빌보드) ══════════════════════ */
  var shafts = [], shaftAxis = new THREE.Vector3();
  function makeBeamTexture() {
    var W = 128, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'), img = g.createImageData(W, H);
    var fbm = (window.MV && MV.tex && MV.tex.fbm) ? MV.tex.fbm : function () { return 0.5; };
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var u = (x + 0.5) / W - 0.5, v = 1 - (y + 0.5) / H;      // v: 0 bottom .. 1 top
      var ray = Math.exp(-(u * u) / (2 * 0.020));
      var streak = 0.50 + 0.50 * fbm(x * 0.085 + 1.3, y * 0.010 + 7.1, 53, 3);
      var endFade = Math.pow(Math.min(1, v * 2.4), 0.55) * Math.pow(Math.min(1, (1 - v) * 6.0), 0.5);
      var a = Math.max(0, Math.min(1, ray * streak * endFade));
      var i = (y * W + x) * 4;
      img.data[i] = 255; img.data[i + 1] = 236; img.data[i + 2] = 190; img.data[i + 3] = Math.round(a * 255);
    }
    g.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
  }
  function buildLightShafts() {
    var tex = makeBeamTexture();
    var rng = mulberry32(0x5ea7f0);
    var spots = [];
    for (var i = 0; i < 30; i++) {
      var a = rng() * TAU, rr = 10 + Math.pow(rng(), 0.7) * 95;
      spots.push([Math.cos(a) * rr, Math.sin(a) * rr - 6]);
    }
    for (var k = 0; k < spots.length; k++) {
      var w = 9 + rng() * 14, L = 90 + rng() * 90;
      var mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, L), mat);
      m.frustumCulled = false; m.renderOrder = 6; m.visible = false;
      var gx = spots[k][0], gz = spots[k][1];
      var gy = Math.max(0, hillsSurfaceZ(gx, gz));
      m.userData = { base: 0.24 + rng() * 0.26, ground: new THREE.Vector3(gx, gy, gz), len: L };
      scene.add(m); shafts.push(m);
    }
  }
  var _shX = new THREE.Vector3(), _shY = new THREE.Vector3(), _shZ = new THREE.Vector3(), _shM = new THREE.Matrix4(), _shC = new THREE.Vector3();
  function updateLightShafts() {
    if (!shafts.length || !dayInfo || !dayInfo.toSun) return;
    var da = dayInfo.dayAlpha === undefined ? 1 : dayInfo.dayAlpha;
    _shY.copy(dayInfo.toSun).normalize();                                    // local Y(빛줄기 축) → 해 쪽
    for (var i = 0; i < shafts.length; i++) {
      var m = shafts[i], u = m.userData;
      m.visible = da > 0.04;
      if (!m.visible) continue;
      m.position.copy(u.ground).addScaledVector(_shY, u.len * 0.5);
      _shC.copy(camera.position).sub(m.position);
      _shC.addScaledVector(_shY, -_shC.dot(_shY));
      if (_shC.lengthSq() < 1e-6) continue;
      _shZ.copy(_shC).normalize();
      _shX.crossVectors(_shY, _shZ).normalize();
      _shM.makeBasis(_shX, _shY, _shZ);
      m.quaternion.setFromRotationMatrix(_shM);
      m.material.opacity = u.base * da;
    }
  }

  function buildGroundCover() {
    if (!(window.MV && MV.tex)) return;
    var seed = (spec.mossHills.seed >>> 0);
    var rng = mulberry32((seed ^ 0x5ca7) >>> 0);
    function rnd(a, b) { return a + rng() * (b - a); }
    var creekY = spec.creek.centerYM, halfW = spec.creek.widthM / 2;
    var antC = spec.critters && spec.critters[0];
    function inWater(x, y, m) { return Math.abs(y - creekY) < halfW + (m === undefined ? 0.6 : m); }
    function inLog(x, y) { return Math.abs(x) < 10.5 && y > -13 && y < 64; }         // the giant log bridge rests on the ground along x=0
    function nearAnt(x, y, pad) { return !!(antC && Math.hypot(x - antC.homeXM, y - antC.homeYM) < antC.patrolRadiusM + pad); }
    function nearHeroStem(x, y, pad) {
      for (var i = 0; i < spec.mushrooms.length; i++) { var M = spec.mushrooms[i]; if (Math.hypot(x - M.x, y - M.y) < 0.24 * M.capRadius + pad) return true; }
      return false;
    }
    function nearTree(x, y, pad) { for (var i = 0; i < spec.trees.length; i++) { var T = spec.trees[i]; if (Math.hypot(x - T.x, y - T.y) < T.baseDiameter * 0.85 + pad) return true; } return false; }
    function nearPickup(x, y, pad) { for (var i = 0; i < spec.pickups.length; i++) { var P = spec.pickups[i]; if (Math.hypot(x - P.x / 100, y - P.y / 100) < pad) return true; } return false; }
    function zAt(x, y) { var h = hillsSurfaceZ(x, y); return h > -Infinity ? Math.max(0, h) : 0; }
    function onHill(x, y) { return hillsSurfaceZ(x, y) > 0.25; }

    function randPts(n, xr, yr, sMin, sMax, avoid) {
      var out = [], tries = 0;
      while (out.length < n && tries < n * 80) {
        tries++;
        var x = rnd(xr[0], xr[1]), y = rnd(yr[0], yr[1]);
        if (avoid && avoid(x, y)) continue;
        var s = rnd(sMin, sMax);
        out.push({ x: x, y: zAt(x, y) - 0.02 * s, z: y, ry: rng() * TAU, s: s });
      }
      return out;
    }
    var gAv = function (x, y) { return inWater(x, y) || inLog(x, y) || nearPickup(x, y, 0.8) || nearHeroStem(x, y, 0.3) || nearTree(x, y, 0.5); };
    var fAv = function (x, y) { return inWater(x, y) || inLog(x, y) || nearPickup(x, y, 1.2) || nearHeroStem(x, y, 0.5) || nearTree(x, y, 1); };

    // ferns — creek banks, clearing ring around the start, hero-stem rings, mossy hills
    var fernPts = [];
    fernPts = fernPts.concat(randPts(15, [-42, 42], [-30, creekY - halfW - 0.8], 2.1, 3.6, fAv));
    fernPts = fernPts.concat(randPts(12, [-58, 58], [creekY + halfW + 1.2, creekY + halfW + 12], 2.1, 3.6, fAv));
    fernPts = fernPts.concat(randPts(18, [-80, 80], [-70, 80], 2.1, 3.8, fAv));           // wide ring so every direction has undergrowth
    for (var hi = 0; hi < spec.mossHills.heroMushroomCount; hi++) {
      var M = spec.mushrooms[hi];
      for (var fj = 0; fj < 4; fj++) {
        var a = rng() * TAU, rr = (0.34 + rng() * 0.22) * M.capRadius;
        var fx = M.x + Math.cos(a) * rr, fy = M.y + Math.sin(a) * rr;
        if (inWater(fx, fy, 1) || inLog(fx, fy) || nearTree(fx, fy, 0.5)) continue;
        fernPts.push({ x: fx, y: zAt(fx, fy) - 0.05, z: fy, ry: rng() * TAU, s: rnd(2.4, 4.2) });
      }
    }
    fernPts = fernPts.concat(randPts(16, [-140, 140], [-140, 80], 2.2, 3.6, function (x, y) { return !onHill(x, y) || inWater(x, y) || nearTree(x, y, 1) || nearHeroStem(x, y, 1.5); }));
    placeInstances('fern_02', fernPts, { rng: rng, maxTris: 2300 });
    // dense undergrowth ring right around the start clearing (cheapest fern variants only)
    placeInstances('fern_02', randPts(30, [-34, 34], [-38, -13], 1.8, 3.3, fAv), { rng: rng, maxTris: 850 });
    placeInstances('fern_02', randPts(13, [-34, -10.5], [-13, 7.6], 1.8, 3.3, fAv), { rng: rng, maxTris: 850 });
    placeInstances('fern_02', randPts(13, [10.5, 34], [-13, 7.6], 1.8, 3.3, fAv), { rng: rng, maxTris: 850 });

    // grass tufts
    placeInstances('grass_medium_02', randPts(36, [-42, 42], [-30, creekY - halfW - 0.4], 2.4, 4.6, gAv), { rng: rng });
    placeInstances('grass_medium_02', randPts(34, [-34, 34], [-38, -13], 3.0, 5.6, gAv), { rng: rng, maxTris: 800 });
    placeInstances('grass_medium_02', randPts(15, [-34, -10.5], [-13, 7.6], 3.0, 5.6, gAv), { rng: rng, maxTris: 800 });
    placeInstances('grass_medium_02', randPts(15, [10.5, 34], [-13, 7.6], 3.0, 5.6, gAv), { rng: rng, maxTris: 800 });
    placeInstances('grass_medium_02', randPts(14, [-50, 50], [creekY + halfW + 0.6, creekY + halfW + 10], 2.4, 4.4, gAv), { rng: rng });
    placeInstances('grass_medium_02', randPts(22, [-85, 85], [-75, 85], 2.4, 4.4, gAv), { rng: rng });
    placeInstances('grass_medium_01', randPts(32, [-44, 44], [-32, creekY - halfW - 0.4], 2.2, 4.2, gAv), { rng: rng, maxTris: 1700 });
    placeInstances('grass_medium_01', randPts(14, [-54, 54], [creekY + halfW + 0.6, creekY + halfW + 10], 2.2, 4.0, gAv), { rng: rng, maxTris: 1700 });
    placeInstances('grass_medium_01', randPts(16, [-85, 85], [-75, 85], 2.2, 4.2, gAv), { rng: rng, maxTris: 1700 });
    placeInstances('grass_medium_02', randPts(16, [-130, 130], [-130, 70], 2.2, 4.0, function (x, y) { return !onHill(x, y) || inWater(x, y) || nearTree(x, y, 0.5) || nearHeroStem(x, y, 1); }), { rng: rng });

    // shrubs — mid-ground clumps near the banks & clearing edges
    var shrubs = [
      { x: -23, y: 4.5, s: 1.9 }, { x: 25, y: 46.5, s: 1.7 }, { x: -39, y: 48.5, s: 2.2 }, { x: 52, y: -6.0, s: 1.8 },
      { x: 13, y: 52.0, s: 1.6 }, { x: -45, y: -14, s: 2.0 }, { x: -15, y: 52.5, s: 1.5 }, { x: -29, y: -22, s: 1.7 },
      { x: 18, y: -24, s: 1.5 }
    ];
    placeInstances('shrub_02', shrubs.map(function (p) { return { x: p.x, y: 0, z: p.y, ry: rng() * TAU, s: p.s }; }), { rng: rng, castShadow: true });

    // mossy boulders — big landmarks on the banks
    var rocks1 = [
      { x: -16.5, y: 4.2, s: 1.25, ry: 0.4 }, { x: 19.5, y: 45.8, s: 1.05, ry: 2.1 },
      { x: -43, y: 45.2, s: 1.55, ry: 1.1 }, { x: 55, y: -3.0, s: 1.2, ry: 3.0 },
      { x: 40, y: 50.5, s: 1.3, ry: 4.2 }, { x: -24, y: -19, s: 1.1, ry: 5.0 }
    ];
    placeInstances('rock_moss_set_01', rocks1.map(function (p) { return { x: p.x, y: -0.15 * p.s, z: p.y, ry: p.ry, s: p.s }; }), { rng: rng, castShadow: true, maxTris: 12000 });

    // creek rocks — stream bed and banks
    var rocks2 = [
      { x: -25, y: 25.6, s: 1.7, ry: 0.3 }, { x: 14, y: 30, s: 1.3, ry: 1.4 }, { x: 26, y: 32, s: 1.5, ry: 2.6 },
      { x: -12, y: 22, s: 1.1, ry: 0.9 }, { x: 44, y: 27, s: 1.4, ry: 3.4 }, { x: -40, y: 21, s: 1.8, ry: 1.9 },
      { x: 11, y: 36, s: 1.2, ry: 5.1 }, { x: -14, y: 32.5, s: 1.0, ry: 4.0 }
    ];
    placeInstances('rock_moss_set_02', rocks2.map(function (p) { return { x: p.x, y: -0.18 * p.s, z: p.y, ry: p.ry, s: p.s }; }), { rng: rng, castShadow: true, maxTris: 10000 });

    // deadfall logs — real CC0 scan (4.05 m long at s=1)
    // v0.8.2 접지 수정: 스캔 원본은 한쪽 뿌리 끝(모델 x≈-1.5)만 바닥이고 몸통 밑면이 y=0.05~0.23 떠 있다 → rz=-9° 로 기울여 밑면을 수평에 가깝게,
    //   yOff = 0.02 - 0.142*s 로 하면 몸통 밑면(하위 15%)이 지면에 묻히며 딱 붙는다(기존 y=0.05 는 통나무 전체가 0.3~0.6m 공중에 떠 있었다).
    var logs = [
      { x: -31, y: 0.8, s: 2.7, ry: 1.35, rz: -0.157, yOff: 0.02 - 0.142 * 2.7 }
    ];
    placeInstances('dead_tree_trunk_02', logs.map(function (p) { return { x: p.x, y: p.yOff, z: p.y, ry: p.ry, rz: p.rz, s: p.s }; }), { rng: rng, castShadow: true });

    // tree stump
    placeInstances('tree_stump_01', [{ x: -15.5, y: -0.08, z: -7.5, ry: 0.7, s: 3.0 }], { rng: rng, castShadow: true });
    placeInstances('tree_stump_01', [{ x: 30, y: -0.2, z: 52, ry: 2.4, s: 3.6 }, { x: -52, y: -0.2, z: 24, ry: 4.1, s: 3.2 }, { x: 58, y: -0.25, z: -34, ry: 1.2, s: 4.2 }], { rng: rng, castShadow: true });

    // ════════════ v0.8.3: 숲 밀도 — 이끼 카펫 · 쐐기풀 · 덤불 · 이끼 바위 · 큰 바위 · 뿌리 ════════════
    function nearStart(x, y, r) { return Math.hypot(x - 0, y + 4) < r; }
    // (a) 이끼 카펫 — CC0 moss_01(원본 3 cm)을 38~110배로 키워 1.2~4 m 이끼 덩어리로 바닥을 덮는다
    var mossPts = [];
    mossPts = mossPts.concat(randPts(240, [-48, 48], [-42, creekY - halfW - 0.2], 38, 95, gAv));
    mossPts = mossPts.concat(randPts(110, [-48, 48], [creekY + halfW + 0.4, creekY + halfW + 22], 38, 95, gAv));
    mossPts = mossPts.concat(randPts(150, [-95, 95], [-95, 95], 45, 110, function (x, y) { return inWater(x, y) || nearHeroStem(x, y, 0.3) || nearTree(x, y, 1.5) || nearPickup(x, y, 0.6); }));
    for (var mh = 0; mh < mossPts.length; mh++) mossPts[mh].y = zAt(mossPts[mh].x, mossPts[mh].z) - 0.05 * mossPts[mh].s;
    placeInstances('moss_01', mossPts, { rng: rng });
    // (b) 고사리 추가 — 클리어링 앞뒤·개울 양안·언덕
    placeInstances('fern_02', randPts(56, [-46, 46], [-40, -14], 2.0, 3.8, fAv), { rng: rng, maxTris: 1700 });
    placeInstances('fern_02', randPts(30, [-46, -11], [-14, 8], 2.0, 3.6, fAv), { rng: rng, maxTris: 1700 });
    placeInstances('fern_02', randPts(30, [11, 46], [-14, 8], 2.0, 3.6, fAv), { rng: rng, maxTris: 1700 });
    placeInstances('fern_02', randPts(64, [-100, 100], [-100, 100], 2.2, 4.2, fAv), { rng: rng, maxTris: 1300 });
    placeInstances('fern_02', randPts(54, [-100, 100], [creekY + halfW + 1, creekY + halfW + 40], 2.2, 4.0, fAv), { rng: rng, maxTris: 1300 });
    // (c) 풀 — 5~16배로 키워(0.3 m 스캔 → 1.5~5 m) 숲바닥을 채운다
    placeInstances('grass_medium_02', randPts(140, [-50, 50], [-42, creekY - halfW - 0.2], 5.0, 14.0, gAv), { rng: rng });
    placeInstances('grass_medium_02', randPts(100, [-50, 50], [creekY + halfW + 0.5, creekY + halfW + 30], 5.0, 14.0, gAv), { rng: rng });
    placeInstances('grass_medium_02', randPts(130, [-110, 110], [-110, 110], 6.0, 16.0, function (x, y) { return inWater(x, y) || nearHeroStem(x, y, 1.2) || nearTree(x, y, 1.0); }), { rng: rng });
    placeInstances('grass_medium_01', randPts(120, [-55, 55], [-45, creekY - halfW - 0.2], 6.0, 15.0, gAv), { rng: rng, maxTris: 1900 });
    placeInstances('grass_medium_01', randPts(110, [-110, 110], [-110, 110], 7.0, 16.0, function (x, y) { return inWater(x, y) || nearHeroStem(x, y, 1.2) || nearTree(x, y, 1.0); }), { rng: rng, maxTris: 1900 });
    // (d) 쐐기풀(CC0 nettle_plant, 원본 0.1~0.22 m) — 20~46배 → 3~10 m
    placeInstances('nettle_plant', randPts(64, [-60, 60], [-52, 30], 20, 46, fAv), { rng: rng, maxTris: 4200 });
    // (e) 덤불 추가
    placeInstances('shrub_02', randPts(24, [-85, 85], [-85, 80], 1.3, 2.4, function (x, y) { return inWater(x, y, 2) || inLog(x, y) || nearStart(x, y, 10) || nearHeroStem(x, y, 2); }), { rng: rng, castShadow: true, maxTris: 8000 });
    // (f) 이끼 바위 추가
    placeInstances('rock_moss_set_01', randPts(12, [-70, 70], [-60, 60], 0.8, 1.7, function (x, y) { return inWater(x, y, 2) || inLog(x, y) || nearStart(x, y, 9) || nearHeroStem(x, y, 2); }), { rng: rng, castShadow: true, maxTris: 12000 });
    placeInstances('rock_moss_set_02', randPts(10, [-60, 60], [-40, 60], 0.7, 1.4, function (x, y) { return inLog(x, y) || nearStart(x, y, 10); }), { rng: rng, castShadow: true, maxTris: 11000 });
    // (g) 큰 바위 · 뿌리 (boulder_01 · single_root — 6만 트라이스라 몇 개만)
    var bPts = randPts(4, [-78, 78], [-72, 60], 2.6, 4.6, function (x, y) { return inWater(x, y, 3) || inLog(x, y) || nearStart(x, y, 14); });
    for (var bi = 0; bi < bPts.length; bi++) bPts[bi].y -= 0.12 * bPts[bi].s;
    placeInstances('boulder_01', bPts, { rng: rng, castShadow: true });
    var rPts = randPts(5, [-62, 62], [-44, 42], 4.0, 8.0, function (x, y) { return inWater(x, y) || inLog(x, y) || nearStart(x, y, 12); });
    for (var ri = 0; ri < rPts.length; ri++) { rPts[ri].y -= 0.03 * rPts[ri].s; rPts[ri].rx = 0.0; }
    placeInstances('single_root', rPts, { rng: rng, castShadow: true });
  }

  /* drifting glowing spores around the player */
  function buildSpores() {
    if (!(window.MV && MV.tex)) return;
    var N = 170;
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(N * 3);
    sporeData = new Float32Array(N * 4);
    for (var i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 34;
      pos[i * 3 + 1] = 0.4 + Math.random() * 9;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 34;
      sporeData[i * 4] = (Math.random() - 0.5) * 0.35;
      sporeData[i * 4 + 1] = 0.10 + Math.random() * 0.28;
      sporeData[i * 4 + 2] = (Math.random() - 0.5) * 0.35;
      sporeData[i * 4 + 3] = Math.random() * 6.28;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.PointsMaterial({
      size: 0.15, map: MV.tex.dustSprite(), transparent: true, opacity: 0.5, depthWrite: false,
      blending: THREE.AdditiveBlending, color: C('#ffd79a'), sizeAttenuation: true, fog: false
    });
    spores = new THREE.Points(geo, mat);
    spores.frustumCulled = false;
    scene.add(spores);
  }

  function updateSpores(dt) {
    if (!spores || !state) return;
    spores.position.set(state.pos.x, 0, state.pos.y);
    var arr = spores.geometry.attributes.position.array, t = state.anim.time;
    var n = sporeData.length / 4;
    for (var i = 0; i < n; i++) {
      var i3 = i * 3, i4 = i * 4;
      arr[i3] += (sporeData[i4] + Math.sin(t * 0.6 + sporeData[i4 + 3]) * 0.22) * dt;
      arr[i3 + 1] += (sporeData[i4 + 1] * 0.5 + Math.sin(t * 0.9 + sporeData[i4 + 3] * 1.7) * 0.12) * dt;
      arr[i3 + 2] += (sporeData[i4 + 2] + Math.cos(t * 0.5 + sporeData[i4 + 3]) * 0.22) * dt;
      if (arr[i3] > 17) arr[i3] = -17; else if (arr[i3] < -17) arr[i3] = 17;
      if (arr[i3 + 2] > 17) arr[i3 + 2] = -17; else if (arr[i3 + 2] < -17) arr[i3 + 2] = 17;
      if (arr[i3 + 1] > 10) arr[i3 + 1] = 0.4; else if (arr[i3 + 1] < 0.1) arr[i3 + 1] = 9.5;
    }
    spores.geometry.attributes.position.needsUpdate = true;
  }

  function buildPickups() {
    var ps = spec.pickupScale || 0.7;
    spec.pickups.forEach(function (P, i) {
      var type = spec.pickupTypes.find(function (t) { return t.id === P.type; }) || spec.pickupTypes[0];
      var g = new THREE.Group();
      var px = P.x / 100, py = P.y / 100, pz = P.z / 100;
      g.position.copy(V(px, py, pz));
      var mat = new THREE.MeshStandardMaterial({ color: C(type.tint), emissive: C(type.tint), emissiveIntensity: 1.9, roughness: 0.28, metalness: 0.1 });
      var mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 * ps, 1), mat);
      mesh.castShadow = false; g.add(mesh);
      var core = new THREE.Mesh(new THREE.SphereGeometry(0.15 * ps, 10, 8), new THREE.MeshBasicMaterial({ color: C('#ffffff'), toneMapped: false }));
      g.add(core);
      var sprMat = new THREE.SpriteMaterial({ map: glowTex, color: C(type.tint), transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      var spr = new THREE.Sprite(sprMat); spr.scale.set(1.45, 1.45, 1); g.add(spr);
      scene.add(g);
      pickups.push({ i: i, type: P.type, x: px, y: py, z: pz, group: g, mesh: mesh, collected: false });
    });
  }

  /* ══════════════════════ explorer character (26 parts) ══════════════════════ */
  function buildCharacter() {
    // BUG FIX (v2): PartDefs names the cylinder mesh 'cyl' (not 'cylinder'), so the old table lookup returned undefined
    // → `new THREE.Mesh(undefined, mat)` fell back to an EMPTY BufferGeometry and all 11 cylinder parts (coat·neck·scarf·arms·belt·legs·blanket) vanished.
    var MESH = { cube: 'box', sphere: 'sphere', cyl: 'cyl', cone: 'cone' };
    var PB = 0, PAL = 1, PAR = 2, PLL = 3, PLR = 4;
    // [name, mesh, parent, loc(cm UE x,y,z), rot? , scale(UE x,y,z), rgb, rough]
    var P = [
      ['BodyCoat', 'cyl', PB, [0, 0, 20], null, [0.34, 0.25, 0.48], 0x27352e, 0.82],
      ['BodyCoatSkirt', 'cone', PB, [-1, 0, -13], null, [0.36, 0.29, 0.28], 0x304338, 0.86],
      ['BodyNeck', 'cyl', PB, [0, 0, 49], null, [0.105, 0.105, 0.12], 0x79583e, 0.78],
      ['BodyHood', 'sphere', PB, [-1, 0, 69], null, [0.31, 0.29, 0.34], 0x39483c, 0.92],
      ['BodyFace', 'sphere', PB, [8, 0, 67], null, [0.205, 0.205, 0.23], 0xa97855, 0.72],
      ['BodyHoodTop', 'cone', PB, [-1, 0, 84], null, [0.24, 0.24, 0.14], 0x303d35, 0.90],
      ['BodyScarf', 'cyl', PB, [2, 0, 51], null, [0.27, 0.25, 0.075], 0xb84a22, 0.72],
      ['BodyScarfTail', 'cube', PB, [-17, -9, 47], ['roll', -18], [0.22, 0.045, 0.055], 0xc45a2c, 0.75],
      ['BodyShoulderL', 'sphere', PB, [0, -23, 39], ['roll', -8], [0.15, 0.15, 0.13], 0x465447, 0.90],
      ['BodyShoulderR', 'sphere', PB, [0, 23, 39], ['roll', 8], [0.15, 0.15, 0.13], 0x465447, 0.90],
      ['ArmL', 'cyl', PAL, [0, 0, -18], null, [0.085, 0.085, 0.30], 0x27352e, 0.82],
      ['ArmR', 'cyl', PAR, [0, 0, -18], null, [0.085, 0.085, 0.30], 0x27352e, 0.82],
      ['HandL', 'sphere', PAL, [0, 0, -39], null, [0.075, 0.075, 0.08], 0xa97855, 0.72],
      ['HandR', 'sphere', PAR, [0, 0, -39], null, [0.075, 0.075, 0.08], 0xa97855, 0.72],
      ['BodyStrap', 'cube', PB, [8, 0, 27], null, [0.025, 0.27, 0.035], 0x9a8058, 0.85],
      ['BodyBelt', 'cyl', PB, [0, 0, -2], null, [0.27, 0.26, 0.055], 0x54402e, 0.90],
      ['BodyBuckle', 'cube', PB, [14, 0, -2], null, [0.025, 0.07, 0.055], 0xb28b50, 0.45],
      ['ThighL', 'cyl', PLL, [0, 0, -23], null, [0.125, 0.125, 0.38], 0x22272a, 0.88],
      ['ThighR', 'cyl', PLR, [0, 0, -23], null, [0.125, 0.125, 0.38], 0x22272a, 0.88],
      ['CalfL', 'cyl', PLL, [0, 0, -58.5], null, [0.10, 0.10, 0.33], 0x292d2e, 0.88],
      ['CalfR', 'cyl', PLR, [0, 0, -58.5], null, [0.10, 0.10, 0.33], 0x292d2e, 0.88],
      ['BootL', 'cube', PLL, [5, 0, -82.5], null, [0.22, 0.14, 0.11], 0x3b3027, 0.95],
      ['BootR', 'cube', PLR, [5, 0, -82.5], null, [0.22, 0.14, 0.11], 0x3b3027, 0.95],
      ['BodyPack', 'cube', PB, [-22, 0, 22], null, [0.18, 0.28, 0.32], 0x5c472e, 0.92],
      ['BodyBlanket', 'cyl', PB, [-23, 0, 44], ['roll', 90], [0.11, 0.30, 0.11], 0x9a6843, 0.90],
      ['BodyLantern', 'sphere', PAR, [4, 0, -50], null, [0.09, 0.09, 0.13], 0xffb45a, 0.2]
    ];
    // local three coords: x = -ue_y, y = ue_z, z = ue_x  (metres)
    var root = new THREE.Group();
    var body = new THREE.Group(); root.add(body);
    var armL = new THREE.Group(), armR = new THREE.Group(), legL = new THREE.Group(), legR = new THREE.Group();
    armL.position.set(0.25, 0.34, 0); armR.position.set(-0.25, 0.34, 0);
    legL.position.set(0.095, -0.02, 0); legR.position.set(-0.095, -0.02, 0);
    body.add(armL, armR, legL, legR);
    var parents = [body, armL, armR, legL, legR];
    var parts = {};
    P.forEach(function (D) {
      var geo = GEO[MESH[D[1]]];
      var isLantern = D[0] === 'BodyLantern';
      var mat = new THREE.MeshStandardMaterial({ color: C('#' + ('000000' + D[6].toString(16)).slice(-6)), roughness: D[7], metalness: isLantern ? 0.1 : 0 });
      if (isLantern) { mat.emissive = C('#ffb45a'); mat.emissiveIntensity = 2.4; }
      var m = new THREE.Mesh(geo, mat);
      var loc = D[3], sc = D[5];
      m.position.set(-loc[1] / 100, loc[2] / 100, loc[0] / 100);
      m.scale.set(sc[1], sc[2], sc[0]);
      if (D[4]) m.rotation.z = -D[4][1] * DEG; // UE Roll (X axis) maps to three +Z with flipped sign under (x=-ue_y, y=ue_z, z=ue_x)
      m.castShadow = true; m.receiveShadow = false;
      parents[D[2]].add(m); parts[D[0]] = m;
      if (isLantern) {
        var pl = new THREE.PointLight(C('#ffb464'), 1.5, spec.lighting.characterLight.attenuationRadiusM, 1.3);
        pl.position.copy(m.position);
        parents[D[2]].add(pl);
        var spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: C('#ffb45a'), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        spr.scale.set(0.6, 0.6, 1); spr.position.copy(m.position); spr.position.z += 0.03;
        parents[D[2]].add(spr);
        charRig = charRig || {}; charRig.lanternLight = pl; charRig.lanternSprite = spr;
      }
    });
    root.add(body);
    scene.add(root);
    charRig = Object.assign(charRig || {}, { root: root, body: body, armL: armL, armR: armR, legL: legL, legR: legR, parts: parts });
    applyLantern();
  }

  /* ══════════════════════ v0.8.2: custom character (world_spec.json player) ══════════════════════
     characterId → characters[] 항목. characters[].glb 가 비어 있으면(파일 없음) 요청조차 하지 않고
     26파츠 절차 탐험가(폴백)를 그대로 쓴다 — 404·콘솔 에러 없음.
     glb 가 있으면 GLTFLoader 로 읽어 26파츠를 숨기고 리깅 GLB + 4클립(Idle/Walk/Run/Jump, 30fps·내장)으로 바꾼다.
     · 접지: GLB 는 발바닥 y=0 · 몸통 가운데 정렬(nativeCentered) · 키 nativeHeightM → wrap 을 캡슐 바닥(-CAPSULE_HALF)에.
            각 클립은 베이크 시 접지 보정(지지 발 y=0.000)이 들어가 있어 정지/걷기/뛰기 모두 발이 바닥에 붙는다.
     · 보폭↔속도: 클립의 nativeSpeedMps(접지 발이 미끄러지지 않는 속도) 로 timeScale = 현재 속도 / nativeSpeedMps.
     · 전환: crossFade 0.10~0.16s. 공중: Jump 를 apexStart(0.40s)에서 멈춰 정점 자세 유지 → 착지 순간 landTime(0.44s)부터 스쿼시 재생. */
  function characterSpec() {
    var P = spec && spec.player;
    if (!P) return null;
    var id = P.characterId || '', list = P.characters || [], entry = null, i;
    var isProc = (!id || id.toLowerCase() === 'procedural');
    if (!isProc) { for (i = 0; i < list.length; i++) { if (list[i] && String(list[i].id).toLowerCase() === id.toLowerCase()) { entry = list[i]; break; } } }
    var glb = isProc ? '' : ((entry && entry.glb) ? entry.glb : ((!entry && P.glb) ? P.glb : ''));
    return { id: id, entry: entry, glb: glb || '' };
  }
  function characterSummary() {
    var cs = characterSpec();
    if (!cs || !cs.id || cs.id.toLowerCase() === 'procedural') return ' · 캐릭터: 26파츠 절차(지정)';
    if (!cs.glb) return ' · 캐릭터: 26파츠 절차 폴백 (' + cs.id + ' GLB 파일 없음)';
    var cl = (cs.entry && cs.entry.clips) || {};
    var names = []; for (var k in cl) names.push(cl[k].name || k);
    return ' · 캐릭터: ' + cs.id + (names.length ? ' (' + names.join('/') + ')' : '');
  }
  function loadCustomCharacter() {
    var cs = characterSpec();
    var P = (spec && spec.player) || {};
    customChar = { id: cs ? cs.id : '', mode: 'procedural', status: 'procedural', url: '', clip: '', clips: [], tris: 0, rate: 0, state: '', actions: null, mixer: null };
    if (!cs) return;
    if (!cs.id || cs.id.toLowerCase() === 'procedural') return;
    if (!cs.glb) { customChar.status = 'awaiting_glb_file'; return; }   // glb 경로 비어 있음 → 요청 없음 → 26파츠 폴백
    var E = cs.entry || {};
    customChar.url = cs.glb;
    customChar.status = 'loading';
    new THREE.GLTFLoader().load(cs.glb, function (g) {
      try {
        var inner = new THREE.Group(); inner.add(g.scene || g.scenes[0]);
        var wrap = new THREE.Group(); wrap.add(inner);
        wrap.updateMatrixWorld(true);
        var bb = new THREE.Box3().setFromObject(wrap);
        var nativeH = Math.max(0.01, bb.max.y - bb.min.y);
        if (!E.nativeCentered) {                                                   // (구형 GLB) 발바닥 y=0 · 가로 가운데 정렬
          var cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
          inner.position.set(-cx, -bb.min.y, -cz);
        }
        var heightM = (E.heightM !== undefined ? E.heightM : (P.heightM || 1.7));
        var refH = (E.nativeHeightM !== undefined ? E.nativeHeightM : nativeH);     // Traveler: 모자 꼭대기 기준 1.70m (지팡이 끝 1.83m 는 제외)
        var sc = heightM / refH;
        wrap.scale.setScalar(sc);
        wrap.position.set(0, -CAPSULE_HALF, 0);                                    // 캡슐 바닥에 발바닥(클립의 지지 발 y=0)
        wrap.rotation.y = (E.yawOffsetDeg !== undefined ? E.yawOffsetDeg : (P.yawOffsetDeg || 0)) * DEG;
        var tris = 0;
        g.scene.traverse(function (o) {
          if (!o.isMesh && !o.isSkinnedMesh) return;
          o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
          if (o.geometry) tris += Math.round((o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3);
          var ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach(function (m) {
            if (!m) return; m.envMapIntensity = 0.6;
            if (m.map) m.map.anisotropy = 4; if (m.normalMap) m.normalMap.anisotropy = 4;
            if (m.emissiveMap) m.emissiveIntensity = 1.35;                          // v0.8.3: Emission 맵 = 노란 눈 발광 (2.4 → 1.35, 얼굴이 하얗게 타지 않게)
          });
        });
        charRig.root.add(wrap);
        // ── 4클립 (Idle / Walk / Run / Jump) ──
        var byName = {};
        (g.animations || []).forEach(function (c) { byName[c.name] = c; });
        var mixer = new THREE.AnimationMixer(g.scene);
        var C = (E.clips || {}), actions = {}, info = {}, names = [];
        if (!C.idle && !C.walk && g.animations && g.animations.length) {              // (구형 GLB 폴백) 첫 클립 = 걷기
          for (var q0 = 0; q0 < g.animations.length; q0++) if (/walk/i.test(g.animations[q0].name || '')) { C = { walk: { name: g.animations[q0].name } }; break; }
          if (!C.walk) C = { walk: { name: g.animations[0].name } };
        }
        for (var key in C) {
          var ci = C[key], clip = byName[ci.name] || null;
          if (!clip) { for (var qn in byName) if (qn.toLowerCase() === String(ci.name).toLowerCase()) clip = byName[qn]; }
          if (!clip) continue;
          var act = mixer.clipAction(clip);
          if (ci.loop === false) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; }
          else act.setLoop(THREE.LoopRepeat, Infinity);
          actions[key] = act; info[key] = ci;
          names.push(key + ':' + clip.name + '(' + clip.duration.toFixed(2) + 's)');
        }
        // 26파츠 절차 몸 숨기기 — 랜턴 조명(charRig.lanternLight)은 켜 둔 채 몸통 허리 높이로 옮긴다
        for (var k in charRig.parts) if (charRig.parts[k]) charRig.parts[k].visible = false;
        if (charRig.lanternSprite) charRig.lanternSprite.visible = false;
        if (charRig.lanternLight) charRig.lanternLight.position.set(0, 0.15, 0.1);
        customChar.mode = 'custom'; customChar.status = 'loaded'; customChar.wrap = wrap; customChar.mixer = mixer;
        customChar.actions = actions; customChar.clipInfo = info; customChar.clips = names;
        customChar.tris = tris; customChar.scale = sc; customChar.heightM = heightM; customChar.nativeHeightM = refH;
        customChar.fadeSec = (E.fadeSeconds !== undefined ? E.fadeSeconds : 0.15);
        customChar.wasGrounded = state ? state.grounded : true; customChar.jumpHolding = false; customChar.jumpRecover = false; customChar.rate = 1;
        var firstKey = actions.idle ? 'idle' : (actions.walk ? 'walk' : (Object.keys(actions)[0] || ''));
        if (firstKey) { var fa = actions[firstKey]; fa.reset(); fa.setEffectiveWeight(1); fa.play(); customChar.state = firstKey; }
        customChar.clip = names.join(' ');
        if (window.console && console.info) console.info('MICROVERSE Character: custom mesh loaded (' + cs.glb + ', ' + cs.id + ', ' + tris + ' tris, clips ' + names.join(' ') + ', scale ' + sc.toFixed(3) + ')');
      } catch (err) {
        customChar.status = 'load_error'; customChar.error = String((err && err.message) || err);
        if (window.console && console.info) console.info('MICROVERSE Character: fallback to procedural 26-part (character load error: ' + customChar.error + ')');
      }
    }, undefined, function () {
      customChar.status = 'load_failed';
      if (window.console && console.info) console.info('MICROVERSE Character: fallback to procedural 26-part (could not load ' + cs.glb + ')');
    });
  }

  /* ── v0.8.2: 상태 전환(crossFade) + 접지 그림자 ── */
  function charFadeTo(key, dur) {
    var cc = customChar; if (!cc || cc.mode !== 'custom' || !cc.actions) return;
    var next = cc.actions[key]; if (!next || cc.state === key) return;
    var prev = cc.state ? cc.actions[cc.state] : null;
    dur = (dur === undefined ? cc.fadeSec : dur);
    next.reset(); next.enabled = true; next.setEffectiveTimeScale(1); next.setEffectiveWeight(1); next.paused = false; next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, dur, false);
    cc.state = key;
  }
  function updateCharAnim(dt) {
    var cc = customChar;
    if (!cc || cc.mode !== 'custom' || !cc.mixer) return;
    var A_ = cc.actions || {}, info = cc.clipInfo || {};
    var speed = Math.hypot(state.vel.x, state.vel.y);
    // ── 도약 / 착지 순간 ──
    if (cc.wasGrounded && !state.grounded) {                     // 공중으로 → Jump 시작
      if (A_.jump) { cc.jumpHolding = false; cc.jumpRecover = false; charFadeTo('jump', 0.10); A_.jump.paused = false; A_.jump.time = 0; }
    } else if (!cc.wasGrounded && state.grounded) {              // 착지 → 정점 자세에서 landTime(스쿼시) 으로 점프 후 재생
      if (A_.jump && cc.state === 'jump') {
        var ji = info.jump || {};
        A_.jump.paused = false;
        A_.jump.time = Math.max(A_.jump.time, (ji.landTime !== undefined ? ji.landTime : 0.44));
        cc.jumpRecover = true; cc.jumpHolding = false;
      }
    }
    cc.wasGrounded = state.grounded;
    if (!state.grounded) {
      if (A_.jump) {
        var jinfo = info.jump || {}, j = A_.jump, apex = (jinfo.apexStart !== undefined ? jinfo.apexStart : 0.40);
        if (cc.state !== 'jump') charFadeTo('jump', 0.10);
        if (!cc.jumpHolding && j.time >= apex) { j.time = apex; j.paused = true; cc.jumpHolding = true; }   // 정점 자세 유지(상승 끝~낙하)
      } else if (A_.idle) charFadeTo('idle', 0.12);
    } else if (cc.jumpRecover) {
      var jr = A_.jump;
      if (!jr || jr.time >= jr.getClip().duration - 0.02) { cc.jumpRecover = false; cc.jumpHolding = false; }
    }
    if (state.grounded && !cc.jumpRecover) {
      var key;
      if (speed < 0.12) key = 'idle';
      else if (state.sprinting && speed > WALK_SPEED * 1.02 && A_.run) key = 'run';
      else key = 'walk';
      if (key === 'idle' || !A_[key]) { if (A_.idle) charFadeTo('idle', cc.fadeSec); cc.rate = 1; }
      else {
        var ci = info[key] || {}, isWalk = (key === 'walk');
        var nativeSp = (ci.nativeSpeedMps || (isWalk ? 1.10 : 2.10));
        var target = clamp(speed / nativeSp, isWalk ? 0.55 : 0.70, isWalk ? 1.90 : 2.20);   // v0.8.3: 달리기 5.5 m/s ÷ 3.21 = 1.71배 (상한 2.2)
        charFadeTo(key, isWalk ? cc.fadeSec : 0.16);
        cc.rate += (target - cc.rate) * Math.min(1, 10 * dt);
        A_[key].setEffectiveTimeScale(cc.rate);
      }
    }
    cc.mixer.update(dt);
  }
  function makeShadowTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(64, 64, 3, 64, 64, 63);
    gr.addColorStop(0.0, 'rgba(0,0,0,0.92)'); gr.addColorStop(0.42, 'rgba(0,0,0,0.62)');
    gr.addColorStop(0.72, 'rgba(0,0,0,0.26)'); gr.addColorStop(1.0, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    var t = new THREE.CanvasTexture(c); return t;
  }
  function buildContactShadow() {
    var mat = new THREE.MeshBasicMaterial({ map: makeShadowTexture(), color: 0x000000, transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    m.rotation.x = -Math.PI / 2; m.renderOrder = 3; m.frustumCulled = false; m.visible = false;
    scene.add(m);
    shadowBlob = { mesh: m, mat: mat };
  }
  function updateContactShadow() {
    if (!shadowBlob) return;
    var cs = characterSpec(), E = (cs && cs.entry) || {}, sh = E.shadow || {};
    var rad = (sh.radiusM !== undefined ? sh.radiusM : 0.52), base = (sh.opacity !== undefined ? sh.opacity : 0.78);
    var feetZ = state.pos.z - CAPSULE_HALF;
    var gz = supportZ(state.pos.x, state.pos.y, feetZ + 0.04, 0.04);
    if (!isFinite(gz) || gz < -50) gz = 0;
    var h = Math.max(0, feetZ - gz);
    var k = clamp(1 - h / 2.0, 0.22, 1);                         // 점프 높이에 따라 흐려지고 작아진다
    shadowBlob.mesh.position.set(state.pos.x, gz + 0.03, state.pos.y);
    shadowBlob.mesh.scale.set(rad * 2 * 0.95 * (0.72 + 0.28 * k), rad * 2 * 1.25 * (0.72 + 0.28 * k), 1);
    shadowBlob.mat.opacity = base * k;
    shadowBlob.mesh.visible = (customChar && customChar.mode === 'custom') && (state.grounded || h < 2.0);
  }

  /* ══════════════════════ giant ant (13 parts) ══════════════════════ */
  function buildAnt() {
    var cs = spec.critters && spec.critters[0]; if (!cs) return;
    var MAT = { chitin: stdMat('#3a2414', 0.5), dark: stdMat('#24160c', 0.45), joint: stdMat('#5a3a1e', 0.75), eye: stdMat('#080808', 0.15) };
    if (window.MV && MV.tex) {   // CC0-free procedural chitin texture (MV.tex.chitinTextures) on the body plates
      var chit = MV.tex.chitinTextures(3);
      MAT.chitin.map = chit.map; MAT.chitin.normalMap = chit.normalMap; MAT.chitin.color = C('#d2ac80'); MAT.chitin.roughness = 0.42; MAT.chitin.normalScale = new THREE.Vector2(1.0, 1.0);
      MAT.dark.map = chit.map; MAT.dark.normalMap = chit.normalMap; MAT.dark.color = C('#a07a54'); MAT.dark.roughness = 0.4; MAT.dark.normalScale = new THREE.Vector2(1.0, 1.0);
      MAT.joint.map = chit.map; MAT.joint.normalMap = chit.normalMap; MAT.joint.color = C('#b58c60'); MAT.joint.roughness = 0.6; MAT.joint.normalScale = new THREE.Vector2(1.0, 1.0);
      regEnv(MAT.chitin, 0.5); regEnv(MAT.dark, 0.45); regEnv(MAT.joint, 0.4);
    }
    var root = new THREE.Group();
    function part(geo, mat, px, py, pz, sx, sy, sz, shadow) {
      var m = new THREE.Mesh(geo, mat);
      m.position.set(-py / 100, pz / 100, px / 100);
      m.scale.set(sy, sz, sx); // UE(x fwd,y right,z up) -> local(x=-y,y=z,z=x)
      m.castShadow = shadow !== false; root.add(m); return m;
    }
    part(GEO.sphere, MAT.chitin, 0, 0, 110, 1.8, 1.4, 1.2);
    part(GEO.sphere, MAT.dark, -165, 0, 135, 2.4, 1.8, 1.6);
    part(GEO.sphere, MAT.chitin, 175, 0, 105, 1.4, 1.2, 1.0);
    part(GEO.sphere, MAT.eye, 235, -42, 130, 0.22, 0.22, 0.22, false);
    part(GEO.sphere, MAT.eye, 235, 42, 130, 0.22, 0.22, 0.22, false);
    var antL = new THREE.Mesh(GEO.cylLo, MAT.joint);
    antL.position.set(0.28, 1.72, 2.62); antL.scale.set(0.05, 2.2, 0.05); antL.rotation.set(50 * DEG, -22 * DEG, 0, 'YXZ'); root.add(antL);
    var antR = new THREE.Mesh(GEO.cylLo, MAT.joint);
    antR.position.set(-0.28, 1.72, 2.62); antR.scale.set(0.05, 2.2, 0.05); antR.rotation.set(50 * DEG, 22 * DEG, 0, 'YXZ'); root.add(antR);
    var legs = [], attachX = [70, 0, -70], phaseOffset = [0, Math.PI, 0];
    for (var side = 0; side < 2; side++) {
      var sign = side === 0 ? 1 : -1, baseYaw = side === 0 ? 65 : -65;
      for (var k = 0; k < 3; k++) {
        var m = new THREE.Mesh(GEO.box, MAT.joint);
        m.scale.set(0.07, 0.06, 1.6); m.castShadow = true; root.add(m);
        legs.push({ mesh: m, baseYaw: baseYaw, phase: side === 0 ? phaseOffset[k] : phaseOffset[k] + Math.PI, ax: attachX[k], ay: sign * 60 });
      }
    }
    var home = { x: cs.homeXM, y: cs.homeYM, z: cs.groundZcm / 100 };
    var patrolR = Math.max(2, cs.patrolRadiusM);
    root.position.set(home.x + patrolR, 0, home.y);
    scene.add(root);
    ant = {
      root: root, legs: legs, antL: antL, antR: antR, home: home, patrolR: patrolR,
      patrolSpeed: cs.patrolSpeedMps, fleeSpeed: cs.fleeSpeedMps, fleeRadius: cs.fleeRadiusM, maxRange: Math.max(patrolR + 5, cs.maxRangeM),
      x: home.x + patrolR, y: home.y, yaw: 0, patrolAngle: Math.atan2(0, patrolR), fleeing: false, fleeTime: 0, legPhase: 0
    };
    updateAntLegs(0);
  }
  function updateAntLegs(dt) {
    if (!ant) return;
    var speedCm = (ant.fleeing ? ant.fleeSpeed : ant.patrolSpeed) * 100;
    ant.legPhase += dt * (3.0 + 0.014 * speedCm);
    var amp = (ant.fleeing ? 26 : 16) * DEG;
    for (var i = 0; i < ant.legs.length; i++) {
      var L = ant.legs[i], yaw = L.baseYaw * DEG + Math.sin(ant.legPhase + L.phase) * amp;
      var dx = Math.cos(yaw), dy = Math.sin(yaw);
      L.mesh.position.set(-(L.ay / 100 + dy * 0.8), 0.70, L.ax / 100 + dx * 0.8);
      L.mesh.rotation.y = -yaw;
    }
    var sway = Math.sin(ant.legPhase * 0.5) * 6 * DEG;
    ant.antL.rotation.y = -22 * DEG + sway;
    ant.antR.rotation.y = 22 * DEG - sway;
  }

  /* ══════════════════════ ground / support queries ══════════════════════ */
  function logSurfaceZ(x, y) {
    var lb = spec.logBridge, R = lb.diameterM / 2;
    if (Math.abs(x) <= R && Math.abs(y - lb.centerM[1]) <= lb.lengthM / 2) return lb.centerM[2] + Math.sqrt(Math.max(0, R * R - x * x));
    return -Infinity;
  }
  function hillsSurfaceZ(x, y) {
    var best = -Infinity;
    for (var i = 0; i < hills.length; i++) {
      var h = hills[i], dx = x - h.x, dy = y - h.y, d2 = dx * dx + dy * dy;
      if (d2 < h.R * h.R) { var z = -h.H + 2 * h.H * Math.sqrt(1 - d2 / (h.R * h.R)); if (z > best) best = z; }
    }
    return best;
  }
  function capsSurfaceZ(x, y) {
    var best = -Infinity;
    for (var i = 0; i < mCaps.length; i++) {
      var m = mCaps[i], dx = x - m.x, dy = y - m.y, d2 = dx * dx + dy * dy;
      if (d2 < m.R * m.R) { var z = m.centerZ + 0.25 * m.R * Math.sqrt(1 - d2 / (m.R * m.R)); if (z > best) best = z; }
    }
    return best;
  }
  function supportZ(x, y, feetZ, step) {
    step = step === undefined ? 0.55 : step;
    var best = 0; // flat ground always at 0
    var c = logSurfaceZ(x, y); if (c <= feetZ + step && c > best) best = c;
    c = hillsSurfaceZ(x, y); if (c <= feetZ + step && c > best) best = c;
    c = capsSurfaceZ(x, y); if (c <= feetZ + step && c > best) best = c;
    return best;
  }
  function highestTerrainZ(x, y) { return Math.max(0, logSurfaceZ(x, y), hillsSurfaceZ(x, y)); }

  /* ══════════════════════ day / night ══════════════════════ */
  var dayInfo = { elev: 17.5, dayAlpha: 1, toSun: new THREE.Vector3(0, 0.3, -1), fogDay: C(spec ? '#5c8672' : '#5c8672') };
  function updateSun(dt) {
    var L = spec.lighting, dn = L.dayNight;
    if (dt > 0 && dn.enabled) state.dayTime += dt * state.timeScale;
    var phase = (dn.enabled ? (state.dayTime / dn.cycleSeconds) % 1 : 0.25) * TAU;
    var elev = dn.minElevationDeg + (dn.maxElevationDeg - dn.minElevationDeg) * (0.5 + 0.5 * Math.sin(phase));
    var azim = L.sun.baseAzimuthDeg + dn.azimuthSwingDeg * Math.cos(phase);
    var dayAlpha = clamp((elev - dn.dayAlphaMinElevDeg) / Math.max(0.01, dn.dayAlphaMaxElevDeg - dn.dayAlphaMinElevDeg), 0, 1);
    var e = elev * DEG, a = azim * DEG;
    var toSun = new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)).normalize();
    dayInfo.elev = elev; dayInfo.dayAlpha = dayAlpha;
    dayInfo.toSun.copy(toSun);
    // sun light
    sun.position.copy(toSun).multiplyScalar(420).add(sun.target.position);
    sun.intensity = lerp(0.28, 2.0, dayAlpha);
    if (fill) fill.intensity = lerp(0.08, 0.22, dayAlpha);
    var dayCol = C(L.sun.color), nightCol = C(dn.nightSunColor);
    sun.color.copy(nightCol).lerp(dayCol, dayAlpha);
    hemi.intensity = lerp(0.12, 0.34, dayAlpha);
    hemi.color.copy(C('#4d6f96')).lerp(C('#a9cfbf'), dayAlpha);
    hemi.groundColor.copy(C('#0c1420')).lerp(C('#1c2a16'), dayAlpha);
    // fog
    var fogDay = C('#3e6a5a'), fogNight = C(dn.nightFogColor);
    scene.fog.color.copy(fogNight).lerp(fogDay, dayAlpha);
    scene.fog.density = lerp(0.0038, 0.0017, dayAlpha);      // v0.8.3: 낮의 숲 안개 — 멀수록 푸르게 잦아들되 안개 너머 실루엣이 보이게
    if (renderer) renderer.toneMappingExposure = lerp(0.62, 0.86, dayAlpha);
    if (skyUniforms) { skyUniforms.uFogCol.value.copy(scene.fog.color); skyUniforms.uFogCol.value.multiplyScalar(1.5); }
    // HDRI environment light follows the time of day
    var envK = lerp(0.10, 0.85, dayAlpha);
    for (var ei = 0; ei < ASSET.envMats.length; ei++) ASSET.envMats[ei].m.envMapIntensity = ASSET.envMats[ei].base * envK;
    // sky
    var u = skyUniforms;
    u.uTop.value.copy(new THREE.Color('#070d1e')).lerp(new THREE.Color('#1c4a55'), dayAlpha);
    u.uHor.value.copy(new THREE.Color('#121b30')).lerp(new THREE.Color('#cdbb8c'), dayAlpha);
    u.uGround.value.copy(new THREE.Color('#090f1a')).lerp(new THREE.Color('#1e2e26'), dayAlpha);
    u.uSunCol.value.copy(new THREE.Color('#8fa8ff')).lerp(new THREE.Color('#ffd9a0'), dayAlpha);
    u.uSunDir.value.copy(toSun);
    u.uDay.value = dayAlpha; u.uNight.value = 1 - dayAlpha;
    // glow sprites: stronger at night
    var glowScale = lerp(1.9, 0.85, dayAlpha);
    for (var i = 0; i < glowSprites.length; i++) glowSprites[i].mat.opacity = Math.min(1, glowSprites[i].base * glowScale);
    for (var k = 0; k < mushrooms.length; k++) {
      var mu = mushrooms[k];
      if (mu.light) {
        mu.light.intensity = mu.light.userData.base * lerp(2.0, 0.8, dayAlpha) * (1 + mu.pulse * 1.5);
      }
    }
    if (charRig && charRig.lanternLight) charRig.lanternLight.intensity = lerp(2.2, 1.2, dayAlpha);
    // HUD time pill
    var pill = hudCache.timeKey;
    var key = (dayAlpha > 0.5 ? 'day' : 'night') + (state.timeScale > 1 ? 'fast' : '');
    if (pill !== key) {
      hudCache.timeKey = key;
      var tp = $('timePill');
      tp.textContent = (dayAlpha > 0.5 ? '☀ 낮' : '🌙 밤') + (state.timeScale > 1 ? ' · 10x' : '');
      tp.className = state.timeScale > 1 ? 'fast' : '';
    }
  }

  /* ══════════════════════ player simulation ══════════════════════ */
  function readMoveInput() {
    var mf = 0, mr = 0;
    if (keys['KeyW'] || keys['ArrowUp']) mf += 1;
    if (keys['KeyS'] || keys['ArrowDown']) mf -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) mr += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) mr -= 1;
    if (joy.active) { mr += joy.x; mf += -joy.y; }
    var len = Math.hypot(mf, mr);
    if (len > 1) { mf /= len; mr /= len; }
    return { f: mf, r: mr, len: Math.min(1, len), sprint: !!(keys['ShiftLeft'] || keys['ShiftRight'] || sprintToggle) };
  }

  function updatePlayer(dt) {
    var inp = readMoveInput();
    var cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
    var wx = cy * inp.f + (-sy) * inp.r, wy = sy * inp.f + cy * inp.r;
    var speed = inp.sprint ? SPRINT_SPEED : WALK_SPEED;
    state.sprinting = !!(inp.sprint && inp.len > 0.05);
    state.moving = inp.len > 0.05;
    var tvx = wx * speed, tvy = wy * speed;
    var acc = state.grounded ? 13.0 : 3.6;
    var k = Math.min(1, acc * dt);
    state.vel.x += (tvx - state.vel.x) * k;
    state.vel.y += (tvy - state.vel.y) * k;
    if (inp.len > 0.01) {
      state.facing = dampAngle(state.facing, Math.atan2(wy, wx), 10.0, dt);
    }
    if (jumpQueued) {
      jumpQueued = false;
      if (state.grounded) { state.vel.z = JUMP_VEL; state.grounded = false; }
    }
    if (!state.grounded) state.vel.z -= GRAVITY * dt;

    var nx = state.pos.x + state.vel.x * dt, ny = state.pos.y + state.vel.y * dt;
    var nz = state.pos.z + state.vel.z * dt;

    // collisions: mushroom stems, tree trunks, ant
    var feetZ = state.pos.z - CAPSULE_HALF;
    for (var i = 0; i < mCaps.length; i++) {
      var m = mCaps[i], minR = 0.13 * m.R + CAPSULE_RADIUS;
      if (feetZ < m.H - 0.5) {
        var dx = nx - m.x, dy = ny - m.y, d = Math.hypot(dx, dy);
        if (d < minR && d > 1e-4) { nx = m.x + dx / d * minR; ny = m.y + dy / d * minR; }
      }
    }
    for (var t = 0; t < trunks.length; t++) {
      var tr = trunks[t], minT = tr.r + CAPSULE_RADIUS, ddx = nx - tr.x, ddy = ny - tr.y, dd = Math.hypot(ddx, ddy);
      if (dd < minT && dd > 1e-4) { nx = tr.x + ddx / dd * minT; ny = tr.y + ddy / dd * minT; }
    }
    if (ant) {
      var adx = nx - ant.x, ady = ny - ant.y, ad = Math.hypot(adx, ady), minA = 1.35;
      if (ad < minA && ad > 1e-4 && feetZ < 2.6) {
        nx = ant.x + adx / ad * minA; ny = ant.y + ady / ad * minA;
        // push the player a little when the ant walks into them
      }
    }
    // step towards ledge: re-evaluate support
    var sup;
    if (state.grounded) {
      sup = supportZ(nx, ny, feetZ, 0.6);
      if (sup < feetZ - 0.42) {
        state.grounded = false; // walked off an edge
      } else {
        nz = sup + CAPSULE_HALF;
        state.vel.z = 0;
      }
    } else {
      sup = supportZ(nx, ny, feetZ + 0.2, 0.6);
      if (state.vel.z <= 0 && nz - CAPSULE_HALF <= sup + 0.005) {
        nz = sup + CAPSULE_HALF; state.vel.z = 0; state.grounded = true;
        state.anim.land = 0.12;
      }
    }
    state.pos.x = nx; state.pos.y = ny; state.pos.z = nz;

    // mushroom jump pad
    if (state.launchCd > 0) state.launchCd = Math.max(0, state.launchCd - dt);
    if (state.grounded && state.launchCd <= 0) {
      var feet = state.pos.z - CAPSULE_HALF;
      for (var j = 0; j < mCaps.length; j++) {
        var pad = mCaps[j];
        var ddx2 = state.pos.x - pad.x, ddy2 = state.pos.y - pad.y, d2 = ddx2 * ddx2 + ddy2 * ddy2;
        if (d2 >= Math.pow(pad.R * 0.9, 2)) continue;
        var uu = clamp(Math.sqrt(d2) / pad.R, 0, 0.999);
        var surfZ = pad.topZ - 0.25 * pad.R * (1 - Math.sqrt(1 - uu * uu));
        if (Math.abs(feet - surfZ) > 0.9) continue;
        var dlen = Math.sqrt(d2);
        var dirx, diry;
        if (dlen < 0.3) { dirx = Math.cos(state.facing); diry = Math.sin(state.facing); }
        else { dirx = ddx2 / dlen; diry = ddy2 / dlen; }
        state.vel.x = dirx * 6.5; state.vel.y = diry * 6.5; state.vel.z = 11.0; state.grounded = false;
        state.launchCd = 0.7;
        mushrooms[j].pulse = 1.0;
        showToast('발광 버섯 점프대! 위로 점프 + 앞으로 가속');
        break;
      }
    }
  }

  function updateSurvival(dt) {
    var s = state.survival;
    state.elapsed += dt; state.tickAcc += dt;
    var guard = 0;
    while (state.tickAcc >= 1 && guard < 8) {
      state.tickAcc -= 1; guard++;
      s.hunger = clamp(s.hunger - 0.05, 0, 100);
      s.water = clamp(s.water - 0.08, 0, 100);
      s.tox = clamp(s.tox - 0.02, 0, 100);
      var target = (s.hunger < 25 || s.water < 25) ? 36.1 : 36.8;
      var diff = target - s.temp, mv = 0.002;
      s.temp += clamp(diff, -mv, mv);
    }
  }

  /* ══════════════════════ ant simulation ══════════════════════ */
  function updateAnt(dt) {
    if (!ant) return;
    var toPX = state.pos.x - ant.x, toPY = state.pos.y - ant.y, dist = Math.hypot(toPX, toPY);
    if (ant.fleeing) {
      ant.fleeTime -= dt;
      if (ant.fleeTime <= 0 || dist > ant.fleeRadius * 1.6) ant.fleeing = false;
    }
    if (!ant.fleeing && dist < ant.fleeRadius) { ant.fleeing = true; ant.fleeTime = 2.6; }
    var mvx = 0, mvy = 0, speed = ant.fleeing ? ant.fleeSpeed : ant.patrolSpeed;
    if (ant.fleeing && dist > 0.01) {
      mvx = -toPX / dist * speed; mvy = -toPY / dist * speed;
      ant.x += mvx * dt; ant.y += mvy * dt;
      var fx = ant.x - ant.home.x, fy = ant.y - ant.home.y, hd = Math.hypot(fx, fy);
      if (hd > ant.maxRange) {
        ant.x = ant.home.x + fx / hd * ant.maxRange; ant.y = ant.home.y + fy / hd * ant.maxRange;
        ant.fleeing = false;
        ant.patrolAngle = Math.atan2(ant.y - ant.home.y, ant.x - ant.home.x);
      }
    } else {
      ant.patrolAngle += (ant.patrolSpeed / ant.patrolR) * dt;
      var tx = ant.home.x + Math.cos(ant.patrolAngle) * ant.patrolR, ty = ant.home.y + Math.sin(ant.patrolAngle) * ant.patrolR;
      var ddx = tx - ant.x, ddy = ty - ant.y, td = Math.hypot(ddx, ddy);
      if (td > 0.01) {
        var step = Math.min(speed * dt, td);
        mvx = ddx / td * speed; mvy = ddy / td * speed;
        ant.x += ddx / td * step; ant.y += ddy / td * step;
      }
    }
    ant.y = ant.y;
    if (Math.hypot(mvx, mvy) > 1e-4) ant.yaw = dampAngle(ant.yaw, Math.atan2(mvy, mvx), 5.0, dt);
    ant.root.position.set(ant.x, ant.home.z, ant.y);
    ant.root.rotation.y = Math.PI / 2 - ant.yaw;
    updateAntLegs(dt);
  }

  /* ══════════════════════ actions: interact / use / scan / plant ══════════════════════ */
  function selectSlot(i) {
    if (i < 0 || i > 3) return;
    state.selected = i;
  }
  function interact() {
    if (!started || menuOpen) return;
    var best = null, bestD = 4.8 * 4.8;
    for (var i = 0; i < pickups.length; i++) {
      var p = pickups[i]; if (p.collected) continue;
      var dx = state.pos.x - p.x, dy = state.pos.y - p.y, dz = state.pos.z - p.z;
      var d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD) { bestD = d2; best = p; }
    }
    if (!best) { showToast('채집할 아이템이 가까이에 없어 (E / 4.8m 안)'); return; }
    best.collected = true; best.group.visible = false;
    if (state.collected.indexOf(best.i) < 0) state.collected.push(best.i);
    var type = best.type;
    if (type >= 0 && type < 4) { state.hotbar[type] += 1; state.selected = type; }
    state.anim.gather = 0.35;
    if (type === 0) { state.survival.hunger = clamp(state.survival.hunger + 8, 0, 100); showToast('발광 버섯 +1'); }
    else if (type === 1) showToast('이끼 잎 +1');
    else if (type === 2) { state.survival.water = clamp(state.survival.water + 12, 0, 100); showToast('이슬 +1'); }
    saveProgress(false);
  }
  function useSelected() {
    if (!started || menuOpen) return;
    var s = state.survival;
    switch (state.selected) {
      case 0:
        if (state.hotbar[0] > 0) { state.hotbar[0]--; s.hunger = clamp(s.hunger + 18, 0, 100); showToast('발광 버섯을 먹었다 — 허기 +18'); saveProgress(false); }
        else showToast('발광 버섯이 없다');
        break;
      case 1:
        if (state.hotbar[1] > 0) { state.hotbar[1]--; s.hunger = clamp(s.hunger + 8, 0, 100); s.water = clamp(s.water + 4, 0, 100); showToast('이끼 잎을 먹었다 — 허기 +8 · 수분 +4'); saveProgress(false); }
        else showToast('이끼 잎이 없다');
        break;
      case 2:
        if (state.hotbar[2] > 0) { state.hotbar[2]--; s.water = clamp(s.water + 24, 0, 100); showToast('이슬을 마셨다 — 수분 +24'); saveProgress(false); }
        else showToast('이슬이 없다');
        break;
      case 3:
        state.lantern = !state.lantern; applyLantern();
        showToast(state.lantern ? '랜턴 켬' : '랜턴 끔'); saveProgress(false);
        break;
    }
  }
  function applyLantern() {
    if (!charRig) return;
    var isCustom = !!(customChar && customChar.mode === 'custom');
    if (charRig.lanternLight) charRig.lanternLight.visible = state.lantern;
    if (charRig.lanternSprite) charRig.lanternSprite.visible = state.lantern && !isCustom;   // 커스텀 GLB 면 절차 랜턴 스프라이트는 숨김
    if (charRig.parts.BodyLantern) charRig.parts.BodyLantern.material.emissiveIntensity = state.lantern ? 2.4 : 0.12;
  }
  function popcount(mask) { var c = 0; for (var i = 0; i < 30; i++) if (mask & (1 << i)) c++; return c; }
  function setScanHeld(v) {
    if (v && !state.scanHeld) { /* start */ }
    state.scanHeld = v;
    if (!v) { state.scanProgress = 0; state.scanTarget = -1; }
  }
  function updateScan(dt) {
    if (!state.scanHeld) { state.scanProgress = 0; state.scanTarget = -1; return; }
    var cx = Math.cos(state.yaw), cy = Math.sin(state.yaw);
    var minDot = Math.cos(spec.codex.viewAngleDeg * DEG), range = spec.codex.rangeCm / 100;
    var best = -1, bestDot = -2;
    for (var i = 0; i < mCaps.length; i++) {
      var m = mCaps[i];
      if (i >= spec.codex.total) continue;
      if (state.codexMask & (1 << i)) continue;
      var tx = m.x - state.pos.x, ty = m.y - state.pos.y, d = Math.hypot(tx, ty);
      if (d > range || d < 1e-3) continue;
      var dot = (cx * tx + cy * ty) / d;
      if (dot >= minDot && dot > bestDot) { bestDot = dot; best = i; }
    }
    if (best < 0) { state.scanProgress = 0; state.scanTarget = -1; return; }
    if (best !== state.scanTarget) { state.scanTarget = best; state.scanProgress = 0; }
    state.scanProgress += dt;
    if (state.scanProgress >= spec.codex.holdSeconds) {
      registerCodex(best);
      state.scanProgress = 0; state.scanTarget = -1;
    }
  }
  function registerCodex(heroIdx) {
    if (heroIdx < 0 || heroIdx >= spec.codex.total) return;
    var bit = 1 << heroIdx;
    if (state.codexMask & bit) return;
    state.codexMask |= bit;
    var found = popcount(state.codexMask);
    if (found >= spec.codex.total) {
      state.survival.water = 100; state.survival.hunger = 100;
      var reward = spec.planting.codexRewardSeeds;
      state.seeds += reward;
      showToast('도감 완성! ' + found + ' / ' + spec.codex.total + ' — 씨앗 ' + reward + '개를 받았다 (G 또는 PLANT 로 심기)', 4.2);
      saveProgress(false);
    } else {
      showToast('도감 등록 — 이끼 숲 ' + found + ' / ' + spec.codex.total);
    }
  }
  function addPlant(x, y, z, grow) {
    var g = new THREE.Group(); g.position.set(x, z, y);
    var stem = new THREE.Mesh(GEO.cylLo, stdMat('#9a8c76', 0.85));
    stem.scale.set(0.07, 0.6, 0.07); stem.position.y = 0.30; stem.castShadow = true; g.add(stem);
    var capMat = new THREE.MeshStandardMaterial({ color: C('#ffb855'), emissive: C('#ffb855'), emissiveIntensity: 0.55, roughness: 0.5 });
    var cap = new THREE.Mesh(GEO.sphereLo, capMat); cap.scale.set(0.30, 0.14, 0.30); cap.position.y = 0.62; cap.castShadow = true; g.add(cap);
    var glowMat = new THREE.MeshBasicMaterial({ color: C('#fff0c0'), toneMapped: false });
    var glow = new THREE.Mesh(GEO.sphereLo, glowMat); glow.scale.set(0.24, 0.09, 0.24); glow.position.y = 0.58; g.add(glow);
    var sprMat = new THREE.SpriteMaterial({ map: glowTex, color: C('#ffe1a0'), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    var spr = new THREE.Sprite(sprMat); spr.position.y = 0.60; spr.scale.set(1.4, 1.1, 1); g.add(spr);
    var obj = { x: x, y: y, z: z, t: grow ? 0 : 1, group: g, sprMat: sprMat };
    g.scale.setScalar(0.12 + 0.88 * Math.sqrt(obj.t));
    scene.add(g); plants.push(obj);
    return obj;
  }
  function plantSeed() {
    if (!started || menuOpen) return;
    if (state.seeds <= 0) { showToast('씨앗이 없다 — 도감 8 / 8 을 완성하면 받는다'); return; }
    var fx = Math.cos(state.facing), fy = Math.sin(state.facing);
    var px = state.pos.x + fx * (spec.planting.distanceCm / 100), py = state.pos.y + fy * (spec.planting.distanceCm / 100);
    var topZ = state.pos.z + 1.2;
    // highest support below the trace start
    var gz = supportZ(px, py, topZ, 0.1);
    if (topZ - gz > 25) { showToast('여기엔 심을 땅이 없다'); return; }
    addPlant(px, py, gz + 0.02, true);
    state.seeds -= 1;
    state.planted.push({ x: px, y: py, z: gz + 0.02 });
    showToast('씨앗을 심었다 — 남은 씨앗 ' + state.seeds);
    saveProgress(false);
  }
  function updatePlants(dt) {
    var gs = spec.planting.growSeconds;
    for (var i = 0; i < plants.length; i++) {
      var p = plants[i];
      if (p.t >= 1) continue;
      p.t = clamp(p.t + dt / gs, 0, 1);
      p.group.scale.setScalar(0.12 + 0.88 * Math.sqrt(p.t));
      if (p.t >= 1) showToast('심은 씨앗이 다 자랐다 🌱');
    }
  }
  function updatePickups(dt) {
    for (var i = 0; i < pickups.length; i++) {
      var p = pickups[i]; if (p.collected) continue;
      p.bob = (p.bob || 0) + dt;
      p.group.position.set(p.x, p.z + Math.sin(p.bob * 1.7) * 0.06, p.y);
      p.group.rotation.y = p.bob * 0.7;
    }
  }
  function updateVisuals(dt) {
    // player mesh
    if (charRig) {
      var R = charRig;
      R.root.position.set(state.pos.x, state.pos.z, state.pos.y);
      R.root.rotation.y = Math.PI / 2 - state.facing;
      var A = state.anim, moveAlpha = clamp(Math.hypot(state.vel.x, state.vel.y) / SPRINT_SPEED, 0, 1);
      A.blend += (moveAlpha - A.blend) * Math.min(1, 8 * dt);
      A.time += dt;
      var reach = 0;
      if (A.gather > 0) { A.gather = Math.max(0, A.gather - dt); reach = Math.sin((1 - A.gather / 0.35) * Math.PI); }
      var squash = 0;
      if (A.land > 0) { A.land = Math.max(0, A.land - dt); squash = A.land / 0.12; }
      if (customChar && customChar.mode === 'custom') {
        // v0.8.2: Traveler 리깅 GLB — Idle/Walk/Run/Jump crossFade + 보폭↔속도 동기화 + 정점 유지/착지 스쿼시.
        updateCharAnim(dt);
      } else {
        R.body.position.y = -0.02 * squash;
        var speedCm = Math.hypot(state.vel.x, state.vel.y) * 100;
        A.phase += dt * (6.0 + 0.012 * speedCm);
        var swing = Math.sin(A.phase), legAngle = swing * 48 * A.blend, armAngle = -swing * 42 * A.blend;
        var al = armAngle, ar = -armAngle, ll = legAngle, lr = -legAngle;
        if (!state.grounded) { al = -35; ar = -35; ll = 20; lr = 20; }
        ar += 55 * reach;
        R.armL.rotation.x = -al * DEG; R.armR.rotation.x = -ar * DEG;
        R.legL.rotation.x = -ll * DEG; R.legR.rotation.x = -lr * DEG;
        var breath = Math.sin(A.time * (TAU / 3.2));
        var armZ = 0.34 + 0.007 * breath * (1 - A.blend);
        R.armL.position.y = armZ; R.armR.position.y = armZ;
        if (R.parts.BodyScarfTail) R.parts.BodyScarfTail.rotation.z = (18 - 12 * swing * A.blend) * DEG;
        if (R.parts.BodyPack) R.parts.BodyPack.rotation.z = -(3 * swing * A.blend) * DEG;
      }
    }
    updateContactShadow();
    // creek shimmer + drifting spores
    if (waterNormal) { waterNormal.offset.x = (waterNormal.offset.x + dt * 0.010) % 1; waterNormal.offset.y = (waterNormal.offset.y + dt * 0.028) % 1; }
    if (spores) updateSpores(dt);
    // mushroom pulse decay
    for (var i = 0; i < mushrooms.length; i++) if (mushrooms[i].pulse > 0) mushrooms[i].pulse = Math.max(0, mushrooms[i].pulse - dt * 1.6);
    // camera
    updateCamera();
    updateLightShafts();
    // sky follows camera
    if (skyMesh) skyMesh.position.copy(camera.position);
  }

  function updateCamera() {
    var cy = Math.cos(state.yaw), sy = Math.sin(state.yaw), cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    var dir = new THREE.Vector3(cp * cy, sp, cp * sy); // camera forward (three)
    var right = new THREE.Vector3(-sy, 0, cy);
    var pivot = new THREE.Vector3(state.pos.x, state.pos.z + 0.1, state.pos.y);
    var camPos = pivot.clone().addScaledVector(dir, -CAM_DIST).addScaledVector(right, 0.55).add(new THREE.Vector3(0, 0.45, 0));
    var minY = highestTerrainZ(camPos.x, camPos.z) + 0.55;
    if (camPos.y < minY) camPos.y = minY;
    camera.position.copy(camPos);
    camera.lookAt(camPos.clone().add(dir));
  }

  /* ══════════════════════ HUD ══════════════════════ */
  function setText(id, txt) { if (hudCache[id] !== txt) { hudCache[id] = txt; $(id).textContent = txt; } }
  function updateHUD() {
    var s = state.survival;
    $('barTemp').style.width = (clamp((s.temp - 35.2) / (37.4 - 35.2), 0, 1) * 100).toFixed(1) + '%';
    setText('valTemp', s.temp.toFixed(1) + '°');
    $('barWater').style.width = s.water.toFixed(0) + '%'; setText('valWater', Math.round(s.water) + '');
    $('barHunger').style.width = s.hunger.toFixed(0) + '%'; setText('valHunger', Math.round(s.hunger) + '');
    $('barTox').style.width = s.tox.toFixed(0) + '%'; setText('valTox', Math.round(s.tox) + '');
    var found = popcount(state.codexMask);
    setText('codexNum', String(found));
    var ticks = $('codexTicks').children;
    for (var i = 0; i < ticks.length; i++) { var on = !!(state.codexMask & (1 << i)); if (ticks[i].className !== (on ? 'on' : '')) ticks[i].className = on ? 'on' : ''; }
    var seedShow = state.seeds > 0;
    if (hudCache.seedShow !== seedShow) { hudCache.seedShow = seedShow; $('seedPill').className = seedShow ? 'show' : ''; }
    setText('seedNum', String(state.seeds));
    for (var k = 0; k < 4; k++) {
      var cnt = k === 3 ? '∞' : '×' + state.hotbar[k];
      setText('cnt' + k, cnt);
      var sl = $('slot' + k);
      var cls = 'slot' + (state.selected === k ? ' sel' : '') + (k < 3 && state.hotbar[k] <= 0 ? ' empty' : '');
      if (sl.className !== cls) sl.className = cls;
    }
    var runCls = 'tbtn' + (sprintToggle ? ' on' : '');
    if (hudCache.runCls !== runCls) { hudCache.runCls = runCls; $('btnRun').className = runCls; }
    // scan bar
    var scanOn = state.scanHeld && state.scanTarget >= 0;
    if (hudCache.scanOn !== scanOn) { hudCache.scanOn = scanOn; $('scan').className = scanOn ? 'show' : ''; }
    if (scanOn) {
      var p01 = clamp(state.scanProgress / spec.codex.holdSeconds, 0, 1);
      setText('scanLbl', '스캔 중 ' + Math.round(p01 * 100) + '%');
      $('scanBar').style.width = (p01 * 100).toFixed(1) + '%';
    }
  }
  function showToast(text, dur) {
    var t = $('toast'); t.textContent = text; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, (dur || 2.6) * 1000);
    hudCache.lastToast = text;
  }
  function menuMsg(text) {
    $('menuMsg').textContent = text;
    clearTimeout(menuMsgTimer);
    if (text) menuMsgTimer = setTimeout(function () { $('menuMsg').textContent = ''; }, 2600);
  }

  /* ══════════════════════ save / restore ══════════════════════ */
  function saveProgress(announce) {
    if (!started) return;
    try {
      var data = {
        v: 1, savedAt: Date.now(), version: spec.version,
        pos: [state.pos.x, state.pos.y, state.pos.z], yaw: state.yaw, pitch: state.pitch, facing: state.facing,
        survival: state.survival, hotbar: state.hotbar, selected: state.selected, codexMask: state.codexMask,
        lantern: state.lantern, seeds: state.seeds, planted: state.planted, collected: state.collected,
        dayTime: state.dayTime, settings: { touchLook: state.touchLook, quality: state.quality, timeScale: state.timeScale }
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      if (announce) showToast('저장됨 — 이 브라우저에 이어하기 데이터를 남겼어');
    } catch (e) { if (announce) showToast('저장 실패: ' + e.message); }
  }
  function readSave() {
    try { var raw = localStorage.getItem(SAVE_KEY); if (!raw) return null; var d = JSON.parse(raw); if (!d || d.v !== 1) return null; return d; }
    catch (e) { return null; }
  }
  function applySave(d) {
    if (!d) return;
    state.pos.x = d.pos[0]; state.pos.y = d.pos[1]; state.pos.z = d.pos[2];
    state.vel.x = state.vel.y = state.vel.z = 0;
    state.yaw = d.yaw; state.pitch = d.pitch; state.facing = d.facing || d.yaw; state.grounded = true;
    if (d.survival) { state.survival.temp = d.survival.temp; state.survival.water = d.survival.water; state.survival.hunger = d.survival.hunger; state.survival.tox = d.survival.tox; }
    if (d.hotbar) { state.hotbar = d.hotbar.slice(0, 4); while (state.hotbar.length < 4) state.hotbar.push(0); }
    state.selected = d.selected || 0; state.codexMask = d.codexMask || 0;
    state.lantern = d.lantern !== false; state.seeds = d.seeds || 0;
    state.dayTime = d.dayTime || 0;
    if (d.settings) { state.touchLook = clamp(d.settings.touchLook || 0.16, 0.06, 0.30); state.quality = clamp(d.settings.quality == null ? 1 : d.settings.quality, 0, 2); state.timeScale = d.settings.timeScale === 10 ? 10 : 1; }
    // pickups
    state.collected = (d.collected || []).slice();
    pickups.forEach(function (p) { p.collected = state.collected.indexOf(p.i) >= 0; p.group.visible = !p.collected; });
    // planted seeds (fully grown)
    state.planted = (d.planted || []).map(function (p) { return { x: p.x, y: p.y, z: p.z }; });
    plants.forEach(function (pl) { scene.remove(pl.group); }); plants.length = 0;
    state.planted.forEach(function (p) { addPlant(p.x, p.y, p.z, false); });
    applyLantern(); applyQuality(); updateSun(0);
  }
  function resetProgress() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    var keepLook = state.touchLook, keepQ = state.quality, keepTS = state.timeScale;
    state = freshState();
    state.touchLook = keepLook; state.quality = keepQ; state.timeScale = keepTS;
    pickups.forEach(function (p) { p.collected = false; p.group.visible = true; });
    plants.forEach(function (pl) { scene.remove(pl.group); }); plants.length = 0;
    applyLantern(); applyQuality(); updateSun(0);
    resetConfirmTime = -1e9;
    showToast('처음부터 시작 — 진행을 초기화했어');
  }

  function applyQuality() {
    var q = state.quality;
    var dpr = [0.72, 1.0, Math.min(2, window.devicePixelRatio || 1)][q];
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    var shadows = q >= 1;
    if (renderer.shadowMap.enabled !== shadows) renderer.shadowMap.enabled = shadows;
    sun.castShadow = shadows;
    for (var i = 0; i < glowLights.length; i++) glowLights[i].visible = q >= 1;
    hudCache.qApplied = q;
  }

  /* ══════════════════════ menu ══════════════════════ */
  function refreshMenu() {
    $('mv1').textContent = '지금 저장';
    $('mv2').textContent = (performance.now() - resetConfirmTime < RESET_CONFIRM_MS) ? '한 번 더!' : '두 번 선택';
    $('mv3').textContent = state.touchLook.toFixed(2) + ' 도/px';
    $('mv4').textContent = ['저', '중', '고'][state.quality];
    $('mv5').textContent = state.timeScale + 'x';
    var rows = $('menuRows').children;
    for (var i = 0; i < rows.length; i++) rows[i].classList.toggle('sel', i === menuSel);
  }
  function openMenu() {
    if (!started) return;
    menuOpen = true; paused = true; menuSel = 0; resetConfirmTime = -1e9;
    $('menu').classList.add('open');
    releaseInputs();
    refreshMenu();
  }
  function closeMenu() {
    menuOpen = false; paused = false;
    $('menu').classList.remove('open');
    saveProgress(false);
  }
  function toggleMenu() { if (menuOpen) closeMenu(); else openMenu(); }
  function releaseInputs() {
    keys = {}; jumpQueued = false; state.scanHeld = false; state.scanProgress = 0; state.scanTarget = -1;
    joy.active = false; joy.x = joy.y = 0; joy.id = -1; resetJoyVisual();
    look.id = -1;
    $('btnScan').classList.remove('down');
  }
  function activateRow(row) {
    if (row === 0) { closeMenu(); return; }
    if (row === 1) { saveProgress(true); menuMsg('저장 완료 — 이 브라우저에 남겼어'); return; }
    if (row === 2) {
      var now = performance.now();
      if (now - resetConfirmTime < RESET_CONFIRM_MS) { resetProgress(); refreshMenu(); menuMsg('진행을 초기화했어'); }
      else { resetConfirmTime = now; refreshMenu(); menuMsg('한 번 더 누르면 진행을 초기화해'); setTimeout(refreshMenu, RESET_CONFIRM_MS + 100); }
      return;
    }
    if (row === 3 || row === 4 || row === 5) adjustRow(row, 1);
    if (row === 6) { jumpTime('day'); }
  }
  function adjustRow(row, dir) {
    if (row === 3) { state.touchLook = clamp(Math.round((state.touchLook + 0.02 * dir) * 100) / 100, 0.06, 0.30); }
    else if (row === 4) { state.quality = ((state.quality + dir) % 3 + 3) % 3; applyQuality(); }
    else if (row === 5) { state.timeScale = state.timeScale === 1 ? 10 : 1; updateSun(0); }
    refreshMenu();
  }
  function jumpTime(which) {
    var cycle = spec.lighting.dayNight.cycleSeconds;
    state.dayTime = (which === 'day' ? 0.25 : 0.75) * cycle;
    updateSun(0); updateVisuals(0);
    showToast(which === 'day' ? '시간대 점프 → 한낮 (태양 42°)' : '시간대 점프 → 한밤 (태양 -20°)');
  }

  /* ══════════════════════ input wiring ══════════════════════ */
  function wireUI() {
    // start screen
    var btnStart = $('btnStart'), btnCont = $('btnContinue');
    btnStart.addEventListener('click', function () {
      if (!ready) return;
      if (readSave()) {
        var now = performance.now();
        if (now - hudCache.startResetTime < RESET_CONFIRM_MS) { doStart(false); }
        else { hudCache.startResetTime = now; $('startNote').textContent = '한 번 더 누르면 저장을 지우고 처음부터 시작해'; }
      } else doStart(false);
    });
    btnCont.addEventListener('click', function () { if (ready) doStart(true); });

    // hud buttons
    $('btnPause').addEventListener('click', function () { toggleMenu(); });
    [0, 1, 2, 3].forEach(function (i) { $('slot' + i).addEventListener('click', function () { selectSlot(i); }); });

    function hold(el, down, up) {
      el.addEventListener('pointerdown', function (e) { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) {} el.classList.add('down'); down(e); });
      var rel = function (e) { el.classList.remove('down'); if (up) up(e); };
      el.addEventListener('pointerup', rel); el.addEventListener('pointercancel', rel); el.addEventListener('lostpointercapture', rel);
    }
    hold($('btnJump'), function () { if (started && !menuOpen) jumpQueued = true; });
    hold($('btnE'), function () { interact(); });
    hold($('btnUse'), function () { useSelected(); });
    hold($('btnPlant'), function () { plantSeed(); });
    hold($('btnScan'), function () { if (started && !menuOpen) setScanHeld(true); }, function () { setScanHeld(false); });
    $('btnRun').addEventListener('pointerdown', function (e) { e.preventDefault(); sprintToggle = !sprintToggle; });

    // joystick
    var joyZone = $('joyZone'), joyEl = $('joy'), knob = $('joyKnob');
    function joySet(e) {
      var dx = e.clientX - joy.cx, dy = e.clientY - joy.cy, len = Math.hypot(dx, dy), r = joy.r;
      if (len > r) { dx = dx / len * r; dy = dy / len * r; len = r; }
      knob.style.transform = 'translate(' + (dx - 0) + 'px,' + (dy - 0) + 'px) translate(-50%,-50%)';
      knob.style.left = '50%'; knob.style.top = '50%';
      var nx = dx / r, ny = dy / r, mag = Math.hypot(nx, ny);
      if (mag < 0.12) { joy.x = 0; joy.y = 0; return; }
      var scaled = Math.min(1, (mag - 0.12) / (1 - 0.12)) / mag;
      joy.x = nx * scaled; joy.y = ny * scaled;
    }
    joyZone.addEventListener('pointerdown', function (e) {
      if (!started || menuOpen) return;
      e.preventDefault();
      if (joy.active) return;
      joy.active = true; joy.id = e.pointerId; joy.cx = e.clientX; joy.cy = e.clientY;
      joy.r = clamp(0.11 * window.innerHeight, 58, 120);
      joyEl.style.left = (e.clientX - joy.r * 1.1) + 'px'; joyEl.style.top = (e.clientY - joy.r * 1.1) + 'px';
      joyEl.style.bottom = 'auto'; joyEl.style.width = joyEl.style.height = (joy.r * 2.2) + 'px';
      try { joyZone.setPointerCapture(e.pointerId); } catch (x) {}
      joySet(e);
    });
    joyZone.addEventListener('pointermove', function (e) { if (joy.active && e.pointerId === joy.id) { e.preventDefault(); joySet(e); } });
    function joyEnd(e) { if (joy.active && e.pointerId === joy.id) { joy.active = false; joy.id = -1; joy.x = joy.y = 0; resetJoyVisual(); } }
    joyZone.addEventListener('pointerup', joyEnd); joyZone.addEventListener('pointercancel', joyEnd); joyZone.addEventListener('lostpointercapture', joyEnd);

    // look (touch on right zone, mouse anywhere not on a button)
    var lookZone = $('lookZone');
    function lookStart(e, mouse) {
      if (!started || menuOpen || look.id !== -1) return;
      look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; look.mouse = mouse;
      try { (mouse ? window : lookZone).setPointerCapture(e.pointerId); } catch (x) {}
    }
    lookZone.addEventListener('pointerdown', function (e) {
      if (!started || menuOpen) return;
      e.preventDefault(); lookStart(e, e.pointerType === 'mouse');
    });
    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.target !== $('scene')) return;
      if (!started || menuOpen) return;
      e.preventDefault(); lookStart(e, true);
    });
    function lookMove(e) {
      if (look.id !== e.pointerId) return;
      var dx = e.clientX - look.x, dy = e.clientY - look.y; look.x = e.clientX; look.y = e.clientY;
      var s = state.touchLook * (look.mouse ? 1.35 : 1.0);
      state.yaw += dx * s * DEG;
      state.pitch = clamp(state.pitch - dy * s * DEG, -58 * DEG, 70 * DEG);
    }
    window.addEventListener('pointermove', function (e) { if (look.id === e.pointerId) { lookMove(e); } });
    function lookEnd(e) { if (look.id === e.pointerId) look.id = -1; }
    window.addEventListener('pointerup', lookEnd); window.addEventListener('pointercancel', lookEnd);

    // menu rows
    Array.prototype.forEach.call($('menuRows').querySelectorAll('[data-adj]'), function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); adjustRow(parseInt(b.getAttribute('data-row'), 10), parseInt(b.getAttribute('data-adj'), 10)); });
    });
    $('btnDay').addEventListener('click', function (e) { e.stopPropagation(); jumpTime('day'); });
    $('btnNight').addEventListener('click', function (e) { e.stopPropagation(); jumpTime('night'); });
    Array.prototype.forEach.call($('menuRows').querySelectorAll('.mrow'), function (row) {
      row.addEventListener('click', function (e) {
        var r = parseInt(row.getAttribute('data-row'), 10);
        if (e.target.closest('button') && e.target.closest('.adj')) return;
        menuSel = r; refreshMenu(); activateRow(r);
      });
    });

    // keyboard
    window.addEventListener('keydown', function (e) {
      if (e.code === 'Tab' || e.code === 'Escape') { e.preventDefault(); if (started) toggleMenu(); return; }
      if (menuOpen) {
        if (e.code === 'ArrowUp' || e.code === 'KeyW') { menuSel = (menuSel + 6) % 7; refreshMenu(); e.preventDefault(); }
        else if (e.code === 'ArrowDown' || e.code === 'KeyS') { menuSel = (menuSel + 1) % 7; refreshMenu(); e.preventDefault(); }
        else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { if (menuSel >= 3 && menuSel <= 5) adjustRow(menuSel, -1); else if (menuSel === 6) jumpTime('day'); e.preventDefault(); }
        else if (e.code === 'ArrowRight' || e.code === 'KeyD') { if (menuSel >= 3 && menuSel <= 5) adjustRow(menuSel, 1); else if (menuSel === 6) jumpTime('night'); e.preventDefault(); }
        else if (e.code === 'Enter' || e.code === 'Space') { activateRow(menuSel); e.preventDefault(); }
        return;
      }
      if (!started) { if (e.code === 'Enter' || e.code === 'Space') { if (ready) { e.preventDefault(); if (readSave()) doStart(true); else doStart(false); } } return; }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
      keys[e.code] = true;
      if (e.repeat) return;
      if (e.code === 'Space') jumpQueued = true;
      else if (e.code === 'KeyE') interact();
      else if (e.code === 'KeyF') useSelected();
      else if (e.code === 'KeyG') plantSeed();
      else if (e.code === 'KeyQ') setScanHeld(true);
      else if (e.code === 'Digit1') selectSlot(0);
      else if (e.code === 'Digit2') selectSlot(1);
      else if (e.code === 'Digit3') selectSlot(2);
      else if (e.code === 'Digit4') selectSlot(3);
    });
    window.addEventListener('keyup', function (e) {
      keys[e.code] = false;
      if (e.code === 'KeyQ') setScanHeld(false);
    });
    window.addEventListener('blur', function () { keys = {}; setScanHeld(false); joy.active = false; joy.x = joy.y = 0; resetJoyVisual(); });
    window.addEventListener('resize', onResize);
    window.addEventListener('pagehide', function () { if (started) saveProgress(false); });
    document.addEventListener('visibilitychange', function () { if (document.hidden && started) saveProgress(false); });
  }
  function resetJoyVisual() {
    var joyEl = $('joy'), knob = $('joyKnob');
    joyEl.style.left = ''; joyEl.style.top = ''; joyEl.style.bottom = ''; joyEl.style.width = ''; joyEl.style.height = '';
    knob.style.transform = 'translate(-50%,-50%)';
  }
  function onResize() {
    var w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (renderer) { renderer.setSize(w, h, false); }
  }

  /* ══════════════════════ start / loop ══════════════════════ */
  function doStart(cont) {
    var save = cont ? readSave() : null;
    if (!cont) { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} state = freshState(); }
    else if (save) applySave(save);
    started = true;
    $('start').style.display = 'none';
    applyQuality(); applyLantern(); updateSun(0); updateVisuals(0); updateHUD();
    showToast(cont ? '이어서 계속 — 저장된 위치에서 시작' : '시작! 왼쪽 조이스틱 / 오른쪽 드래그로 둘러봐', 3.2);
    try { if (document.documentElement.requestFullscreen && !document.fullscreenElement && matchMedia('(pointer: coarse)').matches) { /* optional */ } } catch (e) {}
  }

  function frame(t) {
    requestAnimationFrame(frame);
    var now = t / 1000, dt = Math.min(0.05, Math.max(0.001, now - lastFrame)); lastFrame = now;
    if (started && !paused) {
      updatePlayer(dt); updateAnt(dt); updateScan(dt); updateSurvival(dt); updatePlants(dt);
      updateSun(dt); updatePickups(dt); updateVisuals(dt);
      autosaveAcc += dt;
      if (autosaveAcc >= 30) { autosaveAcc = 0; saveProgress(false); }
    } else {
      updatePickups(dt); updateVisuals(dt);
    }
    updateHUD();
    if (menuOpen) { var prev = $('mv2').textContent; var want = (performance.now() - resetConfirmTime < RESET_CONFIRM_MS) ? '한 번 더!' : '두 번 선택'; if (prev !== want) $('mv2').textContent = want; }
    renderer.render(scene, camera);
  }

  function init() {
    var note = $('startNote'), btn = $('btnStart');
    setupRenderer(); initGeo(); buildSky();
    fetch('world_spec.json', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('world_spec.json HTTP ' + r.status);
      return r.json();
    }).then(function (json) {
      spec = json;
      if (!spec.mushrooms || !spec.logBridge) throw new Error('world_spec.json 형식이 올바르지 않음');
      if (spec.player && spec.player.walkSpeedMps) WALK_SPEED = +spec.player.walkSpeedMps;
      if (spec.player && spec.player.sprintSpeedMps) SPRINT_SPEED = +spec.player.sprintSpeedMps;
      state = freshState();
      var coarse = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints > 0 && window.innerWidth < 1100);
      state.quality = coarse ? 1 : 2;
      note.textContent = 'CC0 스캔 에셋 로딩 중… (PBR 지면·나무결·고사리·풀·이끼 바위·고목·그루터기·HDRI)';
      return loadAllAssets().then(function () {
        setupEnvironment();
        buildTerrain(); buildHills(); buildMushrooms(); buildTrees(); buildLightShafts(); buildGroundCover(); buildPickups();
        buildCharacter(); loadCustomCharacter(); buildContactShadow(); buildAnt(); buildSpores();
        state.collected = [];
        wireUI();
        applyQuality(); applyLantern(); updateSun(0); updateVisuals(0); updateHUD();
        ready = true;
        var save = readSave();
        btn.disabled = false;
        btn.textContent = save ? '▶ 처음부터 새로 시작' : '▶ 시작하기';
        if (save) {
          $('btnContinue').style.display = '';
          var dt = new Date(save.savedAt || Date.now());
          var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
          note.textContent = '이어하기 저장 있음 — ' + p2(dt.getMonth() + 1) + '/' + p2(dt.getDate()) + ' ' + p2(dt.getHours()) + ':' + p2(dt.getMinutes()) + ' · 도감 ' + popcount(save.codexMask || 0) + '/8 · ' + (spec.version) + ' 데이터';
        } else {
          var cc = [];
          if (ASSET.tex.groundDiff) cc.push('지면 PBR');
          if (ASSET.tex.barkDiff) cc.push('통나무 껍질 PBR');
          if (ASSET.hdr) cc.push('HDRI');
          var nm = 0; for (var kk in ASSET.models) nm++;
          if (nm) cc.push('실제 스캔 ' + nm + '종');
          note.textContent = 'world_spec.json ' + spec.version + ' (schema ' + spec.schemaVersion + ') · 버섯 ' + spec.mushrooms.length + ' · 나무 ' + spec.trees.length + ' · 픽업 ' + spec.pickups.length + ' · 언덕 ' + hills.length + (cc.length ? ' · CC0 ' + cc.join(' + ') : '') + characterSummary();
        }
        window.MAVOR = {
          get state() { return state; }, get spec() { return spec; }, get ready() { return ready; }, get started() { return started; }, get menuOpen() { return menuOpen; }, get paused() { return paused; },
          hills: hills, mCaps: mCaps, pickups: pickups, ant: ant, plants: plants, mushrooms: mushrooms, shafts: shafts, dayInfo: dayInfo,
          scene: scene, camera: camera, get charRig() { return charRig; }, asset: ASSET,
          get customChar() { return customChar; }, get shadowBlob() { return shadowBlob; },
          charStatus: function () {
            if (!customChar) return null;
            var cur = (customChar.actions && customChar.state) ? customChar.actions[customChar.state] : null;
            var info = (customChar.clipInfo || {})[customChar.state] || {};
            return { id: customChar.id, mode: customChar.mode, status: customChar.status, url: customChar.url, clip: customChar.clip, clips: customChar.clips || [],
              state: customChar.state || '', stateClip: info.name || '', time: cur ? +cur.time.toFixed(3) : 0, duration: cur ? +cur.getClip().duration.toFixed(3) : 0,
              rate: +(customChar.rate || 0).toFixed(3), timeScale: cur ? +cur.getEffectiveTimeScale().toFixed(3) : 0, weight: cur ? +cur.getEffectiveWeight().toFixed(3) : 0,
              paused: cur ? !!cur.paused : false, tris: customChar.tris || 0, scale: +(customChar.scale || 0).toFixed(4), heightM: customChar.heightM || 0, nativeHeightM: customChar.nativeHeightM || 0,
              jumpHolding: !!customChar.jumpHolding, jumpRecover: !!customChar.jumpRecover };
          },
          stats: function () { return { missing: ASSET.missing, instTris: ASSET.tris, perModel: ASSET.perModel, counts: ASSET.counts, models: Object.keys(ASSET.models).length, envMats: ASSET.envMats.length }; },
          teleport: function (x, y, z) { state.pos.x = x; state.pos.y = y; state.pos.z = z; state.vel.x = state.vel.y = state.vel.z = 0; state.grounded = true; },
          look: function (yawDeg, pitchDeg) { state.yaw = yawDeg * DEG; state.pitch = (pitchDeg || 0) * DEG; },
          save: saveProgress, reset: resetProgress, openMenu: openMenu, closeMenu: closeMenu, interact: interact, use: useSelected, plant: plantSeed,
          setScan: setScanHeld, jump: function () { jumpQueued = true; }, version: spec.version
        };
        lastFrame = performance.now() / 1000;
        requestAnimationFrame(frame);
      });
    }).catch(function (err) {
      console.error(err);
      btn.textContent = '불러오기 실패';
      note.textContent = '월드를 불러오지 못했어: ' + (err && err.message ? err.message : err);
      note.className = 'err';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
