/* CLEANER v0.1 — 타일맵 2종 (중앙 공원 / 번화가).
   각 맵은 16px 타일 격자를 통째로 오프스크린 캔버스에 미리 그려 두고(ground),
   카메라가 그 위를 스크롤한다. 소품(나무·가로등·벤치·분수·자판기)은 y 정렬 드로잉용 목록으로 제공. */
(function (global) {
  'use strict';

  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function R(g, x, y, w, h, col) { g.fillStyle = col; g.fillRect(x, y, w, h); }
  function pe(g, cx, cy, rx, ry, col) {
    g.fillStyle = col;
    const y0 = Math.ceil(cy - ry), y1 = Math.floor(cy + ry);
    for (let y = y0; y <= y1; y++) {
      const dy = (y - cy) / ry;
      const hw = rx * Math.sqrt(Math.max(0, 1 - dy * dy));
      const x0 = Math.round(cx - hw), x1 = Math.round(cx + hw);
      if (x1 >= x0) g.fillRect(x0, y, x1 - x0 + 1, 1);
    }
  }
  function hash2(x, y, seed) {
    let h = (x | 0) * 374761393 + (y | 0) * 668265263 + (seed | 0) * 1274126177;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /* ------------------------------------------------------------ 타일 페인터 */
  const GRASS = ['#5e7a36', '#627e39', '#5a7432', '#668238'];
  const BRICK = ['#b3825f', '#ab7a58', '#bb8a67', '#a67554'];
  const STONE = ['#a9a698', '#9f9c8f', '#b2afa0', '#969486'];
  const PAVER = ['#c29b6f', '#b99163', '#c8a276', '#b38a5c'];
  const ASPH = ['#6e727a', '#6a6e76', '#72767e', '#666a72'];

  function tileGrass(g, x, y, tx, ty, sd) {
    const h = hash2(tx, ty, sd);
    R(g, x, y, 16, 16, GRASS[(h * 4) | 0]);
    // 풀결 디테일
    const h2 = hash2(tx + 91, ty + 17, sd);
    const fx = x + ((h2 * 12) | 0) + 1, fy = y + ((hash2(tx, ty + 53, sd) * 12) | 0) + 1;
    R(g, fx, fy, 1, 2, '#7d9a48'); R(g, fx + 1, fy + 1, 1, 1, '#4c6529');
    if (hash2(tx + 7, ty + 131, sd) < 0.35) {
      const gx = x + ((hash2(tx, ty + 7, sd) * 13) | 0), gy = y + ((hash2(tx + 3, ty, sd) * 13) | 0);
      R(g, gx, gy, 2, 1, '#4c6529');
    }
  }

  function tileFlower(g, x, y, tx, ty, sd) {
    // 화단: 흙 + 꽃
    R(g, x, y, 16, 16, '#57452f');
    R(g, x, y, 16, 2, '#6b5539');
    R(g, x, y + 14, 16, 2, '#3e3020');
    const cols = ['#e8a2b4', '#f2d45a', '#f4efe0', '#e07a5a', '#c88fd0'];
    for (let i = 0; i < 4; i++) {
      const h = hash2(tx * 7 + i, ty * 13 + i, sd);
      const fx = x + 2 + ((h * 11) | 0), fy = y + 3 + ((hash2(tx + i, ty * 5, sd) * 10) | 0);
      R(g, fx, fy, 2, 2, cols[(h * 5) | 0]);
      R(g, fx, fy + 2, 1, 2, '#4f7a35');
    }
  }

  function tileHedge(g, x, y, tx, ty, sd) {
    const h = hash2(tx, ty, sd);
    R(g, x, y, 16, 16, '#3a5229');
    R(g, x, y, 16, 4, '#4d6b34');
    R(g, x + ((h * 6) | 0), y + 2, 4, 3, '#618440');
    R(g, x + ((h * 9) | 0) + 3, y + 8 + ((h * 5) | 0), 3, 3, '#45602f');
    R(g, x + ((h * 4) | 0) + 8, y + 6, 2, 2, '#618440');
    R(g, x, y + 15, 16, 1, '#263819');
  }

  function tileBrick(g, x, y, tx, ty, sd) {
    R(g, x, y, 16, 16, '#8a6248');
    for (let row = 0; row < 4; row++) {
      const ry = y + row * 4;
      const off = (row % 2) ? 4 : 0;
      for (let c = -1; c < 2; c++) {
        const bx = x + off + c * 8;
        const x0 = Math.max(x, bx + 1), x1 = Math.min(x + 16, bx + 7);
        if (x1 <= x0) continue;
        const h = hash2(tx * 4 + c + row * 3, ty * 4 + row, sd);
        R(g, x0, ry + 1, x1 - x0, 3, BRICK[(h * 4) | 0]);
        if (h > 0.72) R(g, x0, ry + 1, x1 - x0, 1, '#c79a78');
      }
    }
  }

  function tileStone(g, x, y, tx, ty, sd) {
    R(g, x, y, 16, 16, '#7c7a6e');
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const h = hash2(tx * 2 + i, ty * 2 + j, sd);
      R(g, x + i * 8 + 1, y + j * 8 + 1, 6, 6, STONE[(h * 4) | 0]);
      if (h > 0.78) R(g, x + i * 8 + 1, y + j * 8 + 1, 3, 1, '#c2bfae');
    }
  }

  function tilePaver(g, x, y, tx, ty, sd) {
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const h = hash2(tx * 2 + i, ty * 2 + j, sd);
      R(g, x + i * 8, y + j * 8, 8, 8, PAVER[(h * 4) | 0]);
      R(g, x + i * 8, y + j * 8 + 7, 8, 1, '#8f6e4a');
      R(g, x + i * 8 + 7, y + j * 8, 1, 8, '#8f6e4a');
      if (h > 0.8) R(g, x + i * 8 + 1, y + j * 8 + 1, 2, 1, '#d7b58c');
    }
  }

  function tileAsphalt(g, x, y, tx, ty, sd) {
    const h = hash2(tx, ty, sd);
    R(g, x, y, 16, 16, ASPH[(h * 4) | 0]);
    for (let i = 0; i < 3; i++) {
      const hx = hash2(tx + i * 11, ty + i * 5, sd), hy = hash2(tx + i * 3, ty + i * 17, sd);
      const px = x + ((hx * 15) | 0), py = y + ((hy * 15) | 0);
      R(g, px, py, 1, 1, (i % 2) ? '#7e828a' : '#5b5f67');
    }
    if (h > 0.94) { R(g, x + 3, y + 4, 6, 1, '#585c64'); R(g, x + 8, y + 5, 1, 4, '#585c64'); R(g, x + 9, y + 8, 3, 1, '#585c64'); }
  }

  function drawCurbs(g, x, y, w, dir) {
    // dir: 1 = 아래쪽이 도로(보도 위), -1 = 위쪽이 도로
    if (dir === 1) {
      R(g, x, y, w, 3, '#c9c5b6'); R(g, x, y + 3, w, 1, '#5e5c54');
      R(g, x, y + 4, w, 1, '#8a8880');
    } else {
      R(g, x, y - 4, w, 3, '#c9c5b6'); R(g, x, y - 5, w, 1, '#5e5c54');
    }
  }

  /* ------------------------------------------------------------ 공원 */
  function buildPark(S) {
    const TS = 16, TW = 80, TH = 120, W = TW * TS, H = TH * TS;
    const cv = mk(W, H), g = cv.getContext('2d');
    const sd = 4242;
    const CX = 40 * TS, CY = 61 * TS;      // 광장 중심 (640, 976)
    const plazaR = 18.5 * TS;              // 296px
    const pathV = [36, 44], pathH = [57, 65]; // 타일 열/행 범위

    function isPath(tx, ty) {
      return (tx >= pathV[0] && tx <= pathV[1]) || (ty >= pathH[0] && ty <= pathH[1]);
    }
    const hedgeRects = [
      [26, 47, 10, 2], [45, 47, 10, 2], [24, 49, 2, 7], [54, 49, 2, 7],
      [26, 74, 10, 2], [45, 74, 10, 2], [24, 66, 2, 7], [54, 66, 2, 7]
    ];
    const flowerRects = [[27, 51, 7, 2], [46, 51, 7, 2], [27, 69, 7, 2], [46, 69, 7, 2]];
    const kiosk = { x: 33, y: 7, w: 14, h: 9 };  // 타일
    function inRects(tx, ty, rects) {
      for (const r of rects) if (tx >= r[0] && tx < r[0] + r[2] && ty >= r[1] && ty < r[1] + r[3]) return true;
      return false;
    }

    for (let ty = 0; ty < TH; ty++) {
      for (let tx = 0; tx < TW; tx++) {
        const x = tx * TS, y = ty * TS;
        const dx = x + 8 - CX, dy = y + 8 - CY;
        const d = Math.hypot(dx, dy);
        let type;
        if (d < plazaR) type = 'stone';
        else if (isPath(tx, ty)) type = 'brick';
        else if (inRects(tx, ty, hedgeRects)) type = 'hedge';
        else if (inRects(tx, ty, flowerRects)) type = 'flower';
        else type = 'grass';
        if (type === 'grass') tileGrass(g, x, y, tx, ty, sd);
        else if (type === 'stone') tileStone(g, x, y, tx, ty, sd);
        else if (type === 'brick') tileBrick(g, x, y, tx, ty, sd);
        else if (type === 'hedge') tileHedge(g, x, y, tx, ty, sd);
        else tileFlower(g, x, y, tx, ty, sd);
      }
    }
    // 광장 테두리 링(살짝 진한 포석 선)
    g.strokeStyle = '#6f6d62'; g.lineWidth = 2;
    g.beginPath(); g.arc(CX, CY, plazaR - 1, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#b9b6a7'; g.lineWidth = 1;
    g.beginPath(); g.arc(CX, CY, plazaR - 3, 0, Math.PI * 2); g.stroke();
    // 광장 방사형 줄눈
    g.strokeStyle = 'rgba(90,88,78,0.55)'; g.lineWidth = 1;
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8 + 0.196;
      g.beginPath(); g.moveTo(CX + Math.cos(a) * 26, CY + Math.sin(a) * 26);
      g.lineTo(CX + Math.cos(a) * (plazaR - 2), CY + Math.sin(a) * (plazaR - 2)); g.stroke();
    }
    for (const rr of [90, 150, 210]) {
      g.beginPath(); g.arc(CX, CY, rr, 0, Math.PI * 2); g.stroke();
    }
    // 산책로 가장자리 경계선
    R(g, 36 * TS - 1, 0, 1, H, '#7a5a42'); R(g, 45 * TS, 0, 1, H, '#7a5a42');
    R(g, 0, 57 * TS - 1, W, 1, '#7a5a42'); R(g, 0, 66 * TS, W, 1, '#7a5a42');

    // 외곽 철제 울타리 (위·아래)
    drawFenceRow(g, 0, 20, W, 14, sd);
    drawFenceRow(g, 0, H - 34, W, 14, sd + 1);
    // 양옆 경계 둔덕
    R(g, 0, 0, 12, H, '#4a5e2c'); R(g, 12, 0, 3, H, '#3a4c22');
    R(g, W - 12, 0, 12, H, '#4a5e2c'); R(g, W - 15, 0, 3, H, '#3a4c22');

    // 관리실(키오스크) 건물
    drawKiosk(g, kiosk.x * TS, kiosk.y * TS, kiosk.w * TS, kiosk.h * TS);

    // ---- 소품 목록
    const props = [];
    const circles = [];
    const rects = [];
    // 울타리·경계: 맵 바운드로 처리. 관리실/화단/울타리(hedge)는 충돌 사각형.
    rects.push({ x: kiosk.x * TS + 2, y: kiosk.y * TS + 26, w: kiosk.w * TS - 4, h: kiosk.h * TS - 28 });
    for (const r of hedgeRects) rects.push({ x: r[0] * TS, y: r[1] * TS + 4, w: r[2] * TS, h: r[3] * TS - 4 });
    for (const r of flowerRects) rects.push({ x: r[0] * TS + 2, y: r[1] * TS + 4, w: r[2] * TS - 4, h: r[3] * TS - 6 });

    // 분수 (광장 중심)
    props.push({ img: S.props.fountain, x: CX, y: CY + 26, sortY: CY + 26 });
    circles.push({ x: CX, y: CY, r: 44 });

    // 나무 — 잔디 구역에 랜덤 배치
    const rnd = rng(77);
    const trees = [];
    let tries = 0;
    while (trees.length < 30 && tries++ < 3000) {
      const tx = 3 + Math.floor(rnd() * (TW - 6)), ty = 4 + Math.floor(rnd() * (TH - 10));
      const x = tx * TS + 8, y = ty * TS + 12;
      if (Math.hypot(x - CX, y - CY) < plazaR + 44) continue;
      if (isPath(tx, ty) || isPath(tx - 1, ty) || isPath(tx + 1, ty)) continue;
      if (inRects(tx, ty, hedgeRects) || inRects(tx, ty, flowerRects)) continue;
      if (tx >= kiosk.x - 1 && tx <= kiosk.x + kiosk.w && ty >= kiosk.y - 1 && ty <= kiosk.y + kiosk.h + 1) continue;
      if (y < 70 || y > H - 60) continue;
      let ok = true;
      for (const t of trees) if (Math.hypot(t.x - x, t.y - y) < 86) { ok = false; break; }
      if (!ok) continue;
      trees.push({ x: x, y: y });
    }
    for (const t of trees) {
      const big = hash2(t.x, t.y, 9) > 0.45;
      props.push({ img: big ? S.props.tree : S.props.treeS, x: t.x, y: t.y + 4, sortY: t.y + 4 });
      circles.push({ x: t.x, y: t.y - 2, r: 5 });
    }

    // 벤치 (광장 둘레)
    const benchAng = [38, 142, 218, 322];
    for (const a of benchAng) {
      const rad = a * Math.PI / 180;
      const bx = Math.round(CX + Math.cos(rad) * 252), by = Math.round(CY + Math.sin(rad) * 252);
      props.push({ img: S.props.bench, x: bx, y: by, sortY: by });
      circles.push({ x: bx, y: by - 4, r: 9 });
    }
    // 가로등
    const lampPos = [
      [CX - 82, 320], [CX + 82, 320], [CX - 82, 600], [CX + 82, 600],
      [CX - 82, 1380], [CX + 82, 1380], [CX - 82, 1680], [CX + 82, 1680],
      [190, CY - 82], [430, CY - 82], [850, CY - 82], [1090, CY - 82],
      [190, CY + 84], [430, CY + 84], [850, CY + 84], [1090, CY + 84]
    ];
    for (const p of lampPos) props.push({ img: S.props.lamp, x: p[0], y: p[1], sortY: p[1] });
    // 쓰레기통 (벤치 옆)
    for (const a of benchAng) {
      const rad = a * Math.PI / 180;
      const bx = Math.round(CX + Math.cos(rad) * 252 + 24), by = Math.round(CY + Math.sin(rad) * 252 + 12);
      props.push({ img: S.props.bin, x: bx, y: by, sortY: by });
    }

    return {
      key: 'park', name: '중앙 공원', W: W, H: H, ground: cv,
      props: props, circles: circles, rects: rects,
      bounds: { x0: 20, y0: 38, x1: W - 20, y1: H - 38 },
      spawn: { x: CX, y: CY + 96 },
      preview: { x: 490, y: 856, w: 300, h: 182 },
      enemyKeys: ['student', 'litterer', 'drunk', 'cyclist', 'vandal', 'thug', 'lady']
    };
  }

  function drawFenceRow(g, x0, y, w, h, sd) {
    R(g, x0, y + Math.floor(h / 2), w, 2, '#2d303c');
    R(g, x0, y + h - 2, w, 2, '#2d303c');
    for (let x = x0 + 4; x < x0 + w; x += 14) {
      R(g, x, y, 3, h, '#3a3e4c');
      R(g, x, y - 3, 3, 4, '#4a4f60');
    }
  }

  function drawKiosk(g, x, y, w, h) {
    // 지붕
    g.fillStyle = '#4a4a52'; g.beginPath(); g.moveTo(x - 2, y + 22); g.lineTo(x + 8, y); g.lineTo(x + w - 8, y); g.lineTo(x + w + 2, y + 22); g.closePath(); g.fill();
    R(g, x + 10, y + 8, w - 20, 2, '#5e606c'); R(g, x - 2, y + 22, w + 4, 3, '#2f3038');
    // 벽
    R(g, x + 4, y + 25, w - 8, h - 27, '#b9ad96'); R(g, x + 4, y + 25, w - 8, 3, '#8f8673');
    R(g, x + w - 14, y + 25, 10, h - 27, '#a59a84');
    // 창문
    R(g, x + 14, y + 34, 32, 26, '#2f3d4c'); R(g, x + 16, y + 36, 28, 22, '#3f5568'); R(g, x + 18, y + 38, 8, 6, '#6f8ea6');
    R(g, x + 14, y + 59, 32, 2, '#7d725d');
    R(g, x + 30, y + 34, 2, 26, '#8a7f6a');
    // 문
    R(g, x + w - 34, y + 40, 20, h - 44, '#6b4a34'); R(g, x + w - 32, y + 43, 16, 16, '#3f5568'); R(g, x + w - 18, y + 62, 2, 2, '#d9c26a');
    // 간판
    R(g, x + 12, y + 26, 44, 7, '#3f6b4a'); R(g, x + 16, y + 28, 30, 3, '#cfd9c0');
    // 옆 의자
    R(g, x + w - 2, y + h - 14, 12, 3, '#8a5c34'); R(g, x + w + 2, y + h - 12, 2, 8, '#2c2e3a'); R(g, x + w + 8, y + h - 12, 2, 8, '#2c2e3a');
  }

  /* ------------------------------------------------------------ 번화가 */
  function buildStreet(S) {
    const TS = 16, TW = 96, TH = 128, W = TW * TS, H = TH * TS;
    const cv = mk(W, H), g = cv.getContext('2d');
    const sd = 9911;
    const R_TOP0 = 0, R_TOP1 = 44;       // 건물(위) 0..43
    const WALK_T0 = 44, WALK_T1 = 52;    // 704..832
    const ROAD0 = 52, ROAD1 = 68;        // 832..1088
    const WALK_B0 = 68, WALK_B1 = 76;    // 1088..1216
    const BLD_B0 = 76;                   // 1216..
    const yWalkT = WALK_T0 * TS, yRoad0 = ROAD0 * TS, yRoad1 = ROAD1 * TS, yWalkB = WALK_B0 * TS, yBldB = BLD_B0 * TS;

    // 1) 바닥 타일
    for (let ty = 0; ty < TH; ty++) {
      for (let tx = 0; tx < TW; tx++) {
        const x = tx * TS, y = ty * TS;
        if (ty >= WALK_T0 && ty < WALK_T1) tilePaver(g, x, y, tx, ty, sd);
        else if (ty >= ROAD0 && ty < ROAD1) tileAsphalt(g, x, y, tx, ty, sd);
        else if (ty >= WALK_B0 && ty < WALK_B1) tilePaver(g, x, y, tx, ty, sd);
        else if (ty < R_TOP1) { R(g, x, y, TS, TS, '#6d6a66'); }
        else { R(g, x, y, TS, TS, '#7d7f86'); }
      }
    }
    // 2) 도로 표식
    const cwRanges = [[18, 26], [66, 74]];  // 타일 열 범위 (횡단보도)
    function inCross(tx) { return (tx >= 18 && tx < 26) || (tx >= 66 && tx < 74); }
    for (let i = 0; i < cwRanges.length; i++) {
      const x0 = cwRanges[i][0] * TS, x1 = cwRanges[i][1] * TS;
      for (let y = yRoad0 + 5; y < yRoad1 - 4; y += 34) {
        R(g, x0 + 5, y, x1 - x0 - 10, 16, '#d3d5d2');
        R(g, x0 + 5, y, x1 - x0 - 10, 2, '#e9eae6');
        // 마모
        for (let k = 0; k < 6; k++) {
          const hx = x0 + 8 + ((hash2(k, y, sd) * (x1 - x0 - 20)) | 0);
          R(g, hx, y + 2 + ((hash2(k + 9, y, sd) * 12) | 0), 4, 2, '#b9bbb8');
        }
      }
    }
    // 중앙선 (노랑 2줄) — 횡단보도 구간은 끊는다
    for (let x = 0; x < W; x += 16) {
      if (inCross((x / TS) | 0)) continue;
      R(g, x, yRoad0 + 125, 16, 3, '#d9b23a'); R(g, x, yRoad0 + 130, 16, 3, '#d9b23a');
    }
    // 차선 점선
    for (let x = 0; x < W; x += 16) {
      if (inCross((x / TS) | 0)) continue;
      if (((x / 16) | 0) % 3 !== 1) continue;
      R(g, x, yRoad0 + 60, 16, 3, '#c8cac6'); R(g, x, yRoad0 + 196, 16, 3, '#c8cac6');
    }
    // 맨홀
    for (const m of [[420, 900], [900, 1030], [1300, 950]]) {
      pe(g, m[0], m[1], 11, 6, '#4e525a'); pe(g, m[0], m[1], 9, 4, '#5f636c');
      R(g, m[0] - 6, m[1], 12, 1, '#484c54');
    }
    // 도로 얼룩
    for (let i = 0; i < 26; i++) {
      const hx = (hash2(i, 3, sd) * W) | 0, hy = yRoad0 + 10 + ((hash2(i, 7, sd) * (yRoad1 - yRoad0 - 24)) | 0);
      pe(g, hx, hy, 6 + hash2(i, 11, sd) * 16, 3 + hash2(i, 13, sd) * 4, 'rgba(70,74,82,0.45)');
    }
    // 3) 연석
    drawCurbs(g, 0, yWalkT, W, 1);            // 보도(위) → 도로
    // 아래쪽 보도: 도로 → 보도 경계
    R(g, 0, yWalkB, W, 3, '#c9c5b6'); R(g, 0, yWalkB - 1, W, 1, '#5e5c54');
    // 4) 보도 디테일: 횡단보도 앞 점자블록(노랑)
    for (const r of cwRanges) {
      const x0 = r[0] * TS + 8, x1 = r[1] * TS - 8;
      patchTactile(g, x0, yWalkT + 44, x1 - x0, 14);
      patchTactile(g, x0, yWalkB + 28, x1 - x0, 14);
    }
    // 5) 건물(위) — 점포 파사드
    drawTopBuildings(g, W, yWalkT, sd);
    // 6) 건물(아래) — 지붕 탑뷰 + 앞면 띠
    drawBottomBuildings(g, W, yWalkB, H, sd);

    // ---- 소품
    const props = [], circles = [], rects = [];
    const rnd = rng(5150);
    // 가로등 (보도 위·아래 일정 간격)
    for (let x = 120; x < W; x += 224) {
      props.push({ img: S.props.lamp, x: x, y: yWalkT + 26, sortY: yWalkT + 26 });
      props.push({ img: S.props.lamp, x: x + 96, y: yWalkB + 4 + 46, sortY: yWalkB + 50 });
    }
    // 쓰레기통 세트 (횡단보도 옆)
    for (const r of cwRanges) {
      const bx = r[1] * TS + 22;
      props.push({ img: S.props.bin, x: bx, y: yWalkT + 34, sortY: yWalkT + 34 });
      props.push({ img: S.props.bin, x: bx + 16, y: yWalkT + 34, sortY: yWalkT + 34 });
      props.push({ img: S.props.bin, x: r[0] * TS - 30, y: yWalkB + 8, sortY: yWalkB + 8 });
    }
    // 라바콘 (횡단보도 모서리)
    for (const r of cwRanges) {
      props.push({ img: S.props.cone, x: r[0] * TS - 14, y: yRoad0 + 16, sortY: yRoad0 + 16 });
      props.push({ img: S.props.cone, x: r[1] * TS + 14, y: yRoad1 - 4, sortY: yRoad1 - 4 });
    }
    // 자판기·화분·소화전
    const vendX = [520, 1160];
    for (const vx of vendX) {
      props.push({ img: S.props.vending, x: vx, y: yWalkT + 30, sortY: yWalkT + 30 });
      rects.push({ x: vx - 12, y: yWalkT + 2, w: 24, h: 26 });
    }
    for (let x = 200; x < W; x += 310) {
      props.push({ img: S.props.planter, x: x, y: yWalkT + 18, sortY: yWalkT + 18 });
      rects.push({ x: x - 15, y: yWalkT + 4, w: 30, h: 12 });
      const x2 = x + 150;
      if (x2 < W - 60) {
        props.push({ img: S.props.planter, x: x2, y: yWalkB + 6, sortY: yWalkB + 6 });
        rects.push({ x: x2 - 15, y: yWalkB - 8, w: 30, h: 12 });
      }
    }
    props.push({ img: S.props.hydrant, x: 300, y: yWalkB + 10, sortY: yWalkB + 10 });
    props.push({ img: S.props.hydrant, x: 1330, y: yWalkT + 24, sortY: yWalkT + 24 });

    return {
      key: 'street', name: '번화가', W: W, H: H, ground: cv,
      props: props, circles: circles, rects: rects,
      bounds: { x0: 16, y0: yWalkT + 10, x1: W - 16, y1: yWalkB - 4 },
      spawn: { x: 420, y: 960 },
      preview: { x: 700, y: 690, w: 380, h: 230 },
      enemyKeys: ['student', 'litterer', 'drunk', 'flyer', 'pee', 'biker', 'biker2', 'lady']
    };
  }

  function patchTactile(g, x, y, w, h) {
    R(g, x, y, w, h, '#d9b23a'); R(g, x, y, w, 1, '#b8922a'); R(g, x, y + h - 1, w, 1, '#8f6e1c');
    for (let i = 2; i < w - 2; i += 6) R(g, x + i, y + 3, 3, h - 6, '#c49a28');
  }

  function drawTopBuildings(g, W, yWalkT, sd) {
    // 점포 블록들: 너비 랜덤, 높이는 yWalkT(704)까지 꽉 참
    const rnd = rng(1207);
    const walls = ['#8f6a55', '#a58a6e', '#7d8592', '#9c8d7c', '#6f7684', '#93785f', '#857a6c'];
    const awn = [['#c8442f', '#f1e8d8'], ['#2f8a8a', '#f1e8d8'], ['#e08a2c', '#f1e8d8'], ['#3f6b9c', '#f1e8d8'], ['#7a9a3c', '#f1e8d8']];
    const signs = ['#3f6b4a', '#8a2f3a', '#2f4f8a', '#8a6a2f', '#5a3f8a'];
    let x = -10, i = 0;
    while (x < W) {
      const bw = 200 + Math.floor(rnd() * 170);
      const wall = walls[Math.floor(rnd() * walls.length)];
      const baseY = yWalkT;                      // 건물 아래 끝(보도 시작)
      const shopH = 72;
      // 벽면
      R(g, x, 0, bw, baseY, wall);
      // 세로 벽돌 결
      for (let yy = 0; yy < baseY - shopH; yy += 12) R(g, x, yy, bw, 1, 'rgba(40,30,26,0.12)');
      // 창문 층
      for (let wy = 28; wy < baseY - shopH - 56; wy += 74) {
        for (let wx = x + 18; wx < x + bw - 30; wx += 46) {
          R(g, wx, wy, 30, 42, '#3a3f4c'); R(g, wx + 2, wy + 2, 26, 38, '#4f6b82');
          R(g, wx + 2, wy + 2, 26, 6, '#6c8ea8'); R(g, wx + 14, wy + 2, 2, 38, '#3a3f4c');
          R(g, wx - 2, wy + 42, 34, 3, '#d8d2c0'); R(g, wx - 2, wy - 3, 34, 3, '#d8d2c0');
          if (rnd() < 0.3) R(g, wx + 4, wy + 26, 8, 14, '#8f6a55');
        }
      }
      // 옥상 난간
      R(g, x, 12, bw, 8, '#5c5a5e'); R(g, x, 20, bw, 2, '#3d3b40');
      // 점포: 어두운 개구부 + 진열
      const sy = baseY - shopH;
      R(g, x + 6, sy + 22, bw - 12, shopH - 22, '#2b2f3b');
      R(g, x + 14, sy + 34, bw - 60, shopH - 40, '#3b556e');
      R(g, x + 14, sy + 34, bw - 60, 8, '#6a8ea8');
      // 진열 상품 색점들
      for (let k = 0; k < 12; k++) {
        const cx = x + 20 + k * ((bw - 80) / 12), cy = sy + 48 + (rnd() * 10 | 0);
        R(g, cx, cy, 8, 8 + (rnd() * 8 | 0), ['#e8c33c', '#c25b3f', '#4aa5c9', '#7bb34e', '#d9a441', '#c88fd0'][Math.floor(rnd() * 6)]);
      }
      // 문
      R(g, x + bw - 42, sy + 30, 26, shopH - 30, '#5c3f2c'); R(g, x + bw - 38, sy + 34, 18, 20, '#3b556e'); R(g, x + bw - 22, sy + 52, 2, 4, '#d9c26a');
      // 차양 (줄무늬)
      const aw = awn[Math.floor(rnd() * awn.length)];
      for (let sx = x + 2; sx < x + bw - 2; sx += 16) {
        R(g, sx, sy + 8, 16, 16, ((sx - x) / 16 % 2 < 1) ? aw[0] : aw[1]);
        R(g, sx + 6, sy + 24, 4, 4, ((sx - x) / 16 % 2 < 1) ? aw[0] : aw[1]);
      }
      R(g, x + 2, sy + 6, bw - 4, 3, '#3a2f2a');
      R(g, x + 2, sy + 8, bw - 4, 1, 'rgba(255,255,255,0.25)');
      // 간판
      const sg = signs[Math.floor(rnd() * signs.length)];
      R(g, x + 16, sy - 22, Math.min(170, bw - 40), 24, '#2a2c36');
      R(g, x + 19, sy - 19, Math.min(164, bw - 46), 18, sg);
      for (let k = 0; k < 5; k++) R(g, x + 28 + k * 22, sy - 14, 14, 8, 'rgba(244,240,224,0.85)');
      // 건물 경계
      R(g, x + bw - 2, 0, 3, baseY, '#2f2b2a');
      x += bw; i++;
    }
    // 보도 경계 어두운 선
    R(g, 0, yWalkT - 2, W, 2, '#3a3835');
  }

  function drawBottomBuildings(g, W, yWalkB, H, sd) {
    const rnd = rng(3033);
    const walls = ['#8f6a55', '#a58a6e', '#7d8592', '#9c8d7c', '#6f7684', '#93785f'];
    const roofs = ['#8b8d94', '#7f828a', '#94969c', '#777a82'];
    // 앞면(가게) 띠: yWalkB .. yWalkB+52
    R(g, 0, yWalkB, W, 56, '#2c2c33');
    let x = -20, i = 0;
    while (x < W) {
      const bw = 210 + Math.floor(rnd() * 170);
      const wall = walls[Math.floor(rnd() * walls.length)];
      const roof = roofs[Math.floor(rnd() * roofs.length)];
      // 가게 앞면
      R(g, x, yWalkB, bw, 56, wall);
      R(g, x, yWalkB, bw, 4, '#d8d2c0');
      for (let wx = x + 14; wx < x + bw - 30; wx += 52) {
        R(g, wx, yWalkB + 14, 34, 30, '#2b2f3b'); R(g, wx + 2, yWalkB + 16, 30, 26, '#3b556e');
        R(g, wx + 2, yWalkB + 16, 30, 6, '#6a8ea8');
      }
      R(g, x + bw - 34, yWalkB + 12, 22, 44, '#3a3f4c');
      // 지붕 (탑뷰)
      const ry = yWalkB + 56;
      R(g, x + 2, ry, bw - 4, H - ry, roof);
      R(g, x + 2, ry, bw - 4, 5, '#5e6068');
      R(g, x + 2, ry, 4, H - ry, '#5e6068');
      R(g, x + bw - 6, ry, 4, H - ry, '#5e6068');
      // 지붕 패널 줄눈
      for (let yy = ry + 26; yy < H; yy += 42) R(g, x + 6, yy, bw - 12, 1, 'rgba(50,52,60,0.35)');
      // 옥상 구조물: 에어컨 실외기·환풍구·물탱크
      for (let k = 0; k < 7; k++) {
        const ox = x + 24 + rnd() * (bw - 90), oy = ry + 30 + rnd() * (H - ry - 120);
        const kind = rnd();
        if (kind < 0.45) {
          R(g, ox, oy, 36, 24, '#a9adb5'); R(g, ox + 2, oy + 2, 32, 20, '#c9ccd2');
          pe(g, ox + 18, oy + 12, 7, 6, '#7f838c'); R(g, ox + 16, oy + 10, 4, 4, '#5f636c');
        } else if (kind < 0.7) {
          R(g, ox, oy, 16, 16, '#8e9299'); R(g, ox + 3, oy + 3, 10, 10, '#5f636c');
        } else if (kind < 0.88) {
          R(g, ox, oy, 22, 22, '#9c9a90'); pe(g, ox + 11, oy + 9, 9, 7, '#b8b6ab'); R(g, ox + 9, oy + 4, 4, 3, '#6f6d64');
        } else {
          R(g, ox, oy, 8, 30, '#6f737c'); R(g, ox, oy, 30, 6, '#6f737c');
        }
      }
      // 건물 경계
      R(g, x + bw - 2, yWalkB, 4, H - yWalkB, '#33313a');
      x += bw; i++;
    }
  }

  /* ------------------------------------------------------------ 조립 */
  function build(S) {
    return { park: buildPark(S), street: buildStreet(S) };
  }

  global.CLEANERMaps = { build: build };
})(window);
