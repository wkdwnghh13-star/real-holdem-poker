/* CLEANER v0.1 — 렌더러: 월드·금빛 이펙트·초대형 시그니처(토네이도/불도저)·HUD·홈·결과 */
(function (global) {
  'use strict';
  const W = 360, H = 640;
  const PF = global.PixelFont;
  const GOLD_GRAD = ['#fffcd6', '#ffcc3c', '#e88e14'];
  const ORANGE_GRAD = ['#fff0b0', '#ff9a2c', '#e85a14'];
  const TIME_GRAD = ['#d6ffb2', '#a6f07a', '#6ee262'];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - (1 - t) * (1 - t); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  /* ------------------------------------------------------------ 판 (play) 월드 */
  function drawEnemySprite(ctx, e, x, y, opt) {
    opt = opt || {};
    const spr = e.spr;
    const left = e.face < 0;
    const set = left ? spr.left : spr.right;
    let f = Math.floor(e.walkT) % 2;
    if (opt.frame != null) f = opt.frame;
    const img = set[f];
    ctx.fillStyle = 'rgba(10,10,18,0.28)';
    ctx.beginPath(); ctx.ellipse(x, y - 1, 7, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(img, Math.round(x - spr.ax), Math.round(y - spr.ay));
    if (e.flash > 0) {
      ctx.globalAlpha = Math.min(0.9, e.flash * 9);
      ctx.drawImage(spr.sil[left ? 1 : 0], Math.round(x - spr.ax), Math.round(y - spr.ay));
      ctx.globalAlpha = 1;
    }
    if (opt.tint) {
      ctx.globalAlpha = opt.tint;
      ctx.drawImage(spr.sil[left ? 1 : 0], Math.round(x - spr.ax), Math.round(y - spr.ay));
      ctx.globalAlpha = 1;
    }
    // 돌진 예고 '!'
    if (e.state === 'warn') {
      const blink = (Math.floor(e.tele * 10) % 2) === 0;
      PF.draw(ctx, '!', x, y - spr.ay - 14, { scale: 1, color: blink ? '#ff4a3a' : '#ffd45e', outline: '#2a0d08', align: 'center' });
    }
  }

  function drawBroom(ctx, hx, hy, ang, len) {
    ctx.save();
    ctx.translate(hx, hy); ctx.rotate(ang);
    ctx.fillStyle = '#1b1d2e'; ctx.fillRect(-1, -2.5, len + 2, 5);
    ctx.fillStyle = '#a06a34'; ctx.fillRect(0, -1.5, len - 4, 3);
    ctx.fillStyle = '#c98f4a'; ctx.fillRect(0, -1.5, len - 4, 1);
    ctx.fillStyle = '#1b1d2e';
    ctx.beginPath(); ctx.moveTo(len - 6, -6); ctx.lineTo(len + 10, -8.5); ctx.lineTo(len + 10, 8.5); ctx.lineTo(len - 6, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8b64a';
    ctx.beginPath(); ctx.moveTo(len - 5, -4.5); ctx.lineTo(len + 9, -6.8); ctx.lineTo(len + 9, 6.8); ctx.lineTo(len - 5, 4.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c48f2c';
    for (let i = 0; i < 3; i++) ctx.fillRect(len + 1, -4 + i * 3, 8, 1);
    ctx.fillStyle = '#f2d27a'; ctx.fillRect(len + 2, -5, 5, 1);
    ctx.fillStyle = '#8a5a2c'; ctx.fillRect(len - 7, -5, 3, 10);
    ctx.restore();
  }

  function drawPlayer(ctx, p) {
    const S = global.CLEANER.state.S;
    // 그림자
    ctx.fillStyle = 'rgba(10,10,18,0.30)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
    // 대시 잔상
    for (const tr of p.trail) {
      const a = 0.38 * (tr.t / 0.18);
      ctx.globalAlpha = a;
      ctx.drawImage(S.maid[tr.dir][p.walkF], Math.round(tr.x - 14), Math.round(tr.y - 34));
      ctx.globalAlpha = 1;
    }
    // 깜빡임(무적)
    const blink = p.invuln > 0 && !p.invuln > 3 && (Math.floor(p.invuln * 24) % 2 === 0) && p.dashT <= 0;
    const img = S.maid[p.dir][p.walkF];
    if (!blink) {
      ctx.drawImage(img, Math.round(p.x - 14), Math.round(p.y - 34));
      if (p.flash > 0) {
        ctx.globalAlpha = Math.min(0.85, p.flash * 8);
        ctx.drawImage(S.maidSil[p.dir], Math.round(p.x - 14), Math.round(p.y - 34));
        ctx.globalAlpha = 1;
      }
    }
    // 빗자루
    const a = p.atk;
    if (a.active) {
      const k = Math.min(1, a.t / a.dur);
      const swing = easeOutCubic(k);
      const span = a.step === 3 ? 2.1 : 1.35;
      const ang = a.dir - span + span * 2 * swing;
      drawBroom(ctx, p.x + Math.cos(a.dir) * 2, p.y - 11, ang, a.step === 3 ? 24 : 18);
    } else {
      drawBroom(ctx, p.x, p.y - 11, p.face + 2.25, 16);
    }
  }

  function drawProp(ctx, pr) {
    const img = pr.img;
    ctx.fillStyle = 'rgba(10,10,18,0.22)';
    if (pr.sortY != null) {
      ctx.beginPath(); ctx.ellipse(pr.x, pr.y - 1, Math.min(16, img.width * 0.32), 3.4, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.drawImage(img, Math.round(pr.x - img.width / 2), Math.round(pr.y - img.height + 2));
  }

  function drawSlash(ctx, sl) {
    const p = sl.t / sl.dur;
    const a0 = sl.dir - sl.arc / 2, a1 = sl.dir + sl.arc / 2;
    const sweep = easeOut(Math.min(1, p * 1.5));
    const cur = a0 + (a1 - a0) * sweep;
    const alpha = (1 - p * 0.92) * 0.86;
    if (cur - a0 < 0.05) return;
    ctx.save();
    ctx.lineCap = 'butt';
    // 바깥 진금 테두리
    ctx.strokeStyle = 'rgba(108,54,8,' + (alpha * 0.85) + ')'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range, a0, cur); ctx.stroke();
    // 금 몸통(반투명)
    ctx.strokeStyle = 'rgba(232,142,20,' + (alpha * 0.62) + ')'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range, a0, cur); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,204,60,' + (alpha * 0.80) + ')'; ctx.lineWidth = 4.2;
    ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range - 1.2, a0, cur); ctx.stroke();
    // 크림 하이라이트 능선
    ctx.strokeStyle = 'rgba(255,240,160,' + (alpha * 0.95) + ')'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range - 2.6, a0 + (cur - a0) * 0.06, cur); ctx.stroke();
    // 안쪽 속도선 3겹
    for (let k = 1; k <= 3; k++) {
      ctx.strokeStyle = 'rgba(255,236,130,' + (alpha * 0.42 / k) + ')'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range - 4 - k * 3.4, a0 + (cur - a0) * (0.12 * k), cur); ctx.stroke();
    }
    // 바깥 잔상 호 2겹
    for (let k = 1; k <= 2; k++) {
      ctx.strokeStyle = 'rgba(255,214,90,' + (alpha * 0.30 / k) + ')'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.range + 3 * k, a0 + (cur - a0) * 0.25, cur); ctx.stroke();
    }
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
    // 동심원 링 5겹 (끊어진 호로 속도감)
    for (let i = 0; i < s.rings; i++) {
      const rr = r * (0.52 + 0.48 * (i + 1) / s.rings);
      const w = 1.4 + i * 0.55;
      ctx.strokeStyle = 'rgba(255,204,60,' + (alpha * (0.78 - i * 0.11)) + ')';
      ctx.lineWidth = w;
      const segs = 6;
      for (let k = 0; k < segs; k++) {
        const a0 = baseA + (endA - baseA) * (k / segs) + p * 0.3;
        const a1 = baseA + (endA - baseA) * ((k + 0.82) / segs) + p * 0.3;
        ctx.beginPath(); ctx.arc(s.x, s.y, rr, a0, Math.min(a1, endA)); ctx.stroke();
      }
      // 앞쪽 하이라이트
      ctx.strokeStyle = 'rgba(255,246,200,' + (alpha * 0.55) + ')';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(s.x, s.y, rr, baseA + (endA - baseA) * 0.1, baseA + (endA - baseA) * 0.45); ctx.stroke();
    }
    // 방사형 광선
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
        ctx.strokeStyle = (i % 3 === 0) ? 'rgba(255,246,200,' + (alpha * 0.9) + ')' : 'rgba(255,204,60,' + (alpha * 0.78) + ')';
        ctx.lineWidth = (i % 3 === 0) ? 2 : 1.2;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    }
    // 중심 별
    if (p < 0.5 && s.rays) {
      const sr = r * 0.42, a = (1 - p * 2) * 0.8;
      ctx.fillStyle = 'rgba(255,252,214,' + a + ')';
      ctx.beginPath();
      const spikes = 11;
      for (let i = 0; i < spikes * 2; i++) {
        const ang = (i / (spikes * 2)) * Math.PI * 2 + 0.2;
        const rad = (i % 2 === 0) ? sr : sr * 0.4;
        const px = s.x + Math.cos(ang) * rad, py = s.y + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawFloater(ctx, f) {
    const p = f.t / f.life;
    const alpha = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
    const y = f.y - 16 * easeOut(Math.min(1, p * 1.8));
    let x = Math.round(f.x);
    if (f.kind === 'dmg') {
      PF.draw(ctx, f.text, x, y, { scale: 3, grad: GOLD_GRAD, outline: '#4a2408', shadow: '#2a1404', align: 'center', alpha: alpha });
    } else if (f.kind === 'dmg2') {
      PF.draw(ctx, f.text, x, y, { scale: 2, color: '#fffcd6', outline: '#4a2408', align: 'center', alpha: alpha });
    } else if (f.kind === 'bomb') {
      let sc = 4;
      const w4 = PF.width(f.text, 4);
      if (w4 > 336) sc = 3;
      const w = PF.width(f.text, sc);
      // 화면 좌표 기준으로 좌우 밖으로 나가지 않게 (월드 좌표로 되돌린다)
      const cam = global.CLEANER.state.cam;
      const sx = clamp(x - cam.x, w / 2 + 4, W - w / 2 - 4);
      x = Math.round(sx + cam.x);
      PF.draw(ctx, f.text, x, y, { scale: sc, grad: GOLD_GRAD, outline: '#4a2408', shadow: '#2a1404', align: 'center', alpha: alpha });
    } else if (f.kind === 'time') {
      PF.draw(ctx, f.text, x, y, { scale: 1, grad: TIME_GRAD, outline: '#1c4a14', align: 'center', alpha: alpha });
    } else {
      PF.draw(ctx, f.text, x, y, { scale: 1, color: '#ffe28a', outline: '#4a3008', align: 'center', alpha: alpha });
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
        ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, Math.PI * 2); ctx.fill();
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

  /* ------------------------------------------------------------ 초대형 토네이도 (화면 전체) */
  function drawTornadoVortex(ctx, G) {
    const s = G.sig;
    const t = s.t;
    if (t < 0.30) {
      // 수렴 예고: 플레이어 주위로 조여드는 금빛 고리
      const pp = { x: G.player.x - G.cam.x, y: G.player.y - G.cam.y };
      const k = t / 0.30;
      ctx.strokeStyle = 'rgba(255,214,110,' + (0.5 + 0.4 * k) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(pp.x, pp.y - 10, 90 * (1 - k) + 22, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(190,232,255,' + (0.4 + 0.4 * k) + ')';
      ctx.beginPath(); ctx.arc(pp.x, pp.y - 10, 130 * (1 - k) + 26, 0, Math.PI * 2); ctx.stroke();
      return;
    }
    const grow = s.grow;
    if (grow <= 0.01) return;
    const cx = s.cx, cy = s.cy;
    const R = 172 * grow;
    const topY = cy - 208 * grow, botY = cy + 208 * grow;
    const rTop = R, rBot = R * 0.30;
    const fade = s.t >= 2.30 ? clamp(1 - (s.t - 2.30) / 0.42, 0, 1) : 1;
    ctx.save();
    ctx.globalAlpha = fade;

    // 0) 외곽 반투명 기운 (화면 대부분을 덮는 큰 타원)
    ctx.fillStyle = 'rgba(170,222,255,0.055)';
    ctx.beginPath(); ctx.ellipse(cx, (topY + botY) / 2, R * 1.02, (botY - topY) * 0.56, 0, 0, Math.PI * 2); ctx.fill();

    // 0b) 깔때기 몸통 — 겹치는 반투명 타원으로 채워 뒤의 적·쓰레기가 비치는 두꺼운 회오리 몸을 만든다
    for (let i = 0; i < 22; i++) {
      const k = i / 21;
      const yy = botY - (botY - topY) * k;
      const rr = rBot + (rTop - rBot) * Math.pow(k, 1.22);
      const ex = cx + Math.sin(t * 2.6 + k * 3.2) * 9 * k;
      ctx.fillStyle = (i % 2 === 0) ? 'rgba(158,214,250,0.052)' : 'rgba(250,236,196,0.040)';
      ctx.beginPath(); ctx.ellipse(ex, yy, rr, rr * 0.30, 0, 0, Math.PI * 2); ctx.fill();
    }
    // 0c) 가장자리 밝은 띠 (몸통 테두리)
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= 22; i++) {
        const k = i / 22;
        const yy = botY - (botY - topY) * k;
        const rr = rBot + (rTop - rBot) * Math.pow(k, 1.22);
        const ex = cx + Math.sin(t * 2.6 + k * 3.2) * 9 * k;
        if (i === 0) ctx.moveTo(ex + sgn * rr, yy); else ctx.lineTo(ex + sgn * rr, yy);
      }
      ctx.strokeStyle = 'rgba(205,238,255,0.28)'; ctx.lineWidth = 9; ctx.stroke();
    }

    // 1) 깔때기 몸통: 회전하는 점선 밴드 호
    const L = 26;
    for (let i = 0; i < L; i++) {
      const k = i / (L - 1);
      const yy = botY - (botY - topY) * k;
      const rr = rBot + (rTop - rBot) * Math.pow(k, 1.22);
      const ex = cx + Math.sin(t * 2.6 + k * 3.2) * 9 * k;
      // 회전하는 점선 호 2개
      const a0 = t * (6 + k * 3.2) + i * 0.85;
      ctx.lineWidth = (i % 4 === 0) ? 3.4 : 2.2;
      ctx.strokeStyle = (i % 4 === 0) ? 'rgba(255,215,110,0.72)' : (i % 2 ? 'rgba(178,228,255,0.66)' : 'rgba(236,248,255,0.62)');
      ctx.beginPath(); ctx.ellipse(ex, yy, rr, rr * 0.27, 0, a0, a0 + 1.7 + (i % 4) * 0.32); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(ex, yy, rr, rr * 0.27, 0, a0 + Math.PI, a0 + Math.PI + 1.4 + (i % 3) * 0.3); ctx.stroke();
    }

    // 2) 좌우 외곽선 (깔때기 실루엣)
    ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(220,244,255,0.9)';
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= 22; i++) {
        const k = i / 22;
        const yy = botY - (botY - topY) * k;
        const rr = rBot + (rTop - rBot) * Math.pow(k, 1.22);
        const ex = cx + Math.sin(t * 2.6 + k * 3.2) * 9 * k;
        const px = ex + sgn * rr, py = yy;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // 3) 나선 띠 6가닥 (하늘빛 4 + 금빛 2) — 깔때기를 감아 올라가는 소용돌이
    ctx.lineCap = 'round';
    const arms = 6;
    for (let pass = 0; pass < 2; pass++) {
      for (let arm = 0; arm < arms; arm++) {
        const gold = (arm % 3 === 2);
        if (pass === 0) {
          ctx.strokeStyle = gold ? 'rgba(110,64,10,0.42)' : 'rgba(34,86,136,0.40)';
          ctx.lineWidth = gold ? 8 : 6.5;
        } else {
          ctx.strokeStyle = gold ? 'rgba(255,211,90,0.86)' : (arm % 2 ? 'rgba(150,215,255,0.80)' : 'rgba(240,250,255,0.78)');
          ctx.lineWidth = gold ? 5.2 : 4.0;
        }
        ctx.beginPath();
        const steps = 50;
        for (let i = 0; i <= steps; i++) {
          const k = i / steps;
          const yy = botY - (botY - topY) * k;
          const rr = (rBot + (rTop - rBot) * Math.pow(k, 1.05)) * 1.02;
          const ang = t * 8.2 + arm * (Math.PI * 2 / arms) + k * Math.PI * 3.3;
          const ex = cx + Math.sin(t * 2.6 + k * 3.2) * 9 * k;
          const px = ex + Math.cos(ang) * rr;
          const py = yy + Math.sin(ang) * rr * 0.24;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }

    // 4) 휘말리는 파편 (종이·잎·캔 조각)
    for (let i = 0; i < 34; i++) {
      const k = ((i * 0.371) + t * 0.13) % 1;
      const yy = botY - (botY - topY) * k;
      const rr = (rBot + (rTop - rBot) * Math.pow(k, 1.05)) * (0.72 + 0.3 * Math.sin(i * 3.1 + t * 2.4));
      const ang = t * (8 + (i % 5) * 1.4) + i * 1.93;
      const ex = cx + Math.sin(t * 2.6 + k * 3.2) * 9 * k;
      const px = ex + Math.cos(ang) * rr;
      const py = yy + Math.sin(ang) * rr * 0.23;
      ctx.fillStyle = i % 3 === 0 ? '#ffe28a' : (i % 3 === 1 ? '#d7f0ff' : '#f5f1e2');
      ctx.globalAlpha = fade * 0.85;
      ctx.fillRect(Math.round(px), Math.round(py), 3 + (i % 2), 2 + (i % 3 === 0 ? 1 : 0));
    }
    ctx.globalAlpha = fade;

    // 5) 바닥 먼지 링 + 중심 코어
    ctx.strokeStyle = 'rgba(232,220,190,0.55)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, botY, rBot * 1.7 + Math.sin(t * 9) * 5, rBot * 0.45, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,180,0.45)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(cx, botY + 4, rBot * 2.3, rBot * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
    // 꼭대기 하늘빛 소용돌이 타원
    ctx.strokeStyle = 'rgba(225,246,255,0.8)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx + Math.sin(t * 2.6 + 3.2) * 9, topY, rTop, rTop * 0.27, 0, t * 5, t * 5 + 4.4); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx + Math.sin(t * 2.6 + 3.2) * 9, topY, rTop * 0.7, rTop * 0.19, 0, t * 7 + 2, t * 7 + 5.6); ctx.stroke();
    ctx.restore();
  }

  function drawTornadoCaptured(ctx, G) {
    const s = G.sig;
    // 쓰레기 → 적 순으로 그려 적이 위로
    for (const t of s.capTrash) {
      const img = t.img;
      ctx.drawImage(img, Math.round(t.sx - img.width / 2), Math.round(t.sy - img.height + 2));
    }
    // 적: 소용돌이에 휘말려 도는 모습 (기울임 + 흰 섬광)
    for (let i = 0; i < s.captured.length; i++) {
      const e = s.captured[i];
      const spin = Math.sin(s.t * 12 + i) * 0.25;
      ctx.save();
      ctx.translate(Math.round(e.sx), Math.round(e.sy));
      ctx.rotate(spin);
      ctx.fillStyle = 'rgba(10,10,18,0.25)';
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 2.6, 0, 0, Math.PI * 2); ctx.fill();
      const spr = e.spr, left = e.face < 0;
      const img = (left ? spr.left : spr.right)[Math.floor(e.walkT + i) % 2];
      ctx.drawImage(img, -spr.ax, -spr.ay);
      // 금빛 테두리 섬광
      if ((i + Math.floor(s.t * 10)) % 3 === 0) {
        ctx.globalAlpha = 0.55;
        ctx.drawImage(spr.sil[left ? 1 : 0], -spr.ax, -spr.ay);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------ 초대형 불도저 (화면 전체 밀기) */
  function drawBulldozerSig(ctx, G) {
    const s = G.sig;
    const img = G.dozerImg;
    const t = s.t;
    if (t < 0.35) {
      // 경고: 화면 왼쪽 끝 위험 표시 + 속도선
      const pulse = 0.5 + 0.5 * Math.sin(t * 30);
      ctx.save();
      for (let y = 250; y < 560; y += 26) {
        ctx.fillStyle = (Math.floor(y / 26) % 2 === 0) ? 'rgba(255,204,60,' + (0.55 + 0.3 * pulse) + ')' : 'rgba(24,26,36,0.85)';
        ctx.fillRect(0, y, 16 + pulse * 4, 26);
      }
      ctx.fillStyle = 'rgba(255,236,150,0.20)';
      ctx.fillRect(0, 300, 60, 210);
      // 경고 삼각형
      const w = 28 + pulse * 6;
      ctx.fillStyle = '#ffcc3c'; ctx.strokeStyle = '#2a1a06'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(44, 372 - w); ctx.lineTo(44 + w, 372 + w * 0.7); ctx.lineTo(44 - w, 372 + w * 0.7); ctx.closePath();
      ctx.fill(); ctx.stroke();
      PF.draw(ctx, '!', 44, 352, { scale: 2, color: '#2a1a06', align: 'center' });
      ctx.restore();
      return;
    }
    if (s.dozerGone) return;
    const bladeX = s.dozerX + 252;
    const dy = s.dozerY;

    // 0) 지나간 길: 반짝이는 깨끗한 띠 (도로/보도 위)
    if (bladeX > -20) {
      const bandX0 = Math.max(0, s.dozerX + 60), bandX1 = Math.min(W, bladeX - 150);
      if (bandX1 > bandX0) {
        ctx.fillStyle = 'rgba(214,240,255,0.10)';
        ctx.fillRect(bandX0, dy - 86, bandX1 - bandX0, 172);
        for (let i = 0; i < 12; i++) {
          const sx2 = bandX0 + ((i * 73 + Math.floor(t * 30) * 7) % Math.max(1, bandX1 - bandX0));
          const sy2 = dy - 76 + ((i * 29) % 152);
          const tw = 0.5 + 0.5 * Math.sin(t * 16 + i * 2.1);
          ctx.fillStyle = 'rgba(255,252,220,' + (0.5 * tw) + ')';
          ctx.fillRect(sx2, sy2, 2, 2); ctx.fillRect(sx2 - 3, sy2 + 1, 2, 1); ctx.fillRect(sx2 + 3, sy2 + 1, 2, 1);
        }
      }
    }

    // 1) 밀려난 속도선 (가로 줄무늬)
    for (let i = 0; i < 14; i++) {
      const ly = dy - 98 + ((i * 47) % 200);
      const off = ((t * 900 + i * 83) % (W + 140)) - 70;
      ctx.fillStyle = 'rgba(255,246,214,' + (0.18 + (i % 3) * 0.07) + ')';
      ctx.fillRect(off, ly, 46 + (i % 4) * 14, 2);
    }

    // 2) 불도저 그림자
    ctx.fillStyle = 'rgba(8,8,14,0.35)';
    ctx.beginPath(); ctx.ellipse(s.dozerX + 150, dy + 84, 128, 14, 0, 0, Math.PI * 2); ctx.fill();

    // 3) 밀판 앞으로 잔해가 날아가는 잔불티
    for (let i = 0; i < 10; i++) {
      const fx = bladeX + ((t * 800 + i * 67) % 120);
      const fy = dy - 60 + ((i * 39) % 120);
      ctx.fillStyle = (i % 2) ? 'rgba(255,236,130,0.75)' : 'rgba(255,204,60,0.7)';
      ctx.fillRect(Math.round(fx), Math.round(fy), 2, 2);
    }

    // 4) 도저 본체 (거대 — 279×177 논리 px)
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, Math.round(s.dozerX), Math.round(dy - 88));

    // 4b) 밀판 앞 금빛 반원 충격파(항상 펄스) — 진행 방향 ±75°
    {
      const pulse = (t * 6) % 1;
      const rr = 34 + pulse * 96;
      const a = 0.95 - pulse * 0.35;
      ctx.save();
      ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = k === 0 ? 'rgba(255,246,200,' + a + ')' : 'rgba(255,204,60,' + (a * 0.9 / (k + 1)) + ')';
        ctx.lineWidth = k === 0 ? 4.5 : 2.6;
        ctx.beginPath(); ctx.arc(bladeX + 4, dy, rr - k * 10, -1.32, 1.32); ctx.stroke();
      }
      for (let i = 0; i < 22; i++) {
        const an = -1.28 + (i / 21) * 2.56;
        const lenK = 0.55 + ((i * 37) % 100) / 100 * 0.6;
        ctx.strokeStyle = (i % 3 === 0) ? 'rgba(255,246,200,' + (a * 0.95) + ')' : 'rgba(255,204,60,' + (a * 0.8) + ')';
        ctx.lineWidth = (i % 3 === 0) ? 2.4 : 1.5;
        ctx.beginPath();
        ctx.moveTo(bladeX + 4 + Math.cos(an) * 24, dy + Math.sin(an) * 24);
        ctx.lineTo(bladeX + 4 + Math.cos(an) * (24 + 130 * lenK), dy + Math.sin(an) * (24 + 130 * lenK));
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5) 흙먼지 벽 (본체 뒤쪽)
    for (let i = 0; i < 8; i++) {
      const px = s.dozerX + 10 + ((i * 53 + Math.floor(t * 60) * 9) % 110);
      const py = dy - 80 + ((i * 41) % 160);
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = (i % 2) ? '#c9c0ac' : '#a9a9a4';
      ctx.beginPath(); ctx.arc(px, py, 9 + (i % 3) * 4, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawDozerPile(ctx, G) {
    const s = G.sig;
    const all = [];
    for (const e of s.captured) all.push(e);
    for (const t of s.capTrash) all.push(t);
    all.sort(function (a, b) { return a.slotX - b.slotX; });
    for (const o of all) {
      if (o.img) {
        ctx.drawImage(o.img, Math.round(o.sx - o.img.width / 2), Math.round(o.sy - o.img.height + 2));
      } else {
        ctx.save();
        ctx.translate(Math.round(o.sx), Math.round(o.sy));
        const spr = o.spr, left = o.face < 0;
        const img = (left ? spr.left : spr.right)[Math.floor(s.t * 14 + o.slotI) % 2];
        ctx.drawImage(img, -spr.ax, -spr.ay);
        if ((o.slotI + Math.floor(s.t * 12)) % 4 === 0) {
          ctx.globalAlpha = 0.5;
          ctx.drawImage(spr.sil[left ? 1 : 0], -spr.ax, -spr.ay);
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      }
    }
  }

  /* ------------------------------------------------------------ 월드 렌더 */
  function renderWorld(ctx, G) {
    const map = G.map, p = G.player, S = G.S;
    const cx = Math.round(G.cam.x), cy = Math.round(G.cam.y);
    ctx.save();
    ctx.translate(-cx + G.shakeX, -cy + G.shakeY);

    // 바닥(사전 렌더 캔버스)
    ctx.drawImage(map.ground, 0, 0);

    // 쓰레기
    for (const t of G.trash) {
      if (t.cleaned || t.captured) continue;
      const img = t.img;
      ctx.drawImage(img, Math.round(t.x - img.width / 2), Math.round(t.y - img.height + 2));
    }
    // 리스트: 소품 + 적 + 플레이어 (y 정렬)
    const list = [];
    for (const pr of map.props) {
      if (pr.x < cx - 60 || pr.x > cx + W + 60 || pr.y < cy - 20 || pr.y > cy + H + 80) continue;
      list.push({ y: pr.sortY, k: 0, o: pr });
    }
    for (const e of G.enemies) {
      if (e.dead || e.captured) continue;
      if (e.x < cx - 40 || e.x > cx + W + 40 || e.y < cy - 50 || e.y > cy + H + 50) continue;
      list.push({ y: e.y, k: 1, o: e });
    }
    list.push({ y: p.y + 1, k: 2, o: p });
    list.sort(function (a, b) { return a.y - b.y; });
    for (const it of list) {
      if (it.k === 0) drawProp(ctx, it.o);
      else if (it.k === 1) drawEnemySprite(ctx, it.o, it.o.x, it.o.y);
      else drawPlayer(ctx, it.o);
    }

    // 투척물
    for (const q of G.projs) ctx.drawImage(S.proj, Math.round(q.x - 4), Math.round(q.y - 5));

    // 코인 픽업
    for (const c of G.pickups) {
      const bob = Math.sin(c.t * 14) * 1.5;
      ctx.drawImage(S.coin, Math.round(c.x - 5), Math.round(c.y - 6 + bob));
    }

    // 슬래시·충격파·파티클 (숫자는 시그니처 연출 위에 그리려고 여기서 빼 둔다)
    for (const sl of G.slashes) drawSlash(ctx, sl);
    for (const sh of G.shocks) drawShock(ctx, sh);
    drawParticles(ctx, G);

    ctx.restore();
  }

  /* ------------------------------------------------------------ HUD */
  function bar(ctx, x, y, w, h, ratio, colA, colB) {
    ctx.fillStyle = 'rgba(8,10,18,0.9)'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = '#1c2130'; ctx.fillRect(x, y, w, h);
    const fw = Math.round(w * clamp(ratio, 0, 1));
    if (fw > 0) {
      ctx.fillStyle = colA; ctx.fillRect(x, y, fw, h);
      ctx.fillStyle = colB; ctx.fillRect(x, y, fw, Math.max(1, Math.floor(h / 2)));
    }
  }

  function drawHUD(ctx, G) {
    const S = G.S;
    // ── 상단 1행
    ctx.fillStyle = 'rgba(10,13,22,0.88)'; ctx.fillRect(0, 0, W, 17);
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(0, 16, W, 1);
    PF.draw(ctx, '메이드 청소부', 5, 2, { scale: 1, color: '#f4f2e8', outline: '#0a0c14' });
    const tl = G.timeLeft;
    PF.draw(ctx, fmtTime(tl), 160, 2, { scale: 1, color: tl < 15 ? '#ff7a6a' : '#ffe9a8', outline: '#0a0c14', align: 'center' });
    const coinStr = fmtComma(G.coins);
    const cw = PF.width(coinStr, 1);
    PF.draw(ctx, coinStr, 326, 2, { scale: 1, color: '#ffe9a8', outline: '#0a0c14', align: 'right' });
    ctx.drawImage(S.coin, Math.round(326 - cw - 11), 4);
    // 일시정지 버튼
    ctx.fillStyle = 'rgba(40,48,72,0.9)'; ctx.fillRect(335, 1, 22, 15);
    ctx.strokeStyle = '#6b7396'; ctx.lineWidth = 1; ctx.strokeRect(335.5, 1.5, 21, 14);
    ctx.drawImage(S.icons.pause, 340, 3);

    // ── 상단 2행
    ctx.fillStyle = 'rgba(10,13,22,0.62)'; ctx.fillRect(0, 17, W, 21);
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(0, 37, W, 1);
    const hpR = G.hp / G.maxhp;
    bar(ctx, 5, 20, 80, 7, hpR, hpR > 0.35 ? '#63d150' : '#e8563a', hpR > 0.35 ? '#9bea7c' : '#ff8a6e');
    bar(ctx, 5, 30, 80, 5, G.gauge / 100, G.gauge >= 100 ? '#fff0a0' : '#ffcc3c', G.gauge >= 100 ? '#fffbe0' : '#ffe28a');
    if (G.gauge >= 100) {
      ctx.fillStyle = 'rgba(255,240,160,' + (0.25 + 0.25 * Math.sin(G.realT * 12)) + ')';
      ctx.fillRect(5, 30, 80, 5);
    }
    // 지역명 · 청소율
    const pct = Math.min(100, Math.round(G.cleaned / G.cleanGoal * 100));
    PF.draw(ctx, G.map.name + ' · 청소율 ' + pct + '%', 190, 20, { scale: 1, color: '#f4f2e8', outline: '#0a0c14', align: 'center' });

    // ── 콤보 (상단 중앙)
    if (G.combo >= 2) {
      const n = String(G.combo);
      const grad = G.combo >= 60 ? ORANGE_GRAD : (G.combo >= 30 ? GOLD_GRAD : null);
      const pop = G.comboPop > 0 ? 1 : 0;
      const y0 = 44 - pop * 1;
      if (grad) PF.draw(ctx, n, 180, y0, { scale: 2, grad: grad, outline: '#1b1d2e', shadow: '#0a0c14', align: 'center' });
      else PF.draw(ctx, n, 180, y0, { scale: 2, color: '#ffffff', outline: '#1b1d2e', shadow: '#0a0c14', align: 'center' });
      PF.draw(ctx, 'COMBO', 180, y0 + 23, { scale: 1, color: G.combo >= 30 ? '#ffd45e' : '#f4f2e8', outline: '#1b1d2e', align: 'center' });
      // 유지시간 바
      const bw = 44;
      ctx.fillStyle = 'rgba(8,10,18,0.8)'; ctx.fillRect(180 - bw / 2 - 1, y0 + 40 - 1, bw + 2, 5);
      ctx.fillStyle = '#2a3147'; ctx.fillRect(180 - bw / 2, y0 + 40, bw, 3);
      ctx.fillStyle = G.combo >= 30 ? '#ffd45e' : '#8fe06a';
      ctx.fillRect(180 - bw / 2, y0 + 40, Math.round(bw * clamp(G.comboTimer / 2.5, 0, 1)), 3);
    }

    // ── 하단 컨트롤
    const inp = G.input;
    // 조이스틱
    const jx = inp.joy.active ? clamp(inp.joy.ax, 24, 150) : 58, jy = inp.joy.active ? clamp(inp.joy.ay, 420, 604) : 556;
    ctx.beginPath(); ctx.arc(jx, jy, 30, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(16,20,34,0.55)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,12,20,0.8)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(jx, jy, 28.5, 0, Math.PI * 2);
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(240,236,222,0.78)'; ctx.stroke();
    const kx = jx + (inp.joy.active ? inp.joy.x : 0) * 22, ky = jy + (inp.joy.active ? inp.joy.y : 0) * 22;
    ctx.beginPath(); ctx.arc(kx, ky, 12, 0, Math.PI * 2);
    ctx.fillStyle = '#e9e6dc'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#1b1d2e'; ctx.stroke();

    // 공격 버튼
    const atk = global.CLEANER.UI.atk;
    const atkPressed = inp.ptrAtk > 0 || inp.keys['Space'] || inp.keys['KeyJ'];
    ctx.beginPath(); ctx.arc(atk.x, atk.y, atk.r, 0, Math.PI * 2);
    ctx.fillStyle = atkPressed ? 'rgba(46,54,82,0.88)' : 'rgba(16,20,34,0.74)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,12,20,0.85)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(atk.x, atk.y, atk.r - 1.5, 0, Math.PI * 2);
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(240,236,222,0.9)'; ctx.stroke();
    ctx.drawImage(S.icons.broom, atk.x - 11, atk.y - 11);

    // 시그니처 전환 토글 (시그니처 버튼 위, 시그니처 연출 중에는 숨김)
    if (!G.sig.active) {
      const tog = global.CLEANER.UI.toggle;
      ctx.fillStyle = 'rgba(26,32,50,0.88)'; ctx.fillRect(tog.x, tog.y, tog.w, tog.h);
      ctx.strokeStyle = G.gauge >= 100 ? '#ffd45e' : '#7d86a8'; ctx.lineWidth = 1;
      ctx.strokeRect(tog.x + 0.5, tog.y + 0.5, tog.w - 1, tog.h - 1);
      ctx.drawImage(G.sigType === 'tornado' ? S.icons.tornado : S.icons.dozer, tog.x + 4, tog.y + 3);
      PF.draw(ctx, G.sigType === 'tornado' ? '토네이도' : '불도저', tog.x + 54, tog.y + 4, { scale: 1, color: '#f4f2e8', align: 'center' });
      // 작은 교체 화살표(pixel)
      ctx.fillStyle = '#9fb0d0';
      ctx.fillRect(tog.x + 84, tog.y + 6, 5, 1); ctx.fillRect(tog.x + 86, tog.y + 4, 3, 1); ctx.fillRect(tog.x + 86, tog.y + 8, 3, 1);
      ctx.fillRect(tog.x + 84, tog.y + 14, 5, 1); ctx.fillRect(tog.x + 84, tog.y + 12, 3, 1); ctx.fillRect(tog.x + 84, tog.y + 16, 3, 1);
    }

    // 시그니처 버튼
    const sg = global.CLEANER.UI.sig;
    const ready = G.gauge >= 100 && !G.sig.active;
    if (ready) {
      const pulse = 0.5 + 0.5 * Math.sin(G.realT * 10);
      ctx.beginPath(); ctx.arc(sg.x, sg.y, sg.r + 5 + pulse * 4, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,214,90,' + (0.45 + 0.35 * pulse) + ')'; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(sg.x, sg.y, sg.r + 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,204,60,' + (0.16 + 0.12 * pulse) + ')'; ctx.fill();
    }
    ctx.beginPath(); ctx.arc(sg.x, sg.y, sg.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(16,20,34,0.78)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,12,20,0.85)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(sg.x, sg.y, sg.r - 1.5, 0, Math.PI * 2);
    ctx.lineWidth = 2; ctx.strokeStyle = ready ? '#ffe28a' : 'rgba(240,236,222,0.85)'; ctx.stroke();
    // 원형 게이지
    ctx.beginPath(); ctx.arc(sg.x, sg.y, sg.r - 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (G.gauge / 100));
    ctx.strokeStyle = ready ? '#fff0a0' : '#ffcc3c'; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.drawImage(G.sigType === 'tornado' ? S.icons.tornado : S.icons.dozer, sg.x - 9, sg.y - 9);
    if (ready) PF.draw(ctx, 'READY', sg.x, sg.y - sg.r - 15, { scale: 1, color: '#ffe28a', outline: '#3a2406', align: 'center', alpha: 0.6 + 0.4 * Math.sin(G.realT * 12) });
  }

  function drawBanner(ctx, G) {
    const b = G.banner;
    if (!b) return;
    const k = b.t / b.life;
    const alpha = k > 0.75 ? Math.max(0, 1 - (k - 0.75) / 0.25) : 1;
    const pop = b.t < 0.16 ? (0.16 - b.t) * 40 : 0;
    const y = 422 - pop;
    const w = PF.width(b.text, 2);
    // 좌우 금빛 줄기
    ctx.fillStyle = 'rgba(255,204,60,' + (alpha * 0.75) + ')';
    ctx.fillRect(180 - w / 2 - 34, y + 13, 26, 3);
    ctx.fillRect(180 + w / 2 + 8, y + 13, 26, 3);
    ctx.fillStyle = 'rgba(255,246,200,' + (alpha * 0.8) + ')';
    ctx.fillRect(180 - w / 2 - 26, y + 14, 12, 1);
    ctx.fillRect(180 + w / 2 + 14, y + 14, 12, 1);
    PF.draw(ctx, b.text, 180, y, { scale: 2, grad: GOLD_GRAD, outline: '#3a1d05', shadow: '#1a0e02', align: 'center', alpha: alpha });
  }

  /* ------------------------------------------------------------ 판 렌더 */
  function renderPlay(ctx, G) {
    ctx.imageSmoothingEnabled = false;
    // 월드
    renderWorld(ctx, G);

    // 시그니처(화면 좌표) — 카메라 고정 상태
    if (G.sig.active) {
      const s = G.sig;
      ctx.save();
      ctx.translate(G.shakeX, G.shakeY);
      if (s.type === 'tornado') {
        drawTornadoCaptured(ctx, G);
        drawTornadoVortex(ctx, G);
      } else {
        drawDozerPile(ctx, G);
        drawBulldozerSig(ctx, G);
      }
      ctx.restore();
    }

    // 숫자(데미지·+Ns·폭탄 숫자) — 시그니처 연출 위에 왼쪽/오른쪽을 막지 않게
    ctx.save();
    ctx.translate(-Math.round(G.cam.x) + G.shakeX, -Math.round(G.cam.y) + G.shakeY);
    for (const f of G.floaters) if (f.kind !== 'bomb') drawFloater(ctx, f);
    for (const f of G.floaters) if (f.kind === 'bomb') drawFloater(ctx, f);
    ctx.restore();

    // 화면 플래시
    if (G.flash > 0) {
      ctx.globalAlpha = Math.min(0.5, G.flash * 1.6);
      ctx.fillStyle = G.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    // 배너
    drawBanner(ctx, G);
    // HUD
    drawHUD(ctx, G);
  }

  /* ------------------------------------------------------------ 홈 */
  function drawBtn(ctx, r, label, selected, opt) {
    opt = opt || {};
    ctx.fillStyle = selected ? 'rgba(48,54,80,0.95)' : 'rgba(26,31,48,0.95)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.lineWidth = 2;
    ctx.strokeStyle = selected ? '#ffd45e' : '#454f6e';
    ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    if (selected) {
      ctx.fillStyle = 'rgba(255,212,94,0.14)'; ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
    }
    PF.draw(ctx, label, r.x + r.w / 2, r.y + Math.round(r.h / 2) - 7, { scale: opt.scale || 1, color: selected ? '#fff3c4' : '#b9c2d6', outline: '#0a0c14', align: 'center' });
  }

  function renderHome(ctx, G) {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#12151f'; ctx.fillRect(0, 0, W, H);
    // 은은한 점 격자
    ctx.fillStyle = '#1a1e2d';
    for (let y = 0; y < H; y += 22) {
      for (let x = ((y / 22) % 2) ? 11 : 0; x < W; x += 22) ctx.fillRect(x, y, 2, 2);
    }
    // 위쪽 금빛 띠
    ctx.fillStyle = 'rgba(255,204,60,0.08)'; ctx.fillRect(0, 0, W, 130);

    // 타이틀
    PF.draw(ctx, 'CLEANER', 180, 40, { scale: 3, grad: GOLD_GRAD, outline: '#3a1d05', shadow: '#1a0e02', align: 'center' });
    PF.draw(ctx, '도시를 지우는 메이드 청소부', 180, 88, { scale: 1, color: '#a9b6cc', align: 'center' });

    // 미리보기 창 (선택한 지역의 실제 맵 일부 + 메이드 + 적)
    const m = G.maps[G.home.region];
    ctx.fillStyle = '#0a0c14'; ctx.fillRect(38, 116, 284, 174);
    ctx.drawImage(m.ground, m.preview.x, m.preview.y, m.preview.w, m.preview.h, 40, 118, 280, 170);
    ctx.lineWidth = 2; ctx.strokeStyle = '#e8a52c'; ctx.strokeRect(39, 117, 282, 172);
    const S = G.S;
    const t = G.realT;
    // 적 3마리 2×
    const keys = m.enemyKeys;
    const e0 = keys[0], e1 = keys[1], e2 = keys[3] || keys[2];
    drawPreviewEnemy(ctx, S.enemies[G.home.region][e0], 100, 274, t, 1);
    drawPreviewEnemy(ctx, S.enemies[G.home.region][e1], 272, 280, t, -1);
    drawPreviewEnemy(ctx, S.enemies[G.home.region][e2], 292, 232, t + 1, -1);
    // 메이드 2×
    const mf = Math.floor(t * 5) % 4;
    ctx.drawImage(S.maid.down[mf], 180 - 26, 212, 52, 72);

    // 지역 선택
    PF.draw(ctx, '지역 선택', 30, 304, { scale: 1, color: '#8fa0bb' });
    drawBtn(ctx, global.CLEANER.UI.home.region[0], '중앙 공원', G.home.region === 'park');
    drawBtn(ctx, global.CLEANER.UI.home.region[1], '번화가', G.home.region === 'street');
    // 시그니처
    PF.draw(ctx, '시그니처', 30, 372, { scale: 1, color: '#8fa0bb' });
    drawBtn(ctx, global.CLEANER.UI.home.sig[0], '토네이도', G.home.sig === 'tornado');
    drawBtn(ctx, global.CLEANER.UI.home.sig[1], '불도저', G.home.sig === 'bulldozer');

    // 시작 버튼
    const st = global.CLEANER.UI.home.start;
    ctx.fillStyle = '#2a1503'; ctx.fillRect(st.x - 2, st.y - 2, st.w + 4, st.h + 4);
    ctx.fillStyle = '#e8a52c'; ctx.fillRect(st.x, st.y, st.w, st.h);
    ctx.fillStyle = '#ffd45e'; ctx.fillRect(st.x, st.y, st.w, 6);
    ctx.fillStyle = '#c4861c'; ctx.fillRect(st.x, st.y + st.h - 8, st.w, 8);
    ctx.strokeStyle = '#fff0a0'; ctx.lineWidth = 1; ctx.strokeRect(st.x + 3.5, st.y + 3.5, st.w - 7, st.h - 7);
    // 재생 삼각형
    ctx.fillStyle = '#2a1503';
    ctx.beginPath(); ctx.moveTo(st.x + 66, st.y + 18); ctx.lineTo(st.x + 66, st.y + 42); ctx.lineTo(st.x + 88, st.y + 30); ctx.closePath(); ctx.fill();
    PF.draw(ctx, '플레이', st.x + 148, st.y + 18, { scale: 2, color: '#2a1503', align: 'center' });

    // 조작 안내
    PF.draw(ctx, '조이스틱·WASD 이동 · Space/J 빗자루(홀드)', 180, 514, { scale: 1, color: '#8d99b0', align: 'center' });
    PF.draw(ctx, 'K/Shift 시그니처 · 방향 더블탭 대시', 180, 532, { scale: 1, color: '#8d99b0', align: 'center' });
    PF.draw(ctx, '콤보 30을 채우면 화면을 싹 쓸어버려!', 180, 554, { scale: 1, color: '#ffd45e', align: 'center' });
    PF.draw(ctx, 'CLEANER v0.1.0 PROTOTYPE', 180, 610, { scale: 1, color: '#55607a', align: 'center' });
  }

  function drawPreviewEnemy(ctx, spr, x, y, t, face) {
    const f = Math.floor(t * 6) % 2;
    const img = (face < 0 ? spr.left : spr.right)[f];
    ctx.drawImage(img, x - spr.ax * 2, y - spr.ay * 2, img.width * 2, img.height * 2);
  }

  /* ------------------------------------------------------------ 일시정지·결과 */
  function renderOverlayPause(ctx, G) {
    renderPlay(ctx, G);
    ctx.fillStyle = 'rgba(8,10,16,0.74)'; ctx.fillRect(0, 0, W, H);
    const px = 44, py = 190, pw = 272, ph = 280;
    ctx.fillStyle = '#171b2b'; ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#e8a52c'; ctx.lineWidth = 2; ctx.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    PF.draw(ctx, '일시정지', 180, py + 26, { scale: 2, grad: GOLD_GRAD, outline: '#3a1d05', align: 'center' });
    PF.draw(ctx, '잠시 숨 고르는 중...', 180, py + 68, { scale: 1, color: '#8fa0bb', align: 'center' });
    const r = global.CLEANER.UI.pauseMenu;
    drawBtn(ctx, r.resume, '계속하기', true);
    drawBtn(ctx, r.home, '홈으로', false);
    PF.draw(ctx, 'P / ESC 계속하기', 180, py + ph - 28, { scale: 1, color: '#5d6780', align: 'center' });
  }

  function renderOverlayResult(ctx, G) {
    renderPlay(ctx, G);
    ctx.fillStyle = 'rgba(8,10,16,0.80)'; ctx.fillRect(0, 0, W, H);
    const R = G.result;
    const px = 30, py = 132, pw = 300, ph = 372;
    ctx.fillStyle = '#171b2b'; ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = R.win ? '#e8a52c' : '#c8442f'; ctx.lineWidth = 2; ctx.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    if (R.win) {
      PF.draw(ctx, 'CLEAN COMPLETE!', 180, py + 26, { scale: 2, grad: GOLD_GRAD, outline: '#3a1d05', shadow: '#1a0e02', align: 'center' });
      PF.draw(ctx, '3분 청소 완료! 도시가 반짝여', 180, py + 66, { scale: 1, color: '#a9b6cc', align: 'center' });
    } else {
      PF.draw(ctx, 'GAME OVER', 180, py + 26, { scale: 3, grad: ['#ffb09a', '#ff6a5a', '#c8342a'], outline: '#2a0d08', align: 'center' });
      PF.draw(ctx, 'HP가 0이 됐어요... 다시 쓸어볼까?', 180, py + 68, { scale: 1, color: '#a9b6cc', align: 'center' });
    }
    const pct = R.pct;
    const rows = [
      ['처치', R.kills + '마리'],
      ['청소율', pct + '%'],
      ['최고 콤보', String(R.maxCombo)],
      ['모은 코인', fmtComma(R.coins)],
      ['시그니처 처치', String(R.sigCaptured)]
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = py + 100 + i * 30;
      ctx.fillStyle = 'rgba(255,255,255,0.04)'; ctx.fillRect(px + 22, yy - 6, pw - 44, 26);
      PF.draw(ctx, rows[i][0], px + 34, yy, { scale: 1, color: '#9fb0c9' });
      PF.draw(ctx, rows[i][1], px + pw - 34, yy, { scale: 1, color: i === 1 ? '#ffd45e' : '#f4f2e8', align: 'right' });
    }
    const r = global.CLEANER.UI.resultMenu;
    drawBtn(ctx, r.again, '다시 하기', true);
    drawBtn(ctx, r.home, '홈으로', false);
  }

  function render(ctx, G) {
    ctx.imageSmoothingEnabled = false;
    if (G.phase === 'boot') {
      ctx.fillStyle = '#12151f'; ctx.fillRect(0, 0, W, H);
      PF.draw(ctx, 'LOADING...', 180, 300, { scale: 1, color: '#8d99b0', align: 'center' });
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
