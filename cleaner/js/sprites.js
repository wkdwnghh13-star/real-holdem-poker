/* CLEANER v0.2 — 실제 생성 이미지 에셋 로더·조립 (메이드·행인·쓰레기·아이콘·배경)
   tools/v02_assets.py 가 만든 web/assets/*.png (픽셀아트 해상도, 투명 알파) 를 읽어
   게임이 쓰는 스프라이트 묶음을 만든다. 좌우 반전본·피격용 흰 실루엣도 여기서 만든다. */
(function (global) {
  'use strict';

  const ASSETS = {
    maid_idle: 'assets/maid_idle.png',
    maid_swing: 'assets/maid_swing.png',
    enemy_worker: 'assets/enemy_worker.png',
    enemy_hoodie: 'assets/enemy_hoodie.png',
    enemy_civil: 'assets/enemy_civil.png',
    enemy_biker: 'assets/enemy_biker.png',
    prop_bag: 'assets/prop_bag.png',
    prop_can: 'assets/prop_can.png',
    prop_box: 'assets/prop_box.png',
    icon_broom: 'assets/icon_broom.png',
    icon_tornado: 'assets/icon_tornado.png',
    portrait: 'assets/portrait.png',
    tornado: 'assets/tornado.png',
    bg_park: 'assets/bg_park.png',
    bg_street: 'assets/bg_street.png',
    bulldozer: 'assets/bulldozer.png'
  };

  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  function flipH(src) {
    const c = mk(src.width, src.height), g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.translate(src.width, 0); g.scale(-1, 1); g.drawImage(src, 0, 0);
    return c;
  }

  function silhouette(src, color) {
    color = color || '#ffffff';
    const c = mk(src.width, src.height), g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  /* 모든 에셋 이미지를 병렬로 불러온다 (실패해도 나머지로 계속) */
  function loadAll(cb) {
    const out = {};
    const keys = Object.keys(ASSETS);
    let left = keys.length, done = false;
    function finish() { if (!done) { done = true; cb(out); } }
    keys.forEach(function (k) {
      const im = new Image();
      im.onload = function () { out[k] = im; if (--left <= 0) finish(); };
      im.onerror = function () { out[k] = null; if (--left <= 0) finish(); };
      im.src = ASSETS[k];
    });
    if (keys.length === 0) finish();
    setTimeout(finish, 9000);
  }

  function ped(img, opt) {
    opt = opt || {};
    if (!img) return null;
    const l = flipH(img);
    return {
      right: img, left: l, w: img.width, h: img.height,
      sil: silhouette(img), silL: silhouette(l),
      ax: opt.ax != null ? opt.ax : Math.round(img.width / 2),
      ay: opt.ay != null ? opt.ay : img.height - 1
    };
  }

  function build(imgs) {
    const S = { img: imgs };
    const I = imgs || {};

    // ── 메이드 청소부 (플레이어): 대기 + 빗자루 휘두르기 2포즈
    const idle = I.maid_idle, swing = I.maid_swing;
    S.maid = {
      idle: idle, idleL: idle ? flipH(idle) : null,
      swing: swing, swingL: swing ? flipH(swing) : null,
      sil: idle ? silhouette(idle) : null, silL: idle ? silhouette(flipH(idle)) : null,
      ax: idle ? Math.round(idle.width * 0.58) : 20, ay: idle ? idle.height - 1 : 69,
      sax: swing ? Math.round(swing.width * 0.36) : 25, say: swing ? swing.height - 1 : 63
    };

    // ── 행인 스프라이트 (4종) — 좌우 반전 공통
    const P = {
      worker: ped(I.enemy_worker, { ay: I.enemy_worker ? I.enemy_worker.height - 2 : 52 }),
      hoodie: ped(I.enemy_hoodie, { ay: I.enemy_hoodie ? I.enemy_hoodie.height - 2 : 52 }),
      civil: ped(I.enemy_civil, { ay: I.enemy_civil ? I.enemy_civil.height - 2 : 52 }),
      biker: ped(I.enemy_biker, { ax: I.enemy_biker ? Math.round(I.enemy_biker.width * 0.52) : 40, ay: I.enemy_biker ? I.enemy_biker.height - 4 : 65 })
    };
    S.peds = P;
    // 지역별 스폰 표 — 키마다 어떤 스프라이트를 쓰는지
    S.enemies = {
      park: { student: P.worker, litterer: P.civil, drunk: P.hoodie, cyclist: P.biker, vandal: P.hoodie, thug: P.hoodie, lady: P.civil },
      street: { student: P.worker, litterer: P.civil, drunk: P.hoodie, flyer: P.worker, pee: P.hoodie, biker: P.biker, biker2: P.biker, lady: P.civil }
    };

    // ── 쓰레기 소품 3종 (봉투·캔·상자)
    S.trash = { bag: I.prop_bag, can: I.prop_can, box: I.prop_box };

    // ── 아이콘·초상화·토네이도·불도저
    S.icons = { broom: I.icon_broom, tornado: I.icon_tornado, dozer: I.bulldozer };
    S.portrait = I.portrait;
    S.tornadoTex = I.tornado;
    S.dozer = I.bulldozer;
    S.coin = makeCoin();
    return S;
  }

  /* 금화 픽셀아트 (16×16) — 동전 픽업용. 원형으로 반짝이는 금화를 픽셀별로 계산해 그린다 */
  function makeCoin() {
    const c = mk(16, 16), g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = x - 7.5, dy = y - 7.5, rr = Math.hypot(dx, dy);
      let col = null;
      if (rr <= 7.6) {
        if (rr > 6.5) col = '#8a5210';
        else if (rr > 5.5) col = (dy < -1 ? '#fff0a0' : '#ffd24a');
        else if (rr > 4.3) col = '#f2a520';
        else if (rr > 3.4) col = '#ffe27a';
        else if (Math.abs(dx) < 1.3 && Math.abs(dy) < 3.0) col = '#d88e16';
        else col = '#ffd24a';
        if (rr < 6.4 && dx < -1.5 && dy < -2.5) col = '#fffbe0';
      }
      if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); }
    }
    return c;
  }

  global.CLEANERSprites = {
    loadAll: loadAll, build: build, silhouette: silhouette, flipH: flipH,
    mk: mk, ASSETS: ASSETS
  };
})(window);
