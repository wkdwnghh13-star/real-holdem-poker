/* MICROVERSE UE5-style preview — procedural textures (code-drawn, no image-gen AI)
   All ground/plant/rock surfaces come from Poly Haven CC0 photo scans; this file only
   makes the few surfaces that have no scan asset (giant mushroom cap/stem/gills, ant
   chitin, water ripple normal, glow / dust / mist sprites). */
(function () {
  'use strict';
  var MV = window.MV = window.MV || {};

  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function mkTex(c, o) {
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (o) for (var k in o) t[k] = o[k];
    return t;
  }
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash2(x, y, seed) {
    var h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 362437)) | 0;
    h = h ^ (h >>> 13); h = Math.imul(h, 1274126177); h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }
  function fbm(x, y, seed, oct) {
    var a = 0.5, f = 1, s = 0, n = 0;
    for (var i = 0; i < (oct || 4); i++) {
      var xi = Math.floor(x * f), yi = Math.floor(y * f), fx = x * f - xi, fy = y * f - yi;
      var u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      var h00 = hash2(xi, yi, seed + i * 17), h10 = hash2(xi + 1, yi, seed + i * 17);
      var h01 = hash2(xi, yi + 1, seed + i * 17), h11 = hash2(xi + 1, yi + 1, seed + i * 17);
      var val = h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
      s += val * a; n += a; a *= 0.5; f *= 2;
    }
    return s / n;
  }

  /* height(Float32Array 0..1) -> RGB normal map CanvasTexture (OpenGL +Y) */
  function normalFromHeight(H, w, h, opt) {
    opt = opt || {};
    var wrapX = opt.wrapX !== false, wrapY = opt.wrapY === true, strength = opt.strength || 3.0;
    var c = canvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
    function at(x, y) {
      if (wrapX) x = (x + w) % w; else x = Math.max(0, Math.min(w - 1, x));
      if (wrapY) y = (y + h) % h; else y = Math.max(0, Math.min(h - 1, y));
      return H[y * w + x];
    }
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      var dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      var nx = -dx, ny = dy, nz = 1.0;               // canvas y grows downward → flip to GL +Y
      var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      var i = (y * w + x) * 4;
      d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (nz / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return mkTex(c, { wrapS: THREE.RepeatWrapping, wrapT: wrapY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping });
  }

  /* ─────────────── giant mushroom cap (u = around, v = apex(top) → rim(bottom)) ─────────────── */
  function capTextures(opts) {
    var o = Object.assign({
      seed: 1, base: '#2c211c', mid: '#47301f', rim: '#7d5631', edge: '#d3ac72',
      spot: '#f3e4c2', glow: '#ffb04a', spots: 62, glowStrength: 0.9
    }, opts || {});
    var r = rng(o.seed * 7919 + 13), W = 1024, H = 512;
    var c = canvas(W, H), g = c.getContext('2d');
    var gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, o.base); gr.addColorStop(0.42, o.mid); gr.addColorStop(0.84, o.rim); gr.addColorStop(1, o.edge);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);

    function wrapStroke(fn) { fn(0); fn(-W); fn(W); }
    // radial fibres (vertical in u–v space)
    for (var i = 0; i < 820; i++) {
      var x = r() * W, y0 = Math.pow(r(), 1.6) * H * 0.55, len = H * 1.02 - y0;
      var lw = 0.6 + r() * 2.4, a = 0.02 + r() * 0.05, light = r() < 0.48;
      var wob = (r() - 0.5) * 22, ph = r() * 6.3;
      wrapStroke(function (dx) {
        g.strokeStyle = light ? 'rgba(255,232,198,' + a + ')' : 'rgba(12,8,5,' + (a * 1.15) + ')';
        g.lineWidth = lw; g.beginPath();
        for (var k = 0; k <= 7; k++) {
          var u = k / 7, yy = y0 + len * u, xx = x + dx + Math.sin(u * 3.1 + ph) * wob * u;
          if (k === 0) g.moveTo(xx, yy); else g.lineTo(xx, yy);
        }
        g.stroke();
      });
    }
    // warts / spots
    var spots = [];
    for (var s = 0; s < o.spots; s++) {
      var sx = r() * W, sy = (0.05 + Math.pow(r(), 1.3) * 0.66) * H, sr = 7 + Math.pow(r(), 2.1) * 34;
      spots.push([sx, sy, sr]);
      [0, -W, W].forEach(function (dx) {
        var rg = g.createRadialGradient(sx + dx, sy, sr * 0.1, sx + dx, sy, sr);
        rg.addColorStop(0, o.spot); rg.addColorStop(0.62, 'rgba(235,218,188,0.85)'); rg.addColorStop(0.9, 'rgba(120,88,56,0.55)'); rg.addColorStop(1, 'rgba(60,40,24,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(sx + dx, sy, sr, 0, 6.2832); g.fill();
      });
    }
    // faint concentric growth rings near the rim
    for (var k2 = 0; k2 < 7; k2++) {
      var yy = 0.80 * H + k2 * (0.028 * H) + r() * 3;
      g.strokeStyle = 'rgba(20,12,6,' + (0.05 + r() * 0.05) + ')'; g.lineWidth = 1 + r() * 1.6;
      g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(W * 0.3, yy + (r() - 0.5) * 8, W * 0.7, yy + (r() - 0.5) * 8, W, yy); g.stroke();
    }
    // ---- height map (spots raised, fibres grooved)
    var hc = canvas(W, H), hg = hc.getContext('2d');
    hg.fillStyle = '#4c4c4c'; hg.fillRect(0, 0, W, H);
    for (var i2 = 0; i2 < 600; i2++) {
      var hx = r() * W, hy0 = Math.pow(r(), 1.5) * H * 0.5;
      hg.strokeStyle = r() < 0.5 ? 'rgba(120,120,120,0.18)' : 'rgba(30,30,30,0.20)'; hg.lineWidth = 1 + r() * 2;
      hg.beginPath(); hg.moveTo(hx, hy0); hg.lineTo(hx + (r() - 0.5) * 14, H); hg.stroke();
    }
    spots.forEach(function (sp) {
      [0, -W, W].forEach(function (dx) {
        var rg = hg.createRadialGradient(sp[0] + dx, sp[1], sp[2] * 0.05, sp[0] + dx, sp[1], sp[2] * 1.05);
        rg.addColorStop(0, 'rgba(235,235,235,0.9)'); rg.addColorStop(0.7, 'rgba(160,160,160,0.6)'); rg.addColorStop(1, 'rgba(76,76,76,0)');
        hg.fillStyle = rg; hg.beginPath(); hg.arc(sp[0] + dx, sp[1], sp[2] * 1.05, 0, 6.2832); hg.fill();
      });
    });
    var hd = hg.getImageData(0, 0, W, H).data, HF = new Float32Array(W * H);
    for (var p = 0; p < W * H; p++) HF[p] = hd[p * 4] / 255;
    var nrm = normalFromHeight(HF, W, H, { wrapX: true, wrapY: false, strength: 3.4 });

    // ---- emissive: glowing warts + soft veins
    var ec = canvas(W, H), eg = ec.getContext('2d');
    eg.fillStyle = '#000'; eg.fillRect(0, 0, W, H);
    eg.globalCompositeOperation = 'lighter';
    spots.forEach(function (sp) {
      [0, -W, W].forEach(function (dx) {
        var rg = eg.createRadialGradient(sp[0] + dx, sp[1], sp[2] * 0.05, sp[0] + dx, sp[1], sp[2] * 1.3);
        rg.addColorStop(0, o.glow); rg.addColorStop(0.45, o.glow); rg.addColorStop(1, 'rgba(0,0,0,0)');
        eg.globalAlpha = 0.55; eg.fillStyle = rg; eg.beginPath(); eg.arc(sp[0] + dx, sp[1], sp[2] * 1.3, 0, 6.2832); eg.fill();
      });
    });
    eg.globalAlpha = 0.22;
    for (var v2 = 0; v2 < 46; v2++) {
      var vx = r() * W;
      eg.strokeStyle = o.glow; eg.lineWidth = 1 + r() * 1.6;
      eg.beginPath(); eg.moveTo(vx, H * 0.95);
      for (var q = 1; q <= 5; q++) eg.lineTo(vx + (r() - 0.5) * 60, H * (0.95 - q * 0.16));
      eg.stroke();
    }
    eg.globalAlpha = 1; eg.globalCompositeOperation = 'source-over';

    return {
      map: mkTex(c, { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, encoding: THREE.sRGBEncoding }),
      normalMap: nrm,
      emissiveMap: mkTex(ec, { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping }),
      height: HF, W: W, H: H
    };
  }

  /* ─────────────── mushroom stem (u around, v: base(bottom) → top) ─────────────── */
  function stemTextures(opts) {
    var o = Object.assign({ seed: 1, bottom: '#6f6550', mid: '#b6ab8d', top: '#d9ceb0' }, opts || {});
    var r = rng(o.seed * 3571 + 5), W = 512, H = 1024;
    var c = canvas(W, H), g = c.getContext('2d');
    var gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, o.top); gr.addColorStop(0.35, o.mid); gr.addColorStop(0.82, o.mid); gr.addColorStop(1, o.bottom);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (var i = 0; i < 700; i++) {
      var x = r() * W, y0 = r() * H * 0.5, len = H - y0, lw = 0.6 + r() * 2.6, a = 0.025 + r() * 0.075;
      g.strokeStyle = r() < 0.5 ? 'rgba(255,246,225,' + a + ')' : 'rgba(40,32,22,' + (a * 1.2) + ')';
      g.lineWidth = lw; g.beginPath(); g.moveTo(x, y0);
      for (var k = 1; k <= 5; k++) g.lineTo(x + Math.sin(k + i) * 6, y0 + len * k / 5);
      g.stroke();
    }
    // horizontal growth rings
    for (var j = 0; j < 26; j++) {
      var yy = (j / 26 + r() * 0.02) * H;
      g.strokeStyle = 'rgba(46,36,24,' + (0.05 + r() * 0.07) + ')'; g.lineWidth = 1 + r() * 2;
      g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(W * 0.33, yy + (r() - 0.5) * 10, W * 0.66, yy + (r() - 0.5) * 10, W, yy); g.stroke();
    }
    // speckles
    for (var s = 0; s < 500; s++) {
      g.fillStyle = 'rgba(50,40,26,' + (0.04 + r() * 0.07) + ')';
      g.beginPath(); g.arc(r() * W, r() * H, 0.6 + r() * 2.2, 0, 6.2832); g.fill();
    }
    // height
    var hc = canvas(W, H), hg = hc.getContext('2d');
    hg.fillStyle = '#777'; hg.fillRect(0, 0, W, H);
    for (var i2 = 0; i2 < 520; i2++) {
      var hx = r() * W;
      hg.strokeStyle = r() < 0.5 ? 'rgba(150,150,150,0.24)' : 'rgba(40,40,40,0.26)'; hg.lineWidth = 0.8 + r() * 2.6;
      hg.beginPath(); hg.moveTo(hx, r() * H * 0.4); hg.lineTo(hx + (r() - 0.5) * 8, H); hg.stroke();
    }
    var hd = hg.getImageData(0, 0, W, H).data, HF = new Float32Array(W * H);
    for (var p = 0; p < W * H; p++) HF[p] = hd[p * 4] / 255;
    return {
      map: mkTex(c, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, encoding: THREE.sRGBEncoding }),
      normalMap: normalFromHeight(HF, W, H, { wrapX: true, wrapY: true, strength: 2.6 })
    };
  }

  /* ─────────────── ant chitin: alc + normal ─────────────── */
  function chitinTextures(seed) {
    seed = seed || 3; var W = 512, H = 512;
    var c = canvas(W, H), g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data;
    var hc = canvas(W, H), hg = hc.getContext('2d'), him = hg.createImageData(W, H), hd = him.data;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var u = x / 40, v = y / 40;
      var n1 = fbm(u, v, seed, 5);
      var n2 = fbm(u * 2.3 + 9, v * 2.3 + 4, seed + 31, 4);
      var ridge = 1 - Math.abs(2 * fbm(u * 0.8 + 3, v * 0.8 + 7, seed + 11, 3) - 1);
      var pore = Math.pow(fbm(u * 6.5, v * 6.5, seed + 77, 3), 3);
      var hgt = 0.45 * n1 + 0.35 * ridge - 0.5 * pore + 0.2 * n2;
      hgt = Math.max(0, Math.min(1, hgt));
      var i = (y * W + x) * 4;
      // deep amber-brown chitin with lighter ridge sheen
      var t = 0.30 + 0.55 * hgt + 0.15 * (n2 - 0.5);
      d[i] = Math.max(0, Math.min(255, 56 + 150 * t)); d[i + 1] = Math.max(0, Math.min(255, 30 + 86 * t)); d[i + 2] = Math.max(0, Math.min(255, 16 + 48 * t)); d[i + 3] = 255;
      hd[i] = hd[i + 1] = hd[i + 2] = hgt * 255; hd[i + 3] = 255;
    }
    g.putImageData(img, 0, 0); hg.putImageData(him, 0, 0);
    var HF = new Float32Array(W * H);
    for (var p = 0; p < W * H; p++) HF[p] = hd[p * 4] / 255;
    return {
      map: mkTex(c, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, encoding: THREE.sRGBEncoding, repeat: new THREE.Vector2(3, 2) }),
      normalMap: normalFromHeight(HF, W, H, { wrapX: true, wrapY: true, strength: 5.0 })
    };
  }

  /* ─────────────── sprites ─────────────── */
  function glowSprite(inner) {
    var S = 256, c = canvas(S, S), g = c.getContext('2d');
    var rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.18, 'rgba(255,246,225,' + (inner || 0.75) + ')');
    rg.addColorStop(0.42, 'rgba(255,225,170,0.26)');
    rg.addColorStop(0.72, 'rgba(255,200,120,0.07)');
    rg.addColorStop(1, 'rgba(255,190,100,0)');
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    return mkTex(c, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  }
  function dustSprite() {
    var S = 64, c = canvas(S, S), g = c.getContext('2d');
    var rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(255,245,220,0.65)'); rg.addColorStop(0.7, 'rgba(255,230,180,0.16)'); rg.addColorStop(1, 'rgba(255,220,160,0)');
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    return mkTex(c, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  }
  function mistSprite() {
    var W = 512, H = 256, c = canvas(W, H), g = c.getContext('2d');
    var img = g.createImageData(W, H), d = img.data;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var u = x / W * 2 - 1, v = y / H * 2 - 1;
      var edge = Math.max(0, 1 - (u * u * 1.05 + v * v * 1.2));
      var n = fbm(x / 90 + 3, y / 60 + 1, 41, 4);
      var a = Math.pow(edge, 1.35) * (0.35 + 0.65 * n);
      var i = (y * W + x) * 4;
      d[i] = 220; d[i + 1] = 240; d[i + 2] = 228; d[i + 3] = Math.max(0, Math.min(255, a * 255));
    }
    g.putImageData(img, 0, 0);
    return mkTex(c, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  }
  function waterNormal() {
    var W = 256, H = 256, HF = new Float32Array(W * H);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var u = x / W * 6.2832, v = y / H * 6.2832, h = 0;
      h += Math.sin(u * 3 + Math.sin(v * 2) * 1.2) * 0.30;
      h += Math.sin(v * 4 - u * 1 + 0.7) * 0.22;
      h += Math.sin(u * 5 + v * 3 + 1.9) * 0.16;
      h += Math.sin(u * 7 - v * 5 + 0.3) * 0.10;
      h += Math.sin(u * 2 - v * 2 + 2.2) * 0.22;
      HF[y * W + x] = h * 0.25 + 0.5;
    }
    return normalFromHeight(HF, W, H, { wrapX: true, wrapY: true, strength: 5.0 });
  }

  MV.tex = {
    canvas: canvas, rng: rng, fbm: fbm, hash2: hash2,
    capTextures: capTextures, stemTextures: stemTextures, chitinTextures: chitinTextures,
    glowSprite: glowSprite, dustSprite: dustSprite, mistSprite: mistSprite, waterNormal: waterNormal
  };
})();
