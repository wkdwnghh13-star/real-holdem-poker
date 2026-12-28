/* MICROVERSE — 게임 본체 (루프·조작·생존·인벤토리·낮밤·시네마틱·포토) */
(function () {
  'use strict';
  var MV = window.MV;
  var PI = Math.PI, clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var smooth = MV.smooth, terrainH = MV.terrainH, groundY = MV.groundY, POND = MV.POND;
  var params = new URLSearchParams(location.search);
  var CINEMATIC = params.get('cinematic') === '1';
  var PIXEL = params.get('pixel') === '1';   // 비교용 픽셀 룩 옵션 (기본은 3D 룩)
  MV.PIXEL = PIXEL;
  var $ = function (id) { return document.getElementById(id); };

  /* ══════════════════ 렌더러 · 씬 · 후처리 (기본 1080p 3D · ?pixel=1 이면 640×360 → nearest 확대) ══════════════════ */
  var RENDER_SCALE = PIXEL ? 0.33334 : Math.min(window.devicePixelRatio || 1, 1.5);
  var canvas = $('scene');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(RENDER_SCALE);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  var scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x6f9a7d, 0.011);
  var camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.08, 900);
  camera.position.set(0.5, 3.2, 11.5);

  /* 조명 */
  var hemi = new THREE.HemisphereLight(0x9fd2d8, 0x2c3a1e, 0.45);
  scene.add(hemi);
  var sunLight = new THREE.DirectionalLight(0xffc27a, 2.6);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(PIXEL ? 512 : 2048, PIXEL ? 512 : 2048);
  sunLight.shadow.camera.left = -34; sunLight.shadow.camera.right = 34;
  sunLight.shadow.camera.top = 34; sunLight.shadow.camera.bottom = -34;
  sunLight.shadow.camera.near = 2; sunLight.shadow.camera.far = 160;
  sunLight.shadow.bias = -0.0005; sunLight.shadow.normalBias = 0.045;
  scene.add(sunLight); scene.add(sunLight.target);
  /* 차가운 하늘 채움광 (시네마틱 림) */
  var fillLight = new THREE.DirectionalLight(0x7fc0d8, 0.0);
  fillLight.position.set(34, 24, 42);
  scene.add(fillLight);
  /* 환경맵(IBL): 절차 하늘 장면을 PMREM으로 베이크 (낮/밤 2종) */
  function buildEnvMap(night) {
    var es = new THREE.Scene();
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: {
        uTop: { value: new THREE.Color(night ? 0x020812 : 0x1a5f84) },
        uMid: { value: new THREE.Color(night ? 0x061830 : 0x5b9ba0) },
        uHor: { value: new THREE.Color(night ? 0x0d2444 : 0xffc27a) },
        uGnd: { value: new THREE.Color(night ? 0x050c0a : 0x26361a) },
        uSun: { value: new THREE.Color(night ? 0x8fb4ff : 0xffd9a0) },
        uSunDir: { value: (night ? new THREE.Vector3(0.34, 0.62, -0.58) : new THREE.Vector3(-0.37, 0.45, -0.81)).normalize() },
        uSunPow: { value: night ? 40.0 : 90.0 }
      },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: ['varying vec3 vD; uniform vec3 uTop, uMid, uHor, uGnd, uSun, uSunDir; uniform float uSunPow;',
        'void main(){ vec3 d = normalize(vD); float h = d.y;',
        ' vec3 c = mix(uHor, uMid, smoothstep(-0.02, 0.35, h)); c = mix(c, uTop, smoothstep(0.25, 0.9, h));',
        ' float sd = max(dot(d, uSunDir), 0.0); c += uSun * (pow(sd, uSunPow) * 6.0 + pow(sd, 6.0) * 0.45);',
        ' c = mix(c, uGnd, smoothstep(0.0, -0.2, h));',
        ' gl_FragColor = vec4(c, 1.0); }'].join('\n')
    });
    es.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), mat));
    /* PMREM 대신 CubeCamera(128, 밉맵 포함) — SwiftShader에서도 안전 */
    var rt = new THREE.WebGLCubeRenderTarget(128, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    var cc = new THREE.CubeCamera(0.1, 100, rt);
    cc.update(renderer, es);
    return rt.texture;
  }
  var envTexDay = null, envTexNight = null, envApplied = -1;
  try { envTexDay = buildEnvMap(false); envTexNight = buildEnvMap(true); } catch (e) { console.warn('env map failed', e); }

  /* 최종 그레이드 패스: 3D 모드는 색수차 + FXAA + 감마 + 색보정(스플릿 토닝·S-커브), ?pixel=1 이면 FXAA 없이 바이어 디더 + 216색 팔레트 양자화 */
  var GradeShader = {
    uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1920, 1080) }, uTime: { value: 0 }, uVig: { value: 0.22 }, uPixel: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uTime, uVig, uPixel; varying vec2 vUv;',
      'float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }',
      'float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
      'float bayer2(vec2 a){ a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }',
      'float bayer4(vec2 a){ return bayer2(0.5 * a) * 0.25 + bayer2(a); }',
      'void main(){',
      '  vec2 tx = 1.0 / uRes;',
      '  vec2 cc = vUv - 0.5;',
      '  float r2 = dot(cc, cc);',
      '  vec3 c;',
      '  if (uPixel < 0.5) {',
      '    float ca = 0.0013 * smoothstep(0.05, 0.5, r2);',
      '    vec2 dir = cc * ca;',
      '    c.r = texture2D(tDiffuse, vUv + dir).r;',
      '    c.g = texture2D(tDiffuse, vUv).g;',
      '    c.b = texture2D(tDiffuse, vUv - dir).b;',
      '    vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, tx.y)).rgb;',
      '    vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, tx.y)).rgb;',
      '    vec3 e = texture2D(tDiffuse, vUv + vec2(tx.x, 0.0)).rgb;',
      '    vec3 w = texture2D(tDiffuse, vUv - vec2(tx.x, 0.0)).rgb;',
      '    float lc = luma(c), lmin = min(lc, min(min(luma(n), luma(s)), min(luma(e), luma(w)))), lmax = max(lc, max(max(luma(n), luma(s)), max(luma(e), luma(w))));',
      '    float edge = smoothstep(0.025, 0.11, lmax - lmin);',
      '    vec3 blur = (n + s + e + w + c * 2.0) / 6.0;',
      '    c = mix(c, blur, edge * 0.8);',
      '  } else {',
      '    c = texture2D(tDiffuse, vUv).rgb;',
      '  }',
      '  /* 스플릿 토닝(선형): 그림자 딥틸, 하이라이트 앰버 */',
      '  float l = luma(c);',
      '  float sMask = 1.0 - smoothstep(0.10, 0.55, l);',
      '  float hMask = smoothstep(0.45, 0.95, l);',
      '  c += vec3(0.025, 0.070, 0.060) * sMask * 0.16;',
      '  c += vec3(1.0, 0.80, 0.52) * hMask * 0.05;',
      '  c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));',
      '  float lg = luma(c);',
      '  c = mix(vec3(lg), c, 1.07);',
      '  c = (c - 0.5) * 1.06 + 0.5;',
      '  vec2 q = (vUv - 0.5) * vec2(1.05, 1.0);',
      '  float vig = smoothstep(0.92, 0.28, length(q));',
      '  c *= mix(1.0, vig, uVig);',
      '  if (uPixel > 0.5) {',
      '    vec2 px = floor(gl_FragCoord.xy);',
      '    float th = bayer4(px) - 0.46875;',
      '    float levels = 6.0;',
      '    c = clamp(c, 0.0, 1.0);',
      '    c = floor(c * (levels - 1.0) + 0.5 + th * 1.05) / (levels - 1.0);',
      '    c += (hash(px) - 0.5) * 0.01;',
      '  } else {',
      '    c += (hash(floor(gl_FragCoord.xy) + floor(uTime * 24.0)) - 0.5) * 0.010;',
      '  }',
      '  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);',
      '}'
    ].join('\n')
  };
  var composer, bloomPass, gradePass;
  try {
    composer = new THREE.EffectComposer(renderer);
    composer.addPass(new THREE.RenderPass(scene, camera));
    bloomPass = new THREE.UnrealBloomPass(new THREE.Vector2(PIXEL ? 640 : window.innerWidth * 0.5, PIXEL ? 360 : window.innerHeight * 0.5), 0.22, 0.45, 0.86);
    composer.addPass(bloomPass);
    gradePass = new THREE.ShaderPass(GradeShader);
    gradePass.uniforms.uPixel.value = PIXEL ? 1 : 0;
    gradePass.renderToScreen = true;
    composer.addPass(gradePass);
    composer.setSize(window.innerWidth, window.innerHeight);
  } catch (err) { console.warn('post disabled', err); composer = null; }

  /* ══════════════════ 월드 · 엔티티 ══════════════════ */
  var T = MV.getTextures();
  var world = MV.createWorld(scene);
  var player = MV.createPlayer(scene);
  var SPAWN = { x: 0.5, z: 6.5 };
  /* 플레이어 접지 그림자 */
  var plShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), new THREE.MeshBasicMaterial({ map: MV.shadowTex, transparent: true, opacity: 0.55, depthWrite: false, color: 0x000000 }));
  plShadow.rotation.x = -PI / 2; plShadow.renderOrder = 1;
  scene.add(plShadow);
  function updatePlayerShadow() {
    var gy2 = groundY(pl.pos.x, pl.pos.z);
    var hgt = Math.max(0, pl.pos.y - gy2);
    plShadow.position.set(pl.pos.x, gy2 + 0.045, pl.pos.z);
    plShadow.material.opacity = 0.55 * Math.max(0.22, 1 - hgt * 0.30);
    var sc2 = 1 + hgt * 0.18;
    plShadow.scale.set(sc2, sc2, 1);
  }

  /* 채집물 인스턴스 */
  var collectibles = MV.ITEM_SPAWNS.map(function (s, i) {
    var def = MV.ITEM_BY_ID[s[0]];
    var obj = MV.createCollectible(scene, T, def);
    var y = groundY(s[1], s[2]);
    obj.group.position.set(s[1], y, s[2]);
    return { id: def.id, def: def, group: obj.group, sprite: obj.sprite, x: s[1], y: y, z: s[2], active: true, ph: i * 1.37 };
  });
  /* 문명의 흔적 */
  var relics = MV.RELICS.map(function (d, i) {
    var obj = MV.createRelic(scene, T, d);
    var y = groundY(d.x, d.z);
    obj.group.position.set(d.x, y + 0.05, d.z);
    return { def: d, group: obj.group, sprite: obj.sprite, x: d.x, y: y, z: d.z, found: false, ph: i * 2.1 };
  });

  /* 작은 일개미 4마리 (닫힌 곡선 순찰) */
  function closedLoop(pts, closed) {
    var v = pts.map(function (p) { return new THREE.Vector3(p[0], groundY(p[0], p[1]), p[1]); });
    var c = new THREE.CatmullRomCurve3(v, closed !== false, 'catmullrom', 0.5);
    c.arcLengthDivisions = 400;
    return c;
  }
  var antDefs = [
    { S: 1.9, speed: 1.45, u: 0.10, pts: [[-6, 1], [-2, 0.4], [3, -1.5], [7, -0.6], [5, 3.5], [0, 3.0], [-5, 4.5]] },
    { S: 2.1, speed: 1.2, u: 0.45, pts: [[8, -2], [13, -1], [15, 3.5], [11, 6.5], [6.5, 5.5], [6.5, 1.5]] },
    { S: 1.75, speed: 1.6, u: 0.72, pts: [[-10, -4], [-5, -5.5], [-2, -9], [-5.5, -11.5], [-10.5, -9.5], [-12, -6]] },
    { S: 2.0, speed: 1.3, u: 0.3, pts: [[12, -11], [16, -8], [14, -3], [10, -5], [9, -9]] }
  ];
  var smallAnts = antDefs.map(function (d) {
    var ant = MV.createAnt(scene, d.S, 0x26160e);
    var curve = closedLoop(d.pts, true);
    return { ant: ant, curve: curve, len: curve.getLength(), speed: d.speed, u0: d.u };
  });

  /* 거대 개미 — 게임용 순찰로 + 시네마틱 횡단로 */
  var GIANT_S = 6.2;
  var giantAnt = MV.createAnt(scene, GIANT_S, 0x2c1a0e);
  var giantLoop = closedLoop([[-16, 2.5], [-8, 4.0], [0.5, 3.8], [8, 4.3], [16, 2.2], [19, 8.5], [10, 12.0], [-3, 11.2], [-14, 9.0]], true);
  var giantLoopLen = giantLoop.getLength();
  var giantCross = closedLoop([[-15, 3.2], [-9, 2.5], [-4, 2.05], [0.5, 1.95], [5.5, 2.2], [11, 2.4], [16, 2.0]], false);
  var giantCrossLen = giantCross.getLength();
  /* 시네마틱: t=7.0에 x≈0.5 지점. 곡선에서 가장 가까운 u를 탐색 */
  function nearestU(curve, x, z) {
    var best = 0, bd = 1e9, ptsC = curve.getSpacedPoints(500);
    for (var i = 0; i <= 500; i++) {
      var d = Math.hypot(ptsC[i].x - x, ptsC[i].z - z);
      if (d < bd) { bd = d; best = i / 500; }
    }
    return best;
  }
  var uCross7 = nearestU(giantCross, 0.5, 1.95);
  var uCrossPhoto = nearestU(giantCross, 3.0, 2.1);
  var giantLoopU = 0.18;

  function placeOnCurve(obj, curve, u, S, phase, t) {
    var uu = ((u % 1) + 1) % 1;
    var p = curve.getPointAt(uu);
    var tg = curve.getTangentAt(uu);
    var gy = groundY(p.x, p.z);
    obj.group.position.set(p.x, gy + 0.43 * S, p.z);
    obj.group.rotation.y = Math.atan2(tg.x, tg.z);
    obj.group.rotation.x = 0;
    obj.update(phase, t);
  }
  /* 작은 개미 초기 배치 */
  smallAnts.forEach(function (a, i) {
    var u = (a.u0 + 0.001 * i) % 1;
    placeOnCurve(a.ant, a.curve, u, a.ant.S, (u * a.len) * 1.9 / a.ant.S, 0);
  });
  placeOnCurve(giantAnt, giantLoop, giantLoopU, GIANT_S, giantLoopU * giantLoopLen * 1.9 / GIANT_S, 0);
  /* AI 실사 텍스처 비동기 로드 시작 (완료되는 대로 각 재질에 알베도+노멀+러프니스 적용) */
  MV.loadAITextures();
  /* AI 텍스처를 쓰지 않는 표준 재질(플레이어·채집물 등)의 IBL 세기 통일 */
  scene.traverse(function (o) {
    if (o.isMesh && o.material && o.material.isMeshStandardMaterial && o.material.envMapIntensity === 1.0) o.material.envMapIntensity = 0.5;
  });

  /* ══════════════════ 게임 상태 ══════════════════ */
  var mode = CINEMATIC ? 'cinematic' : 'title';
  var started = false;
  var invOpen = false;
  var clockTime = 0;            // 월드 애니메이션 시간
  var dayTime = 16.35 / 24;     // 16:21 황금빛 오후
  var timeAnim = false, dayTarget = null;
  var timeSpeed = 1 / 300;      // 자동 낮밤 주기 (5분)
  var stats = { hp: 100, hunger: 100, thirst: 100, stamina: 100, deaths: 0 };
  var inv = {}; MV.COLLECTIBLES.forEach(function (c) { inv[c.id] = 0; });
  var discovered = {};
  var CODEX = MV.COLLECTIBLES.map(function (c) { return { id: c.id, name: c.name, icon: c.icon, type: '식물', hint: '이끼 숲에서 채집' }; }).concat([
    { id: 'ant_small', name: '일개미', icon: '🐜', type: '생물', hint: '이끼 숲을 행진하는 일꾼' },
    { id: 'ant_giant', name: '거대 개미', icon: '🦗', type: '생물', hint: '등 뒤를 지나가는 포식자' },
    { id: 'firefly', name: '발광 곤충', icon: '✨', type: '생물', hint: '밤이 되면 나타난다' },
    { id: 'relic_glass', name: '유리 조각', icon: '💠', type: '문명', hint: '연못 동쪽 기슭' },
    { id: 'relic_toy', name: '장난감 조각', icon: '🧸', type: '문명', hint: '연못 서쪽 기슭' }
  ]);
  var CODEX_BY_ID = {}; CODEX.forEach(function (c) { CODEX_BY_ID[c.id] = c; });

  var pl = {
    pos: new THREE.Vector3(SPAWN.x, groundY(SPAWN.x, SPAWN.z), SPAWN.z),
    yaw: 0, vy: 0, onGround: true, walkPhase: 0, moveAmt: 0, airT: 0, speed: 0, lookIdle: 0
  };
  var camYaw = 0, camPitch = 0.24, camDist = 5.6;
  var camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  var keys = {};
  var promptItem = null, promptRelic = null;
  var invToastTimer = null, bannerTimer = null, respawnTimer = null, warnMsg = '';
  var titleOrbit = 0;

  /* 환경(빛·하늘·안개) 상태 */
  var env = {
    day: 1, night: 0, elev: 0.4, goldK: 0.6,
    sunDir: new THREE.Vector3(-0.37, 0.45, -0.81).normalize(),
    sunCol: new THREE.Color(0xffb45c), lightCol: new THREE.Color(0xffb45c), moonCol: new THREE.Color(0x86a8ff),
    skySunCol: new THREE.Color(0xffb45c), grassSunCol: new THREE.Color(0xffb45c),
    skyTop: new THREE.Color(), skyMid: new THREE.Color(), skyHorizon: new THREE.Color(),
    fogCol: new THREE.Color(), groundCol: new THREE.Color(), fogDensity: 0.011
  };
  var _c = {
    nightTop: new THREE.Color(0x020812), dayTop: new THREE.Color(0x195a82),
    nightMid: new THREE.Color(0x061630), dayMid: new THREE.Color(0x5a9aa2),
    nightHorizon: new THREE.Color(0x0c2342), dayHorizon: new THREE.Color(0xdcb884), goldHorizon: new THREE.Color(0xffa54a),
    nightFog: new THREE.Color(0x06111e), dayFog: new THREE.Color(0x6c9884), goldFog: new THREE.Color(0xd8a468),
    nightGround: new THREE.Color(0x06100c), dayGround: new THREE.Color(0x1e2e12),
    nightSky: new THREE.Color(0x1a3560), daySky: new THREE.Color(0xa8d4dc),
    moon: new THREE.Color(0x86a8ff), sunLow: new THREE.Color(0xff9d42), sunHigh: new THREE.Color(0xfff0d8),
    nightDir: new THREE.Vector3(0.34, 0.62, -0.58).normalize()
  };
  var _dayDir = new THREE.Vector3();
  var _tmpCol2 = new THREE.Color();
  var _sunTarget = new THREE.Vector3(0, 0, -6);

  function computeEnv() {
    var hour = dayTime * 24;
    var elev = Math.sin((hour - 6) / 12 * PI);
    var day = smooth(-0.10, 0.21, elev);
    var night = 1 - day;
    var goldK = 1 - clamp(Math.max(elev, 0), 0, 1);
    env.day = day; env.night = night; env.elev = elev; env.goldK = goldK;

    var a = clamp((hour - 6) / 12, 0, 1) * PI;
    _dayDir.set(-0.28 - 0.30 * Math.sin(a), 0.24 + 0.74 * Math.max(elev, 0), -0.86).normalize();
    env.sunDir.copy(_c.nightDir).lerp(_dayDir, day).normalize();

    env.sunCol.copy(_c.sunLow).lerp(_c.sunHigh, clamp((elev - 0.3) / 0.6, 0, 1));
    env.moonCol.copy(_c.moon);
    env.lightCol.copy(_c.moon).lerp(env.sunCol, day);
    /* 밤에는 태양 글로우를 달빛으로 바꿔 상단 하얀 폭등 제거 */
    env.skySunCol.copy(env.sunCol).multiplyScalar(day).add(_tmpCol.copy(_c.moon).multiplyScalar(0.30 * night));
    env.grassSunCol.copy(env.sunCol).multiplyScalar(day * (0.55 + 0.45 * clamp(elev, 0, 1)) + 0.1 * day).add(_tmpCol.copy(_c.moon).multiplyScalar(0.24 * night));

    env.skyTop.copy(_c.nightTop).lerp(_c.dayTop, day);
    env.skyMid.copy(_c.nightMid).lerp(_c.dayMid, day);
    env.skyHorizon.copy(_c.nightHorizon).lerp(_c.dayHorizon, day).lerp(_c.goldHorizon, goldK * 0.72 * day);
    env.fogCol.copy(_c.nightFog).lerp(_c.dayFog, day).lerp(_c.goldFog, goldK * 0.42 * day);
    env.groundCol.copy(_c.nightGround).lerp(_c.dayGround, day);
    env.fogDensity = 0.0092 + night * 0.0046;

    /* 씬 반영 */
    if (scene.fog) { scene.fog.color.copy(env.fogCol); scene.fog.density = env.fogDensity; }
    renderer.setClearColor(env.fogCol, 1);
    sunLight.color.copy(env.lightCol);
    sunLight.intensity = day * 3.2 * (0.55 + 0.45 * clamp(elev, 0, 1)) + night * 0.16;
    sunLight.position.copy(env.sunDir).multiplyScalar(78).add(_sunTarget);
    sunLight.target.position.copy(_sunTarget);
    fillLight.color.copy(_tmpCol.set(0x6fb7d6)).lerp(_tmpCol2.set(0x88a8ff), night);
    fillLight.intensity = 0.42 * day + 0.16 * night;
    hemi.color.copy(_c.nightSky).lerp(_c.daySky, day);
    hemi.groundColor.copy(env.groundCol);
    hemi.intensity = 0.20 + 0.36 * day;
    renderer.toneMappingExposure = 1.03 + night * 0.03;
    if (bloomPass) { bloomPass.threshold = 0.88 - night * 0.14; bloomPass.strength = 0.20 + night * 0.16; bloomPass.radius = 0.45; }
    /* IBL 환경맵 전환 (낮/밤) */
    var wantEnv = night > 0.55 ? 1 : 0;
    if (envTexDay && wantEnv !== envApplied) {
      scene.environment = wantEnv ? envTexNight : envTexDay;
      envApplied = wantEnv;
    }
  }
  var _tmpCol = new THREE.Color();

  /* ══════════════════ HUD / UI ══════════════════ */
  var ui = {
    hpFill: $('hpFill'), hungerFill: $('hungerFill'), thirstFill: $('thirstFill'), staminaFill: $('staminaFill'),
    hpTxt: $('hpTxt'), hungerTxt: $('hungerTxt'), thirstTxt: $('thirstTxt'), staminaTxt: $('staminaTxt'),
    timeTxt: $('timeTxt'), timeIcon: $('timeIcon'), codexTxt: $('codexTxt'), relicTxt: $('relicTxt'),
    prompt: $('prompt'), promptTxt: $('promptTxt'), toast: $('toast'), warn: $('warn'), banner: $('banner'),
    bannerT: $('bannerT'), bannerS: $('bannerS'), miniBag: $('miniBag'), lowHp: $('lowHp'), fade: $('fade'),
    cineTitle: $('cineTitle'), inventory: $('inventory'), invList: $('invList'), codexList: $('codexList'),
    relicList: $('relicList'), invCodexCnt: $('invCodexCnt'), respawn: $('respawn'), hud: $('hud'), title: $('title')
  };
  var bagSlots = {};
  (function initBag() {
    var html = '';
    MV.COLLECTIBLES.forEach(function (c) { html += '<div class="slot zero" data-slot="' + c.id + '" title="' + c.name + '"><span>' + c.icon + '</span><span class="n">0</span></div>'; });
    ui.miniBag.innerHTML = html;
    MV.COLLECTIBLES.forEach(function (c) { bagSlots[c.id] = ui.miniBag.querySelector('[data-slot="' + c.id + '"]'); });
  })();

  function refreshBag() {
    MV.COLLECTIBLES.forEach(function (c) {
      var s = bagSlots[c.id], n = inv[c.id];
      s.querySelector('.n').textContent = n;
      s.classList.toggle('zero', n <= 0);
    });
  }
  function codexFoundCount() { var n = 0; CODEX.forEach(function (c) { if (discovered[c.id]) n++; }); return n; }
  function relicFoundCount() { var n = 0; relics.forEach(function (r) { if (r.found) n++; }); return n; }

  function showToast(msg, dur) {
    ui.toast.textContent = msg; ui.toast.classList.remove('hidden');
    if (invToastTimer) clearTimeout(invToastTimer);
    invToastTimer = setTimeout(function () { ui.toast.classList.add('hidden'); }, dur || 2600);
  }
  function showBanner(title, sub, dur) {
    ui.bannerT.textContent = title; ui.bannerS.textContent = sub || '';
    ui.banner.classList.remove('hidden');
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { ui.banner.classList.add('hidden'); }, dur || 5600);
  }
  function discover(id) {
    if (discovered[id]) return false;
    discovered[id] = true;
    var c = CODEX_BY_ID[id];
    showToast('도감 등록 — ' + c.name + ' (' + codexFoundCount() + '/' + CODEX.length + ')', 2400);
    if (invOpen) renderInventory();
    return true;
  }

  /* 인벤토리 패널 렌더 */
  function renderInventory() {
    var html = '';
    MV.COLLECTIBLES.forEach(function (c, i) {
      var n = inv[c.id];
      html += '<div class="inv-item' + (n <= 0 ? ' empty' : '') + '">' +
        '<div class="inv-ico">' + c.icon + '</div>' +
        '<div><div class="inv-name">' + c.name + '<small>×' + n + ' · 숫자 ' + (i + 1) + '</small></div>' +
        '<div class="inv-desc">' + c.desc + ' <b style="color:#ffd28a">허기 +' + c.hunger + (c.thirst ? ' · 수분 +' + c.thirst : '') + '</b></div></div>' +
        '<button class="eat-btn" type="button" data-eat="' + c.id + '"' + (n <= 0 ? ' disabled' : '') + '>먹기</button></div>';
    });
    ui.invList.innerHTML = html;
    var ch = '';
    CODEX.forEach(function (c) {
      var f = !!discovered[c.id];
      ch += '<div class="cdx ' + (f ? 'found' : 'miss') + '"><i>' + (f ? c.icon : '·') + '</i><span>' + (f ? c.name : '???') + '</span><small>' + (f ? c.type : c.hint) + '</small></div>';
    });
    ui.codexList.innerHTML = ch;
    ui.invCodexCnt.textContent = codexFoundCount() + ' / ' + CODEX.length;
    var rh = '';
    relics.forEach(function (r) {
      rh += '<div class="cdx ' + (r.found ? 'found' : 'miss') + '"><i>' + (r.found ? (r.def.id === 'glass' ? '💠' : '🧸') : '·') + '</i><span>' + (r.found ? r.def.name : '???') + '</span><small>' + (r.found ? '발견' : '이끼 숲 어딘가') + '</small></div>';
    });
    ui.relicList.innerHTML = rh;
  }
  function openInventory() {
    invOpen = true; ui.inventory.classList.remove('hidden'); renderInventory();
    if (document.pointerLockElement === canvas) { try { document.exitPointerLock(); } catch (e) { } }
    keys = {};
  }
  function closeInventory() { invOpen = false; ui.inventory.classList.add('hidden'); }

  function eatItem(id) {
    var c = MV.ITEM_BY_ID[id];
    if (!c || inv[id] <= 0) return false;
    inv[id]--;
    stats.hunger = Math.min(100, stats.hunger + c.hunger);
    stats.thirst = Math.min(100, stats.thirst + c.thirst);
    showToast(c.icon + ' ' + c.name + ' 먹음 — 허기 +' + c.hunger + (c.thirst ? ' · 수분 +' + c.thirst : ''), 2200);
    MV.Audio.eat();
    refreshBag();
    if (invOpen) renderInventory();
    return true;
  }

  /* ══════════════════ 입력 ══════════════════ */
  var dragging = false, dragX = 0, dragY = 0;
  function applyLook(dx, dy) {
    camYaw -= dx * 0.0027;
    camPitch = clamp(camPitch + dy * 0.0023, -0.28, 1.08);
  }
  window.addEventListener('keydown', function (e) {
    if (mode !== 'play') {
      if ((mode === 'title') && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); startGame(); }
      return;
    }
    if (e.code === 'Tab' || e.code === 'KeyI') {
      e.preventDefault();
      if (invOpen) closeInventory(); else openInventory();
      return;
    }
    if (e.code === 'Escape') { if (invOpen) closeInventory(); return; }
    if (invOpen) {
      if (/^Digit[1-6]$/.test(e.code)) { var idx = parseInt(e.code.slice(5), 10) - 1; eatItem(MV.COLLECTIBLES[idx].id); }
      return;
    }
    keys[e.code] = true;
    if (e.code === 'KeyE' && !e.repeat) doInteract();
    if (e.code === 'KeyN' && !e.repeat) toggleDayNight();
    if (e.code === 'KeyM' && !e.repeat) { var on = MV.Audio.toggle(); showToast(on ? '🔊 소리 켜짐' : '🔇 소리 꺼짐', 1400); }
    if (e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  window.addEventListener('blur', function () { keys = {}; });
  canvas.addEventListener('mousedown', function (e) {
    if (mode !== 'play' || invOpen) return;
    dragging = true; dragX = e.clientX; dragY = e.clientY;
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try { var p = canvas.requestPointerLock(); if (p && p.catch) p.catch(function () { }); } catch (err) { }
    }
  });
  window.addEventListener('mouseup', function () { dragging = false; });
  window.addEventListener('mousemove', function (e) {
    if (mode !== 'play' || invOpen) return;
    if (document.pointerLockElement === canvas) { applyLook(e.movementX || 0, e.movementY || 0); }
    else if (dragging) { applyLook(e.clientX - dragX, e.clientY - dragY); dragX = e.clientX; dragY = e.clientY; }
  });
  window.addEventListener('wheel', function (e) {
    if (mode !== 'play' || invOpen) return;
    camDist = clamp(camDist + e.deltaY * 0.0022, 3.2, 9.5);
  }, { passive: true });
  ui.inventory.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-eat')) eatItem(t.getAttribute('data-eat'));
    if (t && t.id === 'invClose') closeInventory();
  });

  /* ══════════════════ 게임 액션 ══════════════════ */
  function toggleDayNight() {
    var hour = dayTime * 24;
    var isDay = hour >= 6 && hour < 18;
    dayTarget = isDay ? 0.0 : 0.5;
    timeAnim = true;
    showToast(isDay ? '🌙 밤이 내렸습니다 — 발광 버섯과 반딧불이 깨어납니다.' : '☀ 아침이 밝았습니다 — 황금빛 햇살이 이끼 숲을 비춥니다.', 2600);
  }
  function doInteract() {
    if (!started) return;
    if (promptRelic) {
      var r = promptRelic;
      r.found = true; r.group.visible = false;
      discovered['relic_' + r.def.id] = true;
      showBanner(r.def.text, r.def.sub, 6200);
      MV.Audio.relic();
      promptRelic = null;
      if (invOpen) renderInventory();
      return;
    }
    if (promptItem) {
      var it = promptItem;
      it.active = false; it.group.visible = false;
      inv[it.id]++;
      if (!discovered[it.id]) discovered[it.id] = true;
      showToast(it.def.icon + ' ' + it.def.name + ' 채집 (+1) — 인벤토리에 넣었습니다', 2200);
      MV.Audio.collect();
      refreshBag();
      if (invOpen) renderInventory();
      promptItem = null;
    }
  }
  function doRespawn() {
    stats.deaths++;
    stats.hp = 55; stats.hunger = Math.max(stats.hunger, 32); stats.thirst = Math.max(stats.thirst, 32); stats.stamina = 100;
    pl.pos.set(SPAWN.x, groundY(SPAWN.x, SPAWN.z), SPAWN.z); pl.vy = 0; pl.yaw = 0; camYaw = 0; camPitch = 0.24;
    ui.respawn.classList.remove('hidden');
    if (respawnTimer) clearTimeout(respawnTimer);
    respawnTimer = setTimeout(function () { ui.respawn.classList.add('hidden'); }, 2200);
    showToast('이끼 둥지에서 다시 일어났습니다 — 리스폰 ' + stats.deaths + '회', 2600);
  }
  function startGame() {
    if (started) return;
    started = true; mode = 'play';
    document.body.classList.remove('mode-title');
    ui.title.style.display = 'none';
    ui.hud.classList.remove('hidden');
    MV.Audio.init();
    camYaw = 0; camPitch = 0.24; camDist = 5.6;
    pl.pos.set(SPAWN.x, groundY(SPAWN.x, SPAWN.z), SPAWN.z); pl.yaw = 0; pl.vy = 0;
    snapCamera();
    showToast('이끼 숲에 발을 내디뎠습니다 — 앞의 이끼 잎을 [E]로 채집해 보세요.', 3600);
  }
  function snapCamera() {
    updateCamera(0.016, true);
  }

  /* 카메라 (3인칭) */
  var _target = new THREE.Vector3(), _desired = new THREE.Vector3(), _tmp = new THREE.Vector3();
  function updateCamera(dt, snap) {
    _target.set(pl.pos.x, pl.pos.y + 1.5, pl.pos.z);
    var cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    _desired.set(_target.x + Math.sin(camYaw) * cp * camDist, _target.y + sp * camDist + 0.35, _target.z + Math.cos(camYaw) * cp * camDist);
    var floor = terrainH(_desired.x, _desired.z) + 0.5;
    if (Math.hypot(_desired.x - POND.x, _desired.z - POND.z) < POND.r) floor = Math.max(floor, POND.level + 0.55);
    if (_desired.y < floor) _desired.y = floor;
    if (snap) { camPos.copy(_desired); camLook.copy(_target); }
    else {
      var k = 1 - Math.exp(-11 * dt);
      camPos.lerp(_desired, k);
      camLook.lerp(_target, 1 - Math.exp(-14 * dt));
    }
    camera.position.copy(camPos);
    camera.up.set(0, 1, 0);
    camera.lookAt(camLook);
  }
  function angLerp(a, b, t) {
    var d = ((b - a + PI * 3) % (PI * 2)) - PI;
    return a + d * t;
  }

  /* 플레이어 이동·생존 업데이트 */
  var _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _move = new THREE.Vector3();
  var stepTimer = 0;
  function updatePlay(dt) {
    clockTime += dt;
    /* 시간 */
    if (timeAnim) {
      var diff = ((dayTarget - dayTime + 1.5) % 1) - 0.5;
      var stepT = clamp(diff, -dt * 0.42, dt * 0.42);
      dayTime = (dayTime + stepT + 1) % 1;
      if (Math.abs(diff) < 0.003) { dayTime = dayTarget; timeAnim = false; }
    } else {
      dayTime = (dayTime + dt * timeSpeed) % 1;
    }
    computeEnv();

    /* 이동 입력 */
    var ix = 0, iz = 0;
    if (!invOpen) {
      if (keys.KeyW || keys.ArrowUp) iz += 1;
      if (keys.KeyS || keys.ArrowDown) iz -= 1;
      if (keys.KeyD || keys.ArrowRight) ix += 1;
      if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    }
    _fwd.set(-Math.sin(camYaw), 0, -Math.cos(camYaw));
    _right.set(Math.cos(camYaw), 0, -Math.sin(camYaw));
    _move.set(0, 0, 0).addScaledVector(_fwd, iz).addScaledVector(_right, ix);
    var moving = _move.lengthSq() > 0.001;
    if (moving) _move.normalize();
    var wantRun = (keys.ShiftLeft || keys.ShiftRight) && moving;
    var canRun = wantRun && stats.stamina > 2;
    var inWater = groundY(pl.pos.x, pl.pos.z) < POND.level - 0.05 && Math.hypot(pl.pos.x - POND.x, pl.pos.z - POND.z) < POND.r;
    var speed = (canRun ? 6.1 : 3.5) * (inWater ? 0.55 : 1.0);
    pl.speed = moving ? speed : 0;
    if (moving) {
      pl.pos.x += _move.x * speed * dt;
      pl.pos.z += _move.z * speed * dt;
      /* 세계 경계 */
      var rr = Math.hypot(pl.pos.x, pl.pos.z - 2);
      if (rr > 54) { pl.pos.x *= 54 / rr; pl.pos.z = 2 + (pl.pos.z - 2) * 54 / rr; }
      var targetYaw = Math.atan2(-_move.x, -_move.z);
      pl.yaw = angLerp(pl.yaw, targetYaw, 1 - Math.exp(-12 * dt));
    }
    /* 점프·중력 */
    var gy = groundY(pl.pos.x, pl.pos.z);
    if (keys.Space && pl.onGround && !invOpen) {
      pl.vy = 6.3; pl.onGround = false; MV.Audio.jump();
    }
    if (!pl.onGround) {
      pl.vy -= 17.5 * dt;
      pl.pos.y += pl.vy * dt;
      if (pl.pos.y <= gy) { pl.pos.y = gy; pl.vy = 0; pl.onGround = true; }
    } else {
      pl.pos.y = gy;
      if (gy < pl.pos.y - 0.2) pl.onGround = false;
    }
    /* 애니메이션 파라미터 */
    var moving01 = moving ? 1 : 0;
    pl.moveAmt += (moving01 - pl.moveAmt) * (1 - Math.exp(-10 * dt));
    pl.walkPhase += dt * (pl.speed > 0 ? pl.speed * 1.62 : 0);
    if (pl.moveAmt > 0.3 && pl.onGround) {
      stepTimer -= dt;
      if (stepTimer <= 0) { stepTimer = canRun ? 0.27 : 0.42; MV.Audio.step(); }
    }
    animatePlayer(dt);
    updateCamera(dt, false);

    /* 생존 수치 */
    stats.hunger = Math.max(0, stats.hunger - 0.32 * dt);
    stats.thirst = Math.max(0, stats.thirst - 0.38 * dt);
    if (canRun) stats.stamina = Math.max(0, stats.stamina - 12 * dt);
    else stats.stamina = Math.min(100, stats.stamina + 15 * dt);
    if (stats.hunger <= 0 || stats.thirst <= 0) {
      var drain = (stats.hunger <= 0 && stats.thirst <= 0) ? 4.2 : 2.4;
      stats.hp = Math.max(0, stats.hp - drain * dt);
    } else {
      stats.hp = Math.min(100, stats.hp + 0.35 * dt);
    }
    if (stats.hp <= 0) doRespawn();

    /* 개미 이동 (결정론적 시간 기반) */
    smallAnts.forEach(function (a) {
      var u = (a.u0 + (clockTime * a.speed) / a.len) % 1;
      placeOnCurve(a.ant, a.curve, u, a.ant.S, (clockTime * a.speed) * 1.9 / a.ant.S, clockTime);
    });
    giantLoopU = (giantLoopU + (dt * 2.8) / giantLoopLen) % 1;
    placeOnCurve(giantAnt, giantLoop, giantLoopU, GIANT_S, (clockTime * 2.8) * 1.9 / GIANT_S + 1.0, clockTime);

    /* 채집물·흔적 상호작용 대상 탐색 */
    var bestD = 2.35, best = null, bdR = 2.8, bestR = null;
    for (var i = 0; i < collectibles.length; i++) {
      var c = collectibles[i]; if (!c.active) continue;
      var d = Math.hypot(c.x - pl.pos.x, c.z - pl.pos.z);
      if (d < bestD && Math.abs(c.y - pl.pos.y) < 2.6) { bestD = d; best = c; }
    }
    for (var j = 0; j < relics.length; j++) {
      var r = relics[j]; if (r.found) continue;
      var dr = Math.hypot(r.x - pl.pos.x, r.z - pl.pos.z);
      if (dr < bdR && Math.abs(r.y - pl.pos.y) < 3.0) { bdR = dr; bestR = r; }
    }
    promptRelic = bestR; promptItem = bestR ? null : best;
    if (promptRelic) {
      ui.promptTxt.textContent = '조사 — ' + promptRelic.def.name + ' (인간 문명의 흔적)';
      ui.prompt.classList.remove('hidden');
    } else if (promptItem) {
      ui.promptTxt.textContent = promptItem.def.name + ' 채집';
      ui.prompt.classList.remove('hidden');
    } else ui.prompt.classList.add('hidden');

    /* 채집물 살아 움직임 + 도감 자동 발견 */
    for (var k = 0; k < collectibles.length; k++) {
      var cc = collectibles[k]; if (!cc.active) continue;
      cc.group.position.y = cc.y + 0.1 + Math.sin(clockTime * 1.6 + cc.ph) * 0.06;
      cc.group.rotation.y = clockTime * 0.5 + cc.ph;
      cc.sprite.material.opacity = 0.42 + 0.22 * Math.sin(clockTime * 2.2 + cc.ph);
    }
    for (var k2 = 0; k2 < relics.length; k2++) {
      var rr2 = relics[k2]; if (rr2.found) continue;
      rr2.group.rotation.y = clockTime * 0.7 + rr2.ph;
      rr2.group.position.y = rr2.y + 0.12 + Math.sin(clockTime * 1.3 + rr2.ph) * 0.08;
      rr2.sprite.material.opacity = 0.65 + 0.25 * Math.sin(clockTime * 2.6 + rr2.ph);
    }
    /* 생물 도감 */
    if (!discovered.ant_small) {
      for (var m = 0; m < smallAnts.length; m++) {
        var ap = smallAnts[m].ant.group.position;
        if (Math.hypot(ap.x - pl.pos.x, ap.z - pl.pos.z) < 7) { discover('ant_small'); break; }
      }
    }
    if (!discovered.ant_giant) {
      var gp = giantAnt.group.position;
      if (Math.hypot(gp.x - pl.pos.x, gp.z - pl.pos.z) < 16) discover('ant_giant');
    }
    if (!discovered.firefly && env.night > 0.55) discover('firefly');

    /* 소리 환경 */
    var pondProx = clamp(1 - Math.hypot(pl.pos.x - POND.x, pl.pos.z - POND.z) / 26, 0, 1);
    if (MV.Audio.setEnv) MV.Audio.setEnv(env.night, pondProx);
  }

  function animatePlayer(dt) {
    var p = player;
    var swing = pl.moveAmt * (pl.speed > 4.5 ? 0.95 : 0.62);
    var s = Math.sin(pl.walkPhase), c = Math.cos(pl.walkPhase);
    var k = 1 - Math.exp(-14 * dt);
    if (!pl.onGround) {
      p.legL.rotation.x += (0.55 - p.legL.rotation.x) * k;
      p.legR.rotation.x += (-0.35 - p.legR.rotation.x) * k;
      p.armL.rotation.x += (-1.1 - p.armL.rotation.x) * k;
      p.armR.rotation.x += (-1.1 - p.armR.rotation.x) * k;
    } else {
      p.legL.rotation.x += (s * swing - p.legL.rotation.x) * k;
      p.legR.rotation.x += (-s * swing - p.legR.rotation.x) * k;
      p.armL.rotation.x += (-s * swing * 0.85 - p.armL.rotation.x) * k;
      p.armR.rotation.x += (s * swing * 0.85 - p.armR.rotation.x) * k;
    }
    var bob = Math.abs(c) * 0.045 * pl.moveAmt + Math.sin(clockTime * 2.0) * 0.012 * (1 - pl.moveAmt);
    p.body.position.y = bob;
    p.body.rotation.z = s * 0.035 * pl.moveAmt;
    p.headG.rotation.y = Math.sin(clockTime * 0.6) * 0.16 * (1 - pl.moveAmt);
    p.lampLight.intensity = (0.55 + env.night * 1.5) * (0.9 + 0.1 * Math.sin(clockTime * 9.0));
    p.lampMat.emissiveIntensity = (1.2 + env.night * 3.2) * (0.88 + 0.12 * Math.sin(clockTime * 11.0));

    p.group.position.copy(pl.pos);
    p.group.rotation.y = pl.yaw;
    updatePlayerShadow();
  }

  /* HUD 갱신 (매 프레임) */
  var _hudTick = 0;
  function updateHUD(dt) {
    _hudTick += dt;
    var hp = stats.hp, hu = stats.hunger, th = stats.thirst, st = stats.stamina;
    ui.hpFill.style.width = hp + '%'; ui.hungerFill.style.width = hu + '%';
    ui.thirstFill.style.width = th + '%'; ui.staminaFill.style.width = st + '%';
    ui.hpTxt.textContent = Math.round(hp); ui.hungerTxt.textContent = Math.round(hu);
    ui.thirstTxt.textContent = Math.round(th); ui.staminaTxt.textContent = Math.round(st);
    ui.hpFill.parentElement.parentElement.classList.toggle('low', hp < 25);
    ui.hungerFill.parentElement.parentElement.classList.toggle('low', hu < 20);
    ui.thirstFill.parentElement.parentElement.classList.toggle('low', th < 20);
    ui.staminaFill.parentElement.parentElement.classList.toggle('low', st < 12);

    var hour = dayTime * 24, hh = Math.floor(hour), mm = Math.floor((hour - hh) * 60);
    var label = env.day > 0.75 ? (env.elev < 0.55 ? (hh < 12 ? '아침 햇살' : '황금빛 오후') : '한낮')
      : (env.day > 0.25 ? (hh < 12 ? '동트는 새벽' : '해 질 녘') : (env.day > 0.08 ? '박명' : '깊은 밤'));
    var tstr = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    if (ui.timeTxt.textContent !== tstr + ' · ' + label) ui.timeTxt.textContent = tstr + ' · ' + label;
    var icon = env.day > 0.5 ? '☀' : '☾';
    if (ui.timeIcon.textContent !== icon) ui.timeIcon.textContent = icon;

    var cf = codexFoundCount() + '/' + CODEX.length;
    if (ui.codexTxt.textContent !== cf) ui.codexTxt.textContent = cf;
    var rf = relicFoundCount() + '/' + relics.length;
    if (ui.relicTxt.textContent !== rf) ui.relicTxt.textContent = rf;

    /* 경고 문구 */
    var w = '';
    if (stats.hp < 25) w = '체력이 위험합니다 — 채집물을 먹고 안전한 곳으로!';
    else if (th < 20) w = '수분이 부족합니다 — 이슬(💧)을 찾으세요';
    else if (hu < 20) w = '허기가 위험합니다 — I 인벤토리에서 채집물을 드세요';
    if (w !== warnMsg) {
      warnMsg = w;
      if (w) { ui.warn.textContent = w; ui.warn.classList.remove('hidden'); } else ui.warn.classList.add('hidden');
    }
    ui.lowHp.style.opacity = stats.hp < 30 ? String((0.25 + 0.22 * Math.sin(clockTime * 4.2)) * (1 - stats.hp / 30)) : '0';
  }

  function updateWorld(dt) {
    world.update(clockTime, env, camera, renderer.domElement.height);
    if (gradePass) { gradePass.uniforms.uTime.value = clockTime; gradePass.uniforms.uRes.value.set(renderer.domElement.width, renderer.domElement.height); }
  }
  function renderFrame() {
    if (composer) composer.render(); else renderer.render(scene, camera);
  }

  /* ══════════════════ 타이틀 백드롭 카메라 ══════════════════ */
  function updateTitle(dt) {
    clockTime += dt;
    dayTime = (dayTime + dt / 600) % 1;
    computeEnv();
    titleOrbit += dt * 0.045;
    var a = titleOrbit + 0.35;
    var px = Math.sin(a) * 34 - 2, pz = 8 + Math.cos(a) * 30, py = 15.5 + Math.sin(titleOrbit * 0.7) * 2.2 + terrainH(px, pz) * 0.5;
    camera.position.set(px, Math.max(py, 14), pz);
    camera.fov = 52; camera.updateProjectionMatrix();
    camera.lookAt(-6, 3.2, -10);
    /* 플레이어·개미도 살아 있게 */
    pl.walkPhase += dt * 0.4;
    animatePlayerIdleOnly(dt);
    smallAnts.forEach(function (an) {
      var u = (an.u0 + (clockTime * an.speed) / an.len) % 1;
      placeOnCurve(an.ant, an.curve, u, an.ant.S, (clockTime * an.speed) * 1.9 / an.ant.S, clockTime);
    });
    giantLoopU = (giantLoopU + (dt * 2.8) / giantLoopLen) % 1;
    placeOnCurve(giantAnt, giantLoop, giantLoopU, GIANT_S, (clockTime * 2.8) * 1.9 / GIANT_S + 1.0, clockTime);
    updateWorld(dt);
    renderFrame();
  }
  function animatePlayerIdleOnly(dt) {
    var p = player;
    p.group.position.copy(pl.pos); p.group.rotation.y = pl.yaw;
    p.body.position.y = Math.sin(clockTime * 2.0) * 0.012;
    p.lampLight.intensity = (0.55 + env.night * 1.5) * (0.9 + 0.1 * Math.sin(clockTime * 9.0));
    p.lampMat.emissiveIntensity = (1.2 + env.night * 3.2) * (0.88 + 0.12 * Math.sin(clockTime * 11.0));
    p.headG.rotation.y = Math.sin(clockTime * 0.5) * 0.25;
  }

  /* ══════════════════ 시네마틱 (?cinematic=1) ══════════════════ */
  var splashes = MV.createSplashes(scene);
  var CINE_DUR = 10.0;
  var cineDayTime = 16.35 / 24;
  /* 카메라 키: [t, px,py,pz, lx,ly,lz, fov]  (y는 지면 기준으로 아래에서 보정) */
  var cineKeys = (function () {
    var g0 = terrainH(0.0, 9.35), g1 = terrainH(0.15, 8.7), g2 = terrainH(0.5, 6.5);
    return [
      [0.0, 0.00, g0 + 0.34, 9.45, 0.02, terrainH(0.0, 8.05) + 0.10, 8.05, 38],
      [1.0, 0.02, terrainH(0.02, 9.10) + 0.42, 9.10, 0.03, terrainH(0.03, 8.0) + 0.14, 7.95, 40],
      [2.0, 0.12, terrainH(0.12, 8.75) + 0.78, 8.75, 0.10, terrainH(0.12, 7.6) + 0.60, 7.30, 43],
      [3.0, 0.20, 3.40, 10.20, -2.50, 4.50, 0.00, 46],
      [4.0, -1.00, 6.20, 8.80, -7.50, 5.20, -9.50, 48],
      [5.0, -2.20, 5.80, 4.50, -11.50, 6.00, -18.00, 48],
      [5.7, -2.60, 5.20, 2.00, -11.80, 5.60, -20.00, 48],
      [6.3, -3.20, g2 + 2.40, 10.90, 0.80, g2 + 1.15, 6.00, 48],
      [7.0, -4.00, g2 + 2.90, 11.50, 0.90, g2 + 1.15, 4.40, 48],
      [8.0, -5.40, g2 + 3.40, 12.90, 0.90, g2 + 1.40, 3.60, 48],
      [9.0, 1.00, 11.50, 20.00, -8.00, 3.50, -10.00, 50],
      [10.0, -0.50, 16.50, 4.50, -12.50, 3.00, -20.00, 52]
    ];
  })();
  function hermiteVec(keys, t, pi, li, outP, outL) {
    var n = keys.length, i = 0;
    while (i < n - 2 && t > keys[i + 1][0]) i++;
    var a = keys[i], b = keys[i + 1];
    var span = b[0] - a[0];
    var u = clamp((t - a[0]) / span, 0, 1);
    var us = u * u * (3 - 2 * u);
    outP.set(a[pi] + (b[pi] - a[pi]) * us, a[pi + 1] + (b[pi + 1] - a[pi + 1]) * us, a[pi + 2] + (b[pi + 2] - a[pi + 2]) * us);
    outL.set(a[li] + (b[li] - a[li]) * us, a[li + 1] + (b[li + 1] - a[li + 1]) * us, a[li + 2] + (b[li + 2] - a[li + 2]) * us);
    return a[7] + (b[7] - a[7]) * us;
  }
  var _cp = new THREE.Vector3(), _cl = new THREE.Vector3();
  var lastSeekT = null;
  var CINE_SHADOW_UPDATES = [6.3, 7.05, 7.8];
  function seekCinematic(t) {
    t = clamp(t, 0, CINE_DUR);
    /* 그림자 갱신을 수동 제어(소프트웨어 렌더 비용 절감) */
    renderer.shadowMap.autoUpdate = false;
    var needShadow = (lastSeekT === null || t < lastSeekT);
    if (!needShadow) {
      for (var si = 0; si < CINE_SHADOW_UPDATES.length; si++) {
        if (lastSeekT < CINE_SHADOW_UPDATES[si] && t >= CINE_SHADOW_UPDATES[si]) needShadow = true;
      }
    }
    if (needShadow) renderer.shadowMap.needsUpdate = true;
    lastSeekT = t;
    /* 고정된 황금빛 오후 */
    dayTime = cineDayTime; timeAnim = false;
    clockTime = t;
    computeEnv();

    /* 카메라 */
    var fov = hermiteVec(cineKeys, t, 1, 4, _cp, _cl);
    _cp.y = Math.max(_cp.y, terrainH(_cp.x, _cp.z) + 0.17);
    /* 미세한 숨결 같은 흔들림 */
    _cp.x += Math.sin(t * 1.1) * 0.006; _cp.y += Math.sin(t * 1.4 + 0.5) * 0.006;
    camera.position.copy(_cp);
    camera.fov = fov; camera.updateProjectionMatrix();
    camera.lookAt(_cl);

    /* 거대 개미: t=7.0 중심이 x≈0.5 지점을 지나도록 */
    var u = uCross7 + ((t - 7.0) * 6.4) / giantCrossLen;
    u = clamp(u, 0.0, 0.999);
    var gp = giantCross.getPointAt(u), gt = giantCross.getTangentAt(u);
    var gS = 4.8;
    giantAnt.group.visible = t > 5.2 && t < 8.6;
    giantAnt.group.scale.setScalar(gS);
    giantAnt.group.position.set(gp.x, groundY(gp.x, gp.z) + 0.43 * gS, gp.z);
    giantAnt.group.rotation.y = Math.atan2(gt.x, gt.z);
    giantAnt.update((u * giantCrossLen) * 1.9 / gS, t);

    /* 작은 개미들 (결정론적) */
    smallAnts.forEach(function (a) {
      var uu = (a.u0 + (t * a.speed) / a.len) % 1;
      placeOnCurve(a.ant, a.curve, uu, a.ant.S, (t * a.speed) * 1.9 / a.ant.S, t);
    });

    /* 플레이어: 6초 이후 등장, 지나가는 개미를 바라본다 */
    var px = SPAWN.x, pz = SPAWN.z, py = groundY(px, pz);
    pl.pos.set(px, py, pz);
    player.group.visible = t > 5.6;
    var watchYaw = Math.atan2(-(gp.x - px), -(gp.z - pz));
    var w = clamp((t - 5.9) / 0.6, 0, 1); w = w * w * (3 - 2 * w);
    pl.yaw = angLerp(0, watchYaw, w * 0.82);
    player.group.position.set(px, py, pz);
    player.group.rotation.y = pl.yaw;
    player.body.position.y = Math.sin(t * 2.0) * 0.012;
    player.body.rotation.z = 0;
    player.legL.rotation.x = 0; player.legR.rotation.x = 0;
    player.armL.rotation.x = -0.06 + Math.sin(t * 1.6) * 0.03;
    player.armR.rotation.x = -0.06 - Math.sin(t * 1.6) * 0.03;
    player.headG.rotation.y = Math.sin(t * 0.8) * 0.22;
    player.lampLight.intensity = 0.6 + env.night * 1.5;
    player.lampMat.emissiveIntensity = 1.6 + 0.3 * Math.sin(t * 11.0);
    updatePlayerShadow();

    /* 물방울 낙하 + 물결 */
    splashes.setTime(t);
    /* 나방/스프라이트 글로우를 위해 world 업데이트 */
    world.update(t, env, camera, renderer.domElement.height);
    if (gradePass) { gradePass.uniforms.uTime.value = t; gradePass.uniforms.uRes.value.set(renderer.domElement.width, renderer.domElement.height); }

    /* 검은 화면 페이드 인 (0~0.8초) */
    var fade = 1 - smooth(0.0, 0.85, t);
    ui.fade.style.opacity = String(fade);
    /* 타이틀 페이드 (8.8~9.4 등장) */
    var tt = smooth(8.8, 9.45, t);
    ui.cineTitle.style.opacity = String(tt);

    renderFrame();
    return { t: t, cam: { x: _cp.x, y: _cp.y, z: _cp.z }, fov: fov, giantAnt: { x: gp.x, y: giantAnt.group.position.y, z: gp.z }, playerVisible: player.group.visible };
  }
  window.__seekCinematic = seekCinematic;

  /* ══════════════════ 포토 모드 (스크린샷 3장) ══════════════════ */
  function setPhoto(kind) {
    mode = 'photo'; started = true;
    document.body.classList.remove('mode-title');
    document.body.classList.add('photo');
    ui.title.style.display = 'none';
    invOpen = false; ui.inventory.classList.add('hidden');
    ui.toast.classList.add('hidden'); ui.banner.classList.add('hidden'); ui.warn.classList.add('hidden'); ui.prompt.classList.add('hidden');
    ui.hud.classList.add('hidden');
    player.group.visible = true;
    giantAnt.group.visible = true; giantAnt.group.scale.setScalar(GIANT_S);
    splashes.setTime(-10);
    dayTime = 16.35 / 24; timeAnim = false; clockTime = 14.0;
    pl.pos.set(SPAWN.x, groundY(SPAWN.x, SPAWN.z), SPAWN.z);
    pl.yaw = 0; pl.vy = 0; pl.onGround = true; pl.moveAmt = 0; pl.walkPhase = 0;
    var i;
    if (kind === 'panorama') {
      ui.fade.style.opacity = '0';
      dayTime = 16.3 / 24;
      computeEnv();
      camera.position.set(-0.5, 16.5, 4.5); camera.fov = 54; camera.updateProjectionMatrix(); camera.lookAt(-12.5, 3.0, -20.0);
      player.group.position.copy(pl.pos); player.group.rotation.y = 0.3;
      player.body.position.y = 0; player.headG.rotation.y = 0.4;
      for (i = 0; i < smallAnts.length; i++) { var a = smallAnts[i]; var uu = (a.u0 + 0.4) % 1; placeOnCurve(a.ant, a.curve, uu, a.ant.S, uu * a.len * 1.9 / a.ant.S, 14.0); }
      var gpc = giantCross.getPointAt(clamp(uCross7 + 0.02, 0, 0.999)), gtc = giantCross.getTangentAt(clamp(uCross7 + 0.02, 0, 0.999));
      giantAnt.group.position.set(gpc.x, groundY(gpc.x, gpc.z) + 0.43 * GIANT_S, gpc.z);
      giantAnt.group.rotation.y = Math.atan2(gtc.x, gtc.z);
      giantAnt.update(3.0, 14.0);
    } else if (kind === 'night') {
      ui.fade.style.opacity = '0';
      dayTime = 0.0; // 자정
      computeEnv();
      camera.position.set(-3.0, 2.2, 1.8); camera.fov = 56; camera.updateProjectionMatrix(); camera.lookAt(-12.5, 6.8, -22.5);
      player.group.position.copy(pl.pos); player.group.rotation.y = -0.6;
      for (i = 0; i < smallAnts.length; i++) { var a2 = smallAnts[i]; var u2 = (a2.u0 + 0.75) % 1; placeOnCurve(a2.ant, a2.curve, u2, a2.ant.S, u2 * a2.len * 1.9 / a2.ant.S, 14.0); }
      giantAnt.group.visible = false;
    } else if (kind === 'ant') {
      ui.fade.style.opacity = '0';
      ui.hud.classList.remove('hidden');
      dayTime = 16.35 / 24;
      computeEnv();
      camYaw = 0.14; camPitch = 0.10; camDist = 6.4;
      snapCamera();
      player.group.position.copy(pl.pos); player.group.rotation.y = 0.02;
      player.body.position.y = 0.01; player.armL.rotation.x = -0.15; player.armR.rotation.x = 0.1;
      player.headG.rotation.y = 0;
      for (i = 0; i < smallAnts.length; i++) { var a3 = smallAnts[i]; var u3 = (a3.u0 + 0.2) % 1; placeOnCurve(a3.ant, a3.curve, u3, a3.ant.S, u3 * a3.len * 1.9 / a3.ant.S, 14.0); }
      /* 거대 개미가 플레이어 앞을 가로지르는 순간 */
      var gpa = giantCross.getPointAt(clamp(uCrossPhoto, 0, 0.999)), gta = giantCross.getTangentAt(clamp(uCrossPhoto, 0, 0.999));
      giantAnt.group.position.set(gpa.x, groundY(gpa.x, gpa.z) + 0.43 * GIANT_S, gpa.z);
      giantAnt.group.rotation.y = Math.atan2(gta.x, gta.z);
      giantAnt.update(2.2, 14.0);
      /* HUD 값 채우기 */
      updateHUD(0.016);
      ui.codexTxt.textContent = '4/11'; ui.relicTxt.textContent = '0/2';
      ui.timeTxt.textContent = '16:21 · 황금빛 오후';
    }
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
    updatePlayerShadow();
    updateWorld(0.016);
    renderFrame();
    return true;
  }

  /* ══════════════════ API (테스트·캡처용) ══════════════════ */
  MV.api = {
    getState: function () {
      return {
        mode: mode, started: started, invOpen: invOpen,
        dayTime: dayTime, hour: dayTime * 24, day: env.day, night: env.night,
        hp: stats.hp, hunger: stats.hunger, thirst: stats.thirst, stamina: stats.stamina, deaths: stats.deaths,
        inv: JSON.parse(JSON.stringify(inv)),
        discovered: JSON.parse(JSON.stringify(discovered)),
        codexFound: codexFoundCount(), codexTotal: CODEX.length,
        relicsFound: relicFoundCount(), relicsTotal: relics.length,
        player: { x: pl.pos.x, y: pl.pos.y, z: pl.pos.z, yaw: pl.yaw, vy: pl.vy, onGround: pl.onGround },
        camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: camYaw, pitch: camPitch, fov: camera.fov },
        prompt: promptItem ? ('item:' + promptItem.id) : (promptRelic ? ('relic:' + promptRelic.def.id) : ''),
        collectiblesRemaining: collectibles.filter(function (c) { return c.active; }).length,
        collectiblesTotal: collectibles.length,
        giantAnt: { x: giantAnt.group.position.x, y: giantAnt.group.position.y, z: giantAnt.group.position.z, visible: giantAnt.group.visible },
        smallAntCount: smallAnts.length,
        clockTime: clockTime
      };
    },
    teleport: function (x, z, yaw) {
      pl.pos.set(x, groundY(x, z), z); pl.vy = 0; pl.onGround = true;
      if (yaw !== undefined) camYaw = yaw;
      snapCamera();
    },
    setTime: function (t) { dayTime = ((t % 1) + 1) % 1; timeAnim = false; dayTarget = null; computeEnv(); },
    toggleDayNight: toggleDayNight,
    eat: eatItem,
    start: startGame,
    openInventory: openInventory,
    closeInventory: closeInventory,
    step: function (dt) { if (mode === 'play') { updatePlay(dt || 0.016); updateHUD(dt || 0.016); updateWorld(dt || 0.016); renderFrame(); } },
    setPhoto: setPhoto,
    /* 후보 카메라 프리뷰(캡처/튜닝용): dayTime(0..1), antiYaw 등 */
    testCam: function (px, py, pz, lx, ly, lz, fov, dtDay, showHud, antU) {
      mode = 'photo'; started = true;
      document.body.classList.remove('mode-title'); ui.title.style.display = 'none';
      ui.inventory.classList.add('hidden'); ui.toast.classList.add('hidden'); ui.banner.classList.add('hidden'); ui.warn.classList.add('hidden'); ui.prompt.classList.add('hidden');
      if (showHud) ui.hud.classList.remove('hidden'); else ui.hud.classList.add('hidden');
      dayTime = dtDay === undefined ? 16.35 / 24 : dtDay; timeAnim = false; clockTime = 14.0;
      computeEnv();
      camera.position.set(px, py, pz); camera.fov = fov || 56; camera.updateProjectionMatrix(); camera.lookAt(lx, ly, lz);
      player.group.visible = true; giantAnt.group.visible = true;
      player.group.position.copy(pl.pos); player.group.rotation.y = 0.25; player.body.position.y = 0.01;
      for (var i = 0; i < smallAnts.length; i++) { var a3 = smallAnts[i]; var u3 = (a3.u0 + 0.2) % 1; placeOnCurve(a3.ant, a3.curve, u3, a3.ant.S, u3 * a3.len * 1.9 / a3.ant.S, 14.0); }
      var uu = antU === undefined ? uCross7 : antU;
      var gpa = giantCross.getPointAt(clamp(uu, 0, 0.999)), gta = giantCross.getTangentAt(clamp(uu, 0, 0.999));
      giantAnt.group.position.set(gpa.x, groundY(gpa.x, gpa.z) + 0.43 * GIANT_S, gpa.z);
      giantAnt.group.rotation.y = Math.atan2(gta.x, gta.z);
      giantAnt.update(2.2, 14.0);
      updateHUD(0.016);
      renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
      updateWorld(0.016); renderFrame(); return true;
    },
    seek: seekCinematic,
    getTextureStats: function () { return collectibles.length + ' items, ' + CODEX.length + ' codex, ' + relics.length + ' relics'; }
  };

  /* ══════════════════ 리사이즈 ══════════════════ */
  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (composer) composer.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  /* ══════════════════ 부팅 ══════════════════ */
  var _last = performance.now();
  var frameAvg = 1 / 60, slowFrames = 0, slowRenderer = false, shadowTick = 0;
  function loop() {
    if (mode === 'cinematic') return;
    requestAnimationFrame(loop);
    var now = performance.now(), dt = Math.min(0.05, (now - _last) / 1000); _last = now;
    if (dt <= 0) return;
    frameAvg = frameAvg * 0.85 + dt * 0.15;
    if (frameAvg > 0.09) slowFrames++; else slowFrames = Math.max(0, slowFrames - 1);
    if (slowFrames > 6) slowRenderer = true;
    if (slowRenderer) {
      /* 소프트웨어 렌더(헤드리스)처럼 느린 환경: 그림자 맵을 몇 프레임마다만 갱신 */
      renderer.shadowMap.autoUpdate = false;
      shadowTick++;
      if (shadowTick % 6 === 0) renderer.shadowMap.needsUpdate = true;
    } else {
      renderer.shadowMap.autoUpdate = true;
    }
    if (mode === 'title') {
      updateTitle(dt);
    } else if (mode === 'play') {
      updatePlay(dt);
      updateHUD(dt);
      updateWorld(dt);
      renderFrame();
    } else if (mode === 'photo') {
      /* 포토 모드: 정지된 한 프레임 유지 (애니메이션 없음) */
    }
  }

  $('startBtn').addEventListener('click', function () { startGame(); });
  $('invClose').addEventListener('click', closeInventory);

  /* 초기 상태 */
  if (PIXEL) document.body.classList.add('pixel');
  computeEnv();
  if (CINEMATIC) {
    document.body.classList.add('cinematic');
    document.body.classList.remove('mode-title');
    ui.title.style.display = 'none';
    resize();
    computeEnv();
    seekCinematic(0);
  } else {
    document.body.classList.add('ready');
    /* 타이틀 백드롭 첫 프레임 */
    updateTitle(0.016);
    requestAnimationFrame(loop);
  }
  if (document.body.classList.contains('ready') === false && !CINEMATIC) document.body.classList.add('ready');
  document.body.classList.add('ready');

  /* 콘솔 오류 수집(테스트용) */
  window.__mvErrors = [];
  MV._dbg = { renderer: renderer, scene: scene, camera: camera, world: world, composer: composer, bloomPass: bloomPass, gradePass: gradePass, sunLight: sunLight, hemi: hemi, renderFrame: renderFrame };
  window.addEventListener('error', function (e) { window.__mvErrors.push(String(e.message || e)); });
  window.addEventListener('unhandledrejection', function (e) { window.__mvErrors.push('rejection: ' + String(e.reason)); });
  MV.ready = true;
})();
