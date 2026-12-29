/* MICROVERSE v0.7.0 rc1 — 임시 웹 플레이 테스트판 (WebGL / three r128)
   Honest WebGL playtest build: NOT an Unreal Engine 5.9 render.
   World data: world_spec.json (version 0.7.0, schemaVersion 6) — single source of truth.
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
  var WALK_SPEED = 3.3, SPRINT_SPEED = 6.4, JUMP_VEL = 4.3, GRAVITY = 9.8;
  var EYE_HEIGHT = 1.55; // camera focus height above capsule centre is 0 (UE boom attaches to capsule)
  var CAM_DIST = 4.0, CAM_FOV = 70;

  var spec = null, scene, camera, renderer, sun, hemi, fill, skyMesh, skyUniforms, glowTex, barkTex, groundTex;
  var hills = [], mCaps = [], trunks = [], mushrooms = [], glowLights = [], glowSprites = [], pickups = [], plants = [];
  var charRig = null, ant = null;
  var ready = false, started = false, paused = false, menuOpen = false, menuSel = 0, resetConfirmTime = -1e9, menuMsgTimer = 0;
  var lastFrame = 0, autosaveAcc = 0, hudCache = {};
  var keys = {}, jumpQueued = false, sprintToggle = false;
  var joy = { active: false, id: -1, cx: 0, cy: 0, r: 64, x: 0, y: 0 };
  var look = { id: -1, x: 0, y: 0, mouse: false };
  var toastTimer = 0;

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
      uSunCol: { value: new THREE.Color('#ffd9a0') }, uDay: { value: 1 }, uNight: { value: 0 }
    };
    var mat = new THREE.ShaderMaterial({
      uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: [
        'varying vec3 vDir; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uGround; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uDay; uniform float uNight;',
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }',
        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float h = d.y;',
        '  vec3 col = mix(uHor, uTop, pow(clamp(h,0.0,1.0), 0.55));',
        '  col = mix(col, uGround, clamp(-h*3.5,0.0,1.0));',
        '  float sd = max(dot(d, normalize(uSunDir)), 0.0);',
        '  col += uSunCol * (pow(sd, 1400.0)*4.0 + pow(sd, 40.0)*0.34 + pow(sd, 4.0)*0.12) * (0.2 + 0.8*uDay);',
        '  float star = step(0.9975, hash(floor(d.xz*260.0 + d.y*97.0))) * uNight * smoothstep(0.02, 0.3, h);',
        '  col += vec3(0.9,0.95,1.0) * star * 0.85;',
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
    scene.add(new THREE.AmbientLight(C(0x2b3a2e), 0.16));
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
    // ground 4000 x 4000 m
    var gTex = groundTex.clone(); gTex.needsUpdate = true; gTex.repeat.set(230, 230);
    var groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: gTex, roughness: 0.97, metalness: 0 });
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(spec.ground.sizeM, spec.ground.sizeM, 1, 1), groundMat);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    scene.add(ground);

    // creek
    var waterMat = new THREE.MeshStandardMaterial({ color: C(pal.water), roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.9, emissive: C('#0b2f2a'), emissiveIntensity: 0.5 });
    var creek = new THREE.Mesh(new THREE.PlaneGeometry(spec.ground.sizeM, spec.creek.widthM, 1, 1), waterMat);
    creek.rotation.x = -Math.PI / 2; creek.position.set(0, spec.creek.heightM, spec.creek.centerYM);
    scene.add(creek);

    // log bridge (cylinder axis along UE Y => three Z)
    var lb = spec.logBridge, LR = lb.diameterM / 2;
    var bTex = barkTex.clone(); bTex.needsUpdate = true; bTex.repeat.set(6, 3);
    var logMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: bTex, roughness: 0.9, metalness: 0 });
    var log = new THREE.Mesh(new THREE.CylinderGeometry(LR, LR, lb.lengthM, 32, 1), logMat);
    log.rotation.x = Math.PI / 2;
    log.position.copy(V(lb.centerM[0], lb.centerM[1], lb.centerM[2]));
    log.castShadow = true; log.receiveShadow = true;
    scene.add(log);
    // end-cap rings for readability
    var capMat = stdMat('#7a6547', 0.85);
    [-1, 1].forEach(function (s) {
      var cap = new THREE.Mesh(new THREE.CircleGeometry(LR * 0.99, 32), capMat);
      cap.position.copy(V(lb.centerM[0], lb.centerM[1] + s * (lb.lengthM / 2 + 0.01), lb.centerM[2]));
      cap.rotation.y = s > 0 ? 0 : Math.PI;
      scene.add(cap);
    });

    // log moss blobs (deterministic, spec logMoss.*)
    var lm = spec.logMoss, Rng = mulberry32((spec.mossHills.seed >>> 0) ^ 0x51ab);
    var mossMat = stdMat(pal.logMoss, 0.95);
    for (var i = 0; i < lm.count; i++) {
      var xcm = lm.xRangeCm[0] + Rng() * (lm.xRangeCm[1] - lm.xRangeCm[0]);
      var ycm = lm.yRangeCm[0] + Rng() * (lm.yRangeCm[1] - lm.yRangeCm[0]);
      var Rm = lm.radiusRangeM[0] + Rng() * (lm.radiusRangeM[1] - lm.radiusRangeM[0]);
      var yaw = Rng() * 360;
      var xm = xcm / 100, ym = ycm / 100;
      var top = lb.centerM[2] + Math.sqrt(Math.max(0, LR * LR - xm * xm));
      var Hm = Rm * lm.heightFactor;
      var mesh = new THREE.Mesh(GEO.sphereLo, mossMat);
      mesh.scale.set(Rm, Hm * 0.5, Rm);
      mesh.position.set(xm, top + Hm * 0.1, ym);
      mesh.rotation.y = yaw * DEG;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  function buildHills() {
    var pal = spec.palette, cLow = C(pal.hillLow), cHigh = C(pal.hillHigh);
    hills = computeHills();
    hills.forEach(function (h) {
      var col = cLow.clone().lerp(cHigh, clamp(h.tint, 0, 1));
      var mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.95, metalness: 0 });
      var mesh = new THREE.Mesh(GEO.sphere, mat);
      mesh.scale.set(h.R, h.H * 2, h.R); // three: x=R, y(up)=2H, z=R
      mesh.position.set(h.x, -h.H, h.y);
      mesh.receiveShadow = true;
      scene.add(mesh);
    });
  }

  function buildMushrooms() {
    var mp = spec.mushroomPalette, heroCount = spec.mossHills.heroMushroomCount;
    spec.mushrooms.forEach(function (M, idx) {
      var pal = mp[M.kind] || mp.amber;
      var H = M.stemHeight, R = M.capRadius, Hc = 0.5 * R;
      var glowCol = M.glow || pal.glow;
      var g = new THREE.Group(); g.position.copy(V(M.x, M.y, 0));
      var stemMat = stdMat(pal.stem, 0.86), skirtMat = stdMat(pal.skirt, 0.85), capMat = stdMat(pal.cap, 0.68);

      function add(geo, mat, sx, sy, sz, px, py, pz, shadow) {
        var m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.position.set(px, py, pz);
        m.castShadow = !!shadow; m.receiveShadow = !!shadow; g.add(m); return m;
      }
      // 1) stem: diameter 0.26R, height H
      add(GEO.cyl, stemMat, 0.26 * R, H, 0.26 * R, 0, 0.5 * H, 0, true);
      // 2) base flare
      add(GEO.cyl, stemMat, 0.42 * R, 0.10 * H, 0.42 * R, 0, 0.05 * H, 0, true);
      // 3) skirt
      add(GEO.cyl, skirtMat, 0.58 * R, 0.045 * H, 0.58 * R, 0, 0.915 * H, 0, false);
      // 4) cap: squashed ellipsoid (horizontal diameter 2R, vertical height Hc), centre Z = H + 0.10*Hc
      add(GEO.sphere, capMat, 2 * R, Hc, 2 * R, 0, H + 0.10 * Hc, 0, true);
      // 5) glowing gill underside ellipsoid
      var gillMat = new THREE.MeshStandardMaterial({ color: C(glowCol).multiplyScalar(0.4), emissive: C(glowCol), emissiveIntensity: 0.22 + 0.42 * (M.glowBoost || 0.6), roughness: 0.35, metalness: 0 });
      add(GEO.sphere, gillMat, 1.94 * R, 0.99 * Hc, 1.94 * R, 0, H + 0.05 * Hc, 0, false);
      // 5b) hero mushrooms: 16 radial gill bars just under the cap
      if (idx < heroCount) {
        var gillCol = C(glowCol).lerp(new THREE.Color(1, 1, 1), 0.18);
        var barMat = new THREE.MeshBasicMaterial({ color: gillCol, toneMapped: false });
        var gillLen = 0.86 * R, gillRad = 0.0175 * R, gillZ = H - 0.455 * Hc;
        for (var gi = 0; gi < 16; gi++) {
          var A = TAU * gi / 16;
          var piv = new THREE.Group(); piv.position.set(0, gillZ, 0); piv.rotation.y = Math.PI / 2 - A;
          var bar = new THREE.Mesh(GEO.cylLo, barMat);
          bar.scale.set(gillRad * 2, gillLen, gillRad * 2); // r=0.0175R (scale diameter = 0.035R)
          bar.rotation.x = Math.PI / 2; bar.position.set(0, 0, gillLen * 0.5);
          piv.add(bar); g.add(piv);
        }
      }
      // glow sprite halo under the cap
      var sprMat = new THREE.SpriteMaterial({ map: glowTex, color: C(glowCol), transparent: true, opacity: 0.2 * (M.glowBoost || 0.6), blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      var spr = new THREE.Sprite(sprMat); spr.position.set(0, H - 0.16 * R, 0); spr.scale.set(2.3 * R, 1.9 * R, 1);
      g.add(spr);
      var spr2Mat = new THREE.SpriteMaterial({ map: glowTex, color: C(glowCol).lerp(new THREE.Color(1, 1, 1), 0.25), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      var spr2 = new THREE.Sprite(spr2Mat); spr2.position.set(0, H - 0.225 * R, 0); spr2.scale.set(1.0 * R, 0.36 * R, 1);
      g.add(spr2);
      glowSprites.push({ mat: sprMat, base: sprMat.opacity, hero: idx < heroCount }, { mat: spr2Mat, base: spr2Mat.opacity, hero: idx < heroCount });

      // point light (hero mushrooms; matches UE glowLight for A,B, extended to the 8 hero pads)
      if (idx < heroCount) {
        var lightCol = C(glowCol);
        var lightZ = H - spec.lighting.mushroomGlowLight.heightBelowCapFactor * Hc;
        var dist = spec.lighting.mushroomGlowLight.radiusFactor * R + spec.lighting.mushroomGlowLight.radiusExtraM;
        var pl = new THREE.PointLight(lightCol, 1.15 * (M.glowBoost || 1), dist, 1.6);
        pl.position.set(0, lightZ, 0);
        g.add(pl); pl.userData.base = pl.intensity; pl.userData.glowColor = lightCol;
        glowLights.push(pl);
        mushrooms.push({ group: g, light: pl, spr: sprMat, idx: idx, R: R, H: H, pulse: 0 });
      } else {
        mushrooms.push({ group: g, light: null, spr: sprMat, idx: idx, R: R, H: H, pulse: 0 });
      }
      scene.add(g);
      mCaps.push({ x: M.x, y: M.y, R: R, H: H, centerZ: H + 0.05 * R, topZ: H + 0.30 * R, name: M.name, idx: idx });
    });
  }

  function buildTrees() {
    var bark = stdMat(spec.palette.bark, 0.95);
    spec.trees.forEach(function (T) {
      var H = T.height, D = T.baseDiameter;
      var H1 = 0.42 * H, H2 = 0.32 * H, H3 = 0.26 * H;
      var bTex = barkTex.clone(); bTex.needsUpdate = true; bTex.repeat.set(4, Math.max(4, H / 12));
      var mat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: bTex, roughness: 0.95, metalness: 0 });
      var g = new THREE.Group(); g.position.copy(V(T.x, T.y, 0));
      [[D, H1, 0.5 * H1], [D * 0.8, H2, H1 + 0.5 * H2], [D * 0.6, H3, H1 + H2 + 0.5 * H3]].forEach(function (s) {
        var m = new THREE.Mesh(GEO.cyl, mat); m.scale.set(s[0], s[1], s[0]); m.position.set(0, s[2], 0); m.castShadow = true; m.receiveShadow = true; g.add(m);
      });
      scene.add(g);
      trunks.push({ x: T.x, y: T.y, r: D / 2 });
    });
  }

  function buildGroundCover() {
    var gc = spec.groundCover; if (!gc || gc.count <= 0) return;
    var mat = stdMat(gc.tint, 0.95);
    var inst = new THREE.InstancedMesh(GEO.coneLo, mat, gc.count);
    var Rng = mulberry32(((spec.mossHills.seed >>> 0) + 7919) >>> 0);
    var creekHalf = 0.5 * spec.creek.widthM + 1.2, creekCenter = spec.creek.centerYM;
    var dummy = new THREE.Object3D(), n = 0, maxAttempts = gc.count * 3;
    for (var i = 0; i < maxAttempts && n < gc.count; i++) {
      var angle = Rng() * TAU, dist = gc.minDistM + Rng() * (gc.maxDistM - gc.minDistM);
      var x = Math.cos(angle) * dist, y = Math.sin(angle) * dist;
      var s = gc.scaleMin + Rng() * (gc.scaleMax - gc.scaleMin);
      var yaw = Rng() * TAU, tp = (Rng() - 0.5) * 12 * DEG, tr = (Rng() - 0.5) * 12 * DEG;
      if (Math.abs(y - creekCenter) < creekHalf) continue;
      dummy.position.set(x, s * 0.5, y);
      dummy.rotation.set(tp, yaw, tr); dummy.scale.set(s, s, s); dummy.updateMatrix();
      inst.setMatrixAt(n++, dummy.matrix);
    }
    inst.count = n; inst.instanceMatrix.needsUpdate = true; inst.frustumCulled = false; inst.castShadow = false; inst.receiveShadow = true;
    scene.add(inst);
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
    var MESH = { cube: 'box', sphere: 'sphere', cylinder: 'cyl', cone: 'cone' };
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
      if (D[4]) m.rotation.z = D[4][1] * DEG;
      m.castShadow = true; m.receiveShadow = false;
      parents[D[2]].add(m); parts[D[0]] = m;
      if (isLantern) {
        var pl = new THREE.PointLight(C('#ffb464'), 1.5, spec.lighting.characterLight.attenuationRadiusM, 1.3);
        pl.position.copy(m.position);
        parents[D[2]].add(pl);
        charRig = charRig || {}; charRig.lanternLight = pl;
      }
    });
    root.add(body);
    scene.add(root);
    charRig = Object.assign(charRig || {}, { root: root, body: body, armL: armL, armR: armR, legL: legL, legR: legR, parts: parts });
    applyLantern();
  }

  /* ══════════════════════ giant ant (13 parts) ══════════════════════ */
  function buildAnt() {
    var cs = spec.critters && spec.critters[0]; if (!cs) return;
    var MAT = { chitin: stdMat('#3a2414', 0.5), dark: stdMat('#24160c', 0.45), joint: stdMat('#5a3a1e', 0.75), eye: stdMat('#080808', 0.15) };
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
    sun.intensity = lerp(0.3, 2.45, dayAlpha);
    if (fill) fill.intensity = lerp(0.1, 0.36, dayAlpha);
    var dayCol = C(L.sun.color), nightCol = C(dn.nightSunColor);
    sun.color.copy(nightCol).lerp(dayCol, dayAlpha);
    hemi.intensity = lerp(0.18, 0.6, dayAlpha);
    hemi.color.copy(C('#5d7ea6')).lerp(C('#bfe6d6'), dayAlpha);
    hemi.groundColor.copy(C('#0c1420')).lerp(C('#1c2a16'), dayAlpha);
    // fog
    var fogDay = C('#4f7f6d'), fogNight = C(dn.nightFogColor);
    scene.fog.color.copy(fogNight).lerp(fogDay, dayAlpha);
    scene.fog.density = lerp(0.0032, 0.0018, dayAlpha);
    if (renderer) renderer.toneMappingExposure = lerp(0.8, 0.88, dayAlpha);
    // sky
    var u = skyUniforms;
    u.uTop.value.copy(new THREE.Color('#080f22')).lerp(new THREE.Color('#33666d'), dayAlpha);
    u.uHor.value.copy(new THREE.Color('#141e34')).lerp(new THREE.Color('#aebc8a'), dayAlpha);
    u.uGround.value.copy(new THREE.Color('#0a101c')).lerp(new THREE.Color('#25362b'), dayAlpha);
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
    if (charRig.lanternLight) charRig.lanternLight.visible = state.lantern;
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
      if (R.parts.BodyScarfTail) R.parts.BodyScarfTail.rotation.z = (-18 + 12 * swing * A.blend) * DEG;
      if (R.parts.BodyPack) R.parts.BodyPack.rotation.z = (3 * swing * A.blend) * DEG;
    }
    // mushroom pulse decay
    for (var i = 0; i < mushrooms.length; i++) if (mushrooms[i].pulse > 0) mushrooms[i].pulse = Math.max(0, mushrooms[i].pulse - dt * 1.6);
    // camera
    updateCamera();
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
    showToast(which === 'day' ? '시간대 점프 → 한낮 (태양 55°)' : '시간대 점프 → 한밤 (태양 -20°)');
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
      state = freshState();
      var coarse = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints > 0 && window.innerWidth < 1100);
      state.quality = coarse ? 1 : 2;
      buildTerrain(); buildHills(); buildMushrooms(); buildTrees(); buildGroundCover(); buildPickups();
      buildCharacter(); buildAnt();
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
        note.textContent = 'world_spec.json ' + spec.version + ' (schema ' + spec.schemaVersion + ') 로드 완료 · 버섯 ' + spec.mushrooms.length + ' · 나무 ' + spec.trees.length + ' · 픽업 ' + spec.pickups.length + ' · 이끼 포기 ' + spec.groundCover.count + ' · 언덕 ' + hills.length;
      }
      window.MAVOR = {
        get state() { return state; }, get spec() { return spec; }, get ready() { return ready; }, get started() { return started; }, get menuOpen() { return menuOpen; }, get paused() { return paused; },
        hills: hills, mCaps: mCaps, pickups: pickups, ant: ant, plants: plants, mushrooms: mushrooms,
        teleport: function (x, y, z) { state.pos.x = x; state.pos.y = y; state.pos.z = z; state.vel.x = state.vel.y = state.vel.z = 0; state.grounded = true; },
        look: function (yawDeg, pitchDeg) { state.yaw = yawDeg * DEG; state.pitch = (pitchDeg || 0) * DEG; },
        save: saveProgress, reset: resetProgress, openMenu: openMenu, closeMenu: closeMenu, interact: interact, use: useSelected, plant: plantSeed,
        setScan: setScanHeld, jump: function () { jumpQueued = true; }, version: spec.version
      };
      lastFrame = performance.now() / 1000;
      requestAnimationFrame(frame);
    }).catch(function (err) {
      console.error(err);
      btn.textContent = '불러오기 실패';
      note.textContent = '월드를 불러오지 못했어: ' + (err && err.message ? err.message : err);
      note.className = 'err';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
