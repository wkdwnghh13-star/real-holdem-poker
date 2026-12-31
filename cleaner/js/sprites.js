/* CLEANER v0.1 — 절차적 픽셀 스프라이트 (메이드·적·소품·쓰레기·아이콘)
   전부 캔버스에 직접 그린 뒤 1px 진한 외곽선(#1b1d2e)을 입혀 통일 v1.3 톤에 맞춘다. */
(function (global) {
  'use strict';
  const OUT = '#1b1d2e';

  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function R(g, x, y, w, h, col) { g.fillStyle = col; g.fillRect(x, y, w, h); }
  function pixEllipse(g, cx, cy, rx, ry, col) {
    g.fillStyle = col;
    const y0 = Math.ceil(cy - ry), y1 = Math.floor(cy + ry);
    for (let y = y0; y <= y1; y++) {
      const dy = (y - cy) / ry;
      const hw = rx * Math.sqrt(Math.max(0, 1 - dy * dy));
      const x0 = Math.round(cx - hw), x1 = Math.round(cx + hw);
      if (x1 >= x0) g.fillRect(x0, y, x1 - x0 + 1, 1);
    }
  }

  /* 1px 외곽선 — 원본 캔버스 둘레에 #1b1d2e 테두리를 입혀 w+2 × h+2 로 돌려준다 (패딩 1px). */
  function addOutline(src, color) {
    color = color || OUT;
    const w = src.width, h = src.height;
    const data = src.getContext('2d').getImageData(0, 0, w, h).data;
    const solid = function (x, y) { return x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 56; };
    const ow = w + 2, oh = h + 2;
    const out = mk(ow, oh);
    const octx = out.getContext('2d');
    const img = octx.createImageData(ow, oh);
    const od = img.data;
    const cr = parseInt(color.slice(1, 3), 16), cg = parseInt(color.slice(3, 5), 16), cb = parseInt(color.slice(5, 7), 16);
    for (let y = 0; y < oh; y++) {
      for (let x = 0; x < ow; x++) {
        const sx = x - 1, sy = y - 1;
        const o = (y * ow + x) * 4;
        if (solid(sx, sy)) {
          const s = (sy * w + sx) * 4;
          od[o] = data[s]; od[o + 1] = data[s + 1]; od[o + 2] = data[s + 2]; od[o + 3] = 255;
        } else {
          let nb = false;
          for (let dy = -1; dy <= 1 && !nb; dy++) for (let dx = -1; dx <= 1; dx++) {
            if ((dx || dy) && solid(sx + dx, sy + dy)) { nb = true; break; }
          }
          if (nb) { od[o] = cr; od[o + 1] = cg; od[o + 2] = cb; od[o + 3] = 255; }
        }
      }
    }
    octx.putImageData(img, 0, 0);
    return out;
  }

  function silhouette(src, color) {
    color = color || '#ffffff';
    const c = mk(src.width, src.height), g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  function flipH(src) {
    const c = mk(src.width, src.height), g = c.getContext('2d');
    g.translate(src.width, 0); g.scale(-1, 1); g.drawImage(src, 0, 0);
    return c;
  }

  /* ============================================================ 메이드 청소부 */
  /* 24×32 캔버스, 발밑 아래 중심 (13, 33). addOutline 후 26×34, 앵커 (14, 34). */
  const MAID = { W: 26, H: 36, ax: 14, ay: 34 };

  function drawMaid(g, dir, frame) {
    const bob = (frame === 1 || frame === 3) ? -1 : 0;
    const navy = '#2f3757', navyL = '#454f7c', navyD = '#232a45';
    const apron = '#f3f0e3', apronS = '#d2cebe';
    const skin = '#f2cba6', skinS = '#d6a27d';
    const hair = '#2c2f4a', hairL = '#474c72';
    const sock = '#efece0', shoe = '#262635';

    function head(front) {
      // 머리카락 뒤판
      R(g, 6, 3 + bob, 16, 11, hair);
      R(g, 7, 1 + bob, 14, 3, hairL);
      // 얼굴
      if (front !== 'back') {
        R(g, 8, 5 + bob, 12, 10, skin);
        // 앞머리
        R(g, 7, 4 + bob, 14, 3, hair);
        R(g, 9, 6 + bob, 2, 2, hair); R(g, 13, 6 + bob, 2, 2, hair); R(g, 17, 6 + bob, 2, 2, hair);
        // 옆머리
        R(g, 7, 5 + bob, 2, 8, hair); R(g, 19, 5 + bob, 2, 8, hair);
        if (front === 'down') {
          R(g, 10, 9 + bob, 2, 2, '#23233a'); R(g, 15, 9 + bob, 2, 2, '#23233a');
          R(g, 10, 9 + bob, 1, 1, '#5a5f8a'); R(g, 15, 9 + bob, 1, 1, '#5a5f8a');
          R(g, 9, 12 + bob, 1, 1, '#e79a8c'); R(g, 18, 12 + bob, 1, 1, '#e79a8c');
          R(g, 13, 12 + bob, 1, 1, '#a35d55');
        } else {
          // 왼쪽 얼굴
          R(g, 9, 9 + bob, 2, 2, '#23233a');
          R(g, 9, 9 + bob, 1, 1, '#5a5f8a');
          R(g, 13, 12 + bob, 1, 1, '#a35d55');
          R(g, 18, 6 + bob, 3, 8, hair);
        }
      } else {
        // 뒷모습: 전부 머리카락
        R(g, 8, 5 + bob, 12, 10, hair);
        R(g, 8, 5 + bob, 12, 2, hairL);
        R(g, 11, 9 + bob, 1, 5, hairL); R(g, 16, 9 + bob, 1, 5, hairL);
      }
      // 머리띠(흰 레이스)
      R(g, 8, 0 + bob, 12, 3, apron);
      R(g, 8, 3 + bob, 2, 1, apron); R(g, 12, 3 + bob, 2, 1, apron); R(g, 16, 3 + bob, 2, 1, apron);
      R(g, 19, 3 + bob, 1, 1, apronS);
    }

    if (dir === 'up') {
      head('back');
      // 몸 뒤판
      R(g, 9, 15 + bob, 8, 6, navy);
      R(g, 7, 16 + bob, 2, 5, navy); R(g, 18, 16 + bob, 2, 5, navy);
      R(g, 7, 21 + bob, 2, 2, skin); R(g, 18, 21 + bob, 2, 2, skin);
      // 치마
      R(g, 8, 20 + bob, 10, 2, navy); R(g, 7, 22 + bob, 12, 2, navy); R(g, 6, 24 + bob, 14, 3, navy);
      R(g, 10, 22 + bob, 1, 5, navyL); R(g, 15, 22 + bob, 1, 5, navyL);
      // 앞치마 끈(뒤 리본)
      R(g, 10, 16 + bob, 6, 2, apron);
      R(g, 8, 18 + bob, 3, 2, apron); R(g, 15, 18 + bob, 3, 2, apron);
    } else {
      head(dir === 'down' ? 'down' : 'left');
      // 몸통
      R(g, 9, 15 + bob, 8, 6, navy);
      R(g, 7, 16 + bob, 2, 6, navy); R(g, 18, 16 + bob, 2, 6, navy);
      R(g, 7, 21 + bob, 2, 2, skin); R(g, 18, 21 + bob, 2, 2, skin);
      if (dir === 'down') {
        // 앞치마 윗부분
        R(g, 10, 15 + bob, 6, 6, apron);
        R(g, 16, 15 + bob, 1, 6, apronS);
        R(g, 9, 15 + bob, 1, 2, apron); R(g, 16, 15 + bob, 1, 2, apron);
      } else {
        R(g, 9, 15 + bob, 4, 6, apron);
        R(g, 12, 15 + bob, 1, 6, apronS);
      }
      // 치마
      R(g, 8, 20 + bob, 10, 2, navy); R(g, 7, 22 + bob, 12, 2, navy); R(g, 6, 24 + bob, 14, 3, navy);
      R(g, 10, 22 + bob, 1, 5, navyL); R(g, 15, 22 + bob, 1, 5, navyL);
      // 앞치마 자락
      if (dir === 'down') {
        R(g, 10, 20 + bob, 7, 5, apron);
        R(g, 16, 20 + bob, 1, 5, apronS);
        R(g, 10, 25 + bob, 7, 1, apronS);
      } else {
        R(g, 8, 20 + bob, 5, 5, apron);
        R(g, 12, 20 + bob, 1, 5, apronS);
      }
    }

    // 다리 (걷기 4프레임: 1 = 왼발 들림, 3 = 오른발 들림)
    const lUp = frame === 1 ? 1 : 0, rUp = frame === 3 ? 1 : 0;
    R(g, 10, 27, 3, 4 - lUp, sock);
    R(g, 9, 31 - lUp, 4, 2, shoe);
    R(g, 14, 27, 3, 4 - rUp, sock);
    R(g, 14, 31 - rUp, 4, 2, shoe);
  }

  function buildMaid() {
    const dirs = ['down', 'up', 'left'];
    const frames = { down: [], up: [], left: [], right: [] };
    for (const d of dirs) {
      for (let f = 0; f < 4; f++) {
        const c = mk(24, 32);
        drawMaid(c.getContext('2d'), d, f);
        const o = addOutline(c);
        frames[d].push(o);
        if (d === 'left') frames.right.push(flipH(o));
      }
    }
    return frames;
  }

  /* ============================================================ 사람형 적 */
  /* 22×24 캔버스, 발밑 아래 중심 (11, 23). addOutline 후 24×26 (앵커 12, 24). */
  const PERSON = { W: 24, H: 26, ax: 12, ay: 24 };

  function drawPerson(g, o, frame) {
    const skin = o.skin || '#eec49c', skinS = o.skinS || '#cf9a74';
    const shirt = o.shirt, shirtD = o.shirtD || shade(shirt, -26);
    const pants = o.pants, hair = o.hair || '#2c2a33';
    const lUp = frame === 1 ? 1 : 0, rUp = frame === 1 ? 0 : 1;
    // 다리
    R(g, 8, 15, 3, 7 - lUp, pants);
    R(g, 12, 15, 3, 7 - rUp, pants);
    R(g, 7, 22 - lUp, 4, 2, '#2b2a2c');
    R(g, 12, 22 - rUp, 4, 2, '#2b2a2c');
    // 몸통
    R(g, 7, 8, 9, 8, shirt);
    R(g, 13, 8, 3, 8, shirtD);
    R(g, 5, 9, 2, 5, shirt); R(g, 16, 9, 2, 5, shirt);
    R(g, 5, 13, 2, 2, skin); R(g, 16, 13, 2, 2, skin);
    // 머리
    R(g, 7, 2, 9, 7, skin);
    R(g, 7, 1, 9, 3, hair);
    R(g, 6, 2, 2, 5, hair); R(g, 15, 2, 2, 5, hair);
    if (o.longHair) { R(g, 6, 5, 2, 6, hair); R(g, 15, 5, 2, 6, hair); }
    // 얼굴
    R(g, 9, 5, 1, 2, '#231f26'); R(g, 13, 5, 1, 2, '#231f26');
    if (o.angry) { R(g, 8, 4, 3, 1, '#2a2228'); R(g, 12, 4, 3, 1, '#2a2228'); }
    if (o.blush) { R(g, 8, 7, 1, 1, '#e2907e'); R(g, 14, 7, 1, 1, '#e2907e'); }
    if (o.beard) { R(g, 8, 8, 7, 2, hair); }
    // 모자 / 헬멧
    if (o.cap) {
      R(g, 6, 0, 11, 3, o.cap);
      R(g, 16, 2, 4, 2, o.cap);
      R(g, 6, 2, 11, 1, shade(o.cap, -25));
    }
    if (o.helmet) {
      pixEllipse(g, 11.5, 3, 6, 4.2, o.helmet);
      R(g, 7, 4, 9, 2, '#1d2433');
      R(g, 9, 4, 3, 1, '#8fb7d9');
    }
    // 소품
    if (o.cig) { R(g, 16, 7, 3, 1, '#f4f2ea'); R(g, 19, 7, 1, 1, '#ff8a3a'); }
    if (o.paper) { R(g, 16, 11, 4, 4, '#f2efe2'); R(g, 17, 12, 2, 1, '#c9c4b0'); }
    if (o.bottle) { R(g, 17, 10, 2, 4, '#5f9f5a'); R(g, 17, 9, 2, 1, '#d9d4b2'); }
    if (o.hood) { R(g, 6, 1, 11, 4, shirt); R(g, 8, 3, 7, 4, '#3a3a48'); }
  }

  function shade(hex, d) {
    let r = parseInt(hex.slice(1, 3), 16) + d, g = parseInt(hex.slice(3, 5), 16) + d, b = parseInt(hex.slice(5, 7), 16) + d;
    r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
    return '#' + [r, g, b].map(function (v) { return v.toString(16).padStart(2, '0'); }).join('');
  }

  function buildPerson(o) {
    const frames = [];
    for (let f = 0; f < 2; f++) {
      const c = mk(22, 24);
      drawPerson(c.getContext('2d'), o, f);
      frames.push(addOutline(c));
    }
    const sil = frames.map(function (c) { return silhouette(c); });
    return { right: frames, left: frames.map(flipH), silR: sil, silL: sil.map(flipH),
      sil: [silhouette(frames[0]), silhouette(flipH(frames[0]))], ax: PERSON.ax, ay: PERSON.ay };
  }

  /* ============================================================ 오토바이·자전거 폭주족 */
  /* 30×26 캔버스, 바퀴 아래 중심 (15, 24). addOutline 후 32×28 (앵커 16, 25). */
  function buildBike(o) {
    o = o || {};
    const frames = [];
    for (let f = 0; f < 2; f++) {
      const c = mk(30, 26), g = c.getContext('2d');
      const bounce = f === 1 ? -1 : 0;
      const tire = '#23232c', hub = '#9aa0aa';
      // 바퀴
      if (o.bicycle) {
        for (const wx of [7, 22]) {
          pixEllipse(g, wx, 19, 4, 4, tire);
          pixEllipse(g, wx, 19, 2, 2, '#c8ccd2');
        }
        // 프레임
        R(g, 7, 15, 16, 1, o.frame || '#d0453a');
        R(g, 11, 12, 1, 8, o.frame || '#d0453a');
        R(g, 16, 11, 7, 1, o.frame || '#d0453a');
        R(g, 22, 10, 1, 10, '#3a3a44');
        R(g, 20, 9, 4, 1, '#3a3a44');
      } else {
        for (const wx of [7, 23]) {
          pixEllipse(g, wx, 18, 5, 5, tire);
          pixEllipse(g, wx, 18, 2, 2, hub);
        }
        // 차체
        R(g, 8, 13, 18, 5, o.body || '#c8442f');
        R(g, 10, 15, 14, 2, shade(o.body || '#c8442f', -30));
        R(g, 13, 11, 8, 3, '#2c2c36');
        R(g, 20, 10, 4, 3, '#3a3c4a');
        R(g, 24, 9, 2, 2, '#ffe9a0');            // 헤드라이트
        R(g, 5, 14, 3, 2, '#8a8f99');            // 머플러
        R(g, 18, 17, 4, 1, '#555a66');
      }
      // 기수
      const hy = bounce;
      R(g, 11, 7 + hy, 7, 6, o.jacket || '#3f4658');
      R(g, 15, 6 + hy, 5, 2, o.jacket || '#3f4658');
      R(g, 8, 8 + hy, 3, 5, o.jacket || '#3f4658');
      R(g, 8, 12 + hy, 2, 2, '#eec49c');
      if (o.helmet) {
        pixEllipse(g, 14, 4 + hy, 4, 4, o.helmet);
        R(g, 13, 3 + hy, 5, 2, '#1d2433');
        R(g, 15, 3 + hy, 2, 1, '#9fc4e2');
      } else {
        R(g, 11, 2 + hy, 7, 5, '#2c2a33');
        R(g, 12, 4 + hy, 5, 3, '#eec49c');
        R(g, 13, 5 + hy, 1, 1, '#231f26'); R(g, 15, 5 + hy, 1, 1, '#231f26');
      }
      frames.push(addOutline(c));
    }
    const sil = frames.map(function (c) { return silhouette(c); });
    return { right: frames, left: frames.map(flipH), sil: [sil[0], flipH(sil[0])], ax: 16, ay: 25 };
  }

  /* ============================================================ 소품 */
  function buildTree(scale) {
    const w = scale === 1 ? 40 : 28, h = scale === 1 ? 52 : 38;
    const c = mk(w, h), g = c.getContext('2d');
    const cx = w / 2;
    // 그림자 없는 순수 나무: 줄기
    R(g, cx - 4, h - 18, 8, 16, '#6b4a2e');
    R(g, cx + 1, h - 18, 3, 16, '#553a24');
    R(g, cx - 6, h - 4, 12, 2, '#553a24');
    // 수관 (어두운 밑 → 중간 → 밝은 위)
    const r = w * 0.48;
    pixEllipse(g, cx, h * 0.36, r, h * 0.30, '#3c552b');
    pixEllipse(g, cx - r * 0.42, h * 0.42, r * 0.62, h * 0.22, '#3c552b');
    pixEllipse(g, cx + r * 0.42, h * 0.42, r * 0.62, h * 0.22, '#3c552b');
    pixEllipse(g, cx - 1, h * 0.32, r * 0.86, h * 0.24, '#4e6d34');
    pixEllipse(g, cx - r * 0.34, h * 0.38, r * 0.5, h * 0.18, '#4e6d34');
    pixEllipse(g, cx + r * 0.34, h * 0.38, r * 0.5, h * 0.18, '#4e6d34');
    pixEllipse(g, cx - r * 0.2, h * 0.26, r * 0.5, h * 0.13, '#668a3e');
    pixEllipse(g, cx + r * 0.3, h * 0.3, r * 0.32, h * 0.1, '#668a3e');
    // 잎 하이라이트 점
    R(g, Math.round(cx - r * 0.5), Math.round(h * 0.2), 3, 2, '#86a84e');
    R(g, Math.round(cx + r * 0.1), Math.round(h * 0.16), 3, 2, '#86a84e');
    R(g, Math.round(cx - r * 0.1), Math.round(h * 0.34), 2, 2, '#86a84e');
    R(g, Math.round(cx + r * 0.35), Math.round(h * 0.36), 2, 2, '#86a84e');
    return addOutline(c);
  }

  function buildBench() {
    const c = mk(30, 16), g = c.getContext('2d');
    R(g, 2, 4, 26, 2, '#a8763f'); R(g, 2, 7, 26, 2, '#8a5c34'); R(g, 2, 10, 26, 3, '#9b6a3a');
    R(g, 4, 13, 2, 3, '#2c2e3a'); R(g, 24, 13, 2, 3, '#2c2e3a');
    R(g, 4, 2, 2, 11, '#2c2e3a'); R(g, 24, 2, 2, 11, '#2c2e3a');
    return addOutline(c);
  }

  function buildLamp() {
    const c = mk(12, 44), g = c.getContext('2d');
    R(g, 5, 8, 2, 34, '#41454f'); R(g, 6, 8, 1, 34, '#5b606c');
    R(g, 3, 41, 6, 2, '#2c2e36');
    R(g, 3, 2, 6, 7, '#2f323d'); R(g, 4, 4, 4, 4, '#ffe28a'); R(g, 5, 5, 2, 2, '#fff6c8');
    R(g, 2, 1, 8, 2, '#2f323d');
    return addOutline(c);
  }

  function buildFountain() {
    const c = mk(92, 74), g = c.getContext('2d');
    const cx = 46, cy = 48;
    // 바깥 돌 테두리
    pixEllipse(g, cx, cy, 44, 22, '#7f7868');
    pixEllipse(g, cx, cy - 2, 44, 21, '#a79f8a');
    pixEllipse(g, cx, cy - 4, 40, 18, '#bdb49e');
    // 물
    pixEllipse(g, cx, cy - 4, 35, 15, '#2f7ea3');
    pixEllipse(g, cx, cy - 5, 33, 13, '#4aa5c9');
    pixEllipse(g, cx - 8, cy - 8, 18, 6, '#7fd0ea');
    R(g, cx - 20, cy - 6, 8, 1, '#d9f3ff'); R(g, cx + 6, cy - 1, 12, 1, '#d9f3ff');
    R(g, cx - 26, cy - 3, 5, 1, '#bfe9fb');
    // 기둥
    R(g, cx - 4, cy - 34, 8, 26, '#9a927f'); R(g, cx + 1, cy - 34, 3, 26, '#7f7868');
    // 위 그릇
    pixEllipse(g, cx, cy - 34, 14, 5, '#8f8875');
    pixEllipse(g, cx, cy - 36, 14, 5, '#c2b9a3');
    pixEllipse(g, cx, cy - 37, 11, 3, '#4aa5c9');
    R(g, cx - 2, cy - 42, 4, 6, '#bdb49e');
    // 물줄기
    R(g, cx - 1, cy - 52, 2, 8, '#cdefff');
    R(g, cx - 10, cy - 46, 2, 4, '#cdefff'); R(g, cx + 8, cy - 46, 2, 4, '#cdefff');
    R(g, cx - 16, cy - 41, 2, 3, '#a7e0f7'); R(g, cx + 14, cy - 41, 2, 3, '#a7e0f7');
    R(g, cx - 20, cy - 38, 1, 2, '#a7e0f7'); R(g, cx + 19, cy - 38, 1, 2, '#a7e0f7');
    return addOutline(c);
  }

  function buildBin() {
    const c = mk(14, 18), g = c.getContext('2d');
    R(g, 2, 4, 10, 13, '#3f6b4a'); R(g, 8, 4, 4, 13, '#2f5238');
    R(g, 1, 2, 12, 3, '#54876a'); R(g, 4, 8, 6, 2, '#1f3326');
    R(g, 5, 12, 4, 1, '#6ba37e');
    return addOutline(c);
  }

  function buildCone() {
    const c = mk(10, 14), g = c.getContext('2d');
    R(g, 1, 12, 8, 2, '#d9602a');
    R(g, 3, 5, 4, 7, '#ee7d33'); R(g, 2, 9, 6, 1, '#f3ede0');
    R(g, 4, 2, 2, 4, '#ee7d33'); R(g, 4, 3, 2, 1, '#f3ede0');
    return addOutline(c);
  }

  function buildVending() {
    const c = mk(20, 30), g = c.getContext('2d');
    R(g, 2, 3, 16, 26, '#3b5f9c'); R(g, 0, 1, 20, 3, '#2f4b7c');
    R(g, 4, 6, 12, 12, '#d6e8f2');
    R(g, 5, 8, 3, 3, '#e8732e'); R(g, 9, 8, 3, 3, '#4aa5c9'); R(g, 12, 8, 3, 3, '#e8c33c');
    R(g, 5, 12, 3, 3, '#7bb34e'); R(g, 9, 12, 3, 3, '#c25b3f'); R(g, 12, 12, 3, 3, '#8b6cc0');
    R(g, 4, 20, 12, 4, '#233b61'); R(g, 13, 25, 3, 2, '#9fb6d6');
    return addOutline(c);
  }

  function buildPlanter() {
    const c = mk(28, 18), g = c.getContext('2d');
    R(g, 2, 10, 24, 7, '#8a7f6a'); R(g, 2, 14, 24, 3, '#6d6352');
    pixEllipse(g, 8, 7, 6, 4, '#4e6d34'); pixEllipse(g, 18, 7, 7, 4.5, '#4e6d34');
    pixEllipse(g, 11, 5, 5, 3.5, '#668a3e'); pixEllipse(g, 20, 5, 4, 3, '#668a3e');
    R(g, 6, 4, 2, 2, '#86a84e'); R(g, 15, 3, 2, 2, '#86a84e');
    return addOutline(c);
  }

  function buildHydrant() {
    const c = mk(10, 12), g = c.getContext('2d');
    R(g, 3, 3, 4, 8, '#c8442f'); R(g, 1, 5, 8, 2, '#a83626'); R(g, 2, 9, 6, 2, '#8a2a1e');
    R(g, 4, 1, 2, 2, '#c8442f');
    return addOutline(c);
  }

  /* ============================================================ 쓰레기·코인·투척물 */
  function buildTrash() {
    const out = {};
    { // 캔
      const c = mk(8, 8), g = c.getContext('2d');
      R(g, 1, 1, 6, 6, '#c8ccd4'); R(g, 1, 3, 6, 2, '#c8442f'); R(g, 2, 1, 1, 6, '#eef1f5'); R(g, 1, 6, 6, 1, '#8f949e');
      out.can = addOutline(c);
    }
    { // 종이
      const c = mk(8, 8), g = c.getContext('2d');
      R(g, 1, 2, 6, 5, '#efece0'); R(g, 2, 3, 3, 1, '#bdb8a4'); R(g, 4, 5, 3, 1, '#bdb8a4'); R(g, 5, 2, 2, 2, '#d8d3c0');
      out.paper = addOutline(c);
    }
    { // 컵
      const c = mk(7, 9), g = c.getContext('2d');
      R(g, 1, 2, 5, 6, '#f1eee4'); R(g, 1, 4, 5, 2, '#d0453a'); R(g, 1, 1, 5, 1, '#d8d4c6');
      out.cup = addOutline(c);
    }
    { // 병
      const c = mk(6, 11), g = c.getContext('2d');
      R(g, 1, 3, 4, 7, '#4fa06a'); R(g, 1, 4, 1, 5, '#86caa0'); R(g, 2, 1, 2, 2, '#4fa06a'); R(g, 2, 0, 2, 1, '#d9c26a');
      out.bottle = addOutline(c);
    }
    { // 낙엽/포장지
      const c = mk(7, 7), g = c.getContext('2d');
      R(g, 1, 2, 5, 3, '#d99a3c'); R(g, 2, 1, 3, 1, '#e8b45a'); R(g, 3, 5, 1, 1, '#a56b22');
      out.leaf = addOutline(c);
    }
    { // 포장지
      const c = mk(8, 7), g = c.getContext('2d');
      R(g, 1, 1, 6, 5, '#e8c33c'); R(g, 2, 2, 2, 2, '#c25b3f'); R(g, 5, 3, 1, 2, '#7a5f1c');
      out.wrap = addOutline(c);
    }
    return out;
  }

  function buildCoin() {
    const c = mk(8, 8), g = c.getContext('2d');
    pixEllipse(g, 3.5, 3.5, 3.2, 3.2, '#e8a52c');
    pixEllipse(g, 3.5, 3.5, 2.4, 2.4, '#ffcc3c');
    R(g, 2, 2, 2, 1, '#fff2a8'); R(g, 3, 2, 1, 4, '#e8a52c');
    return addOutline(c);
  }

  function buildProj() {
    const c = mk(7, 7), g = c.getContext('2d');
    pixEllipse(g, 3, 3, 2.8, 2.8, '#efece0');
    R(g, 2, 2, 1, 1, '#fffef4'); R(g, 4, 3, 1, 2, '#c9c4b0');
    return addOutline(c);
  }

  /* ============================================================ 아이콘 (버튼) */
  function buildIcons() {
    const ic = {};
    { // 빗자루 (노란 빗자루)
      const c = mk(20, 20), g = c.getContext('2d');
      // 손잡이: 대각선
      for (let i = 0; i < 10; i++) { R(g, 13 - i, 2 + i, 3, 2, '#9c6a34'); }
      // 머리
      g.fillStyle = '#e8b64a';
      g.beginPath(); g.moveTo(3, 10); g.lineTo(11, 12); g.lineTo(5, 19); g.lineTo(1, 17); g.closePath(); g.fill();
      R(g, 4, 13, 4, 1, '#c48f2c'); R(g, 3, 16, 4, 1, '#c48f2c'); R(g, 6, 11, 3, 2, '#8a5a2c');
      ic.broom = addOutline(c);
    }
    { // 토네이도 아이콘
      const c = mk(16, 16), g = c.getContext('2d');
      R(g, 2, 2, 12, 2, '#cfeaff'); R(g, 4, 5, 9, 2, '#9ed7f7'); R(g, 3, 8, 6, 2, '#bfe8ff');
      R(g, 6, 11, 4, 2, '#9ed7f7'); R(g, 7, 13, 2, 1, '#cfeaff');
      R(g, 11, 5, 2, 1, '#ffd45e'); R(g, 8, 8, 2, 1, '#ffd45e');
      ic.tornado = addOutline(c);
    }
    { // 불도저 아이콘
      const c = mk(16, 16), g = c.getContext('2d');
      R(g, 2, 5, 8, 5, '#e8a52c'); R(g, 3, 3, 5, 3, '#f4ecd2'); R(g, 9, 4, 3, 6, '#e8a52c');
      pixEllipse(g, 4, 12, 2.2, 2.2, '#2b2b32'); pixEllipse(g, 9, 12, 2.2, 2.2, '#2b2b32');
      R(g, 12, 3, 3, 9, '#c9cdd4'); R(g, 14, 4, 1, 7, '#eef1f4');
      ic.dozer = addOutline(c);
    }
    { // 일시정지
      const c = mk(12, 12), g = c.getContext('2d');
      R(g, 2, 1, 3, 10, '#f2efe3'); R(g, 7, 1, 3, 10, '#f2efe3');
      ic.pause = c;
    }
    { // 시계
      const c = mk(11, 11), g = c.getContext('2d');
      pixEllipse(g, 5, 5, 4.6, 4.6, '#f2efe3'); pixEllipse(g, 5, 5, 3.2, 3.2, '#2a3147');
      R(g, 5, 3, 1, 3, '#f2efe3'); R(g, 5, 5, 2, 1, '#f2efe3');
      ic.clock = c;
    }
    return ic;
  }

  /* ============================================================ 조립 */
  function build() {
    const S = {};
    S.maid = buildMaid();

    // 적 프리셋 — 공원
    S.enemies = {
      park: {
        student: buildPerson({ shirt: '#5a5f6c', pants: '#3a4a66', hair: '#2c2a33', cig: true }),
        litterer: buildPerson({ shirt: '#c25b3f', pants: '#7a6a4a', hair: '#4a3524', paper: true }),
        drunk: buildPerson({ shirt: '#b8a07a', pants: '#4a4a55', hair: '#3a2f2a', bottle: true, beard: true, blush: true }),
        cyclist: buildBike({ bicycle: true, frame: '#3f7fae', jacket: '#c8442f' }),
        vandal: buildPerson({ shirt: '#4b6b4a', cap: '#3c7a4a', pants: '#55554f', hair: '#2c2a33', paper: true }),
        thug: buildPerson({ shirt: '#3f3a52', hood: true, pants: '#2e3140', hair: '#1f1d26', angry: true }),
        lady: buildPerson({ shirt: '#b0567a', pants: '#3c3a48', hair: '#4a2f26', longHair: true, blush: true })
      },
      street: {
        biker: buildBike({ helmet: '#d0453a', jacket: '#2f3340', body: '#c8442f' }),
        biker2: buildBike({ helmet: '#3f7fae', jacket: '#4a3a2a', body: '#3f6b9c' }),
        flyer: buildPerson({ shirt: '#5a86b8', pants: '#3a3f4c', hair: '#2c2a33', paper: true, cap: '#3f6b9c' }),
        pee: buildPerson({ shirt: '#6b5a44', pants: '#4a4a55', hair: '#3a2f2a', bottle: true, beard: true }),
        litterer: buildPerson({ shirt: '#c25b3f', pants: '#7a6a4a', hair: '#4a3524', paper: true }),
        student: buildPerson({ shirt: '#5a5f6c', pants: '#3a4a66', hair: '#2c2a33', cig: true }),
        lady: buildPerson({ shirt: '#b0567a', pants: '#3c3a48', hair: '#4a2f26', longHair: true, blush: true }),
        drunk: buildPerson({ shirt: '#b8a07a', pants: '#4a4a55', hair: '#3a2f2a', bottle: true, beard: true, blush: true })
      }
    };

    S.props = {
      tree: buildTree(1), treeS: buildTree(2),
      bench: buildBench(), lamp: buildLamp(), fountain: buildFountain(),
      bin: buildBin(), cone: buildCone(), vending: buildVending(),
      planter: buildPlanter(), hydrant: buildHydrant()
    };
    S.trash = buildTrash();
    S.coin = buildCoin();
    S.proj = buildProj();
    S.icons = buildIcons();
    return S;
  }

  global.CLEANERSprites = {
    build: build, addOutline: addOutline, silhouette: silhouette, flipH: flipH,
    mk: mk, MAID: MAID, PERSON: PERSON, pixEllipse: pixEllipse
  };
})(window);
