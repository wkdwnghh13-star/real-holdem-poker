/* CLEANER v0.2 — 고해상도 UI 폰트 렌더러 (Pretendard ExtraBold, 외곽선·그라데이션·그림자·기울임).
   기존 PixelFont 호출부(draw/width/load/isReady)를 그대로 쓰되, 16px 도트 글리프 대신
   기기 해상도(RS 배)에 맞춰 한 번 래스터화한 글리프 캔버스를 캐시해 blit 한다.
   · scale: 글자 크기 배수 (1 = 약 13 논리 px)
   · y: 글자 줄의 위(top) 좌표
   · grad: [위, 아래] 또는 [위, 가운데, 아래] 색 → 세로 그라데이션
   · outline: 외곽선 색, outlineW: 외곽선 두께(논리 px), shadow: 그림자 색
   · rotate/skew: 라디안 회전 / 기울임(기울기 값) */
(function (global) {
  'use strict';
  const FAM = 'CLEANERUI';
  const BASE_PX = 13;           // scale 1 일 때의 글자 크기(논리 px)
  let loaded = false, loadStarted = false;
  let RS = 3;                   // 글리프 캔버스 해상도 배율 (main.js 가 설정)
  const cache = new Map();
  const mcv = document.createElement('canvas');
  const mctx = mcv.getContext('2d');

  function setScale(s) { RS = Math.max(1, Math.min(4, s || 3)); }
  function fspec(px) { return '800 ' + px + 'px "' + FAM + '", "Noto Sans CJK KR", "Malgun Gothic", sans-serif'; }
  function pxOf(scale) { return Math.round(BASE_PX * (scale || 1) * 10) / 10; }

  function measurePx(str, px, sp) {
    mctx.font = fspec(px);
    if ('letterSpacing' in mctx) mctx.letterSpacing = (sp || 0) + 'px';
    let w = mctx.measureText(str).width;
    if (sp && !('letterSpacing' in mctx)) w += sp * (str.length - 1);
    if ('letterSpacing' in mctx) mctx.letterSpacing = '0px';
    return Math.round(w * 100) / 100;
  }

  function textWidth(str, scale, spacing) {
    str = String(str);
    if (!str.length) return 0;
    const px = pxOf(scale);
    const sp = (spacing || 0);
    return Math.round(measurePx(str, px, sp) * 100) / 100;
  }

  function makeGlyph(str, px, sp, o) {
    const wL = measurePx(str, px, sp);
    const ow = o.outline ? (o.outlineW != null ? o.outlineW : Math.max(1.4, px * 0.16)) : 0;
    const sh = o.shadow ? (o.shadowDy != null ? o.shadowDy : Math.max(1, px * 0.09)) : 0;
    const padL = Math.ceil(ow + 2);
    const padT = Math.ceil(ow + 2);
    const padB = Math.ceil(ow + sh + 2);
    const wTotal = wL + padL * 2;
    const hTotal = px * 1.34 + padT + padB;
    const cv = document.createElement('canvas');
    cv.width = Math.max(2, Math.ceil(wTotal * RS));
    cv.height = Math.max(2, Math.ceil(hTotal * RS));
    const c = cv.getContext('2d');
    c.scale(RS, RS);
    c.font = fspec(px);
    if ('letterSpacing' in c) c.letterSpacing = sp + 'px';
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.lineJoin = 'round';
    c.miterLimit = 2;
    const bx = padL, by = padT + px * 1.02;      // baseline
    if (o.shadow) {
      c.fillStyle = o.shadow;
      c.fillText(str, bx, by + sh);
      if (ow) { c.strokeStyle = o.shadow; c.lineWidth = ow * 2; c.strokeText(str, bx, by + sh); }
    }
    if (ow) {
      c.strokeStyle = o.outline;
      c.lineWidth = ow * 2;
      c.strokeText(str, bx, by);
    }
    if (o.grad) {
      const g = c.createLinearGradient(0, by - px * 0.86, 0, by + px * 0.16);
      const gr = o.grad;
      if (gr.length === 2) { g.addColorStop(0, gr[0]); g.addColorStop(1, gr[1]); }
      else { g.addColorStop(0, gr[0]); g.addColorStop(0.5, gr[1]); g.addColorStop(1, gr[2]); }
      c.fillStyle = g;
    } else {
      c.fillStyle = o.color || '#ffffff';
    }
    c.fillText(str, bx, by);
    if ('letterSpacing' in c) c.letterSpacing = '0px';
    return { cv: cv, padL: padL, padT: padT, w: wL, hTotal: hTotal };
  }

  function glyphCanvas(str, px, sp, o) {
    const key = px + '\u0001' + sp + '\u0001' + str + '\u0001' + (o.color || '') + '\u0001' +
      (o.grad ? o.grad.join(',') : '') + '\u0001' + (o.outline || '') + '\u0001' + (o.outlineW || '') + '\u0001' + (o.shadow || '');
    let e = cache.get(key);
    if (e) return e;
    e = makeGlyph(str, px, sp, o);
    if (cache.size > 380) cache.clear();
    cache.set(key, e);
    return e;
  }

  /* draw(ctx, str, x, y, opt) → 논리 px 폭 */
  function draw(ctx, str, x, y, opt) {
    opt = opt || {};
    const scale = opt.scale || 1;
    const sp = opt.spacing || 0;
    str = String(str);
    if (!str.length) return 0;
    const px = pxOf(scale);
    const w = measurePx(str, px, sp);
    let x0 = x;
    if (opt.align === 'center') x0 = x - w / 2;
    else if (opt.align === 'right') x0 = x - w;
    const e = glyphCanvas(str, px, sp, opt);
    const oldA = ctx.globalAlpha;
    if (opt.alpha != null) ctx.globalAlpha = oldA * Math.max(0, Math.min(1, opt.alpha));
    const rot = opt.rotate || 0, skew = opt.skew || 0;
    if (rot || skew || opt.pivot) {
      const pvx = (opt.pivot && opt.pivot[0] != null) ? opt.pivot[0] : x0 + w / 2;
      const pvy = (opt.pivot && opt.pivot[1] != null) ? opt.pivot[1] : y + px * 0.5;
      ctx.save();
      ctx.translate(pvx, pvy);
      if (rot) ctx.rotate(rot);
      if (skew) ctx.transform(1, 0, skew, 1, 0, 0);
      ctx.drawImage(e.cv, x0 - e.padL - pvx, y - e.padT - pvy, e.cv.width / RS + 0.02, e.cv.height / RS + 0.02);
      ctx.restore();
    } else {
      const dx = Math.round((x0 - e.padL) * RS) / RS;
      const dy = Math.round((y - e.padT) * RS) / RS;
      ctx.drawImage(e.cv, dx, dy, e.cv.width / RS + 0.02, e.cv.height / RS + 0.02);
    }
    ctx.globalAlpha = oldA;
    return w;
  }

  function load(cb) {
    if (loadStarted) return;
    loadStarted = true;
    const done = function () { if (!loaded) { loaded = true; if (cb) cb(); } };
    try {
      if (document.fonts && document.fonts.load) {
        const p1 = document.fonts.load(fspec(20), '가나다 CLEANER 123');
        const p2 = document.fonts.load(fspec(40), '가나다 CLEANER 123');
        Promise.all([p1, p2]).then(done, done);
      } else done();
    } catch (e) { done(); }
    setTimeout(done, 1600);
  }

  global.PixelFont = {
    draw: draw, width: textWidth, load: load,
    isReady: function () { return loaded; },
    setScale: setScale, pxOf: pxOf, BASE_PX: BASE_PX
  };
})(window);
