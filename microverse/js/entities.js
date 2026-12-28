/* MICROVERSE — 플레이어·개미·채집물·문명 흔적·물방울 연출 */
(function () {
  'use strict';
  var MV = (window.MV = window.MV || {});
  var PI = Math.PI;

  function std(color, rough, metal, emissive, emI) {
    return new THREE.MeshStandardMaterial({
      color: color, roughness: rough === undefined ? 0.75 : rough, metalness: metal || 0,
      emissive: emissive || 0x000000, emissiveIntensity: emI || 0
    });
  }

  /* ─────────── 플레이어 (작은 탐험가) ─────────── */
  MV.createPlayer = function (scene) {
    var g = new THREE.Group();
    var jacket = std(0xd08a32, 0.72, 0.0, 0x3a2208, 0.25);
    var pants = std(0x1e5a5e, 0.8, 0.0, 0x06201f, 0.2);
    var boot = std(0x2e2118, 0.85);
    var skin = std(0xe9b98d, 0.65);
    var hair = std(0x34241a, 0.8);
    var pack = std(0x2b7a72, 0.7, 0.0, 0x0a2e2a, 0.3);
    var strap = std(0x3a2a1c, 0.8);
    var cream = std(0xd9c8a2, 0.9);
    var lens = std(0x3a2a1c, 0.3, 0.3, 0x4fdcff, 2.2);
    var lampMat = std(0xffd27a, 0.4, 0.0, 0xffb347, 3.2);

    /* 몸통 */
    var body = new THREE.Group(); g.add(body);
    var torso = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 14), jacket);
    torso.scale.set(1.0, 1.26, 0.78); torso.position.y = 1.13; torso.castShadow = true; body.add(torso);
    var belt = new THREE.Mesh(new THREE.CylinderGeometry(0.248, 0.255, 0.07, 16), strap);
    belt.position.y = 0.885; belt.scale.z = 0.8; belt.castShadow = true; body.add(belt);
    var pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), pants);
    pelvis.scale.set(1.05, 0.7, 0.82); pelvis.position.y = 0.83; pelvis.castShadow = true; body.add(pelvis);

    /* 머리 */
    var headG = new THREE.Group(); headG.position.y = 1.62; body.add(headG);
    var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 10), skin);
    neck.position.y = -0.1; headG.add(neck);
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 18, 14), skin);
    head.castShadow = true; headG.add(head);
    var hairM = new THREE.Mesh(new THREE.SphereGeometry(0.198, 18, 12, 0, PI * 2, 0, PI * 0.58), hair);
    hairM.position.set(0, 0.015, 0.015); hairM.rotation.x = -0.22; hairM.castShadow = true; headG.add(hairM);
    /* 고글 */
    var strapM = new THREE.Mesh(new THREE.CylinderGeometry(0.192, 0.192, 0.045, 18, 1, true), strap);
    strapM.position.y = 0.035; strapM.rotation.x = 0.08; headG.add(strapM);
    [-0.072, 0.072].forEach(function (x) {
      var rim = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.03, 14), std(0x6a5a44, 0.4, 0.5));
      rim.rotation.x = PI / 2; rim.position.set(x, 0.035, -0.165); headG.add(rim);
      var glass = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.034, 14), lens);
      glass.rotation.x = PI / 2; glass.position.set(x, 0.035, -0.171); headG.add(glass);
    });

    /* 팔 */
    var armL = new THREE.Group(), armR = new THREE.Group();
    armL.position.set(-0.295, 1.37, 0); armR.position.set(0.295, 1.37, 0);
    [armL, armR].forEach(function (a, i) {
      var s = i ? 1 : -1;
      var up = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.56, 10), jacket);
      up.position.y = -0.27; up.castShadow = true; a.add(up);
      var cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.07, 10), strap);
      cuff.position.y = -0.52; a.add(cuff);
      var hand = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), skin);
      hand.position.y = -0.6; hand.castShadow = true; a.add(hand);
      a.rotation.z = s * 0.12;
      body.add(a);
    });

    /* 다리 */
    var legL = new THREE.Group(), legR = new THREE.Group();
    legL.position.set(-0.112, 0.86, 0); legR.position.set(0.112, 0.86, 0);
    [legL, legR].forEach(function (l) {
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.075, 0.7, 10), pants);
      leg.position.y = -0.35; leg.castShadow = true; l.add(leg);
      var bt = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.13, 0.27), boot);
      bt.position.set(0, -0.72, -0.045); bt.castShadow = true; l.add(bt);
      body.add(l);
    });

    /* 배낭 + 랜턴 */
    var backpack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.24), pack);
    backpack.position.set(0, 1.18, 0.27); backpack.castShadow = true; body.add(backpack);
    var flap = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.26), strap);
    flap.position.set(0, 1.34, 0.27); flap.castShadow = true; body.add(flap);
    var bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.44, 12), cream);
    bedroll.rotation.z = PI / 2; bedroll.position.set(0, 1.5, 0.27); bedroll.castShadow = true; body.add(bedroll);
    var lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), strap);
    lampArm.rotation.z = PI / 2; lampArm.position.set(0.25, 1.46, 0.28); body.add(lampArm);
    var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), lampMat);
    lamp.position.set(0.42, 1.32, 0.28); body.add(lamp);
    var lampCap = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.07, 10), strap);
    lampCap.position.set(0.42, 1.39, 0.28); body.add(lampCap);
    var lampLight = new THREE.PointLight(0xffb45a, 1.2, 11, 1.7);
    lampLight.position.set(0.42, 1.32, 0.32); body.add(lampLight);

    g.traverse(function (o) { if (o.isMesh) o.receiveShadow = false; });
    scene.add(g);
    return {
      group: g, body: body, headG: headG, legL: legL, legR: legR, armL: armL, armR: armR,
      lamp: lamp, lampMat: lampMat, lampLight: lampLight, head: head
    };
  };

  /* ─────────── 개미 (로컬 +z가 머리쪽) ─────────── */
  MV.createAnt = function (scene, S, tint) {
    var g = new THREE.Group();
    /* AI 키틴질 텍스처(알베도+노멀+러프니스): 광택 있는 적갈색 갑각 */
    var chitin = new THREE.MeshStandardMaterial({ color: 0x6a442c, roughness: 0.42, metalness: 0.12, envMapIntensity: 1.25 });
    var chitin2 = new THREE.MeshStandardMaterial({ color: 0x4e3220, roughness: 0.5, metalness: 0.1, envMapIntensity: 1.15 });
    MV.applyAI(chitin, 'chitin', { repeat: [1.1, 0.9], normalScale: 0.85, roughMul: 1.25, color: 0xc79a78, envI: 0.32 });
    MV.applyAI(chitin2, 'chitin', { repeat: [1.0, 1.4], normalScale: 0.8, roughMul: 1.4, color: 0x8a6a52, envI: 0.28 });
    var eye = std(0x050505, 0.1, 0.6, 0x224455, 0.6);
    var model = new THREE.Group(); g.add(model);

    function blob(geo, rx, ry, rz, x, y, z, mat) {
      var m = new THREE.Mesh(geo, mat);
      m.scale.set(rx, ry, rz); m.position.set(x, y, z); m.castShadow = true; model.add(m); return m;
    }
    var sph = new THREE.SphereGeometry(1, 18, 12);
    blob(sph, 0.40, 0.34, 0.56, 0, 0.52, -0.62, chitin);       // 배
    blob(sph, 0.13, 0.12, 0.16, 0, 0.48, -0.13, chitin2);      // 허리
    blob(sph, 0.30, 0.26, 0.36, 0, 0.48, 0.15, chitin);        // 가슴
    blob(sph, 0.30, 0.27, 0.29, 0, 0.51, 0.54, chitin);        // 머리
    blob(sph, 0.065, 0.06, 0.07, 0.21, 0.59, 0.66, eye);
    blob(sph, 0.065, 0.06, 0.07, -0.21, 0.59, 0.66, eye);
    /* 집게턱 */
    var mands = [];
    [-1, 1].forEach(function (s) {
      var m = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.32, 8), chitin2);
      m.rotation.x = PI / 2; m.rotation.z = s * 0.55;
      m.position.set(s * 0.13, 0.42, 0.84); m.castShadow = true; model.add(m); mands.push(m);
    });
    /* 더듬이 */
    var ants = [];
    [-1, 1].forEach(function (s) {
      var base = new THREE.Group(); base.position.set(s * 0.1, 0.69, 0.68); model.add(base);
      var seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.022, 0.52, 6), chitin2);
      seg1.position.y = 0.26; base.add(seg1);
      base.rotation.x = 0.95; base.rotation.z = s * 0.35;
      var elbow = new THREE.Group(); elbow.position.y = 0.52; base.add(elbow);
      var seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.44, 6), chitin2);
      seg2.position.y = 0.22; elbow.add(seg2);
      elbow.rotation.x = 0.85;
      ants.push({ base: base, elbow: elbow, side: s });
    });
    /* 다리 6개 (삼각대 보행: 0,3,4 / 1,2,5) */
    var legs = [];
    var zs = [0.3, 0.11, -0.12];
    for (var i = 0; i < 6; i++) {
      var s = i < 3 ? 1 : -1, k = i % 3;
      var hip = new THREE.Group(); hip.position.set(s * 0.23, 0.42, zs[k]); model.add(hip);
      var upper = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.042, 0.60, 7), chitin2);
      upper.position.y = -0.30; upper.castShadow = true; hip.add(upper);
      var knee = new THREE.Group(); knee.position.y = -0.60; hip.add(knee);
      var lower = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.030, 0.74, 7), chitin2);
      lower.position.y = -0.37; lower.castShadow = true; knee.add(lower);
      var foot = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.10, 5), chitin2);
      foot.rotation.x = PI; foot.position.y = -0.78; knee.add(foot);
      hip.rotation.z = s * 1.0;
      knee.rotation.z = s * -0.42;
      legs.push({ hip: hip, knee: knee, side: s, phase: (i === 0 || i === 3 || i === 4) ? 0 : PI, baseKnee: s * -0.42 });
    }
    g.scale.setScalar(S);
    /* 접지 그림자(발밑 소프트 블롭) */
    if (MV.shadowTex) {
      var shMat = new THREE.MeshBasicMaterial({ map: MV.shadowTex, transparent: true, opacity: 0.5, depthWrite: false, color: 0x000000 });
      var sh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.5), shMat);
      sh.rotation.x = -PI / 2;
      sh.position.set(0, -0.42, -0.12);
      sh.renderOrder = 1;
      g.add(sh);
    }
    scene.add(g);
    var api = {
      group: g, model: model, S: S, legs: legs, antennae: ants, mandibles: mands,
      /* 다리·더듬이·몸통 흔들림. phase는 보행 위상(라디안) */
      update: function (phase, t) {
        for (var i = 0; i < legs.length; i++) {
          var L = legs[i];
          var a = phase + L.phase;
          L.hip.rotation.y = Math.sin(a) * 0.32;
          L.knee.rotation.z = L.baseKnee + (L.side > 0 ? 1 : -1) * Math.max(0, Math.sin(a + PI * 0.5)) * 0.3;
        }
        for (var j = 0; j < ants.length; j++) {
          var A = ants[j];
          A.base.rotation.x = 0.95 + Math.sin(t * 2.6 + j * 2.0) * 0.16;
          A.elbow.rotation.x = 0.85 + Math.sin(t * 3.1 + j * 1.3) * 0.22;
        }
        for (var m = 0; m < mands.length; m++) {
          mands[m].rotation.z = (m ? 1 : -1) * (0.55 + Math.sin(t * 5.0) * 0.14);
        }
        model.position.y = Math.abs(Math.sin(phase)) * 0.02;
        model.rotation.z = Math.sin(phase) * 0.012;
      }
    };
    api.update(0, 0);
    return api;
  };

  /* ─────────── 채집물 6종 메타 ─────────── */
  MV.COLLECTIBLES = [
    { id: 'moss', name: '이끼 잎', icon: '🌿', color: 0x58c95a, hunger: 9, thirst: 0, desc: '이끼 숲 바닥에서 자라는 부드러운 이끼. 씹으면 은은한 단맛이 돈다.' },
    { id: 'grass', name: '풀잎', icon: '🍃', color: 0x86e05a, hunger: 5, thirst: 3, desc: '이슬을 머금은 어린 풀잎. 수분이 조금 있다.' },
    { id: 'mushroom', name: '발광 버섯', icon: '🍄', color: 0x4fe4ff, hunger: 16, thirst: 8, desc: '밤이 되면 청록빛으로 빛나는 버섯. 배를 든든히 채워 준다.' },
    { id: 'dew', name: '이슬', icon: '💧', color: 0x7fd8ff, hunger: 2, thirst: 32, desc: '잎 끝에 맺힌 거대한 이슬. 목마름을 크게 달래 준다.' },
    { id: 'bark', name: '나무껍질', icon: '🪵', color: 0xbf9256, hunger: 6, thirst: 0, desc: '떨어진 통나무에서 벗겨진 껍질. 질기지만 배는 찬다.' },
    { id: 'sap', name: '수액', icon: '🍯', color: 0xffb347, hunger: 12, thirst: 10, desc: '나무에서 흘러내린 황금빛 수액. 달고 기운이 난다.' }
  ];
  MV.ITEM_BY_ID = {};
  MV.COLLECTIBLES.forEach(function (c, i) { c.index = i; MV.ITEM_BY_ID[c.id] = c; });

  /* 채집물 배치: [type, x, z] */
  MV.ITEM_SPAWNS = [
    ['moss', 0.5, 3.55], ['moss', 3.6, 5.4], ['moss', -7.8, 4.4], ['moss', -8.4, -10.8],
    ['grass', -2.8, 4.6], ['grass', 6.6, 6.8], ['grass', 12.4, -0.5],
    ['mushroom', 4.6, 2.6], ['mushroom', 10.6, -3.6], ['mushroom', -6.1, -2.2],
    ['dew', -5.2, -0.6], ['dew', 3.1, -4.2], ['dew', -8.2, -12.6],
    ['bark', 7.4, -5.2], ['bark', -4.2, 8.4],
    ['sap', 2.2, -8.0], ['sap', 12.2, 1.8]
  ];

  /* ─────────── 채집물 메시 ─────────── */
  MV.createCollectible = function (scene, T, def) {
    var g = new THREE.Group();
    var m;
    if (def.id === 'moss') {
      var mm = std(0x3f9a48, 0.85, 0, 0x123f1c, 0.7);
      for (var i = 0; i < 4; i++) {
        m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16 + (i % 2) * 0.06, 1), mm);
        m.position.set(Math.cos(i * 1.7) * 0.13, 0.05 + (i % 2) * 0.07, Math.sin(i * 1.7) * 0.13);
        m.scale.y = 0.62; m.castShadow = true; g.add(m);
      }
    } else if (def.id === 'grass') {
      var gm = std(0x7ed957, 0.6, 0, 0x1e4a12, 0.55);
      for (var j = 0; j < 3; j++) {
        m = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.55, 5), gm);
        m.position.set((j - 1) * 0.11, 0.27, 0);
        m.rotation.z = (j - 1) * 0.28; m.castShadow = true; g.add(m);
      }
    } else if (def.id === 'mushroom') {
      var cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10, 0, PI * 2, 0, PI * 0.55), std(0x4fd8d0, 0.45, 0, 0x2fd0e0, 1.6));
      cap.position.y = 0.34; cap.scale.y = 0.78; cap.castShadow = true; g.add(cap);
      var st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.3, 8), std(0xe8dcc0, 0.8));
      st.position.y = 0.15; g.add(st);
    } else if (def.id === 'dew') {
      m = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 13), new THREE.MeshStandardMaterial({ color: 0x9fe4ff, roughness: 0.05, metalness: 0.15, transparent: true, opacity: 0.82, emissive: 0x2a86b0, emissiveIntensity: 0.9 }));
      m.position.y = 0.2; g.add(m);
    } else if (def.id === 'bark') {
      m = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.24), new THREE.MeshStandardMaterial({ map: T.bark, roughness: 0.9, color: 0xc8a070, emissive: 0x2a1a08, emissiveIntensity: 0.4 }));
      m.position.y = 0.14; m.rotation.y = 0.5; m.castShadow = true; g.add(m);
    } else if (def.id === 'sap') {
      m = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffb347, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.9, emissive: 0xc26a10, emissiveIntensity: 1.1 }));
      m.position.y = 0.19; m.scale.y = 1.25; g.add(m);
    }
    /* 반짝임 후광 */
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: def.color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.set(0.95, 0.95, 1); sp.position.y = 0.24; g.add(sp);
    scene.add(g);
    return { group: g, sprite: sp };
  };

  /* ─────────── 문명의 흔적 2종 ─────────── */
  MV.RELICS = [
    {
      id: 'glass', name: '유리 조각', x: 11.6, z: -9.6, color: 0x7fffd4,
      text: '인간 문명의 흔적 1 / 2 — 유리 조각',
      sub: '"우리보다 먼저 이 숲에 떨어진 자들의 창문 조각. 손톱만 한 크기가 사람 하나만 했다…"'
    },
    {
      id: 'toy', name: '장난감 조각', x: -18.6, z: -13.2, color: 0xff7a5a,
      text: '인간 문명의 흔적 2 / 2 — 장난감 조각',
      sub: '"빨간 도색이 벗겨진 작은 병사. 누군가의 주머니에서 떨어진 채 이끼에 반쯤 묻혀 있다."'
    }
  ];
  MV.createRelic = function (scene, T, def) {
    var g = new THREE.Group();
    if (def.id === 'glass') {
      var gm = new THREE.MeshStandardMaterial({ map: T.glass, color: 0xbffff0, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85, emissive: 0x2fd6a0, emissiveIntensity: 1.3, flatShading: true });
      var shard = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.62, 4), gm);
      shard.position.y = 0.4; shard.rotation.y = 0.6; shard.scale.z = 0.35; g.add(shard);
      var shard2 = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.4, 4), gm);
      shard2.position.set(0.16, 0.24, 0.06); shard2.rotation.z = -0.5; g.add(shard2);
    } else {
      var red = std(0xd43a2c, 0.35, 0.1, 0x5a1008, 0.7);
      var yel = std(0xe8c23a, 0.4, 0.1, 0x4a3a08, 0.6);
      var blu = std(0x2a5a9a, 0.4, 0.1, 0x0a2040, 0.6);
      var torso = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.14), red); torso.position.y = 0.40; g.add(torso);
      var hd = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), yel); hd.position.y = 0.6; g.add(hd);
      var hat = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.09, 10), blu); hat.position.y = 0.69; g.add(hat);
      var legA = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.1), blu); legA.position.set(-0.06, 0.13, 0); g.add(legA);
      var armA = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.08), red); armA.position.set(0.15, 0.4, 0); armA.rotation.z = 0.35; g.add(armA);
      g.rotation.z = 0.45; g.rotation.x = -0.25;
    }
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: def.color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.set(1.8, 1.8, 1); sp.position.y = 0.4; g.add(sp);
    scene.add(g);
    return { group: g, sprite: sp };
  };

  /* ─────────── 시네마틱 물방울 낙하 + 물결 링 ─────────── */
  MV.createSplashes = function (scene) {
    var list = [];
    var defs = [
      { x: 0.02, z: 8.85, t0: 0.42, dropH: 2.6 },
      { x: 0.5, z: 8.15, t0: 1.05, dropH: 2.2 },
      { x: -0.42, z: 7.55, t0: 1.75, dropH: 2.0 },
      { x: 0.16, z: 7.1, t0: 2.4, dropH: 2.4 }
    ];
    var glow = MV.getTextures().glow;
    defs.forEach(function (d) {
      var gy = MV.terrainH(d.x, d.z) + 0.035;
      var ring = new THREE.Mesh(new THREE.RingGeometry(0.455, 0.5, 44), new THREE.MeshBasicMaterial({ color: 0x9fe2f5, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      ring.rotation.x = -PI / 2; ring.position.set(d.x, gy, d.z); scene.add(ring);
      var ring2 = ring.clone(); ring2.material = ring.material.clone(); ring2.position.y = gy + 0.004; scene.add(ring2);
      var drop = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), new THREE.MeshStandardMaterial({ color: 0xbfe9f7, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85, emissive: 0x5aa8c8, emissiveIntensity: 1.1 }));
      drop.scale.y = 1.5; scene.add(drop);
      var flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0x9fdcf2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      flash.position.set(d.x, gy + 0.18, d.z); flash.scale.set(0.7, 0.7, 1); scene.add(flash);
      list.push({ def: d, ring: ring, ring2: ring2, drop: drop, flash: flash, gy: gy });
    });
    return {
      list: list,
      setTime: function (t) {
        list.forEach(function (s) {
          var dt = t - s.def.t0;
          var fallT = 0.38;
          if (dt < 0 && dt > -fallT) {
            var k = 1 + dt / fallT; // 0→1 낙하
            s.drop.visible = true;
            s.drop.position.set(s.def.x, s.gy + s.def.dropH * (1 - k * k) + 0.08, s.def.z);
            s.drop.material.opacity = 0.9;
          } else { s.drop.visible = false; }
          if (dt >= 0 && dt < 1.5) {
            var p = dt / 1.5;
            var sc = 0.25 + p * 2.6;
            s.ring.scale.set(sc, sc, sc); s.ring.material.opacity = Math.max(0, 1 - p) * 0.42;
            var sc2 = 0.15 + Math.max(0, dt - 0.12) / 1.3 * 2.0;
            s.ring2.scale.set(sc2, sc2, sc2); s.ring2.material.opacity = Math.max(0, 1 - Math.max(0, dt - 0.12) / 1.3) * 0.24;
            var fp = dt / 0.4;
            s.flash.material.opacity = Math.max(0, 1 - fp) * 0.55;
            var fs = 0.4 + fp * 0.9; s.flash.scale.set(fs, fs, 1);
          } else {
            s.ring.material.opacity = 0; s.ring2.material.opacity = 0; s.flash.material.opacity = 0;
          }
        });
      }
    };
  };
})();
