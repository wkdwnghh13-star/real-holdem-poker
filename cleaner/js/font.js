/* CLEANER v0.1 — Neo둥근모(NeoDGM) 픽셀 폰트 렌더러.
   16px 설계 격자로 오프스크린에 한 번 그리고 캐시한 뒤 정수배(NEAREST)로 blit.
   · scale: 글리프 1px 이 차지하는 논리 px (1 = 한글 13px, 2 = 26px, 3 = 39px …)
   · grad: [위, 가운데, 아래] 색이면 세로 그라데이션(데미지 숫자·배너용)
   · outline: 1글리프px 외곽선, shadow: 1글리프px 그림자 */
(function (global) {
  'use strict';
  const FAMILY = 'NeoDGM';
  const BASE = 16;
  const CAP_TOP = 2;      // em top → 라틴 대문자 윗줄
  const MARGIN = 3;
  const EM_H = 16;
  const CV_H = EM_H + MARGIN * 2;

  let loaded = false;
  let loadStarted = false;
  const cache = new Map();
  const widthCache = new Map();
  const mctx = document.createElement('canvas').getContext('2d');

  function fspec() { return BASE + 'px "' + FAMILY + '", monospace'; }

  function measureFontPx(str, spacing) {
    spacing = spacing || 0;
    const key = str + '\u0001' + spacing;
    const hit = widthCache.get(key);
    if (hit != null) return hit;
    mctx.font = fspec();
    let w;
    if (!spacing) w = mctx.measureText(str).width;
    else {
      w = 0;
      for (let i = 0; i < str.length; i++) {
        w += mctx.measureText(str[i]).width;
        if (i < str.length - 1) w += spacing;
      }
    }
    w = Math.round(w * 100) / 100;
    if (widthCache.size > 900) widthCache.clear();
    widthCache.set(key, w);
    return w;
  }

  function textWidth(str, scale, spacing) {
    scale = scale || 1;
    str = String(str);
    if (!str.length) return 0;
    return Math.round(measureFontPx(str, spacing) * scale * 100) / 100;
  }

  function buildCanvas(wpx, str, color, outline, shadow, grad, spacing) {
    const cw = Math.ceil(wpx) + MARGIN * 2 + 2;
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = CV_H;
    const c = cv.getContext('2d');
    c.font = fspec();
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    const by = MARGIN + 12;      // baseline (ascent 12)
    function put(ctx2, x, y, col) {
      ctx2.fillStyle = col;
      if (!spacing) { ctx2.fillText(str, x, y); return; }
      let cx = x;
      for (let i = 0; i < str.length; i++) {
        ctx2.fillText(str[i], cx, y);
        cx += mctx.measureText(str[i]).width + spacing;
      }
    }
    if (outline) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (dx || dy) put(c, MARGIN + dx, by + dy, outline);
      }
    }
    if (shadow) put(c, MARGIN + 1, by + 1, shadow);
    if (grad) {
      /* 그라데이션은 별도 캔버스에 글자만 그린 뒤 위에 source-atop 으로 세로 그라데이션을 씌운다
         (외곽선·그림자를 덮지 않도록). */
      const tc = document.createElement('canvas');
      tc.width = cw; tc.height = CV_H;
      const t2 = tc.getContext('2d');
      t2.font = fspec();
      t2.textBaseline = 'alphabetic';
      t2.textAlign = 'left';
      put(t2, MARGIN, by, '#ffffff');
      t2.globalCompositeOperation = 'source-atop';
      const g = t2.createLinearGradient(0, by - 11, 0, by + 3);
      g.addColorStop(0, grad[0]);
      g.addColorStop(0.5, grad[1]);
      g.addColorStop(1, grad[2]);
      t2.fillStyle = g;
      t2.fillRect(0, 0, cw, CV_H);
      c.drawImage(tc, 0, 0);
    } else {
      put(c, MARGIN, by, color);
    }
    return cv;
  }

  function glyphCanvas(str, color, outline, shadow, grad, spacing) {
    const key = str + '\u0001' + color + '\u0001' + (outline || '') + '\u0001' + (shadow || '') +
      '\u0001' + (grad ? grad.join(',') : '') + '\u0001' + (spacing || 0);
    let e = cache.get(key);
    if (e) return e;
    const wpx = measureFontPx(str, spacing);
    e = { cv: buildCanvas(wpx, str, color, outline, shadow, grad, spacing), wpx: wpx };
    if (cache.size > 320) cache.clear();
    cache.set(key, e);
    return e;
  }

  /* draw(ctx, str, x, y, {scale, color, grad, align, outline, shadow, spacing, alpha}) → 논리 px 폭 */
  function draw(ctx, str, x, y, opt) {
    opt = opt || {};
    const scale = opt.scale || 1;
    const spacing = opt.spacing || 0;
    str = String(str).toUpperCase();
    if (!str.length) return 0;
    const w = textWidth(str, scale, spacing);
    let px = x;
    if (opt.align === 'center') px = x - w / 2;
    else if (opt.align === 'right') px = x - w;
    const e = glyphCanvas(str, opt.color || '#ffffff', opt.outline || null, opt.shadow || null, opt.grad || null, spacing);
    const dx = Math.round(px);
    const dy = Math.round(y - CAP_TOP * scale);
    const oldS = ctx.imageSmoothingEnabled;
    const oldA = ctx.globalAlpha;
    ctx.imageSmoothingEnabled = false;
    if (opt.alpha != null) ctx.globalAlpha = oldA * opt.alpha;
    ctx.drawImage(e.cv, dx, dy, e.cv.width * scale, e.cv.height * scale);
    ctx.globalAlpha = oldA;
    ctx.imageSmoothingEnabled = oldS;
    return w;
  }

  function load(cb) {
    if (loadStarted) return;
    loadStarted = true;
    const done = function () { if (!loaded) { loaded = true; if (cb) cb(); } };
    try {
      if (document.fonts && document.fonts.load) {
        document.fonts.load(fspec(), '가나다A1').then(function () {
          document.fonts.load('16px "' + FAMILY + '"', 'CLEANER 청소').then(done, done);
        }, done);
      } else done();
    } catch (e) { done(); }
    setTimeout(done, 1400);
  }

  global.PixelFont = {
    draw: draw, width: textWidth, load: load,
    isReady: function () { return loaded; },
    BASE: BASE, CAP_TOP: CAP_TOP, MARGIN: MARGIN
  };
})(window);
