/* CLEANER v0.1 — 부트스트랩: 캔버스 스케일·부팅·고정 루프·입력 연결 */
(function (global) {
  'use strict';
  const W = 360, H = 640;
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d', { alpha: false });
  canvas.width = W; canvas.height = H;
  ctx.imageSmoothingEnabled = false;

  function resize() {
    const vw = global.innerWidth || W, vh = global.innerHeight || H;
    const scale = Math.min(vw / W, vh / H);
    const cw = Math.floor(W * scale), ch = Math.floor(H * scale);
    canvas.style.width = cw + 'px';
    canvas.style.height = ch + 'px';
    canvas.style.left = Math.floor((vw - cw) / 2) + 'px';
    canvas.style.top = Math.floor((vh - ch) / 2) + 'px';
  }
  global.addEventListener('resize', resize);
  resize();

  /* 캔버스 밖(검은 레터박스) 터치도 캔버스 좌표계로 연장해 매핑한다 (클램프하지 않음) */
  function logicalPos(ev) {
    const r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H };
  }

  /* ---------------------------------------------------------------- 부팅 */
  const G = global.CLEANER.state;
  global.PixelFont.load();
  G.S = global.CLEANERSprites.build();
  // 메이드 흰색 실루엣 (피격 플래시)
  G.S.maidSil = {};
  ['down', 'up', 'left', 'right'].forEach(function (d) {
    G.S.maidSil[d] = global.CLEANERSprites.silhouette(G.S.maid[d][0]);
  });
  G.maps = global.CLEANERMaps.build(G.S);
  const bimg = new Image();
  bimg.onload = function () { G.dozerImg = bimg; };
  bimg.onerror = function () { G.dozerImg = null; };
  bimg.src = 'assets/bulldozer.png';
  if (bimg.complete && bimg.naturalWidth) G.dozerImg = bimg;

  /* ---------------------------------------------------------------- 입력: 포인터 */
  function onDown(ev) {
    if (ev.button != null && ev.button > 0) return;
    if (ev.preventDefault) ev.preventDefault();
    if (global.CLEANERA) global.CLEANERA.unlock();
    const p = logicalPos(ev);
    const id = (ev.pointerId != null) ? ev.pointerId : 'p' + (ev.button || 0);
    global.CLEANER.pointerDown(id, p.x, p.y);
  }
  function onMove(ev) {
    if (ev.preventDefault) ev.preventDefault();
    const p = logicalPos(ev);
    const id = (ev.pointerId != null) ? ev.pointerId : 'p' + (ev.button || 0);
    global.CLEANER.pointerMove(id, p.x, p.y);
  }
  function onUp(ev) {
    const id = (ev.pointerId != null) ? ev.pointerId : 'p' + (ev.button || 0);
    global.CLEANER.pointerUp(id);
  }
  document.addEventListener('pointerdown', onDown, { passive: false });
  document.addEventListener('pointermove', onMove, { passive: false });
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onUp);
  global.addEventListener('blur', function () { global.CLEANER.pointerCancelAll(); });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* ---------------------------------------------------------------- 입력: 키보드 */
  document.addEventListener('keydown', function (ev) {
    if (global.CLEANERA) global.CLEANERA.unlock();
    global.CLEANER.keyDown(ev.code, ev);
  });
  document.addEventListener('keyup', function (ev) {
    global.CLEANER.keyUp(ev.code);
  });

  /* ---------------------------------------------------------------- 루프 */
  let last = performance.now();
  let fpsAcc = 0, fpsN = 0, fpsVal = 0;
  global.CLEANER.fps = function () { return fpsVal; };
  global.CLEANER.frameCount = 0;

  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    // fps 측정
    if (dt > 0) { fpsAcc += dt; fpsN++; if (fpsAcc >= 0.5) { fpsVal = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; } }

    if (G.phase === 'boot') {
      if (global.PixelFont.isReady() && G.dozerImg) {
        G.phase = 'home';
        G.ready = true;
      }
    }
    if (!G.frozen) global.CLEANER.update(dt);
    global.CLEANERRender.render(ctx, G);
    global.CLEANER.frameCount++;
    global.requestAnimationFrame(frame);
  }
  global.requestAnimationFrame(frame);
})(window);
