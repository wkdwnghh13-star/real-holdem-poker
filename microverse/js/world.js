/* MICROVERSE — 이끼 숲 월드 (지형·하늘·물·거대 식물·버섯·빛줄기·포자) */
(function () {
  'use strict';
  var MV = (window.MV = window.MV || {});
  var PI = Math.PI, clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  /* ─────────── 지형 높이 (결정론적) ─────────── */
  var POND = { x: -14, z: -13, r: 13.0, level: -2.55 };
  function terrainH(x, z) {
    var h = 1.35 * Math.sin(x * 0.065 + 0.4) * Math.cos(z * 0.058 - 0.2)
      + 0.65 * Math.sin(x * 0.155 + 1.1) * Math.sin(z * 0.135 + 0.3)
      + 0.26 * Math.sin(x * 0.42 + 2.0) * Math.cos(z * 0.37 + 0.5)
      + 0.12 * Math.sin(x * 0.9 + 0.2) * Math.sin(z * 0.8);
    /* 중앙 공터 완만 */
    var rC = Math.hypot(x - 0.5, z - 5.0);
    var flat = clamp(1 - rC / 13, 0, 1);
    h = h * (1 - 0.62 * flat * flat) + flat * flat * 0.18;
    /* 연못 분지 */
    var dp = Math.hypot(x - POND.x, z - POND.z);
    var pt = clamp(1 - dp / POND.r, 0, 1);
    h -= (Math.pow(pt, 0.8) * 6.0 + pt * pt * 1.2);
    /* 둘러싸인 분지 가장자리 언덕 */
    var rr = Math.hypot(x * 0.95, (z - 2) * 0.82);
    var edge = clamp((rr - 34) / 32, 0, 1);
    h += edge * edge * 15;
    return h;
  }
  MV.terrainH = terrainH;
  MV.POND = POND;
  MV.smooth = smooth;
  MV.groundY = function (x, z) {
    var h = terrainH(x, z);
    /* 연못은 물에 잠겨 걸어 다닐 수 있게(최대 허벅지 깊이) */
    var dp = Math.hypot(x - POND.x, z - POND.z);
    if (dp < POND.r) h = Math.max(h, POND.level - 0.9);
    return h;
  };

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
          ' transformed.z += _sw * _k * uWind * 0.55; transformed.x += _sw * _k * uWind * 0.22;')
        .replace('#include <project_vertex>', 'vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>');
      shader.fragmentShader = ('varying vec3 vWPos;\nuniform vec3 uSunDir; uniform vec3 uBackCol; uniform float uTrans;\n' + shader.fragmentShader)
        .replace('#include <output_fragment>', '#include <output_fragment>\n' +
          ' { vec3 _V = normalize(vWPos - cameraPosition); float _bk = pow(clamp(dot(_V, uSunDir), 0.0, 1.0), 3.0);\n' +
          '   gl_FragColor.rgb += uBackCol * _bk * uTrans * (0.35 + 0.85 * diffuseColor.rgb); }');
    };
    mat.customProgramCacheKey = function () { return 'mvleaf'; };
    return mat;
  }
  MV.patchLeaf = patchLeaf;

  /* ─────────── 하늘 돔 ─────────── */
  function buildSky(scene) {
    var u = {
      uTop: { value: new THREE.Color(0x2f6f96) },
      uMid: { value: new THREE.Color(0x77b3a8) },
      uHorizon: { value: new THREE.Color(0xd7dca6) },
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
        'uniform vec3 uTop, uMid, uHorizon, uSunDir, uSunCol; uniform float uNight, uTime;',
        acesGLSL(),
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float h = clamp(d.y, -0.25, 1.0);',
        '  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.26, h));',
        '  col = mix(col, uTop, smoothstep(0.2, 0.85, h));',
        '  float sd = max(dot(d, uSunDir), 0.0);',
        '  col += uSunCol * (pow(sd, 6.0) * 0.13 + pow(sd, 48.0) * 0.30 + smoothstep(0.9990, 0.99965, sd) * 1.5);',
        '  /* 영은 구름 띠 (비용 낮은 사인 조합) */',
        '  float band = sin(d.x * 3.2 + d.z * 4.1 + 1.3) * sin(d.z * 2.3 - d.x * 1.7 + uTime * 0.008);',
        '  float cmask = smoothstep(0.3, 0.92, band) * smoothstep(0.06, 0.3, h) * (1.0 - smoothstep(0.55, 0.95, h));',
        '  col = mix(col, mix(uHorizon, uSunCol, 0.5), cmask * 0.26);',
        '  if (uNight > 0.02 && d.y > 0.02) {',
        '    vec2 sp = floor(d.xz / (0.42 - d.y * 0.25) * 95.0);',
        '    float st = step(0.9955, hash(sp));',
        '    col += vec3(0.85, 0.92, 1.0) * st * uNight * (0.5 + 0.9 * hash(sp + 7.0)) * smoothstep(0.02, 0.25, d.y) * 2.0;',
        '  }',
        '  gl_FragColor = vec4(aces(col), 1.0);',
        '}'
      ].join('\n')
    });
    var mesh = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 20), mat);
    mesh.frustumCulled = false; mesh.renderOrder = 999;
    scene.add(mesh);
    return { mesh: mesh, u: u };
  }

  /* ─────────── 지형 ─────────── */
  function buildTerrain(scene, T) {
    var geo = new THREE.PlaneGeometry(150, 150, 112, 112);
    geo.rotateX(-PI / 2);
    var pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var h = terrainH(x, z);
      pos.setY(i, h);
      var n = 0.5 + 0.5 * Math.sin(x * 0.7 + z * 0.43) * Math.sin(x * 0.21 - z * 0.5);
      var r = 0.92, g = 0.96, b = 0.9;
      /* 고도·연못가 색조 */
      if (h < POND.level + 0.9) { r = 0.42; g = 0.6; b = 0.6; }
      else if (h < POND.level + 1.5 && Math.hypot(x - POND.x, z - POND.z) < POND.r + 1) { r = 1.02; g = 0.92; b = 0.68; }
      if (h > 9) { r *= 0.72; g *= 0.86; b *= 0.86; }
      var k = 0.86 + 0.24 * n;
      col[i * 3] = r * k; col[i * 3 + 1] = g * k; col[i * 3 + 2] = b * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({ map: T.moss, vertexColors: true, roughness: 0.96, metalness: 0.0, color: 0xffffff });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  /* ─────────── 물 (이슬 연못) ─────────── */
  function buildWater(scene) {
    var u = {
      uTime: { value: 0 }, uDeep: { value: new THREE.Color(0x052a33) }, uShallow: { value: new THREE.Color(0x1b7f7a) },
      uSky: { value: new THREE.Color(0x6fa7a5) }, uHorizon: { value: new THREE.Color(0xd7dca6) },
      uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color(1.0, 0.75, 0.42) },
      uNight: { value: 0 }, uGlowCol: { value: new THREE.Color(0x44e0ff) },
      uGlowPos: { value: new THREE.Vector2(-11, -21) }, uFallPos: { value: new THREE.Vector2(-19.2, -18.2) }
    };
    var geo = new THREE.CircleGeometry(POND.r, 72);
    geo.rotateX(-PI / 2);
    var mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vWorld; varying vec2 vUv; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: [
        'varying vec3 vWorld; varying vec2 vUv;',
        'uniform float uTime, uNight; uniform vec3 uDeep, uShallow, uSky, uHorizon, uSunDir, uSunCol, uGlowCol; uniform vec2 uGlowPos, uFallPos;',
        acesGLSL(),
        'void main(){',
        '  vec2 p = vWorld.xz; float t = uTime;',
        '  float r1 = sin(p.x*0.85 + t*1.1) * 0.5 + sin(p.y*1.25 - t*0.85 + p.x*0.35) * 0.5;',
        '  float r2 = cos(p.y*1.65 + t*1.35) * 0.6 + sin(p.x*2.2 - t*0.6) * 0.4;',
        '  float r3 = sin(length(p - uFallPos)*3.2 - t*2.4) * exp(-length(p - uFallPos)*0.42);',
        '  vec3 N = normalize(vec3((r1 + r2*0.45 + r3*1.4)*0.16, 1.0, (r2*0.6 - r1*0.4)*0.16));',
        '  vec3 V = normalize(cameraPosition - vWorld);',
        '  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);',
        '  vec3 R = reflect(-V, N);',
        '  vec3 refl = mix(uHorizon, uSky, clamp(R.y * 1.6, 0.0, 1.0)) * 0.56;',
        '  vec3 col = mix(uDeep, uShallow, 0.35 + 0.25 * r1);',
        '  col = mix(col, refl, clamp(0.06 + fres * 0.50, 0.0, 0.56));',
        '  float spec = pow(max(dot(R, uSunDir), 0.0), 150.0);',
        '  col += uSunCol * spec * 2.8;',
        '  float sp2 = pow(max(dot(R, uSunDir), 0.0), 18.0);',
        '  col += uSunCol * sp2 * 0.15;',
        '  /* 밤: 버섯 발광이 물에 번짐 */',
        '  float gd = length(p - uGlowPos);',
        '  col += uNight * uGlowCol * 0.75 * exp(-gd * 0.24) * (0.65 + 0.35 * sin(t * 1.3 + p.x));',
        '  /* 폭포 포말 */',
        '  float fm = exp(-length(p - uFallPos) * 0.95);',
        '  col += vec3(0.75, 0.95, 1.0) * fm * (0.55 + 0.35 * sin(t * 6.0 + r1 * 4.0));',
        '  float alpha = 0.94 * (1.0 - smoothstep(0.36, 0.5, length(vUv - 0.5)));',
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
    var u = { uTime: { value: 0 }, uCol: { value: new THREE.Color(0.75, 0.95, 1.0) }, uNight: { value: 0 } };
    var mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'varying vec2 vUv; uniform float uTime, uNight; uniform vec3 uCol;',
        acesGLSL(),
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }',
        'float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }',
        'void main(){',
        '  float edge = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159), 0.7);',
        '  float stretch = vnoise(vec2(vUv.x * 14.0, vUv.y * 3.2 - uTime * 2.6)) * 0.6 + vnoise(vec2(vUv.x * 30.0 + 7.0, vUv.y * 6.0 - uTime * 4.1)) * 0.4;',
        '  float a = edge * (0.35 + 0.65 * stretch) * smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));',
        '  vec3 col = mix(uCol, vec3(1.0), stretch * 0.65) * (1.15 + 0.4 * uNight);',
        '  gl_FragColor = vec4(aces(col), a * 0.85);',
        '}'
      ].join('\n')
    });
    var g = new THREE.Group();
    var plane = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 4.9, 1, 1), mat);
    plane.position.set(0, 2.45, 0);
    plane.renderOrder = 4;
    g.add(plane);
    /* 꼭대기 물줄기(이끼 바위에서 흘러나오는 이슬) */
    var lip = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0x1d7f85, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.85, emissive: 0x0f3c44, emissiveIntensity: 0.6 }));
    lip.rotation.x = 1.2; lip.position.set(0, 4.85, 0.15); g.add(lip);
    /* 물보라 글로우 */
    var glowTex = MV.getTextures().glow;
    var sp1 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xbfefff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp1.scale.set(4.2, 2.6, 1); sp1.position.set(0, 0.45, 0.25); g.add(sp1);
    var sp2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x8fd8ff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp2.scale.set(2.8, 4.6, 1); sp2.position.set(0, 2.5, 0.12); g.add(sp2);
    g.position.set(-19.4, POND.level + 0.25, -18.9);
    g.rotation.y = 0.42; // 연못 중앙(+z 동쪽)을 향해
    scene.add(g);
    return { group: g, u: u, sp1: sp1, sp2: sp2 };
  }

  /* ─────────── 거대 풀잎 (합쳐진 메시 + 셰이더 바람/역광) ─────────── */
  function buildGrass(scene) {
    var r = MV.rng(20241228);
    var P = [], U = [], C = [], SW = [], PH = [], NR = [];
    var BLADES = 560, SEG = 7;
    var palettes = [
      [[0.10, 0.26, 0.13], [0.42, 0.74, 0.28], [0.78, 0.86, 0.34]],
      [[0.08, 0.24, 0.18], [0.30, 0.66, 0.36], [0.62, 0.82, 0.42]],
      [[0.14, 0.28, 0.10], [0.52, 0.72, 0.24], [0.90, 0.80, 0.34]]
    ];
    function addBlade(x, z, h, w, yaw, bend, pal, phase) {
      var bx = terrainH(x, z) - 0.12;
      var dx = Math.cos(yaw), dz = Math.sin(yaw);
      var px = -dz, pz = dx;
      var segPts = [];
      for (var i = 0; i <= SEG; i++) {
        var t = i / SEG;
        var ly = h * (t * (1 - 0.16 * t * bend));
        var off = bend * t * t * h * 0.34;
        var cx = x + dx * off, cz = z + dz * off, cy = bx + ly;
        var hw = w * 0.5 * Math.pow(1 - t, 0.72) * (0.82 + 0.25 * Math.sin(t * 3.0)) + 0.015;
        var tw = t * 0.9 + phase * 0.2;
        var qx = px * Math.cos(tw) - pz * Math.sin(tw) * 0, qz = pz * Math.cos(tw);
        segPts.push({ cx: cx, cy: cy, cz: cz, qx: px * Math.cos(tw), qz: pz * Math.cos(tw), hw: hw, t: t });
      }
      var nx = dx * 0.15, nz = dz * 0.15;
      for (var i2 = 0; i2 < SEG; i2++) {
        var a = segPts[i2], b = segPts[i2 + 1];
        var quads = [
          [[-1, a], [1, a], [1, b]], [[-1, a], [1, b], [-1, b]]
        ];
        for (var q = 0; q < 2; q++) for (var k = 0; k < 3; k++) {
          var s = quads[q][k][0], pt = quads[q][k][1];
          var vx = pt.cx + pt.qx * s * pt.hw, vy = pt.cy, vz = pt.cz + pt.qz * s * pt.hw;
          P.push(vx, vy, vz);
          U.push(s * 0.5 + 0.5, pt.t);
          var cc = pt.t < 0.5 ? pal[0] : pal[1];
          var tt = Math.pow(pt.t, 1.6);
          C.push(cc[0] + (pal[2][0] - cc[0]) * tt, cc[1] + (pal[2][1] - cc[1]) * tt, cc[2] + (pal[2][2] - cc[2]) * tt);
          SW.push(Math.pow(pt.t, 1.6));
          PH.push(phase);
          /* 잎 면 법선(양면) */
          NR.push(-dz * 0.35 * (s) + nx, 0.42, dx * 0.35 * (s) + nz);
        }
      }
    }
    var tries = 0, placed = 0;
    while (placed < BLADES && tries < 6000) {
      tries++;
      var x = -46 + r() * 92, z = -48 + r() * 80;
      var dp = Math.hypot(x - POND.x, z - POND.z);
      if (dp < 10.2) continue;
      if (Math.hypot(x - 0.5, z - 6.5) < 3.2) continue; // 스폰 지점 비움
      if (Math.abs(x - 0.5) < 3.4 && z > 1.4 && z < 14.0) continue; // 스폰–카메라 시야 통로
      if (Math.hypot(x - 0.5, z - 1.2) < 2.8) continue; // 첫 채집물 앞
      var far = Math.hypot(x - 0.5, z - 6.5);
      var h = (far > 22 ? 9.5 : 6.2) + r() * (far > 22 ? 8.5 : 7.5);
      if (r() < 0.28) h *= 0.6;
      var w = h * (0.06 + r() * 0.035);
      var pal = palettes[(r() * palettes.length) | 0];
      addBlade(x, z, h, w, r() * PI * 2, 0.45 + r() * 1.05, pal, r() * 6.283 + x * 0.15 + z * 0.11);
      placed++;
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
        '  N = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.45));',
        '  float across = abs(vUv.x - 0.5) * 2.0;',
        '  vec3 base = vColor * mix(1.08, 0.62, across);',
        '  float wrap = clamp(dot(N, uSunDir) * 0.5 + 0.5, 0.0, 1.0);',
        '  vec3 amb = mix(uGroundCol, uSkyCol, 0.55 + 0.45 * N.y);',
        '  vec3 col = base * (amb + uSunCol * (0.16 + 0.72 * wrap));',
        '  vec3 V = normalize(vWorld - cameraPosition);',
        '  float back = pow(clamp(dot(V, uSunDir), 0.0, 1.0), 2.0);',
        '  col += base * uSunCol * back * 0.9 * (0.35 + 0.65 * (1.0 - across));',
        '  float tip = smoothstep(0.5, 1.0, vUv.y);',
        '  col += uGlowCol * uNight * tip * 0.20 * (0.6 + 0.4 * sin(vWorld.x * 0.8 + vWorld.z * 0.7));',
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

  /* ─────────── 거대 잎사귀 식물 ─────────── */
  function makeLeafGeo(len, wid, droop, bend) {
    var geo = new THREE.PlaneGeometry(wid, len, 4, 8);
    var pos = geo.attributes.position, uv = geo.attributes.uv;
    for (var i = 0; i < pos.count; i++) {
      var y = pos.getY(i) + len / 2; // 0..len
      var v = y / len;
      var x = pos.getX(i);
      var taper = 0.62 + 0.38 * Math.sin(Math.min(1, v * 1.12) * PI * 0.62 + 0.25);
      pos.setX(i, x * taper);
      pos.setY(i, y);
      pos.setZ(i, droop * v * v * len * 0.42 + bend * Math.sin(v * PI) * len * 0.08);
    }
    var uvA = geo.attributes.uv;
    for (var j = 0; j < uvA.count; j++) uvA.setY(j, pos.getY(j) / len);
    geo.computeVertexNormals();
    return geo;
  }
  function buildLeafPlants(scene, T) {
    var r = MV.rng(555);
    var mats = [];
    for (var m = 0; m < 3; m++) {
      mats.push(patchLeaf(new THREE.MeshStandardMaterial({
        map: T.leaf[m], alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.0,
        emissive: new THREE.Color(0x144a26), emissiveIntensity: 0.42
      }), 0.85 + m * 0.12));
    }
    var stemMat = new THREE.MeshStandardMaterial({ color: 0x356b2c, roughness: 0.8, metalness: 0.0, emissive: 0x0a2412, emissiveIntensity: 0.3 });
    var plants = [
      [8.5, 0.5, 12.5, 5], [12, -5, 15.5, 6], [4.5, -6.5, 10.5, 5], [-6.5, 8.5, 13, 5], [-10.5, 2.5, 11, 4],
      [-20.5, -7.5, 15, 6], [-7.5, -25, 14, 5], [-19, -25.5, 16, 6], [17, -12, 14, 5], [21, -3, 12.5, 4],
      [25, 8, 13, 5], [-25, 3.5, 13, 4], [-5, -31, 15, 5], [9.5, -23, 15, 5], [29, -14, 14, 5], [-29, -17, 15, 5],
      [3.5, 14.5, 11, 4], [13, 12, 12, 5]
    ];
    var list = [];
    plants.forEach(function (p) {
      var x = p[0], z = p[1], H = p[2], n = p[3];
      var bx = terrainH(x, z) - 0.2;
      var g = new THREE.Group();
      g.position.set(x, bx, z);
      var leanX = (r() - 0.5) * 0.16, leanZ = (r() - 0.5) * 0.16;
      var stem = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.012 + 0.05, H * 0.026 + 0.12, H, 8), stemMat);
      stem.position.set(leanX * H * 0.5, H * 0.5, leanZ * H * 0.5);
      stem.rotation.z = -leanX * 1.5; stem.rotation.x = leanZ * 1.5;
      stem.castShadow = true; stem.receiveShadow = true;
      g.add(stem);
      var topX = leanX * H, topZ = leanZ * H;
      for (var i = 0; i < n; i++) {
        var ang = (i / n) * PI * 2 + r() * 0.7 + (x + z) * 0.13;
        var len = H * (0.52 + r() * 0.32);
        var wid = len * (0.34 + r() * 0.1);
        var geo = makeLeafGeo(len, wid, 0.55 + r() * 0.5, (r() - 0.5) * 2);
        var leaf = new THREE.Mesh(geo, mats[(i + Math.abs(x | 0)) % 3]);
        leaf.position.set(topX, H * (0.72 + r() * 0.26), topZ);
        leaf.rotation.order = 'YXZ';
        leaf.rotation.y = ang;
        leaf.rotation.x = 0.55 + r() * 0.75;
        leaf.rotation.z = (r() - 0.5) * 0.5;
        leaf.castShadow = true;
        g.add(leaf);
      }
      g.rotation.y = r() * 6.28;
      scene.add(g);
      list.push(g);
    });
    return { plants: list, mats: mats };
  }

  /* ─────────── 거대 버섯 ─────────── */
  function capGeometry() {
    var pts = [
      [0.02, 1.0], [0.22, 0.985], [0.45, 0.93], [0.68, 0.82], [0.86, 0.65], [0.96, 0.45],
      [1.0, 0.26], [0.97, 0.14], [0.86, 0.07], [0.62, 0.0], [0.35, -0.04], [0.12, -0.05]
    ].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    return new THREE.LatheGeometry(pts, 30);
  }
  function buildMushrooms(scene, T) {
    var r = MV.rng(8181);
    var capGeo = capGeometry();
    var emissiveCols = [0x4fe4ff, 0xffb347, 0xffe2a0];
    var mats = [0, 1, 2].map(function (k) {
      return new THREE.MeshStandardMaterial({
        map: T.mush[k].map, emissiveMap: T.mush[k].glow, emissive: new THREE.Color(emissiveCols[k]),
        emissiveIntensity: 0.15, roughness: 0.52, metalness: 0.0, side: THREE.DoubleSide
      });
    });
    var stemMat = new THREE.MeshStandardMaterial({ map: T.stem, roughness: 0.85, metalness: 0.0, color: 0xf2ead6, emissive: 0x201a10, emissiveIntensity: 0.25 });
    var defs = [
      /* 영웅 군락 — 연못 북쪽 호숫가 (밤에 물에 비침) */
      { x: -11.5, z: -22.5, capR: 5.4, capH: 3.6, stemH: 12.8, kind: 0, tilt: 0.05 },
      { x: -16.5, z: -23.5, capR: 4.2, capH: 2.9, stemH: 17.5, kind: 1, tilt: -0.07 },
      { x: -6.4, z: -22.2, capR: 3.3, capH: 2.4, stemH: 9.2, kind: 2, tilt: 0.1 },
      { x: -13.2, z: -26.8, capR: 2.6, capH: 1.9, stemH: 7.4, kind: 0, tilt: 0.0 },
      /* 공터 오른쪽 군락 (밤에 플레이어 곁을 비춤) */
      { x: 9.5, z: -4.2, capR: 2.6, capH: 1.7, stemH: 6.2, kind: 1, tilt: 0.08 },
      { x: 11.6, z: -7.4, capR: 2.0, capH: 1.4, stemH: 4.6, kind: 0, tilt: -0.1 },
      { x: 7.2, z: -8.2, capR: 1.5, capH: 1.05, stemH: 3.2, kind: 2, tilt: 0.12 },
      { x: 13.2, z: -2.2, capR: 1.25, capH: 0.9, stemH: 2.4, kind: 1, tilt: 0.0 },
      /* 공터 왼쪽/뒤 작은 군락 */
      { x: -5.2, z: -2.8, capR: 1.3, capH: 0.9, stemH: 2.2, kind: 0, tilt: 0.1 },
      { x: -7.0, z: -1.2, capR: 0.95, capH: 0.7, stemH: 1.5, kind: 1, tilt: -0.1 },
      { x: -3.6, z: 9.8, capR: 1.1, capH: 0.8, stemH: 1.8, kind: 2, tilt: 0.08 },
      { x: 6.2, z: 12.4, capR: 1.6, capH: 1.1, stemH: 3.4, kind: 0, tilt: 0.1 },
      /* 먼 지대 (버섯 계곡 힌트) */
      { x: -27, z: -36, capR: 6.5, capH: 4.3, stemH: 15.5, kind: 0, tilt: 0.05 },
      { x: -18, z: -40, capR: 5.2, capH: 3.5, stemH: 12.5, kind: 1, tilt: -0.04 },
      { x: 24, z: -36, capR: 6.0, capH: 4.0, stemH: 14.5, kind: 1, tilt: 0.06 },
      { x: 33, z: -27, capR: 4.2, capH: 2.9, stemH: 10.5, kind: 2, tilt: -0.05 },
      { x: 27, z: 2, capR: 3.6, capH: 2.5, stemH: 8.4, kind: 0, tilt: 0.04 }
    ];
    var caps = [], stems = [], groups = [], gills = [];
    defs.forEach(function (d) {
      var g = new THREE.Group();
      var gy = terrainH(d.x, d.z) - 0.15;
      g.position.set(d.x, gy, d.z);
      g.rotation.z = d.tilt; g.rotation.x = d.tilt * 0.6; g.rotation.y = r() * 6.28;
      var stem = new THREE.Mesh(new THREE.CylinderGeometry(d.capR * 0.12 + 0.05, d.capR * 0.2 + 0.14, d.stemH, 12, 4), stemMat);
      stem.position.y = d.stemH * 0.5; stem.castShadow = true; stem.receiveShadow = true;
      g.add(stem); stems.push(stem);
      /* 기둥 밑동 둥치 */
      var bulb = new THREE.Mesh(new THREE.SphereGeometry(d.capR * 0.24 + 0.16, 12, 8), stemMat);
      bulb.scale.y = 0.55; bulb.position.y = 0.12; bulb.castShadow = true; g.add(bulb);
      /* 갓 */
      var cap = new THREE.Mesh(capGeo, mats[d.kind]);
      cap.scale.set(d.capR, d.capH, d.capR);
      cap.position.y = d.stemH - d.capH * 0.02;
      cap.castShadow = true; cap.receiveShadow = false;
      g.add(cap); caps.push(cap);
      /* 갓 아래 주름(원뿔대) + 발광 아가미 판 */
      var gillMat = new THREE.MeshStandardMaterial({ color: 0xd8c8a8, roughness: 0.9, side: THREE.DoubleSide, emissive: new THREE.Color(emissiveCols[d.kind]), emissiveIntensity: 0.1 });
      var gill = new THREE.Mesh(new THREE.CylinderGeometry(d.capR * 0.84, d.capR * 0.14, d.capH * 0.16, 24, 1, true), gillMat);
      gill.position.y = d.stemH - d.capH * 0.11; g.add(gill);
      var discMat = new THREE.MeshStandardMaterial({ color: 0x1c1610, roughness: 0.8, side: THREE.DoubleSide, emissive: new THREE.Color(emissiveCols[d.kind]), emissiveIntensity: 0.1 });
      var disc = new THREE.Mesh(new THREE.CircleGeometry(d.capR * 0.9, 28), discMat);
      disc.rotation.x = PI / 2; disc.position.y = d.stemH - d.capH * 0.09; g.add(disc);
      gills.push({ gill: gillMat, disc: discMat, kind: d.kind });
      scene.add(g);
      groups.push(g);
      d._gy = gy;
    });
    /* 버섯 발광 포인트라이트 */
    var lightDefs = [
      { x: -11.5, y: 14.5, z: -22.5, c: 0x46e0ff, i: 2.6, d: 42 },
      { x: -16.5, y: 18.5, z: -23.5, c: 0x9a78ff, i: 2.2, d: 40 },
      { x: 10.5, y: 7.2, z: -5.5, c: 0xffb04a, i: 2.0, d: 32 },
      { x: 11.0, y: 5.8, z: -7.2, c: 0x4fe4ff, i: 1.5, d: 26 },
      { x: -5.0, y: 2.8, z: -2.2, c: 0x4fe4ff, i: 1.1, d: 18 },
      { x: -12, y: 16, z: -40, c: 0x46e0ff, i: 2.4, d: 55 }
    ];
    var lights = lightDefs.map(function (ld) {
      var L = new THREE.PointLight(ld.c, 0, ld.d, 1.5);
      L.position.set(ld.x, ld.y, ld.z);
      scene.add(L);
      return { light: L, base: ld.i, phase: r() * 6.28, grav: 0.0, col: new THREE.Color(ld.c) };
    });
    /* 밤에 반딧불처럼 따라오는 웜 글로우 스프라이트 (버섯 주변) */
    var glowTex = T.glow;
    var sprites = [];
    defs.slice(0, 8).forEach(function (d) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: emissiveCols[d.kind], transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }));
      sp.scale.set(d.capR * 4.2, d.capR * 2.6, 1);
      sp.position.set(d.x, terrainH(d.x, d.z) + d.stemH + d.capH * 0.7, d.z);
      scene.add(sp); sprites.push(sp);
    });
    return { caps: caps, mats: mats, lights: lights, sprites: sprites, lightDefs: lightDefs, gills: gills };
  }

  /* ─────────── 바위 ─────────── */
  function buildRocks(scene, T) {
    var r = MV.rng(31337);
    var mat = new THREE.MeshStandardMaterial({ map: T.rock, roughness: 0.93, metalness: 0.0, vertexColors: true, color: 0xffffff });
    var defs = [
      [6.8, 3.6, 0.9], [7.8, 4.4, 0.5], [-4.2, 4.2, 0.6], [-5.4, 3.4, 0.35], [15.5, -14, 2.6], [12.5, -17.5, 3.4],
      [-21.2, -19.2, 3.2], [-22.5, -17, 2.2], [-16.8, -18.2, 1.6], [-8.5, -30, 3.8], [5.5, -19, 2.4], [18, -6, 2.0],
      [-13, 2.5, 1.4], [-15.5, 4.0, 0.9], [22, 5, 2.6], [-22, -5, 3.0], [3.5, -13, 1.5], [11, 9.5, 1.2],
      [-2.5, 13, 1.6], [28, -8, 3.2], [-9.5, 11, 1.3], [2, -26, 3.6]
    ];
    defs.forEach(function (d) {
      var geo = new THREE.IcosahedronGeometry(1, 1);
      var pos = geo.attributes.position, cnt = pos.count;
      var col = new Float32Array(cnt * 3);
      /* 같은 위치 정점에 같은 지터 */
      var jit = {};
      for (var i = 0; i < cnt; i++) {
        var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        var key = (Math.round(x * 50) + ',' + Math.round(y * 50) + ',' + Math.round(z * 50));
        if (!jit[key]) jit[key] = 0.72 + r() * 0.56;
        var k = jit[key];
        pos.setXYZ(i, x * k, y * k, z * k);
        var m = smooth(0.0, 0.75, y * 0.5 + 0.5) * 0.85;
        col[i * 3] = 0.86 + (0.5 - 0.86) * m; col[i * 3 + 1] = 0.9 + (0.86 - 0.9) * m; col[i * 3 + 2] = 0.86 + (0.46 - 0.86) * m;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      var s = d[2];
      var m2 = new THREE.Mesh(geo, mat);
      m2.scale.set(s * (1 + r() * 0.4), s * (0.62 + r() * 0.3), s * (1 + r() * 0.4));
      m2.position.set(d[0], terrainH(d[0], d[1]) + s * 0.28, d[1]);
      m2.rotation.set(r() * 0.4, r() * 6.28, r() * 0.4);
      m2.castShadow = true; m2.receiveShadow = true;
      scene.add(m2);
    });
  }

  /* ─────────── 통나무·거대 나무기둥·떨어진 잎 ─────────── */
  function buildLogsAndTrunks(scene, T) {
    var r = MV.rng(1212);
    var bark = T.bark.clone(); bark.needsUpdate = true; bark.repeat.set(3, 2);
    var barkMat = new THREE.MeshStandardMaterial({ map: bark, roughness: 0.9, metalness: 0.0, color: 0xcdb9a0 });
    var cutMat = new THREE.MeshStandardMaterial({ map: T.woodCut, roughness: 0.85 });
    function log(x, z, len, rad, rotY) {
      var g = new THREE.Group();
      var body = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.06, len, 16, 4), barkMat);
      body.rotation.z = PI / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
      [len / 2 + 0.01, -len / 2 - 0.01].forEach(function (ox, idx) {
        var cap = new THREE.Mesh(new THREE.CircleGeometry(rad * (idx ? 1.05 : 0.99), 18), cutMat);
        cap.rotation.y = idx ? PI / 2 : -PI / 2; cap.position.x = ox; cap.rotation.z = idx ? 0 : 0; g.add(cap);
      });
      g.position.set(x, terrainH(x, z) + rad * 0.72, z);
      g.rotation.y = rotY; g.rotation.z = 0.03;
      scene.add(g); return g;
    }
    log(8.4, 2.2, 8.2, 1.05, 0.5);
    log(-7.2, -7.2, 6.6, 0.82, -0.4);
    log(17.5, 4.4, 9.0, 1.25, 1.1);
    log(-18, 6, 7.5, 1.0, 0.2);

    /* 거대 나무기둥 (먼 배경 실루엣) */
    var trunkBark = T.bark.clone(); trunkBark.needsUpdate = true; trunkBark.repeat.set(4, 9);
    var trunkMat = new THREE.MeshStandardMaterial({ map: trunkBark, roughness: 0.95, color: 0x9a856e });
    [[-44, -36, 5.4], [36, -45, 6.2], [-34, 12, 4.8], [43, 6, 5.6], [-12, -58, 6.8], [19, -56, 5.8]].forEach(function (t) {
      var h = 80, rad = t[2];
      var gy = terrainH(t[0], t[1]) - 2;
      var body = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.82, rad, h, 18, 6), trunkMat);
      body.position.set(t[0], gy + h / 2, t[1]); scene.add(body);
      var flare = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 2.1, 12, 18, 2), trunkMat);
      flare.position.set(t[0], gy + 6, t[1]); scene.add(flare);
    });
    /* 떨어진 거대 잎 2장 */
    var fallMat = new THREE.MeshStandardMaterial({ map: T.leaf[2], alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, color: 0xc9b078 });
    [[13.5, 3.5, 5.5, 0.6], [-3.5, -10.5, 4.2, 2.2]].forEach(function (f) {
      var leaf = new THREE.Mesh(new THREE.PlaneGeometry(f[2], f[2] * 2), fallMat);
      leaf.rotation.x = -PI / 2 + 0.04; leaf.rotation.z = f[3];
      leaf.position.set(f[0], terrainH(f[0], f[2]) + 0.12, f[2]);
      leaf.receiveShadow = true; scene.add(leaf);
    });
  }

  /* ─────────── 황금빛 빛줄기 (볼류메트릭 골드 레이) ─────────── */
  function buildShafts(scene) {
    var r = MV.rng(707);
    var u = { uTime: { value: 0 }, uColor: { value: new THREE.Color(1.0, 0.78, 0.42) }, uOpacity: { value: 0.5 }, uFogDensity: { value: 0.011 } };
    var mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      vertexShader: 'varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: [
        'varying vec2 vUv; varying vec3 vWorld; uniform vec3 uColor; uniform float uTime, uOpacity, uFogDensity;',
        acesGLSL(),
        'void main(){',
        '  float edge = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159), 1.7);',
        '  float along = smoothstep(0.0, 0.1, vUv.y) * (1.0 - smoothstep(0.22, 0.82, vUv.y) * 0.97);',
        '  float streak = 0.65 + 0.35 * sin(vUv.x * 19.0 + uTime * 0.22 + vUv.y * 3.0) * sin(vUv.x * 6.0 - uTime * 0.15 + 1.0);',
        '  float dist = length(vWorld - cameraPosition);',
        '  float f = exp(-uFogDensity * uFogDensity * dist * dist * 0.55);',
        '  float a = edge * along * streak * uOpacity * f;',
        '  gl_FragColor = vec4(aces(uColor), a);',
        '}'
      ].join('\n')
    });
    var g = new THREE.Group();
    var dir = new THREE.Vector3(0.45, -0.52, 0.73).normalize(); // 햇살이 내려오는 방향
    var up = new THREE.Vector3(0, 1, 0);
    var q = new THREE.Quaternion().setFromUnitVectors(up, dir);
    var defs = [
      [-9, 26, -8, 4.2, 34], [-2, 24, -11, 3.0, 32], [4, 27, -5, 3.6, 36], [-15, 23, -2, 2.6, 30],
      [10, 25, -12, 3.2, 34], [-5, 22, 3, 2.2, 28], [1, 21, 1, 1.8, 26], [14, 26, 2, 3.0, 34],
      [-19, 24, -14, 3.0, 34], [8, 22, -18, 2.6, 32], [-11, 20, -18, 2.0, 28], [20, 24, -8, 2.4, 32],
      [-24, 24, 4, 2.4, 32], [0, 23, -22, 2.6, 34]
    ];
    defs.forEach(function (d) {
      for (var k = 0; k < 2; k++) {
        var w = d[3] * (k ? 0.82 : 1);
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
    var N = 760;
    var P = new Float32Array(N * 3), PH = new Float32Array(N), SZ = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var x = -42 + r() * 84, z = -46 + r() * 76;
      var y = terrainH(x, z) + 0.6 + r() * 20;
      P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
      PH[i] = r() * 6.283; SZ[i] = 0.025 + r() * 0.075;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(PH, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(SZ, 1));
    var u = {
      uTime: { value: 0 }, uNight: { value: 0 }, uPixel: { value: 900 },
      uColDay: { value: new THREE.Color(1.0, 0.78, 0.40) }, uColNight: { value: new THREE.Color(0.35, 0.92, 1.0) }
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
        '  float a = smoothstep(0.5, 0.0, r); a = a * a * (0.35 + 0.55 * vA);',
        '  float df = smoothstep(110.0, 20.0, vD);',
        '  vec3 col = mix(uColDay, uColNight, uNight);',
        '  gl_FragColor = vec4(aces(col * (1.35 + 1.5 * uNight)), a * df);',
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
    var N = 120;
    var P = new Float32Array(N * 3), PH = new Float32Array(N), SZ = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var x = -26 + r() * 54, z = -28 + r() * 40;
      P[i * 3] = x; P[i * 3 + 1] = terrainH(x, z) + 1.0 + r() * 7.5; P[i * 3 + 2] = z;
      PH[i] = r() * 6.283; SZ[i] = 0.10 + r() * 0.12;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(PH, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(SZ, 1));
    var u = { uTime: { value: 0 }, uNight: { value: 0 }, uPixel: { value: 900 } };
    var mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      vertexShader: [
        'attribute float aPhase, aSize; uniform float uTime, uPixel;',
        'varying float vB;',
        'void main(){',
        '  vec3 p = position;',
        '  p.x += sin(uTime * 0.9 + aPhase * 5.0) * 1.6 + sin(uTime * 0.37 + aPhase * 2.0) * 2.4;',
        '  p.y += sin(uTime * 1.3 + aPhase * 3.0) * 0.7;',
        '  p.z += cos(uTime * 0.8 + aPhase * 4.0) * 1.6;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = aSize * uPixel / max(1.0, -mv.z);',
        '  float bl = 0.5 + 0.5 * sin(uTime * 2.4 + aPhase * 30.0);',
        '  vB = pow(bl, 5.0);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uNight; varying float vB;',
        acesGLSL(),
        'void main(){',
        '  vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard;',
        '  float a = smoothstep(0.5, 0.0, r); a = a * a * (0.12 + vB) * uNight;',
        '  vec3 col = mix(vec3(0.5, 1.3, 0.55), vec3(0.85, 1.35, 1.0), vB);',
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
        '  col += uSunCol * spec * 3.2;',
        '  col += vec3(0.45, 0.7, 1.0) * uNight * 0.35 * fres;',
        '  float alpha = 0.22 + 0.68 * fres;',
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

  /* ─────────── 오프닝 클로즈업용 미세 지면 디테일 (작은 클로버·미니 버섯·조약돌) ─────────── */
  function buildMicroGround(scene, T) {
    var r = MV.rng(31415);
    var g = new THREE.Group();
    var leafMat0 = new THREE.MeshStandardMaterial({ map: T.leaf[0], alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.62, emissive: new THREE.Color(0x1a5a2c), emissiveIntensity: 0.2 });
    var leafMat1 = new THREE.MeshStandardMaterial({ map: T.leaf[1], alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.62, emissive: new THREE.Color(0x165a3a), emissiveIntensity: 0.2 });
    var pebMat = new THREE.MeshStandardMaterial({ map: T.rock, roughness: 0.9, color: 0x6a7670 });
    var capMat = new THREE.MeshStandardMaterial({ map: T.mush[1].map, emissiveMap: T.mush[1].glow, emissive: new THREE.Color(0xffb347), emissiveIntensity: 0.25, roughness: 0.5, color: 0x9fb3aa });
    var stemMat = new THREE.MeshStandardMaterial({ color: 0xd6ccb0, roughness: 0.85 });
    var dewMat = new THREE.MeshStandardMaterial({ color: 0x8fc4da, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.62, emissive: 0x2a6e8c, emissiveIntensity: 0.35 });
    /* 클로버/작은 잎 160장 — 오프닝 카메라 경로 주변 + 스폰 주변 */
    for (var i = 0; i < 190; i++) {
      var near = i < 130;
      var x = near ? (-1.6 + r() * 3.2) : (-9 + r() * 19);
      var z = near ? (6.4 + r() * 3.6) : (-6 + r() * 16);
      var sz = near ? (0.09 + r() * 0.17) : (0.14 + r() * 0.3);
      var leaf = new THREE.Mesh(new THREE.PlaneGeometry(sz * 0.72, sz, 1, 2), r() < 0.5 ? leafMat0 : leafMat1);
      leaf.position.set(x, terrainH(x, z) + sz * 0.28, z);
      leaf.rotation.x = -PI / 2 + (r() - 0.5) * 0.9;
      leaf.rotation.z = r() * PI * 2;
      g.add(leaf);
    }
    /* 미니 버섯 26 */
    var capG = new THREE.SphereGeometry(1, 10, 7, 0, PI * 2, 0, PI * 0.56);
    for (var m = 0; m < 22; m++) {
      var mx = -1.5 + r() * 3.0, mz = 6.4 + r() * 3.4;
      if (m > 14) { mx = -8 + r() * 18; mz = -5 + r() * 15; }
      var s = 0.05 + r() * 0.1;
      var st = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.28, s * 0.38, s * 1.7, 6), stemMat);
      st.position.set(mx, terrainH(mx, mz) + s * 0.85, mz); g.add(st);
      var cp = new THREE.Mesh(capG, capMat);
      cp.scale.set(s, s * 0.72, s); cp.position.set(mx, terrainH(mx, mz) + s * 1.7, mz); g.add(cp);
    }
    /* 조약돌 70 + 이슬방울 26 */
    var pebG = new THREE.IcosahedronGeometry(1, 0);
    for (var k = 0; k < 80; k++) {
      var px = -1.6 + r() * 3.2, pz = 6.4 + r() * 3.4;
      var ps = 0.025 + r() * 0.07;
      var pm = new THREE.Mesh(pebG, pebMat);
      pm.scale.set(ps * (1 + r() * 0.5), ps * 0.6, ps * (1 + r() * 0.4));
      pm.position.set(px, terrainH(px, pz) + ps * 0.25, pz);
      pm.rotation.set(r() * 3, r() * 3, r() * 3); pm.castShadow = true;
      g.add(pm);
    }
    for (var d = 0; d < 10; d++) {
      var dx = -1.5 + r() * 3.0, dz = 6.5 + r() * 3.2;
      if (Math.abs(dx) < 0.8 && dz > 6.8 && dz < 9.5) continue; // 오프닝 카메라 경로 비움
      var ds = 0.025 + r() * 0.032;
      var dm = new THREE.Mesh(new THREE.SphereGeometry(ds, 10, 8), dewMat);
      dm.scale.y = 1.25; dm.position.set(dx, terrainH(dx, dz) + ds * 1.05, dz);
      g.add(dm);
    }
    scene.add(g);
    return g;
  }

  var _moonBack = new THREE.Color();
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
    buildLogsAndTrunks(scene, T);
    var shafts = buildShafts(scene);
    var spores = buildSpores(scene);
    var fireflies = buildFireflies(scene);
    var dews = buildDewdrops(scene);

    var world = {
      sky: sky, water: water, waterfall: waterfall, grass: grass, leaves: leaves, mush: mush,
      shafts: shafts, spores: spores, fireflies: fireflies, dews: dews,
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

        water.u.uTime.value = time;
        water.u.uSunDir.value.copy(env.sunDir);
        water.u.uSunCol.value.copy(env.skySunCol);
        water.u.uNight.value = env.night;
        water.u.uSky.value.copy(env.skyMid);
        water.u.uHorizon.value.copy(env.skyHorizon);
        water.u.uDeep.value.setRGB(0.012 + 0.018 * (1 - env.night), 0.13, 0.17);
        water.u.uShallow.value.setRGB(0.05, 0.36 + 0.06 * env.day, 0.35);

        waterfall.u.uTime.value = time;
        waterfall.u.uNight.value = env.night;
        waterfall.sp1.material.opacity = 0.28 + 0.18 * (0.5 + 0.5 * Math.sin(time * 3.1));
        waterfall.sp2.material.opacity = 0.2 + 0.1 * (0.5 + 0.5 * Math.sin(time * 2.2 + 1.0));

        grass.u.uSunCol.value.copy(env.grassSunCol);
        grass.u.uSkyCol.value.copy(env.skyMid);
        grass.u.uGroundCol.value.copy(env.groundCol);
        grass.u.uFogColor.value.copy(env.fogCol);
        grass.u.uFogDensity.value = env.fogDensity;
        grass.u.uNight.value = env.night;

        var em = env.night;
        for (var k = 0; k < 3; k++) {
          mush.mats[k].emissiveIntensity = 0.1 + em * 3.1 + 0.2 * env.day;
        }
        for (var gi = 0; gi < mush.gills.length; gi++) {
          var G = mush.gills[gi];
          var pulseG = 0.8 + 0.2 * Math.sin(time * 1.1 + gi * 0.9);
          G.gill.emissiveIntensity = 0.05 + em * 0.75 * pulseG;
          G.disc.emissiveIntensity = 0.04 + em * 0.55 * pulseG;
        }
        mush.lights.forEach(function (L, i) {
          var pulse = 0.86 + 0.14 * Math.sin(time * 0.9 + L.phase);
          L.light.intensity = L.base * (0.04 + 0.96 * em) * pulse;
        });
        mush.sprites.forEach(function (sp, i) {
          sp.material.opacity = em * (0.36 + 0.1 * Math.sin(time * 1.1 + i * 1.7));
        });

        shafts.u.uTime.value = time;
        shafts.u.uColor.value.copy(env.sunCol).multiplyScalar(0.85);
        shafts.u.uOpacity.value = env.day * 0.30 + em * 0.03;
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
      }
    };
    return world;
  };
})();
