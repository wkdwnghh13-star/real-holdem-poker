/* MICROVERSE — 이끼 숲 월드 v2 (AI 실사 텍스처 + 노멀/러프니스, 잎·풀·버섯·바위 지오메트리 개편, 물 깊이 셰이더, 미스트·접지 그림자) */
(function () {
  'use strict';
  var MV = (window.MV = window.MV || {});
  var PI = Math.PI, clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function fract(x) { return x - Math.floor(x); }
  /* 결정론적 3D 해시-값 노이즈 (지오메트리 디스플레이스먼트용) */
  function noise3(x, y, z) {
    var n = Math.sin(x * 1.7 + 1.3) * Math.sin(y * 1.9 + 0.7) * Math.sin(z * 1.6 + 2.1)
      + 0.5 * Math.sin(x * 3.7 + y * 2.9 + 0.4) * Math.sin(z * 3.3 - x * 1.1 + 1.7)
      + 0.25 * Math.sin(x * 7.1 + 0.9) * Math.sin(y * 6.3 + z * 5.7);
    return n * 0.55; // -1..1 근사
  }
  function noise2(x, z) {
    return Math.sin(x * 1.7 + 1.3) * Math.sin(z * 1.9 + 0.7) * 0.6
      + 0.4 * Math.sin(x * 3.3 + z * 2.7 + 0.4) * Math.cos(z * 3.1 - x * 1.3)
      + 0.25 * Math.sin(x * 6.1 + 0.8) * Math.sin(z * 5.3 + 1.9);
  }

  /* ─────────── 지형 높이 (결정론적) ─────────── */
  var POND = { x: -14, z: -13, r: 13.0, level: -2.55 };
  function terrainH(x, z) {
    var h = 1.35 * Math.sin(x * 0.065 + 0.4) * Math.cos(z * 0.058 - 0.2)
      + 0.65 * Math.sin(x * 0.155 + 1.1) * Math.sin(z * 0.135 + 0.3)
      + 0.26 * Math.sin(x * 0.42 + 2.0) * Math.cos(z * 0.37 + 0.5)
      + 0.12 * Math.sin(x * 0.9 + 0.2) * Math.sin(z * 0.8);
    var rC = Math.hypot(x - 0.5, z - 5.0);
    var flat = clamp(1 - rC / 13, 0, 1);
    h = h * (1 - 0.62 * flat * flat) + flat * flat * 0.18;
    var dp = Math.hypot(x - POND.x, z - POND.z);
    var pt = clamp(1 - dp / POND.r, 0, 1);
    h -= (Math.pow(pt, 0.8) * 6.0 + pt * pt * 1.2);
    var rr = Math.hypot(x * 0.95, (z - 2) * 0.82);
    var edge = clamp((rr - 34) / 32, 0, 1);
    h += edge * edge * 15;
    return h;
  }
  MV.terrainH = terrainH;
  MV.POND = POND;
  MV.smooth = smooth;
  MV.noise3 = noise3;
  MV.groundY = function (x, z) {
    var h = terrainH(x, z);
    var dp = Math.hypot(x - POND.x, z - POND.z);
    if (dp < POND.r) h = Math.max(h, POND.level - 0.9);
    return h;
  };
  /* 지형 법선(대략) — 접지 그림자·배치 보조 */
  function terrainN(x, z) {
    var e = 0.6;
    var hx = terrainH(x + e, z) - terrainH(x - e, z);
    var hz = terrainH(x, z + e) - terrainH(x, z - e);
    var v = new THREE.Vector3(-hx, 2 * e, -hz).normalize();
    return v;
  }

  /* 공유 바람/역광 유니폼 */
  var SWAY = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.45, 0.5, -0.74).normalize() },
    uBackCol: { value: new THREE.Color(1.0, 0.78, 0.42) },
    uWind: { value: 0.55 }
  };
  MV.SWAY = SWAY;

  function acesGLSL() {
    return 'vec3 aces(vec3 x){ x*=1.05; return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }';
  }

  /* 잎 재질에 바람 흔들림 + 역광 투과 추가 */
  function patchLeaf(mat, trans) {
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uTime = SWAY.uTime;
      shader.uniforms.uSunDir = SWAY.uSunDir;
      shader.uniforms.uBackCol = SWAY.uBackCol;
      shader.uniforms.uWind = SWAY.uWind;
      shader.uniforms.uTrans = { value: trans };
      shader.vertexShader = ('varying vec3 vWPos;\nuniform float uTime; uniform float uWind;\n' + shader.vertexShader)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
          ' vec4 _bw = modelMatrix * vec4(position, 1.0);\n' +
          ' float _ph = _bw.x * 0.31 + _bw.z * 0.27;\n' +
          ' float _sw = sin(uTime * 1.25 + _ph) * 0.55 + sin(uTime * 2.35 + _ph * 1.7) * 0.28;\n' +
          ' float _k = pow(max(uv.y, 0.0), 1.7);\n' +
          ' transformed.z += _sw * _k * uWind * 0.42;\n' +
          ' transformed.x += _sw * _k * uWind * 0.18;\n' +
          ' transformed.z += sin(uTime * 3.1 + _ph * 2.0 + uv.x * 5.0) * 0.05 * uv.y * uWind;')
        .replace('#include <project_vertex>', 'vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>');
      shader.fragmentShader = ('varying vec3 vWPos;\nuniform vec3 uSunDir; uniform vec3 uBackCol; uniform float uTrans;\n' + shader.fragmentShader)
        .replace('#include <output_fragment>', '#include <output_fragment>\n' +
          ' { vec3 _V = normalize(vWPos - cameraPosition); float _bk = pow(clamp(dot(_V, uSunDir), 0.0, 1.0), 3.0);\n' +
          '   gl_FragColor.rgb += uBackCol * _bk * uTrans * (0.22 + 0.62 * diffuseColor.rgb); }');
    };
    mat.customProgramCacheKey = function () { return 'mvleaf'; };
    return mat;
  }
  MV.patchLeaf = patchLeaf;

  /* ─────────── 하늘 돔 (FBM 구름 + 태양 + 별) ─────────── */
  function buildSky(scene) {
    var u = {
      uTop: { value: new THREE.Color(0x2f6f96) },
      uMid: { value: new THREE.Color(0x77b3a8) },
      uHorizon: { value: new THREE.Color(0xd7dca6) },
      uGround: { value: new THREE.Color(0x243a24) },
      uSunDir: { value: new THREE.Vector3(-0.45, 0.5, -0.74).normalize() },
      uSunCol: { value: new THREE.Color(1.0, 0.75, 0.42) },
      uNight: { value: 0 },
      uTime: { value: 0 }
    };
    var mat = new THREE.ShaderMaterial({
      uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'varying vec3 vDir;',
        'uniform vec3 uTop, uMid, uHorizon, uGround, uSunDir, uSunCol; uniform float uNight, uTime;',
        acesGLSL(),
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }',
        'float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+vec2(11.3,7.1); a*=0.5; } return s; }',
        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float h = d.y;',
        '  vec3 col = mix(uHorizon, uMid, smoothstep(-0.04, 0.30, h));',
        '  col = mix(col, uTop, smoothstep(0.16, 0.86, h));',
        '  float sd = max(dot(d, uSunDir), 0.0);',
        '  /* 태양 주변 따뜻한 산란 */',
        '  col += uSunCol * (pow(sd, 5.0) * 0.12 + pow(sd, 22.0) * 0.20);',
        '  col += uSunCol * (pow(sd, 90.0) * 0.35 + smoothstep(0.9991, 0.99972, sd) * 2.4);',
        '  /* 원근 구름 (FBM) */',
        '  vec2 cuv = d.xz / max(h + 0.14, 0.07) * 0.85 + vec2(uTime * 0.0035, uTime * 0.0012);',
        '  float cl = fbm(cuv * 1.45 + 3.7);',
        '  float cmask = smoothstep(0.46, 0.78, cl) * smoothstep(0.015, 0.20, h) * (1.0 - smoothstep(0.62, 0.98, h));',
        '  vec3 ccol = mix(uHorizon, uSunCol * 1.15, 0.42 + 0.38 * pow(sd, 2.0));',
        '  col = mix(col, ccol, cmask * (0.42 + 0.2 * (1.0 - uNight)));',
        '  /* 밤: 별 + 옅은 은하수 띠 */',
        '  if (uNight > 0.02 && h > 0.015) {',
        '    vec2 sp = floor(d.xz / (0.5 - h * 0.3) * 150.0);',
        '    float st = step(0.9955, hash(sp));',
        '    col += vec3(0.82, 0.90, 1.0) * st * uNight * (0.35 + 0.95 * hash(sp + 7.0)) * smoothstep(0.015, 0.24, h) * 2.0;',
        '    float mw = smoothstep(0.62, 0.85, fbm(vec2(d.x * 2.2 + d.z, d.y * 3.1) * 1.6 + 5.0));',
        '    col += vec3(0.10, 0.16, 0.32) * mw * uNight * smoothstep(0.05, 0.5, h) * 0.5;',
        '  }',
        '  /* 지평선 아래 지면 */',
        '  col = mix(col, uGround, smoothstep(0.0, -0.16, h));',
        '  gl_FragColor = vec4(aces(col), 1.0);',
        '}'
      ].join('\n')
    });
    var mesh = new THREE.Mesh(new THREE.SphereGeometry(480, 40, 24), mat);
    mesh.frustumCulled = false; mesh.renderOrder = 999;
    scene.add(mesh);
    return { mesh: mesh, u: u };
  }

  /* ─────────── 지형 (AI 이끼 알베도+노멀+러프니스, 정점 거시 색조) ─────────── */
  function buildTerrain(scene, T) {
    var SEG = 128;
    var geo = new THREE.PlaneGeometry(150, 150, SEG, SEG);
    geo.rotateX(-PI / 2);
    var pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var h = terrainH(x, z);
      pos.setY(i, h);
      /* 거시 색조: 저지(틈)는 깊은 청록, 고지·마운드는 노란빛 이끼, 연못가 모래·진흙 */
      var n1 = noise2(x * 0.11, z * 0.11);
      var n2 = noise2(x * 0.27 + 7.3, z * 0.27 - 2.1);
      var k = 0.82 + 0.30 * n1 + 0.14 * n2;
      var r = 0.94, g = 1.0, b = 0.86;
      var mound = smooth(-0.2, 1.6, h + 0.8 * n1);
      r = 0.80 + 0.24 * mound; g = 0.93 + 0.10 * mound; b = 0.86 - 0.10 * mound;
      /* 홈(음각) 틸 틴트 */
      var hollow = smooth(0.35, -0.6, h + 0.6 * n2);
      r *= 1 - 0.22 * hollow; g *= 1 - 0.06 * hollow; b *= 1 + 0.04 * hollow;
      var dp = Math.hypot(x - POND.x, z - POND.z);
      if (h < POND.level + 0.95 && dp < POND.r + 2.0) {
        var shore = smooth(POND.level + 0.95, POND.level + 0.25, h);
        r = r * (1 - shore) + 0.86 * shore; g = g * (1 - shore) + 0.72 * shore; b = b * (1 - shore) + 0.46 * shore;
        if (h < POND.level - 0.05) { r *= 0.48; g *= 0.64; b *= 0.66; }
      }
      if (h > 8.5) { var hh = smooth(8.5, 16, h); r *= 1 - 0.34 * hh; g *= 1 - 0.22 * hh; b *= 1 - 0.22 * hh; }
      col[i * 3] = r * k; col[i * 3 + 1] = g * k; col[i * 3 + 2] = b * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({ map: T.moss, vertexColors: true, roughness: 0.96, metalness: 0.0, color: 0xdde8d2 });
    var seedT = T.moss; seedT.repeat.set(34, 34);
    MV.applyAI(mat, 'moss', { repeat: [34, 34], normalScale: 1.25, roughMul: 1.0 });
    /* 2단계 텍스처 블렌딩: 같은 맵을 3.7배·회전해 섞어 반복 패턴을 흐리게 (detail 레이어) */
    mat.onBeforeCompile = function (shader) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', [
        '#ifdef USE_MAP',
        '  vec4 sampledDiffuseColor = texture2D( map, vUv );',
        '  vec4 sampledDetail = texture2D( map, vec2(vUv.y, -vUv.x) * 3.7 + 0.31 );',
        '  sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, sampledDiffuseColor.rgb * (sampledDetail.rgb * 1.30 + 0.28), 0.40);',
        '  diffuseColor *= sampledDiffuseColor;',
        '#endif'
      ].join('\n'));
    };
    mat.customProgramCacheKey = function () { return 'mvterrain'; };
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  /* ─────────── 물 (이슬 연못 — 깊이 텍스처 + 다중 파동 + 해안 거품) ─────────── */
  function buildWater(scene) {
    /* 연못 깊이 맵 (DataTexture) */
    var DN = 96;
    var data = new Uint8Array(DN * DN * 4);
    for (var iz = 0; iz < DN; iz++) for (var ix = 0; ix < DN; ix++) {
      var wx = POND.x + (ix / (DN - 1) - 0.5) * 2 * POND.r;
      var wz = POND.z + (iz / (DN - 1) - 0.5) * 2 * POND.r;
      var dep = clamp((POND.level - terrainH(wx, wz)) / 6.0, 0, 1);
      var o = (iz * DN + ix) * 4;
      data[o] = Math.round(dep * 255); data[o + 1] = Math.round(dep * 255); data[o + 2] = Math.round(dep * 255); data[o + 3] = 255;
    }
    var depthTex = new THREE.DataTexture(data, DN, DN, THREE.RGBAFormat);
    depthTex.minFilter = depthTex.magFilter = THREE.LinearFilter;
    depthTex.wrapS = depthTex.wrapT = THREE.ClampToEdgeWrapping;
    depthTex.needsUpdate = true;

    var u = {
      uTime: { value: 0 }, uDeep: { value: new THREE.Color(0x04262e) }, uShallow: { value: new THREE.Color(0x1f8a7c) },
      uSky: { value: new THREE.Color(0x6fa7a5) }, uHorizon: { value: new THREE.Color(0xd7dca6) },
      uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color(1.0, 0.75, 0.42) },
      uNight: { value: 0 }, uGlowCol: { value: new THREE.Color(0x44e0ff) }, uGlowCol2: { value: new THREE.Color(0xffb04a) },
      uGlowPos: { value: new THREE.Vector2(-11.5, -22.5) }, uGlowPos2: { value: new THREE.Vector2(-6.4, -22.2) },
      uFallPos: { value: new THREE.Vector2(-19.2, -18.2) }, uDepthMap: { value: depthTex },
      uPondC: { value: new THREE.Vector2(POND.x, POND.z) }, uPondR: { value: POND.r }
    };
    var geo = new THREE.CircleGeometry(POND.r, 72);
    geo.rotateX(-PI / 2);
    var mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vWorld; varying vec2 vUv; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: [
        'varying vec3 vWorld; varying vec2 vUv;',
        'uniform float uTime, uNight, uPondR; uniform vec3 uDeep, uShallow, uSky, uHorizon, uSunDir, uSunCol, uGlowCol, uGlowCol2;',
        'uniform vec2 uGlowPos, uGlowPos2, uFallPos, uPondC; uniform sampler2D uDepthMap;',
        acesGLSL(),
        'void main(){',
        '  vec2 p = vWorld.xz; float t = uTime;',
        '  /* 다중 방향 파동 → 노멀 (해석적 기울기) */',
        '  vec2 g = vec2(0.0);',
        '  g += vec2(0.86, 0.5) * cos(dot(p, vec2(0.86, 0.5)) * 1.15 + t * 1.15) * 0.034;',
        '  g += vec2(-0.55, 0.83) * cos(dot(p, vec2(-0.55, 0.83)) * 2.05 - t * 1.55) * 0.020;',
        '  g += vec2(0.93, -0.36) * cos(dot(p, vec2(0.93, -0.36)) * 3.55 + t * 2.05) * 0.011;',
        '  g += vec2(-0.71, -0.70) * cos(dot(p, vec2(-0.71, -0.70)) * 5.3 - t * 2.7) * 0.006;',
        '  float fd = length(p - uFallPos);',
        '  float rr = sin(fd * 3.4 - t * 2.6) * exp(-fd * 0.36);',
        '  g += normalize(p - uFallPos + 0.0001) * cos(fd * 3.4 - t * 2.6) * exp(-fd * 0.36) * 0.16;',
        '  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));',
        '  vec3 V = normalize(cameraPosition - vWorld);',
        '  float ndv = clamp(dot(N, V), 0.0, 1.0);',
        '  float fres = 0.025 + 0.975 * pow(1.0 - ndv, 5.0);',
        '  vec3 R = reflect(-V, N);',
        '  vec3 skyR = mix(uHorizon, uSky, smoothstep(0.0, 0.55, R.y));',
        '  vec2 suv = (p - uPondC) / (2.0 * uPondR) + 0.5;',
        '  float depth = texture2D(uDepthMap, suv).r * 6.0;',
        '  float shallow = exp(-depth * 1.3);',
        '  vec3 body = mix(uDeep, uShallow, clamp(shallow * 0.62 + 0.04, 0.0, 1.0));',
        '  body *= 0.55 + 0.45 * exp(-depth * 0.42);',
        '  body *= 0.88 + 0.12 * sin(p.x * 1.7 + p.y * 1.3 + t * 0.7);',
        '  skyR = skyR * 0.72 + vec3(0.02, 0.035, 0.04);',
        '  vec3 col = mix(body, skyR, clamp(fres * 0.62 + 0.03, 0.0, 0.72));',
        '  float sp = pow(max(dot(R, uSunDir), 0.0), 420.0);',
        '  col += uSunCol * sp * 3.2;',
        '  float sp2 = pow(max(dot(R, uSunDir), 0.0), 36.0);',
        '  col += uSunCol * sp2 * 0.12;',
        '  /* 해안 거품 */',
        '  float foamN = 0.55 + 0.45 * sin(t * 2.0 + p.x * 3.7 + p.y * 2.9 + sin(p.x * 1.3 - t) * 1.5);',
        '  float foam = smoothstep(0.26, 0.02, depth) * foamN;',
        '  col = mix(col, vec3(0.72, 0.88, 0.86), foam * 0.42);',
        '  /* 밤: 버섯 발광이 물에 번짐 */',
        '  col += uNight * uGlowCol * 0.85 * exp(-length(p - uGlowPos) * 0.22) * (0.65 + 0.35 * sin(t * 1.3 + p.x));',
        '  col += uNight * uGlowCol2 * 0.45 * exp(-length(p - uGlowPos2) * 0.30) * (0.65 + 0.35 * sin(t * 1.1 + p.y));',
        '  /* 폭포 포말 */',
        '  float fm = exp(-fd * 0.9);',
        '  col += vec3(0.78, 0.95, 1.0) * fm * (0.5 + 0.3 * sin(t * 6.0 + rr * 4.0));',
        '  float alpha = mix(0.78, 0.97, clamp(fres * 1.2 + smoothstep(0.0, 0.7, depth), 0.0, 1.0));',
        '  alpha *= 1.0 - smoothstep(0.34, 0.5, length(vUv - 0.5));',
        '  gl_FragColor = vec4(aces(col), alpha);',
        '}'
      ].join('\n')
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(POND.x, POND.level, POND.z);
    mesh.renderOrder = 2;
    scene.add(mesh);
    return { mesh: mesh, u: u };
  }

  /* ─────────── 폭포 ─────────── */
  function buildWaterfall(scene) {
    var u = { uTime: { value: 0 }, uCol: { value: new THREE.Color(0.78, 0.95, 1.0) }, uNight: { value: 0 } };
    var mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'varying vec2 vUv; uniform float uTime, uNight; uniform vec3 uCol;',
        acesGLSL(),
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }',
        'float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }',
        'void main(){',
        '  float edge = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159), 0.75);',
        '  float stretch = vnoise(vec2(vUv.x * 14.0, vUv.y * 2.8 - uTime * 2.8)) * 0.55 + vnoise(vec2(vUv.x * 30.0 + 7.0, vUv.y * 5.5 - uTime * 4.4)) * 0.3 + vnoise(vec2(vUv.x * 62.0 + 3.0, vUv.y * 10.0 - uTime * 6.2)) * 0.15;',
        '  stretch = smoothstep(0.25, 0.9, stretch);',
        '  float a = edge * (0.25 + 0.75 * stretch) * smoothstep(0.0, 0.05, vUv.y) * (1.0 - smoothstep(0.90, 1.0, vUv.y));',
        '  vec3 col = mix(uCol, vec3(1.0), stretch * 0.75) * (1.05 + 0.35 * uNight);',
        '  gl_FragColor = vec4(aces(col), a * 0.78);',
        '}'
      ].join('\n')
    });
    var g = new THREE.Group();
    var plane = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 4.9, 1, 1), mat);
    plane.position.set(0, 2.45, 0);
    plane.renderOrder = 4;
    g.add(plane);
    var lip = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0x1d7f85, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85, emissive: 0x0f3c44, emissiveIntensity: 0.6 }));
    lip.rotation.x = 1.2; lip.position.set(0, 4.85, 0.15); g.add(lip);
    var glowTex = MV.getTextures().glow;
    var sp1 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xbfefff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp1.scale.set(4.6, 2.8, 1); sp1.position.set(0, 0.45, 0.25); g.add(sp1);
    var sp2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x8fd8ff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp2.scale.set(3.0, 4.8, 1); sp2.position.set(0, 2.5, 0.12); g.add(sp2);
    g.position.set(-19.4, POND.level + 0.25, -18.9);
    g.rotation.y = 0.42;
    scene.add(g);
    return { group: g, u: u, sp1: sp1, sp2: sp2 };
  }

  /* ─────────── 거대 풀잎 (용골 단면 + 그루터기 클럼프, 합쳐진 메시 셰이더) ─────────── */
  function buildGrass(scene) {
    var r = MV.rng(20241228);
    var P = [], U = [], C = [], SW = [], PH = [], NR = [];
    var SEG = 6;
    var palettes = [
      [[0.020, 0.065, 0.040], [0.065, 0.225, 0.095], [0.36, 0.46, 0.175]],
      [[0.018, 0.065, 0.060], [0.050, 0.195, 0.140], [0.26, 0.44, 0.22]],
      [[0.030, 0.070, 0.025], [0.125, 0.245, 0.075], [0.48, 0.40, 0.16]],
      [[0.022, 0.065, 0.045], [0.085, 0.265, 0.125], [0.32, 0.48, 0.20]]
    ];
    function addBlade(x, z, h, w, yaw, bend, pal, phase, jitter) {
      var bx = terrainH(x, z) - 0.14;
      var dx = Math.cos(yaw), dz = Math.sin(yaw);
      var sx = -dz, sz = dx;                // 폭 방향
      var nx = dz, nz = -dx;                // 용골(면 법선) 방향
      var pts = [];
      for (var i = 0; i <= SEG; i++) {
        var t = i / SEG;
        var ly = h * (t * (1 - 0.14 * t * bend));
        var off = bend * t * t * h * 0.36;
        var cx = x + dx * off, cz = z + dz * off, cy = bx + ly;
        var hw = w * 0.5 * Math.pow(1 - t, 0.86) + 0.008;
        var keel = hw * 0.9;
        pts.push({ cx: cx, cy: cy, cz: cz, hw: hw, keel: keel, t: t });
      }
      function vert(pt, side) {
        // side: -1 왼쪽 끝, 0 중심(용골), +1 오른쪽 끝
        var px = pt.cx + sx * pt.hw * side + nx * (side === 0 ? pt.keel : 0);
        var pz = pt.cz + sz * pt.hw * side + nz * (side === 0 ? pt.keel : 0);
        var py = pt.cy;
        P.push(px, py, pz);
        U.push(side * 0.5 + 0.5, pt.t);
        var tt = Math.pow(pt.t, 1.5);
        var c0 = pal[0], c1 = pal[1], c2 = pal[2];
        var cr, cg, cb;
        if (pt.t < 0.42) {
          var m = pt.t / 0.42;
          cr = c0[0] + (c1[0] - c0[0]) * m; cg = c0[1] + (c1[1] - c0[1]) * m; cb = c0[2] + (c1[2] - c0[2]) * m;
        } else {
          var m2 = (pt.t - 0.42) / 0.58;
          cr = c1[0] + (c2[0] - c1[0]) * m2; cg = c1[1] + (c2[1] - c1[1]) * m2; cb = c1[2] + (c2[2] - c1[2]) * m2;
        }
        cr *= 1 - 0.14 * Math.abs(side); cg *= 1 - 0.14 * Math.abs(side); cb *= 1 - 0.10 * Math.abs(side);
        C.push(cr * jitter[0], cg * jitter[1], cb * jitter[2]);
        SW.push(Math.pow(pt.t, 1.7));
        PH.push(phase);
        NR.push(nx, 0.25, nz);
      }
      for (var k = 0; k < SEG; k++) {
        var a = pts[k], b = pts[k + 1];
        // 왼쪽 삼각형 2개: (L0,C0,C1), (L0,C1,L1)
        vert(a, -1); vert(a, 0); vert(b, 0);
        vert(a, -1); vert(b, 0); vert(b, -1);
        // 오른쪽: (C0,R0,R1), (C0,R1,C1)
        vert(a, 0); vert(a, 1); vert(b, 1);
        vert(a, 0); vert(b, 1); vert(b, 0);
      }
    }
    var tufts = 0, blades = 0, tries = 0;
    var TARGET_TUFTS = 200, TARGET_BLADES = 900;
    while (tufts < TARGET_TUFTS && blades < TARGET_BLADES && tries < 9000) {
      tries++;
      var cx = -47 + r() * 94, cz = -49 + r() * 82;
      var dp = Math.hypot(cx - POND.x, cz - POND.z);
      if (dp < 10.4) continue;
      if (Math.hypot(cx - 0.5, cz - 6.5) < 3.4) continue;
      if (Math.abs(cx - 0.5) < 3.6 && cz > 1.2 && cz < 14.2) continue;
      if (Math.hypot(cx - 0.5, cz - 1.2) < 3.0) continue;
      var far = Math.hypot(cx - 0.5, cz - 6.5);
      var n = 3 + Math.floor(r() * 4);
      var pal = palettes[(r() * palettes.length) | 0];
      if (r() < 0.22) pal = [[0.070, 0.055, 0.025], [0.24, 0.185, 0.075], [0.55, 0.44, 0.19]]; // 마른 황금빛 풀
      var tallBase = (far > 22 ? 9.0 : 5.4) + r() * (far > 22 ? 8.5 : 6.8);
      if (r() < 0.22) tallBase *= 0.55;
      var tuftR = 0.22 + r() * 0.5;
      for (var b = 0; b < n && blades < TARGET_BLADES; b++) {
        var a = r() * PI * 2;
        var rad = r() * tuftR;
        var x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
        var h = tallBase * (0.55 + r() * 0.5);
        var w = h * (0.019 + r() * 0.013);
        var yaw = a + (r() - 0.5) * 1.3;
        var jit = [0.82 + r() * 0.36, 0.82 + r() * 0.36, 0.82 + r() * 0.3];
        addBlade(x, z, h, w, yaw, 0.55 + r() * 1.15, pal, r() * 6.283 + x * 0.15 + z * 0.11, jit);
        blades++;
      }
      tufts++;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(U), 2));
    geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(C), 3));
    geo.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(SW), 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(PH), 1));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(NR), 3));
    geo.computeBoundingSphere();
    var u = {
      uTime: SWAY.uTime, uWind: SWAY.uWind,
      uSunDir: SWAY.uSunDir, uSunCol: { value: new THREE.Color(1.0, 0.75, 0.42) },
      uSkyCol: { value: new THREE.Color(0.35, 0.55, 0.62) }, uGroundCol: { value: new THREE.Color(0.10, 0.16, 0.09) },
      uFogColor: { value: new THREE.Color(0x6f9a7d) }, uFogDensity: { value: 0.011 },
      uNight: { value: 0 }, uGlowCol: { value: new THREE.Color(0.25, 0.95, 0.8) }
    };
    var mat = new THREE.ShaderMaterial({
      uniforms: u, side: THREE.DoubleSide, fog: false, toneMapped: false,
      vertexShader: [
        'uniform float uTime, uWind;',
        'attribute vec3 aColor; attribute float aSway; attribute float aPhase;',
        'varying vec3 vColor; varying vec2 vUv; varying vec3 vWorld; varying vec3 vN;',
        'void main(){',
        '  vec3 p = position;',
        '  float sw = sin(uTime * 1.55 + aPhase) * 0.62 + sin(uTime * 0.72 + aPhase * 1.7 + p.x * 0.06) * 0.38;',
        '  float k = aSway;',
        '  p.x += sw * uWind * 0.75 * k; p.z += cos(uTime * 1.2 + aPhase * 1.3) * uWind * 0.45 * k;',
        '  vec4 wp = modelMatrix * vec4(p, 1.0);',
        '  vWorld = wp.xyz; vColor = aColor; vUv = uv; vN = normalize(mat3(modelMatrix) * normal);',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor; varying vec2 vUv; varying vec3 vWorld; varying vec3 vN;',
        'uniform vec3 uSunDir, uSunCol, uSkyCol, uGroundCol, uFogColor, uGlowCol; uniform float uFogDensity, uNight;',
        acesGLSL(),
        'void main(){',
        '  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;',
        '  N = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.35));',
        '  float across = abs(vUv.x - 0.5) * 2.0;',
        '  float ridge = 1.0 - across;',                 // 용골 중앙 = 1
        '  vec3 base = vColor * mix(0.72, 1.12, ridge);',
        '  float root = smoothstep(0.0, 0.24, vUv.y);',  // 밑동 어둡게(AO)
        '  base *= mix(0.42, 1.0, root);',
        '  float wrap = clamp(dot(N, uSunDir) * 0.5 + 0.5, 0.0, 1.0);',
        '  vec3 amb = mix(uGroundCol, uSkyCol, 0.5 + 0.5 * N.y);',
        '  vec3 col = base * (amb * 1.05 + uSunCol * (0.14 + 0.78 * wrap));',
        '  vec3 V = normalize(vWorld - cameraPosition);',
        '  float back = pow(clamp(dot(V, uSunDir), 0.0, 1.0), 2.0);',
        '  float tip = smoothstep(0.35, 1.0, vUv.y);',
        '  col += base * uSunCol * back * (0.25 + 0.95 * tip) * 0.85;',
        '  /* 잎 결: 중앙 잎맥 하이라이트 */',
        '  col += base * uSunCol * pow(ridge, 5.0) * 0.10;',
        '  col += uGlowCol * uNight * tip * 0.16 * (0.6 + 0.4 * sin(vWorld.x * 0.8 + vWorld.z * 0.7));',
        '  float dist = length(vWorld - cameraPosition);',
        '  float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);',
        '  col = mix(col, uFogColor, clamp(f, 0.0, 1.0));',
        '  gl_FragColor = vec4(aces(col), 1.0);',
        '}'
      ].join('\n')
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh: mesh, u: u };
  }

  /* ─────────── 잎 블레이드 지오메트리 (곡률·컵핑·드룹·비틀림 → 실제 잎 실루엣) ─────────── */
  function makeLeafGeo(len, wid, curl, droop, wave, twist) {
    var NV = 10, NU = 6;
    var P = [], U = [], idx = [];
    for (var i = 0; i <= NV; i++) {
      var v = i / NV;
      var sv = Math.pow(Math.sin(PI * Math.min(1, Math.pow(v, 0.80))), 0.74);
      var hw = wid * 0.5 * sv + 0.004;
      for (var j = 0; j <= NU; j++) {
        var u = (j / NU) * 2 - 1;
        var x = u * hw;
        var y = v * len;
        var z = curl * (u * u - 0.38) * hw
          - droop * v * v * len * 0.40
          + wave * Math.sin(v * PI * 2.1 + 0.5) * len * 0.030;
        var tw = twist * v;
        var ct = Math.cos(tw), st = Math.sin(tw);
        var xr = x * ct - z * st;
        var zr = x * st + z * ct;
        P.push(xr, y, zr);
        U.push(0.5 + 0.5 * u, v);
      }
    }
    for (var i2 = 0; i2 < NV; i2++) for (var j2 = 0; j2 < NU; j2++) {
      var a = i2 * (NU + 1) + j2, b = a + 1, c = a + (NU + 1), d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(U), 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /* ─────────── 거대 잎사귀 식물 (AI 잎 텍스처 + 노멀) ─────────── */
  function buildLeafPlants(scene, T) {
    var r = MV.rng(555);
    var tints = [0xffffff, 0xcdeccb, 0xf0e2ac, 0xa9dcc0];
    var mats = [];
    for (var m = 0; m < tints.length; m++) {
      var mat = new THREE.MeshStandardMaterial({
        map: null, side: THREE.DoubleSide, roughness: 0.62, metalness: 0.0,
        color: tints[m], transparent: false
      });
      /* 임시 절차 잎 텍스처(로딩 전 플레이스홀더) → AI 실사 잎으로 교체 */
      mat.map = T.leaf[m % 3];
      patchLeaf(mat, 0.85 + (m % 3) * 0.1);
      MV.applyAI(mat, 'leaf', { repeat: [1, 1], normalScale: 0.85, roughMul: 1.0 });
      mats.push(mat);
    }
    var stemMat = new THREE.MeshStandardMaterial({ color: 0x4a7030, roughness: 0.72, metalness: 0.0 });
    MV.applyAI(stemMat, 'stem', { repeat: [2, 5], normalScale: 0.8, roughMul: 0.9, color: 0x5b8a3c });

    var plants = [
      [8.5, 0.5, 11.5, 6], [12, -5, 13.5, 6], [4.5, -6.5, 9.5, 5], [-6.5, 8.5, 11.5, 5], [-10.5, 2.5, 10, 5],
      [-20.5, -7.5, 13.5, 6], [-7.5, -25, 12.5, 6], [-19, -25.5, 15, 7], [17, -12, 13, 5], [21, -3, 11.5, 5],
      [25, 8, 12, 5], [-25, 3.5, 12, 5], [-5, -31, 14, 5], [9.5, -23, 13.5, 5], [29, -14, 13, 5], [-29, -17, 14, 5],
      [3.5, 14.5, 10.5, 5], [13, 12, 11, 5],
      /* 추가 식생 (군락 밀도) */
      [-14, 10, 12, 5], [16, -22, 14, 6], [4.5, 10.5, 9.5, 4], [20, 12, 12, 5], [-22, -12, 12.5, 5],
      [6, -30, 13, 5], [-31, -5, 13, 5], [30, -3, 12, 5], [-10, 20, 11.5, 5], [-26, 15, 12, 5]
    ];
    var list = [];
    plants.forEach(function (p) {
      var x = p[0], z = p[1], H = p[2], n = p[3];
      var bx = terrainH(x, z) - 0.25;
      var g = new THREE.Group();
      g.position.set(x, bx, z);
      var leanX = (r() - 0.5) * 0.14, leanZ = (r() - 0.5) * 0.14;
      var stem = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.014 + 0.035, H * 0.030 + 0.09, H, 8, 1), stemMat);
      stem.position.set(leanX * H * 0.5, H * 0.5, leanZ * H * 0.5);
      stem.rotation.z = -leanX * 1.5; stem.rotation.x = leanZ * 1.5;
      stem.castShadow = true; stem.receiveShadow = true;
      g.add(stem);
      var topX = leanX * H, topZ = leanZ * H;
      for (var i = 0; i < n; i++) {
        var ang = (i / n) * PI * 2 + r() * 0.7 + (x + z) * 0.13;
        var len = H * (0.50 + r() * 0.36);
        var wid = len * (0.36 + r() * 0.14);
        var geo = makeLeafGeo(len, wid, 0.45 + r() * 0.7, 0.45 + r() * 0.6, (r() - 0.5) * 2.0, (r() - 0.5) * 0.9);
        var leaf = new THREE.Mesh(geo, mats[(i + Math.abs(x | 0) + Math.abs(z | 0)) % mats.length]);
        leaf.position.set(topX, H * (0.66 + r() * 0.32), topZ);
        leaf.rotation.order = 'YXZ';
        leaf.rotation.y = ang;
        leaf.rotation.x = 0.52 + r() * 0.82;
        leaf.rotation.z = (r() - 0.5) * 0.5;
        leaf.castShadow = true;
        g.add(leaf);
      }
      g.rotation.y = r() * 6.28;
      scene.add(g);
      list.push(g);
    });

    /* ── 고사리 (깃 모양 잎, InstancedMesh로 한 장당 1 드로우콜) ── */
    var leafletGeo = makeLeafGeo(1.0, 0.34, 0.35, 0.10, 0.6, 0.15);
    var fernMat = new THREE.MeshStandardMaterial({ map: T.leaf[1], side: THREE.DoubleSide, roughness: 0.68, metalness: 0.0, color: 0xb9e4bd });
    patchLeaf(fernMat, 0.95);
    MV.applyAI(fernMat, 'leaf', { repeat: [1, 1], normalScale: 0.8, roughMul: 1.0 });
    var fernDefs = [
      [-8.5, 5.5, 4.6], [6.5, 9.5, 4.0], [14.5, -9.5, 5.2], [-17.5, -8.0, 4.8], [2.0, -4.0, 3.8],
      [-11.5, 12.5, 4.4], [19.0, 3.0, 4.6], [-23.5, -18.5, 5.0], [10.5, -17.0, 4.6], [-4.5, 15.5, 4.2]
    ];
    var fernMeshes = [];
    fernDefs.forEach(function (fd, fi) {
      var fx = fd[0], fz = fd[1], FR = fd[2];
      var gy = terrainH(fx, fz) - 0.05;
      var fronds = 7 + Math.floor(r() * 3);
      var count = fronds * 11;
      var im = new THREE.InstancedMesh(leafletGeo, fernMat, count);
      var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), po = new THREE.Vector3();
      var ci = 0;
      for (var f = 0; f < fronds; f++) {
        var az = (f / fronds) * PI * 2 + r() * 0.5;
        var tilt = 0.55 + r() * 0.55;    // 위로 솟는 각
        var flen = FR * (0.75 + r() * 0.45);
        var fdx = Math.cos(az), fdz = Math.sin(az);
        for (var k = 0; k < 11; k++) {
          var t = 0.12 + (k / 10) * 0.86;
          // rachis 곡선: 포물선 아치
          var horiz = flen * t * Math.cos(tilt * (1 - 0.55 * t));
          var up = flen * t * Math.sin(tilt * (1 - 0.55 * t)) * 1.05 - 0.55 * t * t * flen * 0.45;
          var px = fx + fdx * horiz, pz = fz + fdz * horiz, py = gy + up + 0.12;
          var sideSign = (k % 2 === 0) ? 1 : -1;
          var leafletLen = (0.30 + 0.34 * Math.sin(PI * clamp(t * 1.05, 0, 1))) * FR * 0.50;
          var leafletWid = leafletLen * 0.42;
          // leaflet 방향: frond 옆 방향 + 약간 바깥/아래로
          var sideAz = az + sideSign * (PI * 0.5 + 0.25);
          var droopX = Math.cos(sideAz) * 0.92, droopZ = Math.sin(sideAz) * 0.92, droopY = -0.25 - 0.25 * t;
          // makeLeafGeo는 +Y로 자람 → 로컬 +Y를 dir로 정렬
          var dir = new THREE.Vector3(droopX, droopY, droopZ).normalize();
          q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          // 비틀림(평면이 위를 향하도록)
          var roll = new THREE.Quaternion().setFromAxisAngle(dir, sideSign * 0.5 + r() * 0.3);
          q.premultiply(roll);
          sc.set(leafletLen, leafletLen, leafletLen); // geometry가 1.0 길이라 스케일 그대로 → 길이 = leafletLen? makeLeafGeo(1.0,0.34): 길이 1, 폭 0.34
          sc.set(leafletLen / 1.0 * 1.0, leafletLen, leafletLen);
          sc.x = leafletWid / 0.34; sc.z = leafletLen;
          po.set(px, py, pz);
          m4.compose(po, q, sc);
          im.setMatrixAt(ci++, m4);
        }
      }
      im.count = ci;
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      im.castShadow = false; im.receiveShadow = false;
      scene.add(im);
      fernMeshes.push(im);
    });
    return { plants: list, mats: mats, ferns: fernMeshes };
  }

  /* ─────────── 거대 버섯 (AI 갓·줄기 + 극좌표 UV + 물결 갓 가장자리 + 아가미 + 작은 버섯 군락) ─────────── */
  function capGeometry(seg, profilePts) {
    var pts = profilePts.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    var geo = new THREE.LatheGeometry(pts, seg);
    var pos = geo.attributes.position, uv = geo.attributes.uv;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      var th = Math.atan2(z, x);
      var rad = Math.sqrt(x * x + z * z);
      var f = 1 + 0.035 * Math.sin(3 * th + 1.3) + 0.022 * Math.sin(7 * th + 0.4);
      x *= f; z *= f;
      y += 0.028 * Math.sin(2 * th + 0.6) * Math.min(1, rad * 1.2);
      pos.setXYZ(i, x, y, z);
      /* 극좌표 UV: 위에서 본 원판 이미지(중심→가장자리 방사 무늬) */
      var rr = clamp(rad / 1.02, 0, 1.0);
      uv.setXY(i, 0.5 + 0.5 * rr * Math.cos(th), 0.5 + 0.5 * rr * Math.sin(th));
    }
    geo.computeVertexNormals();
    return geo;
  }
  var CAP_PROFILE = [
    [0.0, 1.02], [0.10, 1.008], [0.24, 0.985], [0.40, 0.94], [0.56, 0.865], [0.72, 0.75],
    [0.85, 0.60], [0.94, 0.44], [0.99, 0.30], [1.0, 0.20], [0.985, 0.13], [0.93, 0.075],
    [0.80, 0.03], [0.55, -0.015], [0.28, -0.045], [0.06, -0.06]
  ];
  var CAP_PROFILE_LO = [
    [0.0, 1.02], [0.2, 0.985], [0.45, 0.92], [0.72, 0.76], [0.92, 0.50], [1.0, 0.22],
    [0.95, 0.10], [0.70, 0.02], [0.20, -0.05]
  ];

  function buildMushrooms(scene, T) {
    var r = MV.rng(8181);
    var capGeo = capGeometry(40, CAP_PROFILE);
    var capGeoLo = capGeometry(18, CAP_PROFILE_LO);
    var emissiveCols = [0x4fe4ff, 0xffb347, 0xffe2a0];
    var mats = [0, 1, 2].map(function (k) {
      var m = new THREE.MeshStandardMaterial({
        map: T.mush[k].map, emissiveMap: T.mush[k].glow, emissive: new THREE.Color(emissiveCols[k]),
        emissiveIntensity: 0.15, roughness: 0.6, metalness: 0.0, side: THREE.DoubleSide, color: 0xffffff
      });
      MV.applyAI(m, 'cap' + k, { repeat: [1, 1], normalScale: 1.25, roughMul: 1.0, glow: true });
      return m;
    });
    var stemMat = new THREE.MeshStandardMaterial({ map: T.stem, roughness: 0.85, metalness: 0.0, color: 0xb0a590, emissive: 0x201a10, emissiveIntensity: 0.2 });
    MV.applyAI(stemMat, 'stem', { repeat: [2, 3], normalScale: 1.2, roughMul: 1.0 });
    var gillTex = T.gills;
    var skirtMat = new THREE.MeshStandardMaterial({ color: 0xe6d9bd, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x241c10, emissiveIntensity: 0.3 });
    MV.applyAI(skirtMat, 'stem', { repeat: [4, 1], normalScale: 0.7, roughMul: 1.0, color: 0xe6d9bd });

    var defs = [
      { x: -11.5, z: -22.5, capR: 5.4, capH: 3.6, stemH: 12.8, kind: 0, tilt: 0.05 },
      { x: -16.5, z: -23.5, capR: 4.2, capH: 2.9, stemH: 17.5, kind: 1, tilt: -0.07 },
      { x: -6.4, z: -22.2, capR: 3.3, capH: 2.4, stemH: 9.2, kind: 2, tilt: 0.1 },
      { x: -13.2, z: -26.8, capR: 2.6, capH: 1.9, stemH: 7.4, kind: 0, tilt: 0.0 },
      { x: 9.5, z: -4.2, capR: 2.6, capH: 1.7, stemH: 6.2, kind: 1, tilt: 0.08 },
      { x: 11.6, z: -7.4, capR: 2.0, capH: 1.4, stemH: 4.6, kind: 0, tilt: -0.1 },
      { x: 7.2, z: -8.2, capR: 1.5, capH: 1.05, stemH: 3.2, kind: 2, tilt: 0.12 },
      { x: 13.2, z: -2.2, capR: 1.25, capH: 0.9, stemH: 2.4, kind: 1, tilt: 0.0 },
      { x: -5.2, z: -2.8, capR: 1.3, capH: 0.9, stemH: 2.2, kind: 0, tilt: 0.1 },
      { x: -7.0, z: -1.2, capR: 0.95, capH: 0.7, stemH: 1.5, kind: 1, tilt: -0.1 },
      { x: -3.6, z: 9.8, capR: 1.1, capH: 0.8, stemH: 1.8, kind: 2, tilt: 0.08 },
      { x: 6.2, z: 12.4, capR: 1.6, capH: 1.1, stemH: 3.4, kind: 0, tilt: 0.1 },
      { x: -27, z: -36, capR: 6.5, capH: 4.3, stemH: 15.5, kind: 0, tilt: 0.05 },
      { x: -18, z: -40, capR: 5.2, capH: 3.5, stemH: 12.5, kind: 1, tilt: -0.04 },
      { x: 24, z: -36, capR: 6.0, capH: 4.0, stemH: 14.5, kind: 1, tilt: 0.06 },
      { x: 33, z: -27, capR: 4.2, capH: 2.9, stemH: 10.5, kind: 2, tilt: -0.05 },
      { x: 27, z: 2, capR: 3.6, capH: 2.5, stemH: 8.4, kind: 0, tilt: 0.04 },
      /* 중간 크기 군락 추가 */
      { x: -9.0, z: -18.5, capR: 1.9, capH: 1.3, stemH: 4.0, kind: 2, tilt: 0.09 },
      { x: -19.8, z: -20.0, capR: 2.2, capH: 1.5, stemH: 5.2, kind: 0, tilt: -0.06 },
      { x: 15.5, z: -6.5, capR: 1.7, capH: 1.2, stemH: 3.6, kind: 2, tilt: 0.07 },
      { x: 17.2, z: 10.5, capR: 2.4, capH: 1.6, stemH: 5.5, kind: 0, tilt: 0.05 },
      { x: -22.5, z: 5.0, capR: 2.8, capH: 1.9, stemH: 6.6, kind: 1, tilt: -0.06 }
    ];
    var caps = [], stems = [], groups = [], gills = [];
    defs.forEach(function (d) {
      var g = new THREE.Group();
      var gy = terrainH(d.x, d.z) - 0.15;
      g.position.set(d.x, gy, d.z);
      g.rotation.z = d.tilt; g.rotation.x = d.tilt * 0.6; g.rotation.y = r() * 6.28;
      var stem = new THREE.Mesh(new THREE.CylinderGeometry(d.capR * 0.115 + 0.05, d.capR * 0.20 + 0.14, d.stemH, 14, 6), stemMat);
      stem.position.y = d.stemH * 0.5; stem.castShadow = true; stem.receiveShadow = true;
      g.add(stem); stems.push(stem);
      var bulb = new THREE.Mesh(new THREE.SphereGeometry(d.capR * 0.24 + 0.16, 14, 10), stemMat);
      bulb.scale.y = 0.55; bulb.position.y = 0.12; bulb.castShadow = true; g.add(bulb);
      /* 줄기 고리(부분 주름막) */
      if (d.capR > 1.4) {
        var skirt = new THREE.Mesh(new THREE.CylinderGeometry(d.capR * 0.20, d.capR * 0.46, d.capH * 0.20, 22, 1, true), skirtMat);
        skirt.position.y = d.stemH - d.capH * 0.24; skirt.castShadow = false; g.add(skirt);
      }
      var cap = new THREE.Mesh(capGeo, mats[d.kind]);
      cap.scale.set(d.capR, d.capH, d.capR);
      cap.position.y = d.stemH - d.capH * 0.02;
      cap.castShadow = true; cap.receiveShadow = false;
      g.add(cap); caps.push(cap);
      var gillMat = new THREE.MeshStandardMaterial({ map: gillTex, roughness: 0.9, side: THREE.DoubleSide, emissive: new THREE.Color(emissiveCols[d.kind]), emissiveIntensity: 0.1, emissiveMap: gillTex, color: 0xcbb894 });
      var gill = new THREE.Mesh(new THREE.CylinderGeometry(d.capR * 0.84, d.capR * 0.14, d.capH * 0.16, 26, 1, true), gillMat);
      gill.position.y = d.stemH - d.capH * 0.11; g.add(gill);
      var discMat = new THREE.MeshStandardMaterial({ map: gillTex, color: 0x6a5a44, roughness: 0.85, side: THREE.DoubleSide, emissive: new THREE.Color(emissiveCols[d.kind]), emissiveIntensity: 0.1, emissiveMap: gillTex });
      var disc = new THREE.Mesh(new THREE.CircleGeometry(d.capR * 0.9, 28), discMat);
      disc.rotation.x = PI / 2; disc.position.y = d.stemH - d.capH * 0.09; g.add(disc);
      gills.push({ gill: gillMat, disc: discMat, kind: d.kind });
      scene.add(g);
      groups.push(g);
      d._gy = gy;
    });
    /* 작은 버섯 군락 (저해상도 갓 재사용) */
    var smallDefs = [];
    var sr = MV.rng(4242);
    var smallZones = [[6.5, -1.5, 5.0, 16], [-4.5, 3.5, 3.6, 12], [10.0, -3.0, 4.5, 12], [-10.5, -19.0, 4.5, 14], [14.0, 6.5, 4.5, 12]];
    smallZones.forEach(function (zn) {
      for (var i = 0; i < zn[3]; i++) {
        var a = sr() * PI * 2, rad = Math.sqrt(sr()) * zn[2];
        var x = zn[0] + Math.cos(a) * rad, z = zn[1] + Math.sin(a) * rad;
        if (Math.hypot(x - POND.x, z - POND.z) < 9.5) continue;
        if (Math.abs(x - 0.5) < 3.2 && z > 1.5 && z < 13.5) continue;
        if (Math.hypot(x - (-3.0), z - 1.8) < 2.8) continue; // 야간 스크린샷 카메라 자리 비움
        smallDefs.push({ x: x, z: z, capR: 0.14 + sr() * 0.34, kind: sr() < 0.5 ? 0 : 1 });
      }
    });
    smallDefs.forEach(function (d) {
      var gy = terrainH(d.x, d.z) - 0.03;
      var sh = d.capR * (3.0 + sr() * 2.0);
      var st = new THREE.Mesh(new THREE.CylinderGeometry(d.capR * 0.16, d.capR * 0.24, sh, 7), stemMat);
      st.position.set(d.x, gy + sh * 0.5, d.z); scene.add(st);
      var cp = new THREE.Mesh(capGeoLo, mats[d.kind]);
      cp.scale.set(d.capR, d.capR * 0.72, d.capR);
      cp.position.set(d.x, gy + sh, d.z);
      cp.rotation.y = sr() * 6.28; cp.rotation.z = (sr() - 0.5) * 0.2;
      scene.add(cp);
    });

    /* 버섯 발광 포인트라이트 */
    var lightDefs = [
      { x: -11.5, y: 13.5, z: -22.5, c: 0x46e0ff, i: 2.8, d: 44 },
      { x: -16.5, y: 17.0, z: -23.5, c: 0x9a78ff, i: 2.4, d: 42 },
      { x: 10.5, y: 6.6, z: -5.5, c: 0xffb04a, i: 2.2, d: 32 },
      { x: 11.0, y: 5.2, z: -7.2, c: 0x4fe4ff, i: 1.6, d: 26 },
      { x: -5.0, y: 2.6, z: -2.2, c: 0x4fe4ff, i: 1.2, d: 18 }
    ];
    var lights = lightDefs.map(function (ld) {
      var L = new THREE.PointLight(ld.c, 0, ld.d, 1.5);
      L.position.set(ld.x, ld.y, ld.z);
      scene.add(L);
      return { light: L, base: ld.i, phase: r() * 6.28, grav: 0.0, col: new THREE.Color(ld.c) };
    });
    var glowTex = T.glow;
    var sprites = [];
    defs.slice(0, 10).forEach(function (d) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: emissiveCols[d.kind], transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }));
      sp.scale.set(d.capR * 4.6, d.capR * 2.8, 1);
      sp.position.set(d.x, terrainH(d.x, d.z) + d.stemH + d.capH * 0.8, d.z);
      scene.add(sp); sprites.push(sp);
    });
    return { caps: caps, mats: mats, lights: lights, sprites: sprites, lightDefs: lightDefs, gills: gills, groups: groups };
  }

  /* ─────────── 바위 (아이코사헤드론 detail 3 + 3D 노이즈 변위 + 정점 AO/이끼 틴트 + AI 록 텍스처) ─────────── */
  function makeRockGeo(seed, detail) {
    var geo = new THREE.IcosahedronGeometry(1, detail);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      var n = noise3(x * 1.9 + seed, y * 1.9 + seed * 0.7, z * 1.9 - seed * 0.4);
      var n2 = noise3(x * 4.7 - seed, y * 4.7 + seed, z * 4.7 + seed * 1.3);
      var rad = 1 + 0.30 * n + 0.10 * n2;
      var ny = y * rad;
      if (ny < -0.52) ny = -0.52 + (ny + 0.52) * 0.12; // 바닥 평탄화
      pos.setXYZ(i, x * rad, ny, z * rad);
    }
    geo.computeVertexNormals();
    var nrm = geo.attributes.normal;
    var col = new Float32Array(pos.count * 3);
    for (var j = 0; j < pos.count; j++) {
      var px = pos.getX(j), py = pos.getY(j), pz = pos.getZ(j);
      var upv = nrm.getY(j);
      var mN = noise3(px * 2.7 + seed * 2.0, py * 2.7, pz * 2.7 + seed);
      var moss = smooth(0.22, 0.72, upv + 0.30 * mN);
      /* 회색 바위 틴트(정점 AO 포함) */
      var shade = 0.82 + 0.26 * mN - 0.18 * smooth(0.1, -0.6, py);
      var rr = 0.95 * shade, gg = 0.95 * shade, bb = 0.94 * shade;
      /* 위쪽 이끼: 록 알베도(회색)를 곱해 초록으로 치환 */
      rr = rr * (1 - moss) + 0.72 * moss; gg = gg * (1 - moss) + 1.12 * moss; bb = bb * (1 - moss) + 0.46 * moss;
      col[j * 3] = rr; col[j * 3 + 1] = gg; col[j * 3 + 2] = bb;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  }
  function buildRocks(scene, T) {
    var r = MV.rng(31337);
    var mat = new THREE.MeshStandardMaterial({ map: T.rock, roughness: 0.9, metalness: 0.0, vertexColors: true, color: 0xd9dcd6 });
    /* 바위 UV: 아이코사헤드론 uv는 구면 근사 → 스케일만 조정 */
    MV.applyAI(mat, 'rock', { repeat: [1.5, 1.5], normalScale: 1.35, roughMul: 1.0 });
    var geos = [makeRockGeo(1.3, 3), makeRockGeo(4.7, 3), makeRockGeo(8.1, 3)];
    var defs = [
      [6.8, 3.6, 0.9], [7.8, 4.4, 0.5], [-4.2, 4.2, 0.6], [-5.4, 3.4, 0.35], [15.5, -14, 2.6], [12.5, -17.5, 3.4],
      [-21.2, -19.2, 3.2], [-22.5, -17, 2.2], [-16.8, -18.2, 1.6], [-8.5, -30, 3.8], [5.5, -19, 2.4], [18, -6, 2.0],
      [-13, 2.5, 1.4], [-15.5, 4.0, 0.9], [22, 5, 2.6], [-22, -5, 3.0], [3.5, -13, 1.5], [11, 9.5, 1.2],
      [-2.5, 13, 1.6], [28, -8, 3.2], [-9.5, 11, 1.3], [2, -26, 3.6]
    ];
    var rockList = [];
    defs.forEach(function (d, i) {
      var s = d[2];
      var m2 = new THREE.Mesh(geos[i % 3], mat);
      m2.scale.set(s * (1 + r() * 0.4), s * (0.62 + r() * 0.3), s * (1 + r() * 0.4));
      m2.position.set(d[0], terrainH(d[0], d[1]) + s * 0.28, d[1]);
      m2.rotation.set(r() * 0.4, r() * 6.28, r() * 0.4);
      m2.castShadow = true; m2.receiveShadow = true;
      scene.add(m2);
      rockList.push({ mesh: m2, x: d[0], z: d[1], s: s });
    });
    return { mat: mat, geos: geos, list: rockList };
  }

  /* ─────────── 통나무·거대 나무기둥·떨어진 잎 (AI 껍질 + 노멀 + 뿌리 버트레스) ─────────── */
  function buildLogsAndTrunks(scene, T) {
    var r = MV.rng(1212);
    var barkMat = new THREE.MeshStandardMaterial({ map: T.bark, roughness: 0.92, metalness: 0.0, color: 0xcdb9a0 });
    MV.applyAI(barkMat, 'bark', { repeat: [3, 2], normalScale: 1.5, roughMul: 1.0 });
    var cutMat = new THREE.MeshStandardMaterial({ map: T.woodCut, roughness: 0.85 });
    var logs = [];
    function log(x, z, len, rad, rotY) {
      var g = new THREE.Group();
      var body = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.06, len, 20, 4), barkMat);
      body.rotation.z = PI / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
      [len / 2 + 0.01, -len / 2 - 0.01].forEach(function (ox, idx) {
        var cap = new THREE.Mesh(new THREE.CircleGeometry(rad * (idx ? 1.05 : 0.99), 20), cutMat);
        cap.rotation.y = idx ? PI / 2 : -PI / 2; cap.position.x = ox; g.add(cap);
      });
      g.position.set(x, terrainH(x, z) + rad * 0.72, z);
      g.rotation.y = rotY; g.rotation.z = 0.03;
      scene.add(g); logs.push({ x: x, z: z, rad: rad, len: len, rotY: rotY }); return g;
    }
    log(8.4, 2.2, 8.2, 1.05, 0.5);
    log(-7.2, -7.2, 6.6, 0.82, -0.4);
    log(17.5, 4.4, 9.0, 1.25, 1.1);
    log(-18, 6, 7.5, 1.0, 0.2);

    /* 거대 나무기둥 (먼 배경 실루엣 + 뿌리) */
    var trunkBark = T.bark.clone(); trunkBark.needsUpdate = true; trunkBark.repeat.set(4, 9);
    var trunkMat = new THREE.MeshStandardMaterial({ map: trunkBark, roughness: 0.95, color: 0x6e6254 });
    MV.applyAI(trunkMat, 'bark', { repeat: [6, 16], normalScale: 1.8, roughMul: 1.0, color: 0x6e6254, envI: 0.28 });
    var trunkDefs = [[-44, -36, 5.4], [36, -45, 6.2], [-34, 12, 4.8], [43, 6, 5.6], [-12, -58, 6.8], [19, -56, 5.8]];
    var trunks = [];
    trunkDefs.forEach(function (t, ti) {
      var h = 85, rad = t[2];
      var gy = terrainH(t[0], t[1]) - 2;
      var geo = new THREE.CylinderGeometry(rad * 0.78, rad * 1.05, h, 20, 8);
      var pos = geo.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        var th = Math.atan2(z, x);
        var f = 1 + 0.05 * Math.sin(th * 3 + ti) + 0.025 * Math.sin(th * 7 + y * 0.05 + ti * 2);
        pos.setXYZ(i, x * f, y, z * f);
      }
      geo.computeVertexNormals();
      var body = new THREE.Mesh(geo, trunkMat);
      body.position.set(t[0], gy + h / 2, t[1]); body.castShadow = false; scene.add(body);
      var flare = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.02, rad * 2.15, 13, 20, 2), trunkMat);
      flare.position.set(t[0], gy + 6.5, t[1]); scene.add(flare);
      /* 뿌리 버트레스 5개 */
      for (var k = 0; k < 5; k++) {
        var a = (k / 5) * PI * 2 + ti;
        var rootG = new THREE.CylinderGeometry(rad * 0.16, rad * 0.46, rad * 3.6, 8, 1);
        rootG.translate(0, rad * 1.8, 0);
        var root = new THREE.Mesh(rootG, trunkMat);
        root.position.set(t[0] + Math.cos(a) * rad * 0.75, gy + 1.4, t[1] + Math.sin(a) * rad * 0.75);
        root.rotation.z = -Math.cos(a) * 1.12; root.rotation.x = Math.sin(a) * 1.12;
        root.rotation.y = 0;
        scene.add(root);
      }
      trunks.push({ x: t[0], z: t[1], rad: rad });
    });
    /* 떨어진 거대 잎 2장 — 새 잎 블레이드 지오메트리 사용 */
    var fallMat = new THREE.MeshStandardMaterial({ map: T.leaf[2], side: THREE.DoubleSide, roughness: 0.85, color: 0xc9b078 });
    MV.applyAI(fallMat, 'leaf', { repeat: [1, 1], normalScale: 0.8, roughMul: 1.0, color: 0xcdb684 });
    [[13.5, 3.5, 5.5, 0.6], [-3.5, -10.5, 4.2, 2.2]].forEach(function (f) {
      var leaf = new THREE.Mesh(makeLeafGeo(f[2], f[2] * 0.8, 0.15, 0.05, 0.2, 0.2), fallMat);
      leaf.rotation.x = PI / 2 - 0.06; leaf.rotation.z = f[3];
      leaf.position.set(f[0], terrainH(f[0], f[1]) + 0.14, f[1]);
      leaf.receiveShadow = true; scene.add(leaf);
    });
    return { logs: logs, trunks: trunks };
  }

  /* ─────────── 황금빛 빛줄기 (부드러운 볼류메트릭 골드 레이) ─────────── */
  function buildShafts(scene) {
    var u = { uTime: { value: 0 }, uColor: { value: new THREE.Color(1.0, 0.78, 0.42) }, uOpacity: { value: 0.4 }, uFogDensity: { value: 0.011 } };
    var mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      vertexShader: 'varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: [
        'varying vec2 vUv; varying vec3 vWorld; uniform vec3 uColor; uniform float uTime, uOpacity, uFogDensity;',
        acesGLSL(),
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }',
        'void main(){',
        '  float edge = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159), 2.4);',
        '  float along = smoothstep(0.0, 0.10, vUv.y) * pow(1.0 - smoothstep(0.15, 0.90, vUv.y), 1.5);',
        '  float streak = 0.55 + 0.45 * vnoise(vec2(vUv.x * 7.0, vUv.y * 2.2 - uTime * 0.10)) * (0.6 + 0.4 * sin(vUv.x * 23.0 + uTime * 0.18 + vUv.y * 3.0));',
        '  float dist = length(vWorld - cameraPosition);',
        '  float f = exp(-uFogDensity * uFogDensity * dist * dist * 0.5);',
        '  /* 카메라가 빛줄기 안에 들어오면 옅게 */',
        '  float nearF = smoothstep(0.6, 4.0, dist);',
        '  float a = edge * along * streak * uOpacity * f * nearF;',
        '  vec3 col = mix(uColor, vec3(1.0, 0.95, 0.82), 0.18 * streak);',
        '  gl_FragColor = vec4(aces(col), a);',
        '}'
      ].join('\n')
    });
    var g = new THREE.Group();
    var dir = new THREE.Vector3(0.45, -0.52, 0.73).normalize();
    var up = new THREE.Vector3(0, 1, 0);
    var q = new THREE.Quaternion().setFromUnitVectors(up, dir);
    var defs = [
      [-9, 26, -8, 5.6, 38], [-2, 24, -11, 4.2, 34], [4, 27, -5, 5.0, 38], [-15, 23, -2, 3.8, 32],
      [10, 25, -12, 4.4, 36], [-5, 22, 3, 3.2, 30], [1, 21, 1, 2.8, 28], [14, 26, 2, 4.2, 36],
      [-19, 24, -14, 4.0, 36], [8, 22, -18, 3.8, 34], [-11, 20, -18, 3.0, 30], [20, 24, -8, 3.4, 34],
      [-24, 24, 4, 3.2, 34], [0, 23, -22, 3.6, 36], [-7.5, 25, -14, 4.6, 38]
    ];
    defs.forEach(function (d) {
      for (var k = 0; k < 2; k++) {
        var w = d[3] * (k ? 0.85 : 1);
        var pl = new THREE.Mesh(new THREE.PlaneGeometry(w, d[4]), mat);
        pl.position.set(d[0], d[1], d[2]);
        pl.quaternion.copy(q);
        if (k) pl.rotateOnAxis(up, PI / 2);
        else {
          var yawToCam = Math.atan2(0.4 - d[0], 26 - d[2]);
          pl.rotateOnAxis(up, yawToCam * 0.5);
        }
        pl.renderOrder = 6;
        g.add(pl);
      }
    });
    scene.add(g);
    return { group: g, u: u };
  }

  /* ─────────── 부유 포자·먼지 ─────────── */
  function buildSpores(scene) {
    var r = MV.rng(9090);
    var N = 1100;
    var P = new Float32Array(N * 3), PH = new Float32Array(N), SZ = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var x = -42 + r() * 84, z = -46 + r() * 76;
      var y = terrainH(x, z) + 0.5 + Math.pow(r(), 1.4) * 18;
      P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
      PH[i] = r() * 6.283; SZ[i] = 0.018 + r() * 0.065;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(PH, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(SZ, 1));
    var u = {
      uTime: { value: 0 }, uNight: { value: 0 }, uPixel: { value: 900 },
      uColDay: { value: new THREE.Color(1.0, 0.80, 0.46) }, uColNight: { value: new THREE.Color(0.35, 0.92, 1.0) }
    };
    var mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      vertexShader: [
        'attribute float aPhase, aSize; uniform float uTime, uPixel;',
        'varying float vA; varying float vD;',
        'void main(){',
        '  vec3 p = position;',
        '  p.x += sin(uTime * 0.33 + aPhase * 6.28 + p.y * 0.3) * 0.9;',
        '  p.y += sin(uTime * 0.24 + aPhase * 9.0) * 0.55 + mod(uTime * 0.22 + aPhase * 3.0, 2.2);',
        '  p.z += cos(uTime * 0.3 + aPhase * 4.0) * 0.9;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = aSize * uPixel / max(1.0, -mv.z);',
        '  vA = 0.55 + 0.45 * sin(uTime * 1.3 + aPhase * 20.0);',
        '  vD = -mv.z;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColDay, uColNight; uniform float uNight; varying float vA; varying float vD;',
        acesGLSL(),
        'void main(){',
        '  vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard;',
        '  float a = smoothstep(0.5, 0.0, r); a = a * a * (0.30 + 0.55 * vA);',
        '  float df = smoothstep(110.0, 16.0, vD);',
        '  vec3 col = mix(uColDay, uColNight, uNight);',
        '  gl_FragColor = vec4(aces(col * (1.35 + 1.6 * uNight)), a * df);',
        '}'
      ].join('\n')
    });
    var pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 7;
    scene.add(pts);
    return { points: pts, u: u };
  }

  /* ─────────── 밤의 발광 곤충 (반딧불) ─────────── */
  function buildFireflies(scene) {
    var r = MV.rng(2468);
    var N = 150;
    var P = new Float32Array(N * 3), PH = new Float32Array(N), SZ = new Float32Array(N), HU = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var x = -28 + r() * 58, z = -30 + r() * 44;
      P[i * 3] = x; P[i * 3 + 1] = terrainH(x, z) + 0.8 + r() * 8.5; P[i * 3 + 2] = z;
      PH[i] = r() * 6.283; SZ[i] = 0.10 + r() * 0.13; HU[i] = r();
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(PH, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(SZ, 1));
    geo.setAttribute('aHue', new THREE.BufferAttribute(HU, 1));
    var u = { uTime: { value: 0 }, uNight: { value: 0 }, uPixel: { value: 900 } };
    var mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      vertexShader: [
        'attribute float aPhase, aSize, aHue; uniform float uTime, uPixel;',
        'varying float vB; varying float vH;',
        'void main(){',
        '  vec3 p = position;',
        '  p.x += sin(uTime * 0.9 + aPhase * 5.0) * 1.6 + sin(uTime * 0.37 + aPhase * 2.0) * 2.4;',
        '  p.y += sin(uTime * 1.3 + aPhase * 3.0) * 0.7;',
        '  p.z += cos(uTime * 0.8 + aPhase * 4.0) * 1.6;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = aSize * uPixel / max(1.0, -mv.z);',
        '  float bl = 0.5 + 0.5 * sin(uTime * 2.4 + aPhase * 30.0);',
        '  vB = pow(bl, 5.0); vH = aHue;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uNight; varying float vB; varying float vH;',
        acesGLSL(),
        'void main(){',
        '  vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard;',
        '  float a = smoothstep(0.5, 0.0, r); a = a * a * (0.12 + vB) * uNight;',
        '  vec3 c1 = mix(vec3(0.5, 1.3, 0.55), vec3(0.85, 1.35, 1.0), vB);',
        '  vec3 c2 = vec3(1.35, 0.85, 0.45);',
        '  vec3 col = mix(c1, c2, step(0.8, vH));',
        '  gl_FragColor = vec4(aces(col * 2.6), a);',
        '}'
      ].join('\n')
    });
    var pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 8;
    scene.add(pts);
    return { points: pts, u: u };
  }

  /* ─────────── 커다란 이슬방울 (프레넬 구체) ─────────── */
  function buildDewdrops(scene) {
    var u = {
      uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color(1.0, 0.78, 0.42) },
      uNight: { value: 0 }, uDeep: { value: new THREE.Color(0x0c4552) }, uSky: { value: new THREE.Color(0x9fd8e0) }
    };
    var mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vWorld; varying vec3 vN; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: [
        'varying vec3 vWorld; varying vec3 vN; uniform vec3 uSunDir, uSunCol, uDeep, uSky; uniform float uNight;',
        acesGLSL(),
        'void main(){',
        '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vWorld);',
        '  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);',
        '  vec3 R = reflect(-V, N);',
        '  float spec = pow(max(dot(R, uSunDir), 0.0), 80.0);',
        '  vec3 col = mix(uDeep, uSky * 1.25, fres);',
        '  col += uSunCol * spec * 3.4;',
        '  col += vec3(0.45, 0.7, 1.0) * uNight * 0.35 * fres;',
        '  float alpha = 0.20 + 0.70 * fres;',
        '  gl_FragColor = vec4(aces(col), alpha);',
        '}'
      ].join('\n')
    });
    var r = MV.rng(616);
    var drops = [];
    var defs = [[5.2, 4.6, 0.42, 2.9], [-3.4, 2.2, 0.34, 1.6], [9.8, -1.8, 0.5, 4.1], [-8.6, -8.8, 0.45, 4.6], [2.2, -5.2, 0.3, 1.9], [-17.5, -19.6, 0.55, 5.8]];
    defs.forEach(function (d) {
      var m = new THREE.Mesh(new THREE.SphereGeometry(d[2], 24, 18), mat);
      m.position.set(d[0], terrainH(d[0], d[1]) + d[3], d[1]);
      m.renderOrder = 3;
      scene.add(m); drops.push({ mesh: m, baseY: m.position.y, ph: r() * 6.28 });
    });
    return { drops: drops, u: u };
  }

  /* ─────────── 지면 디테일 (인스턴스: 작은 잎·조약돌·나뭇가지·연못 수련잎) ─────────── */
  function buildGroundDetails(scene, T, rockInfo) {
    var r = MV.rng(20261);
    var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), po = new THREE.Vector3();
    /* 1) 작은 지피 잎 (클로버풍) */
    var groundLeafGeo = makeLeafGeo(0.60, 0.42, 0.5, 0.30, 1.2, 0.2);
    var groundLeafMat = new THREE.MeshStandardMaterial({ map: T.leaf[0], side: THREE.DoubleSide, roughness: 0.7, color: 0x7fa17a });
    MV.applyAI(groundLeafMat, 'leaf', { repeat: [1, 1], normalScale: 0.7, roughMul: 1.0, color: 0x86a67e });
    var NL = 520;
    var gl = new THREE.InstancedMesh(groundLeafGeo, groundLeafMat, NL);
    var placed = 0, tries = 0;
    while (placed < NL && tries < 5000) {
      tries++;
      var x = -40 + r() * 80, z = -42 + r() * 74;
      if (Math.hypot(x - POND.x, z - POND.z) < 9.8) continue;
      var y = terrainH(x, z);
      if (y > 10) continue;
      var s = 0.35 + r() * 0.85;
      e.set(-PI / 2 + (r() - 0.5) * 0.85, r() * PI * 2, (r() - 0.5) * 0.6, 'YXZ');
      q.setFromEuler(e);
      sc.set(s, s, s);
      po.set(x, y + 0.03, z);
      m4.compose(po, q, sc);
      gl.setMatrixAt(placed++, m4);
    }
    gl.count = placed; gl.instanceMatrix.needsUpdate = true; gl.receiveShadow = true;
    gl.frustumCulled = false;
    scene.add(gl);
    /* 2) 조약돌 */
    var pebGeo = makeRockGeo(12.5, 1);
    var pebMat = rockInfo.mat;
    var NP = 110;
    var pm = new THREE.InstancedMesh(pebGeo, pebMat, NP);
    placed = 0; tries = 0;
    while (placed < NP && tries < 2000) {
      tries++;
      var px = -32 + r() * 64, pz = -34 + r() * 60;
      if (Math.hypot(px - POND.x, pz - POND.z) < 9.5) continue;
      var ps = 0.06 + r() * 0.16;
      e.set(r() * 0.5, r() * 6.28, r() * 0.5); q.setFromEuler(e);
      sc.set(ps * (1 + r() * 0.5), ps * 0.62, ps * (1 + r() * 0.4));
      po.set(px, terrainH(px, pz) + ps * 0.22, pz);
      m4.compose(po, q, sc);
      pm.setMatrixAt(placed++, m4);
    }
    pm.count = placed; pm.instanceMatrix.needsUpdate = true; pm.castShadow = true; pm.receiveShadow = true; pm.frustumCulled = false;
    scene.add(pm);
    /* 3) 나뭇가지 */
    var twigGeo = new THREE.CylinderGeometry(0.025, 0.04, 1.4, 5, 1);
    twigGeo.rotateZ(PI / 2);
    var twigMat = new THREE.MeshStandardMaterial({ map: T.bark, roughness: 0.9, color: 0x8f7350 });
    MV.applyAI(twigMat, 'bark', { repeat: [1, 1], normalScale: 0.8, roughMul: 1.0, color: 0x8f7350 });
    var NT = 46;
    var tm = new THREE.InstancedMesh(twigGeo, twigMat, NT);
    placed = 0; tries = 0;
    while (placed < NT && tries < 1200) {
      tries++;
      var tx = -26 + r() * 52, tz = -28 + r() * 50;
      if (Math.hypot(tx - POND.x, tz - POND.z) < 10) continue;
      var ts = 0.5 + r() * 1.1;
      e.set((r() - 0.5) * 0.3, r() * 6.28, (r() - 0.5) * 0.25); q.setFromEuler(e);
      sc.set(ts, ts * (0.8 + r() * 0.5), ts);
      po.set(tx, terrainH(tx, tz) + 0.06, tz);
      m4.compose(po, q, sc);
      tm.setMatrixAt(placed++, m4);
    }
    tm.count = placed; tm.instanceMatrix.needsUpdate = true; tm.castShadow = true; tm.frustumCulled = false;
    scene.add(tm);
    /* 4) 이끼 덩어리 (3D 오브젝트 레이어): 작은 돔 150개 */
    var clumpGeo = new THREE.SphereGeometry(1, 7, 4, 0, PI * 2, 0, PI * 0.5);
    clumpGeo.scale(1, 0.5, 1);
    var clumpMat = new THREE.MeshStandardMaterial({ map: T.moss, roughness: 0.95, color: 0xbfd2b0 });
    MV.applyAI(clumpMat, 'moss', { repeat: [1, 1], normalScale: 1.1, roughMul: 1.0, color: 0xbfd2b0, envI: 0.45 });
    var NC = 150;
    var cm = new THREE.InstancedMesh(clumpGeo, clumpMat, NC);
    placed = 0; tries = 0;
    while (placed < NC && tries < 2500) {
      tries++;
      var cx = -38 + r() * 76, cz = -40 + r() * 70;
      if (Math.hypot(cx - POND.x, cz - POND.z) < 10.2) continue;
      if (Math.hypot(cx - 0.5, cz - 6.5) < 2.6) continue;
      var cs = 0.10 + r() * 0.26;
      e.set(0, r() * 6.28, 0); q.setFromEuler(e);
      sc.set(cs * (0.9 + r() * 0.6), cs * (0.5 + r() * 0.4), cs * (0.9 + r() * 0.5));
      po.set(cx, terrainH(cx, cz) + cs * 0.05, cz);
      m4.compose(po, q, sc);
      cm.setMatrixAt(placed++, m4);
    }
    cm.count = placed; cm.instanceMatrix.needsUpdate = true; cm.receiveShadow = true; cm.frustumCulled = false;
    scene.add(cm);
    /* 5) 연못 수련잎/부유 잎 (물 표면) */
    var padMat = new THREE.MeshStandardMaterial({ map: T.leaf[1], roughness: 0.55, side: THREE.DoubleSide, color: 0x86b47e });
    MV.applyAI(padMat, 'leaf', { repeat: [1, 1], normalScale: 0.6, roughMul: 1.0, color: 0x8dbc84 });
    var padGeo = new THREE.CircleGeometry(0.55, 16, 0.25, PI * 2 - 0.5);
    padGeo.rotateX(-PI / 2);
    var pads = [];
    for (var i = 0; i < 14; i++) {
      var ang = r() * PI * 2, rad = 9.5 + r() * 2.6;
      var wx = POND.x + Math.cos(ang) * rad, wz = POND.z + Math.sin(ang) * rad;
      if (terrainH(wx, wz) > POND.level - 0.25) continue;
      var pad = new THREE.Mesh(padGeo, padMat);
      var sz = 0.55 + r() * 0.8;
      pad.scale.set(sz, 1, sz);
      pad.position.set(wx, POND.level + 0.025, wz);
      pad.rotation.y = r() * 6.28;
      scene.add(pad); pads.push({ mesh: pad, ph: r() * 6.28, y: POND.level + 0.025 });
    }
    return { groundLeaves: gl, pebbles: pm, twigs: tm, pads: pads, clumps: cm };
  }

  /* ─────────── 안개 미스트 (저층 스프라이트) ─────────── */
  function buildMist(scene) {
    var r = MV.rng(7788);
    var soft = MV.getTextures().glow;
    var list = [];
    var defs = [
      [-12, -18, 26, 6], [4, -12, 22, 5], [-22, -10, 20, 5], [12, -20, 24, 6], [-2, 6, 18, 4],
      [22, 2, 20, 5], [-26, 6, 22, 5], [6, 20, 22, 5], [-16, 20, 20, 5], [16, -34, 30, 7], [-30, -28, 30, 7], [0, -34, 28, 6]
    ];
    defs.forEach(function (d) {
      var mat = new THREE.SpriteMaterial({ map: soft, color: 0xd9d4b0, transparent: true, opacity: 0.055, depthWrite: false, fog: false });
      var sp = new THREE.Sprite(mat);
      var gy = Math.max(terrainH(d[0], d[1]), POND.level);
      sp.position.set(d[0], gy + d[3] * 0.32, d[1]);
      sp.scale.set(d[2], d[3], 1);
      sp.renderOrder = 5;
      scene.add(sp);
      list.push({ sp: sp, ph: r() * 6.28, baseY: sp.position.y, baseOp: 0.05 + r() * 0.025, x: d[0], z: d[1] });
    });
    return { list: list, dayCol: new THREE.Color(0xdad4b4), goldCol: new THREE.Color(0xf0c68a), nightCol: new THREE.Color(0x16344e) };
  }

  /* ─────────── 접지 그림자 데칼 ─────────── */
  function makeShadowTex() {
    var S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    var t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    return t;
  }
  function buildContactShadows(scene, mush, rocks, logInfo) {
    var tex = makeShadowTex();
    MV.shadowTex = tex;
    var mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.82, depthWrite: false, color: 0x0a1a12 });
    var group = new THREE.Group(); group.renderOrder = 1;
    function add(x, z, rx, rz, op) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      m.rotation.x = -PI / 2;
      m.scale.set(rx * 2, rz * 2, 1);
      var y = Math.max(terrainH(x, z), POND.level + 0.02);
      m.position.set(x, y + 0.05, z);
      m.renderOrder = 1;
      group.add(m);
      return m;
    }
    /* 버섯 */
    mush.groups.forEach(function (g, i) {
      var d = g.position;
      var cap = mush.caps[i];
      if (!cap) return;
      var cr = cap.scale.x;
      var dd = Math.max(0.28, cr * 0.95);
      add(d.x, d.z, dd + 0.2, dd + 0.2, 0.9);
    });
    /* 바위 */
    rocks.list.forEach(function (rk) {
      add(rk.x, rk.z, rk.s * 1.55, rk.s * 1.65, 0.9);
    });
    /* 통나무 */
    logInfo.logs.forEach(function (lg) {
      var g = add(lg.x, lg.z, lg.len * 0.56, lg.rad * 1.35, 0.85);
      g.rotation.z = lg.rotY;
    });
    scene.add(group);
    return { group: group, tex: tex, mat: mat };
  }

  /* ─────────── 오프닝 클로즈업용 미세 지면 디테일 ─────────── */
  function buildMicroGround(scene, T) {
    var r = MV.rng(31415);
    var g = new THREE.Group();
    var leafMat0 = new THREE.MeshStandardMaterial({ map: T.leaf[0], side: THREE.DoubleSide, roughness: 0.65, color: 0xa2bf95 });
    var leafMat1 = new THREE.MeshStandardMaterial({ map: T.leaf[1], side: THREE.DoubleSide, roughness: 0.65, color: 0x92b79f });
    MV.applyAI(leafMat0, 'leaf', { repeat: [1, 1], normalScale: 0.8, roughMul: 1.0, color: 0xa2bf95 });
    MV.applyAI(leafMat1, 'leaf', { repeat: [1, 1], normalScale: 0.8, roughMul: 1.0, color: 0x92b79f });
    var cloverGeo = makeLeafGeo(0.26, 0.20, 0.6, 0.35, 1.1, 0.2);
    var cloverTile = new THREE.InstancedMesh(cloverGeo, leafMat0, 300);
    var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), po = new THREE.Vector3();
    var ci = 0;
    for (var i = 0; i < 300; i++) {
      var near = i < 200;
      var x = near ? (-1.8 + r() * 3.6) : (-9 + r() * 19);
      var z = near ? (6.2 + r() * 4.0) : (-6 + r() * 16);
      if (Math.abs(x) < 0.75 && z > 6.8 && z < 9.6) continue;
      var s = near ? (0.55 + r() * 0.9) : (0.9 + r() * 1.1);
      e.set(-PI / 2 + (r() - 0.5) * 0.9, r() * PI * 2, (r() - 0.5) * 0.7, 'YXZ');
      q.setFromEuler(e); sc.set(s, s, s); po.set(x, terrainH(x, z) + 0.035, z);
      m4.compose(po, q, sc);
      cloverTile.setMatrixAt(ci++, m4);
    }
    cloverTile.count = ci; cloverTile.instanceMatrix.needsUpdate = true; cloverTile.frustumCulled = false;
    g.add(cloverTile);
    /* 조약돌 80 */
    var pebG = new THREE.IcosahedronGeometry(1, 1);
    var pebMat = new THREE.MeshStandardMaterial({ map: T.rock, roughness: 0.9, color: 0x8a948c });
    MV.applyAI(pebMat, 'rock', { repeat: [1, 1], normalScale: 1.0, roughMul: 1.0, color: 0x9aa39a });
    var pebbles = new THREE.InstancedMesh(pebG, pebMat, 90);
    var pi = 0;
    for (var k = 0; k < 90; k++) {
      var px = -1.8 + r() * 3.6, pz = 6.2 + r() * 3.8;
      var ps = 0.02 + r() * 0.055;
      e.set(r() * 3, r() * 3, r() * 3); q.setFromEuler(e);
      sc.set(ps * (1 + r() * 0.5), ps * 0.6, ps * (1 + r() * 0.4)); po.set(px, terrainH(px, pz) + ps * 0.25, pz);
      m4.compose(po, q, sc);
      pebbles.setMatrixAt(pi++, m4);
    }
    pebbles.count = pi; pebbles.instanceMatrix.needsUpdate = true; pebbles.castShadow = true; pebbles.frustumCulled = false;
    g.add(pebbles);
    /* 이슬방울 8 */
    var dewMat = new THREE.MeshStandardMaterial({ color: 0x9fd0e2, roughness: 0.04, metalness: 0.15, transparent: true, opacity: 0.72, emissive: 0x2a6e8c, emissiveIntensity: 0.4 });
    for (var d = 0; d < 8; d++) {
      var dx = -1.5 + r() * 3.0, dz = 6.5 + r() * 3.2;
      if (Math.abs(dx) < 0.8 && dz > 6.8 && dz < 9.5) continue;
      var ds = 0.022 + r() * 0.028;
      var dm = new THREE.Mesh(new THREE.SphereGeometry(ds, 12, 9), dewMat);
      dm.scale.y = 1.25; dm.position.set(dx, terrainH(dx, dz) + ds * 1.05, dz);
      g.add(dm);
    }
    scene.add(g);
    return g;
  }

  var _moonBack = new THREE.Color();
  var _mistCol = new THREE.Color();
  /* ─────────── 월드 조립 ─────────── */
  MV.createWorld = function (scene) {
    var T = MV.getTextures();
    var sky = buildSky(scene);
    var terrain = buildTerrain(scene, T);
    buildMicroGround(scene, T);
    var water = buildWater(scene);
    var waterfall = buildWaterfall(scene);
    var grass = buildGrass(scene);
    var leaves = buildLeafPlants(scene, T);
    var mush = buildMushrooms(scene, T);
    var rocks = buildRocks(scene, T);
    var logs = buildLogsAndTrunks(scene, T);
    var shafts = buildShafts(scene);
    var spores = buildSpores(scene);
    var fireflies = buildFireflies(scene);
    var dews = buildDewdrops(scene);
    var details = buildGroundDetails(scene, T, rocks);
    var mist = buildMist(scene);
    var shadows = buildContactShadows(scene, mush, rocks, logs);

    var world = {
      sky: sky, water: water, waterfall: waterfall, grass: grass, leaves: leaves, mush: mush,
      shafts: shafts, spores: spores, fireflies: fireflies, dews: dews, rocks: rocks, logs: logs,
      details: details, mist: mist, shadows: shadows, terrain: terrain,
      update: function (time, env, camera, viewportH) {
        SWAY.uTime.value = time;
        SWAY.uSunDir.value.copy(env.sunDir);
        SWAY.uWind.value = 0.42 + 0.3 * env.day;
        SWAY.uBackCol.value.copy(env.sunCol).multiplyScalar(env.day).add(_moonBack.copy(env.moonCol).multiplyScalar(0.18 * env.night));
        sky.mesh.position.copy(camera.position);
        sky.u.uTime.value = time;
        sky.u.uSunDir.value.copy(env.sunDir);
        sky.u.uSunCol.value.copy(env.skySunCol);
        sky.u.uNight.value = env.night;
        sky.u.uTop.value.copy(env.skyTop);
        sky.u.uMid.value.copy(env.skyMid);
        sky.u.uHorizon.value.copy(env.skyHorizon);
        sky.u.uGround.value.copy(env.groundCol);

        water.u.uTime.value = time;
        water.u.uSunDir.value.copy(env.sunDir);
        water.u.uSunCol.value.copy(env.skySunCol);
        water.u.uNight.value = env.night;
        water.u.uSky.value.copy(env.skyMid);
        water.u.uHorizon.value.copy(env.skyHorizon);
        water.u.uDeep.value.setRGB(0.006 + 0.006 * env.day, 0.065 + 0.025 * env.day, 0.085 + 0.03 * env.day);
        water.u.uShallow.value.setRGB(0.018 + 0.01 * env.day, 0.16 + 0.09 * env.day, 0.145 + 0.05 * env.day);

        waterfall.u.uTime.value = time;
        waterfall.u.uNight.value = env.night;
        waterfall.sp1.material.opacity = 0.28 + 0.18 * (0.5 + 0.5 * Math.sin(time * 3.1));
        waterfall.sp2.material.opacity = 0.20 + 0.10 * (0.5 + 0.5 * Math.sin(time * 2.2 + 1.0));

        grass.u.uSunCol.value.copy(env.grassSunCol);
        grass.u.uSkyCol.value.copy(env.skyMid);
        grass.u.uGroundCol.value.copy(env.groundCol);
        grass.u.uFogColor.value.copy(env.fogCol);
        grass.u.uFogDensity.value = env.fogDensity;
        grass.u.uNight.value = env.night;

        var em = env.night;
        for (var k = 0; k < 3; k++) {
          mush.mats[k].emissiveIntensity = 0.08 + em * 4.2 + 0.15 * env.day;
        }
        for (var gi = 0; gi < mush.gills.length; gi++) {
          var G = mush.gills[gi];
          var pulseG = 0.8 + 0.2 * Math.sin(time * 1.1 + gi * 0.9);
          G.gill.emissiveIntensity = 0.04 + em * 0.55 * pulseG;
          G.disc.emissiveIntensity = 0.03 + em * 0.45 * pulseG;
        }
        mush.lights.forEach(function (L, i) {
          var pulse = 0.86 + 0.14 * Math.sin(time * 0.9 + L.phase);
          L.light.intensity = L.base * (0.04 + 0.96 * em) * pulse;
        });
        mush.sprites.forEach(function (sp, i) {
          sp.material.opacity = em * (0.34 + 0.1 * Math.sin(time * 1.1 + i * 1.7));
        });

        shafts.u.uTime.value = time;
        shafts.u.uColor.value.copy(env.sunCol).multiplyScalar(0.9);
        shafts.u.uOpacity.value = env.day * 0.15 + em * 0.02;
        shafts.u.uFogDensity.value = env.fogDensity;

        spores.u.uTime.value = time;
        spores.u.uNight.value = em;
        spores.u.uPixel.value = (viewportH * 0.5) / Math.tan(camera.fov * PI / 360);
        fireflies.u.uTime.value = time;
        fireflies.u.uNight.value = env.night;
        fireflies.u.uPixel.value = spores.u.uPixel.value;

        dews.u.uSunDir.value.copy(env.sunDir);
        dews.u.uSunCol.value.copy(env.skySunCol);
        dews.u.uNight.value = em;
        dews.u.uSky.value.copy(env.skyMid);
        dews.drops.forEach(function (d, i) {
          d.mesh.position.y = d.baseY + Math.sin(time * 0.8 + d.ph) * 0.06;
        });
        /* 미스트 색·호흡 */
        _mistCol.copy(mist.dayCol).lerp(mist.nightCol, em);
        if (env.day > 0.5) _mistCol.lerp(mist.goldCol, (env.goldK || 0) * 0.55);
        for (var mi = 0; mi < mist.list.length; mi++) {
          var M = mist.list[mi];
          M.sp.material.color.copy(_mistCol);
          M.sp.material.opacity = M.baseOp * (0.35 + 0.65 * env.day) * (0.8 + 0.2 * Math.sin(time * 0.17 + M.ph));
          M.sp.position.x = M.x + Math.sin(time * 0.05 + M.ph) * 1.5;
          M.sp.position.y = M.baseY + Math.sin(time * 0.11 + M.ph) * 0.25;
        }
        /* 수련잎 부양 */
        for (var pi = 0; pi < details.pads.length; pi++) {
          var P2 = details.pads[pi];
          P2.mesh.position.y = P2.y + Math.sin(time * 0.9 + P2.ph) * 0.015;
          P2.mesh.rotation.y += 0.0008;
        }
      }
    };
    return world;
  };
})();
