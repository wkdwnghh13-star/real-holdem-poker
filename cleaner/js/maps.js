/* CLEANER v0.2 — 배경 이미지 맵 2종 (중앙 공원 · 번화가).
   생성 이미지(tools/v02_assets.py → assets/bg_park.png / bg_street.png, 360×640 픽셀아트)를
   그대로 한 화면(360×640)에 깔고, 걷는 범위(bounds)·충돌(분수)·행인 통행 레인(lanes)만 정의한다. */
(function (global) {
  'use strict';
  const W = 360, H = 640;

  function makeGround(img) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    if (img) g.drawImage(img, 0, 0, W, H);
    return c;
  }

  function buildPark(S) {
    return {
      key: 'park', name: '중앙 공원', W: W, H: H,
      ground: makeGround(S.img && S.img.bg_park),
      props: [],
      circles: [{ x: 181, y: 478, r: 24 }],     // 광장 분수
      rects: [],
      bounds: { x0: 14, y0: 300, x1: 346, y1: 616 },
      spawn: { x: 180, y: 516 },
      // 행인이 걸어 다니는 가로 레인 (공원 광장 — 분수 좌우로 비켜 지나간다)
      lanes: [
        { y: 336, bike: false }, { y: 366, bike: false }, { y: 398, bike: false },
        { y: 430, bike: false }, { y: 530, bike: false }, { y: 562, bike: false },
        { y: 596, bike: false }, { y: 414, bike: true }
      ],
      enemyKeys: ['student', 'litterer', 'drunk', 'cyclist', 'vandal', 'thug', 'lady']
    };
  }

  function buildStreet(S) {
    return {
      key: 'street', name: '번화가', W: W, H: H,
      ground: makeGround(S.img && S.img.bg_street),
      props: [],
      circles: [],
      rects: [],
      bounds: { x0: 14, y0: 152, x1: 346, y1: 528 },
      spawn: { x: 180, y: 340 },
      lanes: [
        { y: 166, bike: false }, { y: 194, bike: false },
        { y: 236, bike: false }, { y: 272, bike: false }, { y: 306, bike: true },
        { y: 340, bike: false }, { y: 376, bike: true }, { y: 408, bike: false },
        { y: 444, bike: false }, { y: 478, bike: false }, { y: 510, bike: false }
      ],
      enemyKeys: ['student', 'litterer', 'drunk', 'flyer', 'pee', 'biker', 'biker2', 'lady']
    };
  }

  function build(S) {
    return { park: buildPark(S), street: buildStreet(S) };
  }

  global.CLEANERMaps = { build: build };
})(window);
