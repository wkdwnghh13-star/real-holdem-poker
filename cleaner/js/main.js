/* CLEANER v0.2 — 부트스트랩: 고해상도 캔버스(기기 DPR 배) · 에셋 선로딩 · 입력 연결 · rAF 루프 */
(function (global) {
  'use strict';
  const W = 360, H = 640;
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d', { alpha: false });
  // 기기 해상도에 맞춘 내부 렌더 해상도 (최대 3배) — 논리 좌표는 그대로 360×640
  const RS = Math.max(1, Math.min(3, Math.round(global.devicePixelRatio || 1)));
  canvas.width = W * RS; canvas.height = H * RS;
  global.CLEANER_RS = RS;
  global.PixelFont.setScale(RS);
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

  function logicalPos(ev) {
    const r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H };
  }

  /* ---------------------------------------------------------------- 부팅: 폰트 + 이미지 에셋 */
  const G = global.CLEANER.state;
  let fontOk = false, artOk = false, imgs = null;
  function tryReady() {
    if (!fontOk || !artOk || G.S) return;
    G.S = global.CLEANERSprites.build(imgs);
    G.maps = global.CLEANERMaps.build(G.S);
    G.phase = 'home';
    G.ready = true;
  }
  global.PixelFont.load(function () { fontOk = true; tryReady(); });
  global.CLEANERSprites.loadAll(function (out) { imgs = out; artOk = true; tryReady(); });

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
    if (dt > 0) { fpsAcc += dt; fpsN++; if (fpsAcc >= 0.5) { fpsVal = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; } }

    if (G.phase === 'boot') {
      tryReady();
    }
    if (G.S && !G.frozen) global.CLEANER.update(dt);
    if (G.S) global.CLEANERRender.render(ctx, G, RS);
    global.CLEANER.frameCount++;
    global.requestAnimationFrame(frame);
  }
  global.requestAnimationFrame(frame);
})(window);
