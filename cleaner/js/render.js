/* CLEANER v0.2 — 렌더러: 실제 이미지 배경·스프라이트, 19097풍 밝고 선명한 HUD·홈·결과 */
(function (global) {
  'use strict';
  const W = 360, H = 640;
  const PF = global.PixelFont;
  const TAU = Math.PI * 2;
  let RS = 3;

  const GOLD = ['#fff9cf', '#ffd84a', '#ef8a10'];
  const ORANGE = ['#ffeaa0', '#ffa32e', '#e94f16'];
  const CYAN = ['#f4fcff', '#8fd8ff', '#2a8cf0'];
  const GREEN = ['#dcffb8', '#8df06a', '#2fae3a'];
  const REDG = ['#ffd4c4', '#ff7a5c', '#d02f22'];
  const OUT_NAVY = '#0b1638';
  const OUT_BROWN = '#3a1c06';

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - (1 - t) * (1 - t); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function ellipseShadow(ctx, x, y, rx, ry, a) {
    ctx.fillStyle = 'rgba(12,22,48,' + (a == null ? 0.26 : a) + ')';
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
  }

  /* ============================================================ 행인 */
  function drawPed(ctx, e) {
    const spr = e.spr;
    if (!spr) return;
    const flip = e.face < 0;
    const img = flip ? spr.left : spr.right;
    const bike = e.pat === 'bike';
    const bob = bike ? 0 : Math.abs(Math.sin(e.walkT * 1.6)) * 1.6;
    const sx = Math.round(e.x), sy = Math.round(e.y - bob);
    ellipseShadow(ctx, sx, e.y + 2, bike ? 26 : 14, bike ? 6 : 4.2, 0.24);
    const ax = flip ? (spr.w - spr.ax) : spr.ax;
    ctx.drawImage(img, sx - ax, sy - spr.ay);
    if (e.flash > 0) {
      ctx.globalAlpha = Math.min(0.85, e.flash * 8);
      ctx.drawImage(flip ? spr.silL : spr.sil, sx - ax, sy - spr.ay);
      ctx.globalAlpha = 1;
    }
    // 방금 쓰레기를 버린 무단투기범 표시: 빨간 '!'
    if (e.recent > 0) {
      const hop = Math.sin(e.walkT * 4) * 1.5;
      const bx = sx + (flip ? -2 : 2), by = sy - spr.ay - 12 + hop;
      PF.draw(ctx, '!', bx, by, { scale: 1.5, grad: ['#ffd9c8', '#ff8a6a', '#e0281c'], outline: '#3a0d08', outlineW: 2.2, align: 'center' });
    }
  }

  /* ============================================================ 플레이어 (메이드 청소부) */
  function drawPlayer(ctx, p, G) {
    const M = G.S.maid;
    if (!M.idle) return;
    const x = Math.round(p.x), y = Math.round(p.y);
    ellipseShadow(ctx, x, y + 2, 17, 5.5, 0.28);
    // 대시 잔상
    for (const tr of p.trail) {
      const a = 0.35 * (tr.t / 0.18);
      ctx.globalAlpha = a;
      ctx.drawImage(M.idle, Math.round(tr.x) - M.ax, Math.round(tr.y) - M.ay);
      ctx.globalAlpha = 1;
    }
    // 20콤보 이상: 빗자루 잔상
    if (G.broomGhosts && G.broomGhosts.length) {
      for (const gh of G.broomGhosts) {
        const ga = 0.34 * (1 - gh.t / gh.life);
        if (ga <= 0.01) continue;
        const left = Math.cos(gh.face) < 0;
        const sw = gh.step === 3;
        const img = sw ? (left ? M.swingL : M.swing) : (left ? M.idleL : M.idle);
        const ax = sw ? (left ? (M.swing.width - M.sax) : M.sax) : (left ? (M.idle.width - M.ax) : M.ax);
        const ay = sw ? M.say : M.ay;
        ctx.globalAlpha = ga;
        ctx.drawImage(img, Math.round(gh.x) - ax, Math.round(gh.y) - ay);
        ctx.globalAlpha = 1;
      }
    }
    const faceLeft = Math.cos(p.face) < 0;
    const a = p.atk;
    const swinging = a.active;
    const blink = p.invuln > 0 && (Math.floor(p.invuln * 22) % 2 === 0) && p.dashT <= 0;
    const moving = p.moving;
    const bob = moving ? Math.abs(Math.sin(p.walkT * 1.5)) * 1.8 : Math.sin(G.realT * 2.4) * 0.9;

    if (!blink) {
      if (swinging) {
        const img = faceLeft ? M.swingL : M.swing;
        const ax = faceLeft ? (M.swing.width - M.sax) : M.sax;
        ctx.drawImage(img, x - ax, Math.round(y - bob * 0.4) - M.say);
      } else {
        const img = faceLeft ? M.idleL : M.idle;
        const ax = faceLeft ? (M.idle.width - M.ax) : M.ax;
        ctx.drawImage(img, x - ax, Math.round(y - bob) - M.ay);
      }
      if (p.flash > 0) {
        ctx.globalAlpha = Math.min(0.85, p.flash * 8);
        ctx.drawImage(M.sil, x - M.ax, y - bob - M.ay);
        ctx.globalAlpha = 1;
      }
    }
  }

  /* ============================================================ 쓰레기·던지는 연출·코인 */
  function drawTrash(ctx, t) {
    const img = t.img;
    if (!img) return;
    ellipseShadow(ctx, t.x, t.y + 1, Math.min(14, img.width * 0.40), 3.6, 0.22);
    ctx.drawImage(img, Math.round(t.x - img.width / 2), Math.round(t.y - img.height + 2));
  }

  function drawLitterFx(ctx, G) {
    for (const f of G.litterFx) {
      const k = clamp(f.t / f.dur, 0, 1);
      const x = lerp(f.x0, f.x1, k);
      const y = lerp(f.y0, f.y1, k) - Math.sin(k * Math.PI) * 24;
      const sc = k > 0.9 ? 1.08 : 1;
      const img = f.img;
      if (!img) continue;
      ctx.drawImage(img, Math.round(x - img.width * sc / 2), Math.round(y - img.height * sc + 4));
    }
  }

  function drawSlash(ctx, sl, combo) {
    const p = sl.t / sl.dur;
    const a0 = sl.dir - sl.arc / 2, a1 = sl.dir + sl.arc / 2;
    const sweep = easeOut(Math.min(1, p * 1.6));
    const cur = a0 + (a1 - a0) * sweep;
    const alpha = (1 - p * 0.85);
    if (cur - a0 < 0.05) return;
    const hi = (combo || 0) >= 20;
    ctx.save();
    ctx.lineCap = 'round';
    // 20콤보 이상: 빗자루 잔상 호 2겹
    if (hi && cur - a0 > 0.3) {
      ctx.strokeStyle = 'rgba(255,224,130,' + (alpha * 0.42) + ')'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range - 6, Math.max(a0, cur - 0.55), cur - 0.10); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (alpha * 0.30) + ')'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range - 12, Math.max(a0, cur - 0.46), cur - 0.20); ctx.stroke();
    }
    // 바깥 푸른 글로우
    ctx.strokeStyle = 'rgba(80,170,255,' + (alpha * (hi ? 0.5 : 0.35)) + ')'; ctx.lineWidth = hi ? 17 : 14;
    ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range, a0, cur); ctx.stroke();
    // 하늘빛 몸통
    ctx.strokeStyle = 'rgba(150,222,255,' + (alpha * 0.85) + ')'; ctx.lineWidth = hi ? 9.5 : 8;
    ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range, a0, cur); ctx.stroke();
    // 흰 코어
    ctx.strokeStyle = 'rgba(255,255,255,' + (alpha * 0.98) + ')'; ctx.lineWidth = hi ? 4.4 : 3.6;
    ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range - 1.0, a0, cur); ctx.stroke();
    // 안쪽 속도선 2겹
    for (let k = 1; k <= 2; k++) {
      ctx.strokeStyle = (hi && k === 1 ? 'rgba(255,236,170,' : 'rgba(220,246,255,') + (alpha * 0.5 / k) + ')'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range - 4 - k * 4.0, a0 + (cur - a0) * (0.14 * k), cur); ctx.stroke();
    }
    // 앞머리 반짝임
    const hx = sl.x + Math.cos(cur) * sl.range, hy = sl.y + Math.sin(cur) * sl.range;
    ctx.fillStyle = 'rgba(255,255,255,' + (alpha * 0.9) + ')';
    ctx.beginPath(); ctx.arc(hx, hy, 2.6 + (sl.step === 3 ? 1.4 : 0) + (hi ? 0.8 : 0), 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawShock(ctx, s) {
    const p = s.t / s.dur;
    if (p >= 1) return;
    const e = easeOut(p);
    const r = lerp(s.r0, s.r1, e);
    const alpha = 1 - p;
    const semi = (s.dir != null && s.spread < Math.PI * 2 - 0.01);
    const baseA = semi ? s.dirDeg - s.spread / 2 : 0;
    const endA = semi ? s.dirDeg + s.spread / 2 : Math.PI * 2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < s.rings; i++) {
      const rrad = r * (0.52 + 0.48 * (i + 1) / s.rings);
      const w = 1.6 + i * 0.7;
      ctx.strokeStyle = 'rgba(255,214,80,' + (alpha * (0.85 - i * 0.12)) + ')';
      ctx.lineWidth = w;
      const segs = 6;
      for (let k = 0; k < segs; k++) {
        const aa0 = baseA + (endA - baseA) * (k / segs) + p * 0.3;
        const aa1 = baseA + (endA - baseA) * ((k + 0.82) / segs) + p * 0.3;
        ctx.beginPath(); ctx.arc(s.x, s.y, rrad, aa0, Math.min(aa1, endA)); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,250,220,' + (alpha * 0.7) + ')';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(s.x, s.y, rrad, baseA + (endA - baseA) * 0.1, baseA + (endA - baseA) * 0.45); ctx.stroke();
    }
    if (s.rays) {
      const rIn = Math.max(14, r * 0.18), rOut = r * 1.04;
      ctx.lineCap = 'round';
      for (let i = 0; i < s.rays; i++) {
        const ang = semi
          ? baseA + (s.rays === 1 ? 0 : (i / (s.rays - 1)) * (endA - baseA)) + Math.sin(i * 12.9) * 0.03
          : (i / s.rays) * Math.PI * 2 + i * 0.137;
        const lenK = 0.5 + ((i * 37) % 100) / 100 * 0.6;
        const x0 = s.x + Math.cos(ang) * rIn, y0 = s.y + Math.sin(ang) * rIn;
        const x1 = s.x + Math.cos(ang) * (rIn + (rOut - rIn) * lenK), y1 = s.y + Math.sin(ang) * (rIn + (rOut - rIn) * lenK);
        ctx.strokeStyle = (i % 3 === 0) ? 'rgba(255,252,225,' + (alpha * 0.95) + ')' : 'rgba(255,206,70,' + (alpha * 0.8) + ')';
        ctx.lineWidth = (i % 3 === 0) ? 2.2 : 1.3;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    }
    if (p < 0.5 && s.rays) {
      const sr = r * 0.42, a = (1 - p * 2) * 0.85;
      ctx.fillStyle = 'rgba(255,253,226,' + a + ')';
      ctx.beginPath();
      const spikes = 11;
      for (let i = 0; i < spikes * 2; i++) {
        const ang = (i / (spikes * 2)) * TAU + 0.2;
        const rad = (i % 2 === 0) ? sr : sr * 0.4;
        const px = s.x + Math.cos(ang) * rad, py = s.y + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawFloater(ctx, f, G) {
    const p = f.t / f.life;
    const alpha = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
    const y = f.y - 18 * easeOut(Math.min(1, p * 1.8));
    const x = Math.round(f.x);
    if (f.kind === 'dmg') {
      PF.draw(ctx, f.text, x, y - 16, { scale: 2.5, grad: GOLD, outline: OUT_BROWN, outlineW: 2.6, shadow: '#2a1404', align: 'center', alpha: alpha });
    } else if (f.kind === 'dmg2') {
      PF.draw(ctx, f.text, x, y - 10, { scale: 1.5, grad: ['#ffffff', '#ffe9a0'], outline: OUT_BROWN, outlineW: 2.0, align: 'center', alpha: alpha });
    } else if (f.kind === 'bomb') {
      let sc = 3.4;
      if (PF.width(f.text, sc) > 336) sc = 2.5;
      const w = PF.width(f.text, sc);
      const sx = clamp(x, w / 2 + 6, W - w / 2 - 6);
      PF.draw(ctx, f.text, sx, y - 26, { scale: sc, grad: GOLD, outline: OUT_BROWN, outlineW: 3.2, shadow: '#2a1404', align: 'center', alpha: alpha });
    } else if (f.kind === 'time') {
      PF.draw(ctx, f.text, x, y, { scale: 1.25, grad: GREEN, outline: '#0f3a12', outlineW: 1.8, align: 'center', alpha: alpha });
    } else if (f.kind === 'bonus') {
      PF.draw(ctx, f.text, x, y - 12, { scale: 1.85, grad: ORANGE, outline: '#5a1506', outlineW: 2.4, shadow: '#2a0a02', align: 'center', alpha: alpha, skew: -0.12 });
    } else if (f.kind === 'coin') {
      PF.draw(ctx, f.text, x, y - 4, { scale: 1.1, grad: ['#fffbe0', '#ffd54a'], outline: '#4a2a06', outlineW: 1.6, align: 'center', alpha: alpha });
    } else {
      PF.draw(ctx, f.text, x, y, { scale: 1, color: '#ffe28a', outline: '#4a3008', outlineW: 1.6, align: 'center', alpha: alpha });
    }
  }

  function drawParticles(ctx, G) {
    for (const p of G.particles) {
      const k = p.t / p.life;
      const a = 1 - k;
      if (p.kind === 'dust') {
        ctx.globalAlpha = 0.42 * a;
        ctx.fillStyle = p.color;
        const s = p.size * (0.6 + k * 0.9);
        ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, TAU); ctx.fill();
      } else if (p.kind === 'spark') {
        ctx.globalAlpha = Math.min(1, a * 1.4);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x - p.size / 2), Math.round(p.y - p.size / 2), p.size, p.size);
      } else {
        ctx.globalAlpha = Math.min(1, a * 1.5);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ============================================================ 토네이도 — 3레이어 (① 바닥 ② 소용돌이 ③ 상단) · 1.7초 */
  const TOR_PREP = 0.133, TOR_GROW = 0.417, TOR_SUCK = 1.100, TOR_BURST = 1.300;

  /* ① 바닥: 타원 그림자 · 먼지 · 충격파 링 2겹 · 깨끗한 원형 광택 */
  function drawTornadoFloor(ctx, G) {
    const s = G.sig, t = s.t;
    if (t < TOR_PREP) {
      // 발동 준비 0~8f: 플레이어 주변 60px 흰색 섬광
      const pp = { x: G.player.x - G.cam.x, y: G.player.y - G.cam.y };
      const k = clamp(t / TOR_PREP, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(pp.x, pp.y - 10, 0, pp.x, pp.y - 10, 72);
      rg.addColorStop(0, 'rgba(255,255,255,' + (0.35 + 0.45 * k) + ')');
      rg.addColorStop(0.7, 'rgba(190,235,255,' + (0.28 + 0.28 * k) + ')');
      rg.addColorStop(1, 'rgba(120,200,255,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(pp.x, pp.y - 10, 72, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * (1 - k * 0.35)) + ')';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(pp.x, pp.y - 10, 60 * (0.6 + 0.4 * k), 0, TAU); ctx.stroke();
      ctx.restore();
      return;
    }
    const grow = s.grow;
    if (grow <= 0.01) return;
    const fade = s.fade == null ? 1 : s.fade;
    if (fade <= 0.01) return;
    const cx = s.cx, cy = s.cy, R = 178 * grow;
    const botY = cy + 200 * grow;
    ctx.save();
    ctx.globalAlpha = fade;
    // ① 바닥 타원 그림자
    ctx.fillStyle = 'rgba(8,16,36,0.30)';
    ctx.beginPath(); ctx.ellipse(cx, botY + 2, R * 0.82, R * 0.22, 0, 0, TAU); ctx.fill();
    // ① 바닥 동심원 링 2겹 (하늘빛 회전 호)
    ctx.lineCap = 'round';
    for (let k = 0; k < 2; k++) {
      const rr = R * (0.52 + 0.24 * k) * (1 + 0.04 * Math.sin(t * 7 + k));
      ctx.strokeStyle = k === 0 ? 'rgba(255,255,255,0.85)' : 'rgba(120,205,255,0.62)';
      ctx.lineWidth = k === 0 ? 4.4 : 3;
      const sp = t * (3.6 + k * 1.3) + k;
      ctx.beginPath(); ctx.ellipse(cx, botY, rr, rr * 0.28, 0, sp, sp + 4.2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, botY, rr, rr * 0.28, 0, sp + Math.PI, sp + Math.PI + 3.2); ctx.stroke();
    }
    // 대폭발 뒤: 바닥 깨끗한 원형 광택
    if (t >= TOR_SUCK) {
      const gk = clamp((t - TOR_SUCK) / 0.3, 0, 1);
      ctx.save();
      ctx.translate(cx, botY); ctx.scale(1, 0.32);
      const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.9);
      rg.addColorStop(0, 'rgba(235,250,255,' + (0.42 * gk) + ')');
      rg.addColorStop(0.6, 'rgba(155,225,255,' + (0.22 * gk) + ')');
      rg.addColorStop(1, 'rgba(120,200,255,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,250,220,' + (0.75 * gk) + ')';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(cx, botY, R * (0.5 + 0.4 * gk), R * (0.5 + 0.4 * gk) * 0.30, 0, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }

  /* ② 소용돌이: PNG + 두꺼운 반투명 바람 덩어리 + 회전 밴드 9겹 (얇은 나선 곡선 없음) */
  function drawTornadoVortex(ctx, G) {
    const s = G.sig, t = s.t;
    if (t < TOR_PREP || s.grow <= 0.01) return;
    const fade = s.fade == null ? 1 : s.fade;
    if (fade <= 0.01) return;
    const grow = s.grow, cx = s.cx, cy = s.cy, R = 178 * grow;
    const topY = cy - 212 * grow, botY = cy + 200 * grow;
    const rTop = R, rBot = R * 0.30;
    ctx.save();
    ctx.globalAlpha = fade;

    // 두꺼운 반투명 바람 덩어리 6겹
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const k = (i + 0.5) / 6;
      const yy = botY - (botY - topY) * k;
      const rr = rBot + (rTop - rBot) * Math.pow(k, 1.22);
      const ex = cx + Math.sin(t * 2.6 + k * 3.2) * 9 * k;
      const a0 = t * (4.6 + k * 1.6) + i * 1.15;
      ctx.strokeStyle = (i % 2) ? 'rgba(180,228,255,0.20)' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 15 + (i % 3) * 5;
      ctx.beginPath(); ctx.ellipse(ex, yy, rr * 0.92, rr * 0.26, 0, a0, a0 + 2.1); ctx.stroke();
    }

    // 토네이도 PNG: scale 0.5→1.0, alpha 0→0.95, 흡입 중 회전·스케일 변화
    const tex = G.S.tornadoTex;
    if (tex) {
      const gk = clamp((t - TOR_PREP) / (TOR_GROW - TOR_PREP), 0, 1);
      const pScale = lerp(0.5, 1.0, easeOut(gk));
      const pAlpha = lerp(0, 0.95, gk);
      const pulse = t < TOR_SUCK ? 1 + 0.035 * Math.sin(t * 24) : 1;
      const tw = R * 2.06 * pScale * pulse, th = (botY - topY) * 1.14 * pScale * pulse;
      ctx.save();
      ctx.translate(cx, (topY + botY) / 2);
      ctx.rotate(Math.sin(t * 5.2) * 0.07);
      ctx.globalAlpha = fade * pAlpha;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(tex, -tw / 2, -th / 2 - th * 0.02);
      ctx.restore();
    }
    ctx.globalAlpha = fade;

    // 회전 밴드 9겹
    const L = 9;
    for (let i = 0; i < L; i++) {
      const k = i / (L - 1);
      const yy = botY - (botY - topY) * k;
      const rr = rBot + (rTop - rBot) * Math.pow(k, 1.22);
      const ex = cx + Math.sin(t * 2.6 + k * 3.2) * 9 * k;
      const a0 = t * (6 + k * 3.2) + i * 0.85;
      ctx.lineWidth = (i % 3 === 0) ? 3.0 : 1.8;
      ctx.strokeStyle = (i % 3 === 0) ? 'rgba(255,238,170,0.60)' : (i % 2 ? 'rgba(190,235,255,0.52)' : 'rgba(255,255,255,0.52)');
      ctx.beginPath(); ctx.ellipse(ex, yy, rr, rr * 0.27, 0, a0, a0 + 1.7 + (i % 3) * 0.34); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(ex, yy, rr, rr * 0.27, 0, a0 + Math.PI, a0 + Math.PI + 1.4 + (i % 3) * 0.3); ctx.stroke();
    }

    // 꼭대기 소용돌이 테두리 2겹
    const tx0 = cx + Math.sin(t * 2.6 + 3.2) * 9;
    ctx.strokeStyle = 'rgba(240,250,255,0.85)'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.ellipse(tx0, topY, rTop, rTop * 0.27, 0, t * 5, t * 5 + 4.4); ctx.stroke();
    ctx.strokeStyle = 'rgba(160,225,255,0.7)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(tx0, topY, rTop * 0.7, rTop * 0.19, 0, t * 7 + 2, t * 7 + 5.6); ctx.stroke();

    // 중심 코어 글로우
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cg = ctx.createRadialGradient(cx, cy - 10, 0, cx, cy - 10, R * 0.95);
    cg.addColorStop(0, 'rgba(255,255,255,0.20)');
    cg.addColorStop(0.35, 'rgba(150,225,255,0.13)');
    cg.addColorStop(1, 'rgba(60,140,255,0)');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(cx, cy - 10, R * 0.95, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  /* ③ 상단: 휘말리는 파편 48개 (크기·밝기 다양) — 대폭발 전까지 */
  function drawTornadoTop(ctx, G) {
    const s = G.sig, t = s.t;
    if (t < TOR_PREP || t >= TOR_SUCK || s.grow <= 0.01) return;
    const fade = s.fade == null ? 1 : s.fade;
    const grow = s.grow, cx = s.cx, cy = s.cy, R = 178 * grow;
    const topY = cy - 212 * grow, botY = cy + 200 * grow;
    const rTop = R, rBot = R * 0.30;
    ctx.save();
    for (let i = 0; i < 48; i++) {
      const k = ((i * 0.371) + t * 0.13) % 1;
      const yy = botY - (botY - topY) * k;
      const rr = (rBot + (rTop - rBot) * Math.pow(k, 1.05)) * (0.70 + 0.30 * Math.sin(i * 3.1 + t * 2.4));
      const ang = t * (8 + (i % 5) * 1.4) + i * 1.93;
      const ex = cx + Math.sin(t * 2.6 + k * 3.2) * 9 * k;
      const px = ex + Math.cos(ang) * rr;
      const py = yy + Math.sin(ang) * rr * 0.23;
      const bright = 0.55 + 0.45 * Math.sin(i * 1.7 + t * 9);
      ctx.fillStyle = i % 3 === 0 ? '#ffe28a' : (i % 3 === 1 ? '#d7f0ff' : '#ffffff');
      ctx.globalAlpha = fade * (0.5 + 0.45 * bright);
      const sz = 2 + (i % 4);
      ctx.fillRect(Math.round(px), Math.round(py), sz, sz - (i % 2));
    }
    ctx.restore();
  }

  /* ③ 상단: 흡입되는 쓰레기·적 — 적은 원형으로 분산, 스케일 1.0 → 0.65 */
  function drawTornadoCaptured(ctx, G) {
    const s = G.sig;
    for (const t of s.capTrash) {
      const img = t.img;
      if (!img) continue;
      const sc = 1 - 0.35 * (t.suckK || 0);
      ctx.drawImage(img, Math.round(t.sx - img.width * sc / 2), Math.round(t.sy - img.height * sc + 2), Math.round(img.width * sc), Math.round(img.height * sc));
    }
    for (let i = 0; i < s.captured.length; i++) {
      const e = s.captured[i];
      const sc = 1 - 0.35 * (e.suckK || 0);
      const dir = e.orbDir || 1;
      const spin = dir * (Math.sin(s.t * 7 + i * 1.3) * 0.35 + (e.suckK || 0) * s.t * 1.6);
      ctx.save();
      ctx.translate(Math.round(e.sx), Math.round(e.sy));
      ctx.rotate(spin);
      ctx.scale(sc, sc);
      const spr = e.spr, left = e.face < 0;
      if (spr) {
        const img = left ? spr.left : spr.right;
        const ax = left ? (spr.w - spr.ax) : spr.ax;
        ctx.drawImage(img, -ax, -spr.ay);
        if ((i + Math.floor(s.t * 10)) % 3 === 0) {
          ctx.globalAlpha = 0.5;
          ctx.drawImage(left ? spr.silL : spr.sil, -ax, -spr.ay);
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
    }
  }

  /* ============================================================ 불도저 — 축소(화면 높이 22%) · 바닥 접촉감 · 1.6초 */
  function drawDozerPile(ctx, G) {
    const s = G.sig;
    const all = [];
    for (const e of s.captured) all.push(e);
    for (const t of s.capTrash) all.push(t);
    all.sort(function (a, b) { return (a.slotY || 0) - (b.slotY || 0); });
    for (const o of all) {
      if (o.img) {
        ctx.drawImage(o.img, Math.round(o.sx - o.img.width / 2), Math.round(o.sy - o.img.height + 2));
      } else if (o.spr) {
        ctx.save();
        ctx.translate(Math.round(o.sx), Math.round(o.sy));
        const spr = o.spr, left = o.face < 0;
        const img = left ? spr.left : spr.right;
        const ax = left ? (spr.w - spr.ax) : spr.ax;
        ctx.rotate(Math.sin(s.t * 18 + o.slotI) * 0.12);
        ctx.drawImage(img, -ax, -spr.ay + spr.ay * 0.45);
        if ((o.slotI + Math.floor(s.t * 12)) % 4 === 0) {
          ctx.globalAlpha = 0.45;
          ctx.drawImage(left ? spr.silL : spr.sil, -ax, -spr.ay + spr.ay * 0.45);
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      }
    }
  }

  /* 지나간 자리 깨끗한 띠 (0.5초 유지) */
  function drawCleanBand(ctx, band) {
    const a = clamp(1 - band.t / band.life, 0, 1);
    if (a <= 0) return;
    const w = Math.max(0, band.x1 - band.x0);
    if (w <= 0) return;
    const y0 = band.y - 102, h = 160;
    ctx.save();
    const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
    g.addColorStop(0, 'rgba(220,244,255,0)');
    g.addColorStop(0.5, 'rgba(224,246,255,' + (0.22 * a) + ')');
    g.addColorStop(1, 'rgba(220,244,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(band.x0, y0, w, h);
    for (let i = 0; i < 14; i++) {
      const sx = band.x0 + ((i * 73 + Math.floor(band.t * 40) * 5) % Math.max(1, w));
      const sy = band.y - 84 + ((i * 29) % 110);
      const tw = 0.5 + 0.5 * Math.sin(band.t * 30 + i * 2.1);
      ctx.fillStyle = 'rgba(255,253,228,' + (0.7 * a * tw) + ')';
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.restore();
  }

  /* 타이어 자국 (0.6초 유지) */
  function drawTireTracks(ctx, tracks) {
    ctx.save();
    for (const tk of tracks) {
      const a = clamp(1 - tk.t / tk.life, 0, 1);
      ctx.fillStyle = 'rgba(14,14,22,' + (0.36 * a) + ')';
      ctx.beginPath(); ctx.ellipse(tk.x, tk.y, 17, 4.6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(72,64,50,' + (0.26 * a) + ')';
      ctx.beginPath(); ctx.ellipse(tk.x, tk.y + 1, 11, 2.4, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawBulldozerSig(ctx, G) {
    const s = G.sig, t = s.t, img = G.S.dozer;
    const sc = s.dozerScale || 1;
    const w = (s.dozerW || 221) * sc, h = (s.dozerH || 141) * sc;
    const dx = s.dozerX, gy = s.dozerY;
    const topY = gy - h + 6;      // 휠 밑면이 바닥선 gy 에 닿는다

    // 0~10f 시동: 좌측 경고 스트라이프 + 바닥 그림자 먼저 등장 (차체는 아직 화면 밖)
    if (t < 0.167) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 40);
      ctx.save();
      for (let y = 250; y < 560; y += 26) {
        ctx.fillStyle = (Math.floor(y / 26) % 2 === 0) ? 'rgba(255,204,60,' + (0.5 + 0.3 * pulse) + ')' : 'rgba(24,26,36,0.8)';
        ctx.fillRect(0, y, 12 + pulse * 4, 26);
      }
      const ww = 22 + pulse * 5;
      ctx.fillStyle = '#ffcc3c'; ctx.strokeStyle = '#2a1a06'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(40, 372 - ww); ctx.lineTo(40 + ww, 372 + ww * 0.7); ctx.lineTo(40 - ww, 372 + ww * 0.7); ctx.closePath();
      ctx.fill(); ctx.stroke();
      PF.draw(ctx, '!', 40, 352, { scale: 2.0, color: '#2a1a06', align: 'center' });
      ctx.restore();
      if (s.shadowAlpha > 0) {
        ctx.fillStyle = 'rgba(6,8,16,' + (0.38 * s.shadowAlpha) + ')';
        ctx.beginPath(); ctx.ellipse(dx + w * 0.5, gy + 4, w * 0.46, h * 0.12, 0, 0, TAU); ctx.fill();
      }
      return;
    }
    if (s.dozerGone) return;
    const bladeX = dx + w * 0.94;

    // ① 차량 바로 아래 검은 반투명 타원 그림자 (바닥 접촉감)
    ctx.fillStyle = 'rgba(6,8,16,0.42)';
    ctx.beginPath(); ctx.ellipse(dx + w * 0.50, gy + 4, w * 0.47, h * 0.12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(6,8,16,0.24)';
    ctx.beginPath(); ctx.ellipse(dx + w * 0.50, gy + 6, w * 0.36, h * 0.07, 0, 0, TAU); ctx.fill();

    // 뒤쪽 잔상 3개
    if (img && t < 1.44) {
      for (let k = 3; k >= 1; k--) {
        ctx.globalAlpha = 0.20 / k;
        ctx.drawImage(img, Math.round(dx - k * 24 * sc), Math.round(topY), Math.round(w), Math.round(h));
      }
      ctx.globalAlpha = 1;
    }
    // 불도저 본체 (화면 높이 22% 크기)
    if (img) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, Math.round(dx), Math.round(topY), Math.round(w), Math.round(h));
      ctx.imageSmoothingEnabled = false;
    }
    // ② 바퀴 회전 애니메이션: 어두운 원 + 회전 하이라이트 (PNG 좌표 뒤 52,144 · 앞 151,143)
    const scl = h / 177;
    const wheels = [52, 151];
    for (let i = 0; i < wheels.length; i++) {
      const wxc = dx + wheels[i] * scl, wyc = topY + 144 * scl, wr = 23 * scl;
      ctx.save();
      ctx.beginPath(); ctx.arc(wxc, wyc, wr * 0.72, 0, TAU); ctx.clip();
      ctx.fillStyle = 'rgba(10,10,16,0.36)';
      ctx.fillRect(wxc - wr, wyc - wr, wr * 2, wr * 2);
      ctx.strokeStyle = 'rgba(255,214,110,0.78)';
      ctx.lineWidth = Math.max(1.8, wr * 0.16);
      ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const a = s.wheelRot + i * 0.9 + k * (TAU / 3);
        ctx.beginPath();
        ctx.moveTo(wxc + Math.cos(a) * wr * 0.22, wyc + Math.sin(a) * wr * 0.22);
        ctx.lineTo(wxc + Math.cos(a) * wr * 0.62, wyc + Math.sin(a) * wr * 0.62);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,246,200,0.92)';
      ctx.beginPath();
      ctx.arc(wxc + Math.cos(s.wheelRot * 1.3 + i) * wr * 0.42, wyc + Math.sin(s.wheelRot * 1.3 + i) * wr * 0.42, wr * 0.13, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // ③ 밀판 앞 짧고 굵은 금색 충격 효과 10개 (길게 뻗는 별 모양 광선 없음)
    if (t < 1.30 && bladeX > 8 && bladeX < 372) {
      ctx.save();
      ctx.lineCap = 'round';
      const N = 10;
      const cy = gy - h * 0.42;
      for (let i = 0; i < N; i++) {
        const an = -0.85 + (i / (N - 1)) * 1.7 + Math.sin(i * 7.3) * 0.03;
        const len = 15 + ((i * 53) % 12) + Math.sin(t * 26 + i) * 2.5;
        const px = bladeX + Math.cos(an) * (len * 0.5 + 2), py = cy + Math.sin(an) * (len * 0.5 + 2) * 1.25;
        ctx.strokeStyle = (i % 3 === 0) ? 'rgba(255,253,232,0.95)' : 'rgba(255,206,72,0.86)';
        ctx.lineWidth = (i % 3 === 0) ? 5.5 : 4.2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(an) * len, py + Math.sin(an) * len * 1.25);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* ============================================================ 월드 */
  function renderWorld(ctx, G) {
    const map = G.map, p = G.player, S = G.S;
    const cx = Math.round(G.cam.x), cy = Math.round(G.cam.y);
    ctx.save();
    ctx.translate(-cx + G.shakeX, -cy + G.shakeY);

    // 배경 (360×640 픽셀아트 — 1:1)
    if (map.ground) ctx.drawImage(map.ground, 0, 0);

    // 필살기 바닥 데칼: 깨끗한 띠(0.5초) · 타이어 자국(0.6초)
    if (G.sig && G.sig.band) drawCleanBand(ctx, G.sig.band);
    if (G.sig && G.sig.tracks && G.sig.tracks.length) drawTireTracks(ctx, G.sig.tracks);

    // 바닥에 떨어진 쓰레기
    for (const t of G.trash) {
      if (t.cleaned || t.captured) continue;
      drawTrash(ctx, t);
    }
    // 던져서 떨어지는 중인 쓰레기
    drawLitterFx(ctx, G);

    // y 정렬: 행인 + 플레이어
    const list = [];
    for (const e of G.enemies) {
      if (e.dead || e.captured) continue;
      list.push({ y: e.y, k: 1, o: e });
    }
    list.push({ y: p.y + 1, k: 2, o: p });
    list.sort(function (a, b) { return a.y - b.y; });
    for (const it of list) {
      if (it.k === 1) drawPed(ctx, it.o);
      else drawPlayer(ctx, it.o, G);
    }

    // 코인 픽업
    for (const c of G.pickups) {
      const bob = Math.sin(c.t * 14) * 1.5;
      ctx.drawImage(S.coin, Math.round(c.x - 8), Math.round(c.y - 8 + bob));
    }

    // 슬래시·충격파·파티클 (토네이도 발동 중엔 파티클을 상단 레이어에서 그린다)
    for (const sl of G.slashes) drawSlash(ctx, sl, G.combo);
    for (const sh of G.shocks) drawShock(ctx, sh);
    if (!(G.sig.active && G.sig.type === 'tornado')) drawParticles(ctx, G);

    ctx.restore();
  }

  /* ============================================================ HUD (19097 스타일) */
  function drawIconClock(ctx, x, y, r) {
    ctx.fillStyle = '#0b1638';
    ctx.beginPath(); ctx.arc(x, y, r + 1.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#0b1638'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - r * 0.58); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + r * 0.45, y + r * 0.2); ctx.stroke();
  }

  function drawCoinHud(ctx, x, y) {
    // 금화 아이콘 (고해상도 벡터) — 중심 (x,y), 반지름 8
    ctx.save();
    ctx.fillStyle = '#7a4a10';
    ctx.beginPath(); ctx.arc(x, y, 8.2, 0, TAU); ctx.fill();
    const g = ctx.createLinearGradient(0, y - 8, 0, y + 8);
    g.addColorStop(0, '#fff3a0'); g.addColorStop(0.5, '#ffcf3c'); g.addColorStop(1, '#e2901a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 6.8, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fff0a8'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(x, y, 4.6, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.ellipse(x - 2.2, y - 2.6, 2.0, 1.2, -0.6, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function pillBar(ctx, x, y, w, h, ratio, cTop, cBot, empty) {
    ctx.fillStyle = 'rgba(8,14,34,0.92)';
    rr(ctx, x - 1.5, y - 1.5, w + 3, h + 3, h / 2 + 1.5); ctx.fill();
    ctx.fillStyle = empty || '#1a2547';
    rr(ctx, x, y, w, h, h / 2); ctx.fill();
    const fw = Math.round(w * clamp(ratio, 0, 1));
    if (fw > 2) {
      ctx.save();
      rr(ctx, x, y, w, h, h / 2); ctx.clip();
      ctx.fillStyle = cBot; ctx.fillRect(x, y, fw, h);
      ctx.fillStyle = cTop; ctx.fillRect(x, y, fw, Math.max(2, h * 0.48));
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x + 2, y + 1.5, Math.max(0, fw - 4), Math.max(1, h * 0.18));
      ctx.restore();
    }
  }

  function drawHUD(ctx, G) {
    const S = G.S;
    // ── 좌상단: 메이드 원형 초상화
    const ax = 34, ay = 38, ar = 27;
    ctx.fillStyle = 'rgba(8,14,34,0.55)';
    ctx.beginPath(); ctx.arc(ax, ay + 1.5, ar + 2.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#13234e';
    ctx.beginPath(); ctx.arc(ax, ay, ar, 0, TAU); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(ax, ay, ar - 1.5, 0, TAU); ctx.clip();
    ctx.fillStyle = '#3f6fd6';
    ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
    if (S.portrait) ctx.drawImage(S.portrait, ax - 24, ay - 30, 48, 48);
    ctx.restore();
    ctx.strokeStyle = '#0b1638'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(ax, ay, ar, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#d9ecff'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(ax, ay, ar - 1.2, 0, TAU); ctx.stroke();

    // ── 이름 · HP · 게이지
    PF.draw(ctx, '메이드 청소부', 48, 5, { scale: 0.86, color: '#ffffff', outline: '#0b1638', outlineW: 2, spacing: 0.2 });
    const hpR = G.hp / G.maxhp;
    pillBar(ctx, 48, 23, 96, 11, hpR, hpR > 0.35 ? '#b8ff86' : '#ffb08c', hpR > 0.35 ? '#39c24a' : '#e0492f');
    const gaugeFull = G.gauge >= 100;
    pillBar(ctx, 48, 37, 96, 8, G.gauge / 100, gaugeFull ? '#fff4b8' : '#aee6ff', gaugeFull ? '#ffb21c' : '#2f86f0');
    if (gaugeFull) {
      ctx.fillStyle = 'rgba(255,240,150,' + (0.22 + 0.22 * Math.sin(G.realT * 12)) + ')';
      rr(ctx, 48, 37, 96, 8, 4); ctx.fill();
    }

    // ── 상단 중앙: 시계 + 타이머
    drawIconClock(ctx, 152, 26, 8.5);
    const tl = G.timeLeft;
    PF.draw(ctx, fmtTime(tl), 165, 13, { scale: 1.28, grad: tl < 15 ? REDG : ['#ffffff', '#d6e9ff'], outline: '#0b1638', outlineW: 2.4, shadow: '#081026' });

    // ── 우상단: 코인 + 일시정지
    ctx.fillStyle = 'rgba(8,14,34,0.62)';
    rr(ctx, 244, 12, 68, 24, 12); ctx.fill();
    drawCoinHud(ctx, 256, 24);
    PF.draw(ctx, fmtComma(G.coins), 308, 14, { scale: 1.05, color: '#ffffff', outline: '#0b1638', outlineW: 2, align: 'right' });
    // 일시정지 버튼 (둥근 파랑)
    const pz = { x: 334, y: 26, r: 14 };
    ctx.fillStyle = '#0b1638';
    ctx.beginPath(); ctx.arc(pz.x, pz.y, pz.r + 2, 0, TAU); ctx.fill();
    const pg = ctx.createLinearGradient(0, pz.y - pz.r, 0, pz.y + pz.r);
    pg.addColorStop(0, '#4d7cf0'); pg.addColorStop(1, '#213fa8');
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.arc(pz.x, pz.y, pz.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#a9ccff'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(pz.x, pz.y, pz.r - 1.2, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    rr(ctx, pz.x - 5.2, pz.y - 6, 3.8, 12, 1.2); ctx.fill();
    rr(ctx, pz.x + 1.4, pz.y - 6, 3.8, 12, 1.2); ctx.fill();

    // ── 임무 카드 (반투명 남색 + 노란 네모)
    ctx.fillStyle = 'rgba(10,18,44,0.62)';
    rr(ctx, 8, 70, 176, 42, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(160,200,255,0.28)'; ctx.lineWidth = 1;
    rr(ctx, 8.5, 70.5, 175, 41, 8); ctx.stroke();
    ctx.fillStyle = '#ffd45e';
    ctx.fillRect(15, 78, 7, 7);
    PF.draw(ctx, '마을의 쓰레기를 청소하세요!', 26, 74, { scale: 0.84, color: '#ffffff', outline: '#0b1638', outlineW: 1.6 });
    PF.draw(ctx, '(' + G.cleaned + ' / ' + G.cleanGoal + ')', 26, 91, { scale: 0.95, grad: ['#fff6c0', '#ffc83a'], outline: '#0b1638', outlineW: 1.8 });

    // ── 오염도 게이지
    const pol = Math.min(100, Math.round(G.trash.length / G.pollutionMax * 100));
    ctx.fillStyle = 'rgba(10,18,44,0.62)';
    rr(ctx, 8, 116, 176, 22, 8); ctx.fill();
    PF.draw(ctx, '오염도', 15, 120, { scale: 0.8, color: '#cfe2ff', outline: '#0b1638', outlineW: 1.4 });
    const pcol = pol < 55 ? ['#c8ffa0', '#3fc44f'] : (pol < 75 ? ['#fff3a0', '#f0a821'] : ['#ffc4ae', '#e0402c']);
    pillBar(ctx, 50, 123.5, 92, 8, pol / 100, pcol[0], pcol[1]);
    PF.draw(ctx, pol + '%', 176, 119, { scale: 0.85, grad: pol >= 75 ? REDG : ['#ffffff', '#cfe2ff'], outline: '#0b1638', outlineW: 1.8, align: 'right' });
    if (pol >= 75) {
      ctx.fillStyle = 'rgba(255,60,40,' + (0.15 + 0.12 * Math.sin(G.realT * 10)) + ')';
      rr(ctx, 8, 116, 176, 22, 8); ctx.fill();
    }
    // ── 위기 웨이브 표시 / 오염 경고(75%↑) 띠 — HUD 바로 아래 (화면 중앙 안 가림)
    const wsHud = G.waveState;
    if (wsHud && wsHud.active) {
      const wh = wsHud.active;
      const remain = Math.max(0, wh.dur - wh.t);
      const pulse = 0.5 + 0.5 * Math.sin(G.realT * 12);
      ctx.fillStyle = 'rgba(120,18,10,0.86)';
      rr(ctx, 8, 141, 176, 22, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(255,180,90,' + (0.55 + 0.35 * pulse) + ')'; ctx.lineWidth = 1.6;
      rr(ctx, 8.8, 141.8, 174.4, 20.4, 7.5); ctx.stroke();
      PF.draw(ctx, '오염 폭주! 남은 무리 ' + Math.max(0, wh.alive | 0) + ' · ' + remain.toFixed(1) + 's', 96, 146, { scale: 0.74, grad: ['#fff0c8', '#ffb24a'], outline: '#3a0d08', outlineW: 1.6, align: 'center' });
    } else if (pol >= 75) {
      const pulse = 0.5 + 0.5 * Math.sin(G.realT * 10);
      ctx.fillStyle = 'rgba(140,32,10,' + (0.62 + 0.26 * pulse) + ')';
      rr(ctx, 8, 141, 176, 22, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(255,200,120,' + (0.6 + 0.4 * pulse) + ')'; ctx.lineWidth = 1.8;
      rr(ctx, 8.8, 141.8, 174.4, 20.4, 7.5); ctx.stroke();
      PF.draw(ctx, '오염 경고!', 68, 146, { scale: 0.9, grad: ['#fff6d0', '#ff8a3c', '#e0281c'], outline: '#3a0d08', outlineW: 1.8, align: 'center', alpha: 0.72 + 0.28 * pulse });
      PF.draw(ctx, pol + '%', 176, 146, { scale: 0.78, grad: REDG, outline: '#3a0d08', outlineW: 1.6, align: 'right' });
    }

    // ── 콤보 (우측, 기울어진 노랑-주황)
    if (G.combo >= 2) {
      const pop = G.comboPop > 0 ? 1 + G.comboPop * 0.9 : 1;
      const grad = G.combo >= 60 ? ORANGE : GOLD;
      ctx.save();
      ctx.translate(342, 176);
      ctx.rotate(-0.14);
      ctx.scale(pop, pop);
      PF.draw(ctx, 'COMBO', 0, -36, { scale: 1.5, grad: ['#fff3b0', '#ff9a2c', '#e8501a'], outline: '#2a0d08', outlineW: 2.6, align: 'right', skew: -0.14 });
      PF.draw(ctx, '×' + G.combo, 0, -14, { scale: 3.0, grad: grad, outline: '#2a0d08', outlineW: 3.4, shadow: '#1a0702', align: 'right', skew: -0.14 });
      ctx.restore();
    }

    // ── 하단 컨트롤
    const inp = G.input;
    // 조이스틱
    const jx = inp.joy.active ? clamp(inp.joy.ax, 24, 150) : 58, jy = inp.joy.active ? clamp(inp.joy.ay, 420, 604) : 558;
    ctx.fillStyle = 'rgba(20,34,74,0.42)';
    ctx.beginPath(); ctx.arc(jx, jy, 33, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(230,242,255,0.85)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(jx, jy, 32, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,170,255,0.55)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(jx, jy, 26, 0, TAU); ctx.stroke();
    const kx = jx + (inp.joy.active ? inp.joy.x : 0) * 20, ky = jy + (inp.joy.active ? inp.joy.y : 0) * 20;
    const kg = ctx.createRadialGradient(kx - 4, ky - 5, 1, kx, ky, 15);
    kg.addColorStop(0, '#ffffff'); kg.addColorStop(1, '#c6d8f6');
    ctx.fillStyle = '#0b1638'; ctx.beginPath(); ctx.arc(kx, ky, 15.5, 0, TAU); ctx.fill();
    ctx.fillStyle = kg; ctx.beginPath(); ctx.arc(kx, ky, 13.5, 0, TAU); ctx.fill();

    // 공격 버튼 (빗자루)
    const atk = global.CLEANER.UI.atk;
    const atkPressed = inp.ptrAtk > 0 || inp.keys['Space'] || inp.keys['KeyJ'];
    const ar2 = atkPressed ? atk.r - 2.5 : atk.r;
    ctx.fillStyle = 'rgba(8,14,34,0.75)';
    ctx.beginPath(); ctx.arc(atk.x, atk.y, ar2 + 3, 0, TAU); ctx.fill();
    const ag = ctx.createLinearGradient(0, atk.y - ar2, 0, atk.y + ar2);
    ag.addColorStop(0, atkPressed ? '#8fb6ff' : '#5a8df8'); ag.addColorStop(1, '#21389c');
    ctx.fillStyle = ag;
    ctx.beginPath(); ctx.arc(atk.x, atk.y, ar2, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#dbeeff'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(atk.x, atk.y, ar2 - 1.2, 0, TAU); ctx.stroke();
    if (S.icons.broom) ctx.drawImage(S.icons.broom, atk.x - 18, atk.y - 18);

    // 시그니처 전환 토글 (시그니처 버튼 위)
    if (!G.sig.active) {
      const tog = global.CLEANER.UI.toggle;
      ctx.fillStyle = 'rgba(10,18,44,0.78)';
      rr(ctx, tog.x, tog.y, tog.w, tog.h, 11); ctx.fill();
      ctx.strokeStyle = G.gauge >= 100 ? '#ffd45e' : '#7d9adf'; ctx.lineWidth = 1.4;
      rr(ctx, tog.x + 0.7, tog.y + 0.7, tog.w - 1.4, tog.h - 1.4, 11); ctx.stroke();
      if (G.sigType === 'tornado' && S.icons.tornado) ctx.drawImage(S.icons.tornado, tog.x + 3, tog.y + 3, 16, 16);
      if (G.sigType === 'bulldozer' && S.icons.dozer) ctx.drawImage(S.icons.dozer, tog.x + 3, tog.y + 5, 16, 10);
      PF.draw(ctx, G.sigType === 'tornado' ? '토네이도' : '불도저', tog.x + 48, tog.y + 4, { scale: 0.82, color: '#f4f8ff', outline: '#0b1638', outlineW: 1.4, align: 'center' });
      ctx.fillStyle = '#9fc0ff';
      ctx.fillRect(tog.x + 78, tog.y + 7, 6, 1.4); ctx.fillRect(tog.x + 82, tog.y + 5, 3, 1.4); ctx.fillRect(tog.x + 82, tog.y + 9, 3, 1.4);
      ctx.fillRect(tog.x + 78, tog.y + 14, 6, 1.4); ctx.fillRect(tog.x + 78, tog.y + 12, 3, 1.4); ctx.fillRect(tog.x + 78, tog.y + 16, 3, 1.4);
    }

    // 시그니처 버튼 (파란 원형 + 토네이도 아이콘 + 원형 게이지)
    const sg = global.CLEANER.UI.sig;
    const ready = G.gauge >= 100 && !G.sig.active;
    if (ready) {
      const pulse = 0.5 + 0.5 * Math.sin(G.realT * 10);
      ctx.strokeStyle = 'rgba(255,220,100,' + (0.45 + 0.4 * pulse) + ')'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(sg.x, sg.y, sg.r + 5 + pulse * 4, 0, TAU); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(8,14,34,0.78)';
    ctx.beginPath(); ctx.arc(sg.x, sg.y, sg.r + 2.5, 0, TAU); ctx.fill();
    const sgrad = ctx.createLinearGradient(0, sg.y - sg.r, 0, sg.y + sg.r);
    sgrad.addColorStop(0, ready ? '#7fd4ff' : '#4b86f2'); sgrad.addColorStop(1, ready ? '#1f7ae0' : '#1c3390');
    ctx.fillStyle = sgrad;
    ctx.beginPath(); ctx.arc(sg.x, sg.y, sg.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = ready ? '#fff3b0' : '#cfe6ff'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(sg.x, sg.y, sg.r - 1.2, 0, TAU); ctx.stroke();
    // 원형 게이지 링
    ctx.beginPath(); ctx.arc(sg.x, sg.y, sg.r + 4, -Math.PI / 2, -Math.PI / 2 + TAU * (G.gauge / 100));
    ctx.strokeStyle = ready ? '#fff0a0' : '#ffcc3c'; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.stroke();
    ctx.lineCap = 'butt';
    if (G.sigType === 'tornado' && S.icons.tornado) ctx.drawImage(S.icons.tornado, sg.x - 17, sg.y - 17, 34, 34);
    if (G.sigType === 'bulldozer' && S.icons.dozer) ctx.drawImage(S.icons.dozer, sg.x - 17, sg.y - 11, 34, 22);
    if (ready) PF.draw(ctx, 'READY!', sg.x, sg.y - sg.r - 17, { scale: 0.85, grad: ['#fff8c8', '#ffd23c'], outline: '#3a2406', outlineW: 1.8, align: 'center', alpha: 0.65 + 0.35 * Math.sin(G.realT * 12) });

    // ── 오염 경고 테두리(75%↑): 화면 가장자리 빨강·주황 펄스
    if (pol >= 75) {
      const k = clamp((pol - 75) / 25, 0, 1);
      const pa = (0.34 + 0.22 * Math.sin(G.realT * 9)) * (0.55 + 0.45 * k);
      const edge = 22;
      const gL = ctx.createLinearGradient(0, 0, edge, 0); gL.addColorStop(0, 'rgba(255,70,30,' + pa + ')'); gL.addColorStop(1, 'rgba(255,70,30,0)');
      ctx.fillStyle = gL; ctx.fillRect(0, 0, edge, H);
      const gR = ctx.createLinearGradient(W, 0, W - edge, 0); gR.addColorStop(0, 'rgba(255,70,30,' + pa + ')'); gR.addColorStop(1, 'rgba(255,70,30,0)');
      ctx.fillStyle = gR; ctx.fillRect(W - edge, 0, edge, H);
      const gT = ctx.createLinearGradient(0, 0, 0, edge); gT.addColorStop(0, 'rgba(255,140,40,' + pa + ')'); gT.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = gT; ctx.fillRect(0, 0, W, edge);
      const gB = ctx.createLinearGradient(0, H, 0, H - edge); gB.addColorStop(0, 'rgba(255,70,30,' + pa + ')'); gB.addColorStop(1, 'rgba(255,70,30,0)');
      ctx.fillStyle = gB; ctx.fillRect(0, H - edge, W, edge);
      ctx.strokeStyle = 'rgba(255,90,40,' + (0.45 + 0.35 * Math.sin(G.realT * 9)) + ')'; ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
    }
  }

  function drawBanner(ctx, G) {
    const b = G.banner;
    if (!b) return;
    const k = b.t / b.life;
    const alpha = k > 0.75 ? Math.max(0, 1 - (k - 0.75) / 0.25) : 1;
    const pop = b.t < 0.16 ? (0.16 - b.t) * 40 : 0;
    const y = 196 - pop;     // HUD 바로 아래 — 플레이어·전투 한가운데를 가리지 않는다
    const tone = b.tone || 'cyan';
    let grad = CYAN, outline = '#0c2462', shadow = '#081a44', line = 'rgba(130,205,255,0.7)';
    if (tone === 'gold') { grad = GOLD; outline = OUT_BROWN; shadow = '#2a1404'; line = 'rgba(255,214,110,0.75)'; }
    else if (tone === 'red') { grad = REDG; outline = '#3a0d08'; shadow = '#2a0604'; line = 'rgba(255,140,90,0.75)'; }
    else if (tone === 'green') { grad = GREEN; outline = '#0f3a12'; shadow = '#08260c'; line = 'rgba(150,240,130,0.75)'; }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(180, y + 20);
    ctx.rotate(-0.06);
    // 뒤로 뻗는 짧은 강조선
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(-138, 16, 42, 3); ctx.fillRect(96, 16, 42, 3);
    ctx.fillStyle = line;
    ctx.fillRect(-126, 22, 34, 2); ctx.fillRect(92, 22, 34, 2);
    PF.draw(ctx, b.text, 0, -18, { scale: 1.95, grad: grad, outline: outline, outlineW: 3.0, shadow: shadow, align: 'center', skew: -0.12 });
    ctx.restore();
    if (b.sub) {
      PF.draw(ctx, b.sub, 180, y + 30, { scale: 0.82, color: '#eef6ff', outline: '#0b1638', outlineW: 1.8, align: 'center', alpha: alpha });
    }
    ctx.globalAlpha = 1;
  }

  /* ============================================================ 판 렌더 */
  function renderPlay(ctx, G) {
    ctx.imageSmoothingEnabled = false;
    const z = G.camZoom || 1;
    ctx.save();
    if (z !== 1) { ctx.translate(180, 320); ctx.scale(z, z); ctx.translate(-180, -320); }
    renderWorld(ctx, G);

    if (G.sig.active) {
      const s = G.sig;
      ctx.save();
      ctx.translate(G.shakeX, G.shakeY);
      if (s.type === 'tornado') {
        drawTornadoFloor(ctx, G);
        drawTornadoVortex(ctx, G);
        drawTornadoTop(ctx, G);
        drawTornadoCaptured(ctx, G);
        drawParticles(ctx, G);      // 상단 레이어: 나선 입자·금빛 입자
      } else {
        drawDozerPile(ctx, G);
        drawBulldozerSig(ctx, G);
      }
      ctx.restore();
    }

    // 숫자·팝업 (연출 위)
    ctx.save();
    ctx.translate(-Math.round(G.cam.x) + G.shakeX, -Math.round(G.cam.y) + G.shakeY);
    for (const f of G.floaters) if (f.kind !== 'bomb') drawFloater(ctx, f, G);
    for (const f of G.floaters) if (f.kind === 'bomb') drawFloater(ctx, f, G);
    ctx.restore();
    ctx.restore();

    // 토네이도 발동 준비 밝기 변화 (0.75 → 1.15)
    if (G.sig.active && G.sig.type === 'tornado' && G.sig.bright != null && Math.abs(G.sig.bright - 1) > 0.01) {
      const b = G.sig.bright;
      if (b < 1) { ctx.fillStyle = 'rgba(4,10,30,' + ((1 - b) * 0.55) + ')'; ctx.fillRect(0, 0, W, H); }
      else { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(210,235,255,' + ((b - 1) * 0.4) + ')'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    }

    if (G.flash > 0) {
      ctx.globalAlpha = Math.min(0.85, G.flash * 2.2);
      ctx.fillStyle = G.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    // 오염 위험 비네트
    const pol = G.trash.length / G.pollutionMax;
    if (pol >= 0.75) {
      const a = (pol - 0.75) / 0.25 * (0.25 + 0.15 * Math.sin(G.realT * 8));
      const vg = ctx.createRadialGradient(180, 330, 190, 180, 330, 400);
      vg.addColorStop(0, 'rgba(255,40,30,0)'); vg.addColorStop(1, 'rgba(255,40,30,' + a + ')');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    }
    drawBanner(ctx, G);
    drawHUD(ctx, G);
  }

  /* ============================================================ 홈 */
  function drawFrostBtn(ctx, r, label, selected, opt) {
    opt = opt || {};
    const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    if (selected) { g.addColorStop(0, 'rgba(64,120,240,0.95)'); g.addColorStop(1, 'rgba(24,52,150,0.95)'); }
    else { g.addColorStop(0, 'rgba(18,30,70,0.82)'); g.addColorStop(1, 'rgba(10,18,46,0.82)'); }
    ctx.fillStyle = g;
    rr(ctx, r.x, r.y, r.w, r.h, Math.min(14, r.h / 2)); ctx.fill();
    ctx.lineWidth = selected ? 2.6 : 1.6;
    ctx.strokeStyle = selected ? '#ffe37a' : 'rgba(150,190,255,0.55)';
    rr(ctx, r.x + 1.4, r.y + 1.4, r.w - 2.8, r.h - 2.8, Math.min(13, r.h / 2)); ctx.stroke();
    if (selected) {
      ctx.fillStyle = 'rgba(255,226,120,0.12)';
      rr(ctx, r.x + 3, r.y + 3, r.w - 6, r.h - 6, Math.min(12, r.h / 2)); ctx.fill();
    }
    PF.draw(ctx, label, r.x + r.w / 2, r.y + Math.round(r.h / 2) - (opt.scale || 1) * 8, {
      scale: opt.scale || 1.05, grad: selected ? ['#fffbe0', '#ffd34a'] : ['#e6f0ff', '#9db4de'], outline: '#0b1638', outlineW: 2.2, align: 'center'
    });
  }

  const HOME_CARDS = [
    { name: '메이드\n청소부', spr: 'maid' },
    { name: '일반\n청소원', spr: 'worker' },
    { name: '방역\n청소원', spr: 'civil' },
    { name: '스트릿\n청소부', spr: 'hoodie' },
    { name: '바이크\n청소부', spr: 'biker' }
  ];

  function renderHome(ctx, G) {
    ctx.imageSmoothingEnabled = false;
    const S = G.S, t = G.realT;
    const m = G.maps[G.home.region];

    // 배경: 선택한 지역의 실제 맵을 풀블리드로
    if (m && m.ground) ctx.drawImage(m.ground, 0, 0); else { ctx.fillStyle = '#1a2c5c'; ctx.fillRect(0, 0, W, H); }

    // 상단 가독성 그라데이션
    let g = ctx.createLinearGradient(0, 0, 0, 120);
    g.addColorStop(0, 'rgba(8,18,52,0.82)'); g.addColorStop(0.65, 'rgba(8,18,52,0.35)'); g.addColorStop(1, 'rgba(8,18,52,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 120);
    // 하단 그라데이션
    g = ctx.createLinearGradient(0, 290, 0, H);
    g.addColorStop(0, 'rgba(6,14,40,0)'); g.addColorStop(0.35, 'rgba(6,14,40,0.72)'); g.addColorStop(1, 'rgba(6,14,40,0.94)');
    ctx.fillStyle = g; ctx.fillRect(0, 290, W, H - 290);

    // 등장 인물들 — 살아 움직이는 장면
    const P = S.peds;
    const walk = Math.sin(t * 4) * 3;
    function pedAt(p, x, y, face, w) {
      if (!p) return;
      ellipseShadow(ctx, x, y + 1, 14, 4.2, 0.24);
      ctx.drawImage(face < 0 ? p.left : p.right, Math.round(x - (face < 0 ? (p.w - p.ax) : p.ax)), Math.round(y - p.ay));
    }
    pedAt(P.worker, 54 + walk, 300, 1);
    pedAt(P.civil, 96 + walk * 0.4, 316, -1);
    pedAt(P.hoodie, 318 - walk, 296, -1);
    pedAt(P.biker, 292 - walk * 2.2, 314, -1);
    // 쓰레기 소품
    const tb = S.trash.bag, tc = S.trash.can, tx = S.trash.box;
    if (tb) ctx.drawImage(tb, 104, 300);
    if (tc) ctx.drawImage(tc, 236, 304);
    if (tx) ctx.drawImage(tx, 46, 312);
    // 메이드 (히어로)
    const M = S.maid;
    if (M.idle) {
      const mx = 180 + Math.sin(t * 1.6) * 6, my = 318 + Math.sin(t * 2.6) * 2;
      ellipseShadow(ctx, mx, my + 1, 24, 7, 0.3);
      ctx.drawImage(M.idle, Math.round(mx - M.ax), Math.round(my - M.ay));
      // 반짝이
      for (let i = 0; i < 5; i++) {
        const a = t * 1.2 + i * 1.7;
        const sx = mx + Math.cos(a) * (44 + i * 5), sy = my - 44 + Math.sin(a * 1.3) * 26;
        const tw = 0.5 + 0.5 * Math.sin(t * 6 + i);
        ctx.fillStyle = 'rgba(255,248,190,' + (0.35 + 0.5 * tw) + ')';
        const r = 1.6 + tw * 1.4;
        ctx.fillRect(Math.round(sx - r), Math.round(sy), r * 2, 1.6);
        ctx.fillRect(Math.round(sx), Math.round(sy - r), 1.6, r * 2);
      }
    }

    // 타이틀
    PF.draw(ctx, 'CLEANER', 180, 12, { scale: 4.1, grad: ['#ffffff', '#ffe36a', '#ff9a1c'], outline: '#0c1c52', outlineW: 4.4, shadow: '#06102e', align: 'center', spacing: 1 });
    PF.draw(ctx, '도시를 지우는 메이드 청소부', 180, 84, { scale: 0.95, color: '#e8f4ff', outline: '#0b1638', outlineW: 2, align: 'center' });

    // 지역 선택
    drawFrostBtn(ctx, global.CLEANER.UI.home.region[0], '중앙 공원', G.home.region === 'park');
    drawFrostBtn(ctx, global.CLEANER.UI.home.region[1], '번화가', G.home.region === 'street');
    // 시그니처
    drawFrostBtn(ctx, global.CLEANER.UI.home.sig[0], '토네이도', G.home.sig === 'tornado', { scale: 0.98 });
    drawFrostBtn(ctx, global.CLEANER.UI.home.sig[1], '불도저', G.home.sig === 'bulldozer', { scale: 0.98 });

    // 시작 버튼
    const st = global.CLEANER.UI.home.start;
    ctx.fillStyle = '#3a1a04';
    rr(ctx, st.x - 2.5, st.y - 2.5, st.w + 5, st.h + 5, 18); ctx.fill();
    const sg = ctx.createLinearGradient(0, st.y, 0, st.y + st.h);
    sg.addColorStop(0, '#ffe066'); sg.addColorStop(0.5, '#ffb62e'); sg.addColorStop(1, '#e8801a');
    ctx.fillStyle = sg;
    rr(ctx, st.x, st.y, st.w, st.h, 16); ctx.fill();
    ctx.strokeStyle = '#fff3b8'; ctx.lineWidth = 1.8;
    rr(ctx, st.x + 3, st.y + 3, st.w - 6, st.h - 6, 13); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    rr(ctx, st.x + 8, st.y + 6, st.w - 16, 10, 5); ctx.fill();
    // 재생 삼각형
    ctx.fillStyle = '#3a1a04';
    ctx.beginPath(); ctx.moveTo(st.x + 78, st.y + 17); ctx.lineTo(st.x + 78, st.y + 43); ctx.lineTo(st.x + 102, st.y + 30); ctx.closePath(); ctx.fill();
    PF.draw(ctx, '플레이', st.x + 160, st.y + 12, { scale: 2.1, color: '#3a1a04', align: 'center' });

    // 캐릭터 로스터 카드 5장 (19097 하단 카드 줄)
    const cardW = 64, gap = 4, x0 = (W - (cardW * 5 + gap * 4)) / 2, cy0 = 508, ch = 62;
    for (let i = 0; i < 5; i++) {
      const cx0 = x0 + i * (cardW + gap);
      const sel = i === 0;
      ctx.fillStyle = sel ? 'rgba(40,70,160,0.92)' : 'rgba(14,24,58,0.86)';
      rr(ctx, cx0, cy0, cardW, ch, 8); ctx.fill();
      ctx.strokeStyle = sel ? '#ffd44a' : 'rgba(120,160,240,0.5)'; ctx.lineWidth = sel ? 2.2 : 1.2;
      rr(ctx, cx0 + 0.8, cy0 + 0.8, cardW - 1.6, ch - 1.6, 8); ctx.stroke();
      const c = HOME_CARDS[i];
      const sp = c.spr === 'maid' ? M.idle : (P[c.spr] && P[c.spr].right);
      if (sp) {
        const dx = cx0 + cardW / 2 - sp.width / 2;
        const dh = Math.min(sp.height, 36);
        const dw = Math.round(sp.width * dh / sp.height);
        ctx.drawImage(sp, Math.round(cx0 + cardW / 2 - dw / 2), Math.round(cy0 + 3 + (36 - dh) * 0.6), dw, dh);
      }
      const lines = c.name.split('\n');
      for (let li = 0; li < lines.length; li++) {
        PF.draw(ctx, lines[li], cx0 + cardW / 2, cy0 + 40 + li * 11, { scale: 0.68, color: sel ? '#fff6c8' : '#b9cdf2', outline: '#0b1638', outlineW: 1.2, align: 'center' });
      }
    }

    // 한 줄 태그라인
    PF.draw(ctx, '도시를 지키는 최고의 청소부가 되어보세요!', 180, 578, { scale: 0.88, grad: ['#fff6c0', '#ffc83a'], outline: '#0b1638', outlineW: 1.8, align: 'center' });
    // 조작 안내
    PF.draw(ctx, '조이스틱·WASD 이동 · Space/J 빗자루 · K 시그니처 · 더블탭 대시', 180, 598, { scale: 0.66, color: '#9fb6dd', outline: '#0b1638', outlineW: 1, align: 'center' });
    PF.draw(ctx, 'CLEANER v0.3.0', 180, 616, { scale: 0.66, color: '#6f86b3', outline: '#0b1638', outlineW: 1, align: 'center' });
  }

  /* ============================================================ 일시정지·결과 */
  function renderOverlayPause(ctx, G) {
    renderPlay(ctx, G);
    ctx.fillStyle = 'rgba(6,12,32,0.72)'; ctx.fillRect(0, 0, W, H);
    const px = 40, py = 186, pw = 280, ph = 268;
    ctx.fillStyle = '#0f1c47';
    rr(ctx, px, py, pw, ph, 18); ctx.fill();
    ctx.strokeStyle = '#e8a52c'; ctx.lineWidth = 2.6;
    rr(ctx, px + 1.5, py + 1.5, pw - 3, ph - 3, 17); ctx.stroke();
    PF.draw(ctx, '일시정지', 180, py + 20, { scale: 2.1, grad: GOLD, outline: OUT_BROWN, outlineW: 3, align: 'center' });
    PF.draw(ctx, '잠시 숨 고르는 중...', 180, py + 62, { scale: 0.9, color: '#a9c2ee', outline: '#0b1638', outlineW: 1.6, align: 'center' });
    const r = global.CLEANER.UI.pauseMenu;
    drawFrostBtn(ctx, r.resume, '계속하기', true);
    drawFrostBtn(ctx, r.home, '홈으로', false);
    PF.draw(ctx, 'P / ESC 계속하기', 180, py + ph - 26, { scale: 0.78, color: '#6d86b8', align: 'center' });
  }

  function renderOverlayResult(ctx, G) {
    renderPlay(ctx, G);
    ctx.fillStyle = 'rgba(6,12,32,0.78)'; ctx.fillRect(0, 0, W, H);
    const R = G.result;
    const px = 26, py = 128, pw = 308, ph = 384;
    ctx.fillStyle = '#0f1c47';
    rr(ctx, px, py, pw, ph, 18); ctx.fill();
    ctx.strokeStyle = R.win ? '#ffbe3c' : '#e0503c'; ctx.lineWidth = 2.6;
    rr(ctx, px + 1.5, py + 1.5, pw - 3, ph - 3, 17); ctx.stroke();
    if (R.win) {
      PF.draw(ctx, 'CLEAN COMPLETE!', 180, py + 20, { scale: 1.75, grad: CYAN, outline: '#0c2462', outlineW: 3, shadow: '#081a44', align: 'center', skew: -0.12 });
      PF.draw(ctx, R.reason === 'goal' ? '목표 청소율 달성! 도시가 반짝여' : '3분 청소 완료! 도시가 반짝여', 180, py + 54, { scale: 0.85, color: '#bcd2f8', outline: '#0b1638', outlineW: 1.4, align: 'center' });
    } else {
      PF.draw(ctx, 'GAME OVER', 180, py + 20, { scale: 2.3, grad: REDG, outline: '#2a0d08', outlineW: 3.2, align: 'center', skew: -0.1 });
      PF.draw(ctx, R.reason === 'pollution' ? '도시가 쓰레기로 뒤덮였어요...' : '기절했어요... 다시 쓸어볼까?', 180, py + 58, { scale: 0.85, color: '#bcd2f8', outline: '#0b1638', outlineW: 1.4, align: 'center' });
    }
    const rows = [
      ['청소율', R.pct + '%'],
      ['쓰레기 청소', R.cleaned + '개'],
      ['잡은 무단투기범', (R.caught || 0) + '명'],
      ['최고 콤보', '×' + R.maxCombo],
      ['모은 코인', fmtComma(R.coins)],
      ['시그니처 처치', String(R.sigCaptured)],
      ['웨이브 클리어', (R.wavesCleared || 0) + '회']
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = py + 82 + i * 25;
      ctx.fillStyle = 'rgba(120,170,255,0.10)';
      rr(ctx, px + 18, yy - 4, pw - 36, 21, 6); ctx.fill();
      PF.draw(ctx, rows[i][0], px + 28, yy - 1, { scale: 0.8, color: '#a9c2ee', outline: '#0b1638', outlineW: 1.3 });
      PF.draw(ctx, rows[i][1], px + pw - 28, yy - 1, { scale: 0.85, grad: i === 0 ? GOLD : ['#ffffff', '#d6e6ff'], outline: '#0b1638', outlineW: 1.5, align: 'right' });
    }
    const r = global.CLEANER.UI.resultMenu;
    drawFrostBtn(ctx, r.again, '다시 하기', true, { scale: 0.95 });
    drawFrostBtn(ctx, r.home, '홈으로', false, { scale: 0.95 });
  }

  /* ============================================================ 엔트리 */
  function render(ctx, G, rs) {
    if (rs) RS = rs;
    ctx.setTransform(RS, 0, 0, RS, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (G.phase === 'boot' || !G.S) {
      ctx.fillStyle = '#12224f'; ctx.fillRect(0, 0, W, H);
      PF.draw(ctx, 'LOADING...', 180, 300, { scale: 1.2, color: '#cfe2ff', outline: '#0b1638', outlineW: 2, align: 'center' });
      return;
    }
    if (G.phase === 'home') { renderHome(ctx, G); return; }
    if (G.phase === 'pause') { renderOverlayPause(ctx, G); return; }
    if (G.phase === 'result') { renderOverlayResult(ctx, G); return; }
    renderPlay(ctx, G);
  }

  function fmtTime(s) {
    s = Math.max(0, Math.ceil(s));
    const m = Math.floor(s / 60), r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }
  function fmtComma(n) { return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  global.CLEANERRender = { render: render };
})(window);
