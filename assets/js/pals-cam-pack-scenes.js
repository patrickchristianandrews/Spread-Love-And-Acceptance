/* pals-cam-pack-scenes.js — extra settings for the pal cam, each with its own props, lighting for the time
   of day and a little ambient motion, plus four "specials" per setting that only happen there.
   Loaded by pals-cam.js when the cam first opens (never on page load).
   A setting: { id, name, draw(g, env), lights(g, env) (things that glow, drawn after the night tint),
   ambient(g, env, t, layer) (cheap per-frame motion, layer 'back' or 'front'), sky(g, env, sky) (optional:
   paint your own sky, e.g. underwater or in space), indoor, water, snow, leaves, fireflies }.
   env: { x0, x1, y0, y1 (the visible stage), dark (0 day .. 1 night) }. The ground line is at y = 248.
   Tidbit is T (index 0, the big smile); Sugarfoot is S (index 1, the gentle wag and white feet). */
(function () {
  'use strict';
  var PI = Math.PI, TAU = PI * 2, G = 248;
  var X = window.TOLPalsCamActs || (window.TOLPalsCamActs = { acts: [], combos: [] });
  var SC = window.TOLPalsCamScenes || (window.TOLPalsCamScenes = []);
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, p) { return a + (b - a) * p; }
  function rnd(i) { var x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }
  var U = null; function u() { return U || (U = window.TOLPalsCam && window.TOLPalsCam.U); }

  // ---------------- small drawing kit ----------------
  function rr(g, x, y, w, h, r, col) { g.fillStyle = col; g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); }
  function circ(g, x, y, r, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, Math.max(0.01, r), 0, TAU); g.fill(); }
  function ell(g, x, y, rx, ry, col, rot) { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot || 0, 0, TAU); g.fill(); }
  function line(g, x1, y1, x2, y2, col, w) { g.strokeStyle = col; g.lineWidth = w || 1.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
  function ground(g, env, top, a, b) { var gr = g.createLinearGradient(0, top, 0, env.y1); gr.addColorStop(0, a); gr.addColorStop(1, b || a); g.fillStyle = gr; g.fillRect(env.x0, top, env.x1 - env.x0, env.y1 - top); }
  function hills(g, env, y, amp, col, seed) { g.fillStyle = col; g.beginPath(); g.moveTo(env.x0, env.y1); for (var x = env.x0; x <= env.x1 + 8; x += 8) g.lineTo(x, y - amp * (0.55 + 0.45 * Math.sin(x / 57 + seed) * Math.cos(x / 131 + seed * 2))); g.lineTo(env.x1, env.y1); g.closePath(); g.fill(); }
  function pine(g, x, y, s, col, snow) { rr(g, x - 2.5 * s, y - 8 * s, 5 * s, 10 * s, 1, '#7A5638'); for (var i = 0; i < 3; i++) { var yy = y - 8 * s - i * 14 * s, w = (22 - i * 5) * s; g.fillStyle = col; g.beginPath(); g.moveTo(x - w, yy); g.lineTo(x, yy - 22 * s); g.lineTo(x + w, yy); g.closePath(); g.fill(); if (snow) { g.fillStyle = '#F7FBFF'; g.beginPath(); g.moveTo(x - w * 0.45, yy - 12 * s); g.lineTo(x, yy - 22 * s); g.lineTo(x + w * 0.45, yy - 12 * s); g.closePath(); g.fill(); } } }
  function tree(g, x, y, s, col, trunk) { rr(g, x - 3 * s, y - 26 * s, 6 * s, 28 * s, 2 * s, trunk || '#8A6340'); circ(g, x, y - 38 * s, 20 * s, col); circ(g, x - 13 * s, y - 28 * s, 13 * s, col); circ(g, x + 13 * s, y - 29 * s, 14 * s, col); }
  function glow(g, x, y, r, col, a) { var gr = g.createRadialGradient(x, y, 1, x, y, r); gr.addColorStop(0, 'rgba(' + col + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  // an indoor room: walls with a window cut out (the real sky shows through), a floor and a skirting board
  function room(g, env, wall, floor, win) {
    g.fillStyle = wall; g.beginPath(); g.rect(env.x0, env.y0, env.x1 - env.x0, G - 20 - env.y0);
    if (win) g.rect(win.x + win.w, win.y, -win.w, win.h); // reversed winding: a hole
    g.fill('evenodd');
    if (win) { g.strokeStyle = '#F4EFE6'; g.lineWidth = 5; g.strokeRect(win.x, win.y, win.w, win.h); line(g, win.x + win.w / 2, win.y, win.x + win.w / 2, win.y + win.h, '#F4EFE6', 3); line(g, win.x, win.y + win.h / 2, win.x + win.w, win.y + win.h / 2, '#F4EFE6', 3); rr(g, win.x - 6, win.y + win.h, win.w + 12, 5, 2, '#E8DCC8'); }
    ground(g, env, G - 20, floor, floor); rr(g, env.x0, G - 22, env.x1 - env.x0, 4, 0, 'rgba(0,0,0,.12)');
    for (var x = env.x0; x < env.x1; x += 34) rr(g, x, G - 18, 1, env.y1 - G + 18, 0, 'rgba(0,0,0,.06)');
  }
  function lampGlow(g, env, x, y) { if (env.dark > 0.15) glow(g, x, y, 60, '255,214,140', (0.35 * env.dark).toFixed(2)); }
  function books(g, x, y, w, h, seed) { var bx = x; var cols = ['#E4566E', '#7FB8F0', '#F7DC6F', '#8FD694', '#B79CEB', '#F6B26B', '#C9674E', '#5B6FC0']; while (bx < x + w - 4) { var bw = 4 + rnd(bx + seed) * 4, bh = h * (0.7 + rnd(bx * 3 + seed) * 0.3); rr(g, bx, y + h - bh, bw, bh, 1, cols[Math.floor(rnd(bx * 7 + seed) * cols.length)]); bx += bw + 0.8; } }
  function bunting(g, x0, x1, y, sag, cols) { g.strokeStyle = 'rgba(90,80,110,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y); g.quadraticCurveTo((x0 + x1) / 2, y + sag, x1, y); g.stroke(); var n = Math.floor((x1 - x0) / 14); for (var i = 1; i < n; i++) { var p = i / n, bx = mix(x0, x1, p), by = (1 - p) * (1 - p) * y + 2 * (1 - p) * p * (y + sag) + p * p * y; g.fillStyle = cols[i % cols.length]; g.beginPath(); g.moveTo(bx - 4, by); g.lineTo(bx + 4, by); g.lineTo(bx, by + 8); g.closePath(); g.fill(); } }
  function stringLights(g, env, x0, x1, y, sag, n) { for (var i = 0; i <= n; i++) { var p = i / n, x = mix(x0, x1, p), yy = (1 - p) * (1 - p) * y + 2 * (1 - p) * p * (y + sag) + p * p * y; circ(g, x, yy + 3, 2.2, ['#FCE38A', '#F7A8C2', '#A8E0F7'][i % 3]); if (env.dark > 0.2) circ(g, x, yy + 3, 6, 'rgba(255,230,150,' + (0.22 * env.dark).toFixed(2) + ')'); } }
  function fish(g, x, y, s, f, col) { g.save(); g.translate(x, y); g.scale(s * f, s); ell(g, 0, 0, 7, 4, col); g.fillStyle = col; g.beginPath(); g.moveTo(-6, 0); g.lineTo(-11, -4); g.lineTo(-11, 4); g.fill(); circ(g, 4, -1, 0.9, '#2C2638'); g.restore(); }
  function flame(g, x, y, s, t) { var f = 1 + Math.sin(t / 40) * 0.15 + Math.sin(t / 23) * 0.08; ell(g, x, y - 6 * s * f, 5 * s, 11 * s * f, '#F6A04D'); ell(g, x, y - 4 * s * f, 2.8 * s, 6.5 * s * f, '#FFE69A'); }
  function sheep(g, x, y, s) { for (var i = 0; i < 5; i++) circ(g, x - 6 * s + i * 3 * s, y - 8 * s - (i % 2) * 2 * s, 5 * s, '#F7F4EE'); ell(g, x + 9 * s, y - 8 * s, 3.4 * s, 4 * s, '#3C3350'); rr(g, x - 5 * s, y - 4 * s, 2 * s, 5 * s, 1, '#3C3350'); rr(g, x + 3 * s, y - 4 * s, 2 * s, 5 * s, 1, '#3C3350'); }

  // ---------------- the settings ----------------
  SC.push(
    { id: 'cabin', name: 'the snowy cabin', snow: true, draw: function (g, env) {
      hills(g, env, G - 74, 30, '#DDE8F4', 3); pine(g, env.x0 + 26, G - 40, 1.3, '#4E8A6A', true); pine(g, env.x1 - 30, G - 44, 1.4, '#4E8A6A', true);
      var cx = env.x0 + (env.x1 - env.x0) * 0.62; rr(g, cx - 44, G - 76, 88, 56, 2, '#9B6B45'); for (var k = 0; k < 7; k++) rr(g, cx - 44, G - 72 + k * 8, 88, 1.4, 0, 'rgba(60,35,20,.35)');
      g.fillStyle = '#F7FBFF'; g.beginPath(); g.moveTo(cx - 54, G - 74); g.lineTo(cx, G - 108); g.lineTo(cx + 54, G - 74); g.closePath(); g.fill(); rr(g, cx + 20, G - 112, 10, 22, 1, '#8E5A48'); rr(g, cx + 18, G - 114, 14, 4, 1, '#F7FBFF');
      rr(g, cx - 32, G - 62, 18, 16, 2, '#6B4A3A'); rr(g, cx + 8, G - 62, 18, 16, 2, '#6B4A3A'); rr(g, cx - 8, G - 56, 14, 36, 2, '#6B3E2E');
      ground(g, env, G - 24, '#F5F9FD', '#E4EDF7');
    }, lights: function (g, env) { var cx = env.x0 + (env.x1 - env.x0) * 0.62, a = 0.35 + env.dark * 0.6; rr(g, cx - 30, G - 60, 14, 12, 1, 'rgba(255,214,140,' + a.toFixed(2) + ')'); rr(g, cx + 10, G - 60, 14, 12, 1, 'rgba(255,214,140,' + a.toFixed(2) + ')'); if (env.dark > 0.2) { glow(g, cx - 23, G - 54, 26, '255,214,140', (0.3 * env.dark).toFixed(2)); glow(g, cx + 17, G - 54, 26, '255,214,140', (0.3 * env.dark).toFixed(2)); } },
      ambient: function (g, env, t, layer) { if (layer !== 'back') return; var cx = env.x0 + (env.x1 - env.x0) * 0.62 + 25; for (var i = 0; i < 4; i++) { var q = ((t / 2600) + i / 4) % 1; circ(g, cx + Math.sin(q * 6 + i) * 6 + q * 14, G - 116 - q * 60, 4 + q * 8, 'rgba(230,230,240,' + (0.5 * (1 - q)).toFixed(2) + ')'); } } },

    // inside the snowy cabin: log walls, a wood stove with a little fire, a braided rug, snow past the window
    { id: 'cabinin', name: 'inside the cozy cabin', indoor: true, draw: function (g, env) {
      var w = { x: env.x0 + (env.x1 - env.x0) * 0.24 - 45, y: G - 158, w: 90, h: 76 };
      room(g, env, '#B07A4E', '#8E6040', w);
      for (var k = 0; k < 16; k++) { var ly = env.y0 + 6 + k * 13; if (ly > G - 24) break; rr(g, env.x0, ly, env.x1 - env.x0, 2, 0, 'rgba(70,40,20,.28)'); for (var e = 0; e < 3; e++) circ(g, env.x0 + rnd(k * 7 + e) * (env.x1 - env.x0), ly - 5, 1.6, 'rgba(70,40,20,.18)'); }
      // (the window hole shows the snowy sky; its frame is drawn by room)
      rr(g, w.x - 8, w.y - 8, w.w + 16, 6, 2, '#E9E1D2');
      // the wood stove, its pipe, and a little stack of logs
      var sx = env.x0 + (env.x1 - env.x0) * 0.72; rr(g, sx - 26, G - 70, 52, 48, 6, '#2F2A2E'); rr(g, sx - 30, G - 74, 60, 7, 3, '#3C3539'); rr(g, sx - 4, env.y0, 8, G - 74 - env.y0, 1, '#3C3539');
      rr(g, sx - 15, G - 60, 30, 22, 4, '#1B1719'); rr(g, sx - 22, G - 24, 6, 5, 1, '#2F2A2E'); rr(g, sx + 16, G - 24, 6, 5, 1, '#2F2A2E');
      for (var q = 0; q < 3; q++) { circ(g, sx + 42 + q * 9, G - 26, 4.5, '#8A5A36'); circ(g, sx + 42 + q * 9, G - 26, 2.5, '#C8955E'); } circ(g, sx + 46, G - 34, 4.5, '#8A5A36'); circ(g, sx + 46, G - 34, 2.5, '#C8955E');
      // a braided rug and a shelf with mugs
      ell(g, (env.x0 + env.x1) / 2, G - 8, 90, 13, '#C9674E'); ell(g, (env.x0 + env.x1) / 2, G - 8, 70, 9, '#E0A060'); ell(g, (env.x0 + env.x1) / 2, G - 8, 48, 6, '#F2D39A');
      var hx = env.x1 - 40; rr(g, hx - 26, G - 140, 52, 5, 1, '#7A4E2E'); rr(g, hx - 20, G - 152, 10, 12, 2, '#F4EFE6'); rr(g, hx - 2, G - 150, 10, 10, 2, '#7FB8F0'); circ(g, hx + 18, G - 147, 5, '#8FD694');
    }, lights: function (g, env) { var sx = env.x0 + (env.x1 - env.x0) * 0.72; glow(g, sx, G - 50, 70, '255,170,90', (0.22 + 0.3 * env.dark).toFixed(2)); },
      ambient: function (g, env, t, layer) {
        var sx = env.x0 + (env.x1 - env.x0) * 0.72;
        if (layer === 'back') { // the fire, flickering behind the stove's window
          for (var i = 0; i < 5; i++) { var f = 0.6 + 0.4 * Math.sin(t / (140 + i * 37) + i * 2); g.fillStyle = ['#FF9F43', '#FFC56E', '#FF7B3A', '#FFD98A', '#FF9F43'][i]; g.beginPath(); var bx = sx - 11 + i * 5.5; g.moveTo(bx - 4, G - 39); g.quadraticCurveTo(bx, G - 39 - 16 * f, bx + 4, G - 39); g.closePath(); g.fill(); }
          return;
        }
        var w = { x: env.x0 + (env.x1 - env.x0) * 0.24 - 45, y: G - 158, w: 90, h: 76 }; // soft snow, only outside the window
        g.save(); g.beginPath(); g.rect(w.x + 3, w.y + 3, w.w - 6, w.h - 6); g.clip();
        for (var j = 0; j < 16; j++) { var x = w.x + ((rnd(j) * w.w + Math.sin(t / 900 + j) * 6) % w.w), y = w.y + ((t / 40 + rnd(j + 30) * 120) % (w.h + 10)) - 5; circ(g, x, y, 1.2 + rnd(j + 60), 'rgba(255,255,255,.9)'); }
        g.restore();
      } },

    { id: 'rainy', name: 'the rainy window seat', indoor: true, draw: function (g, env) {
      var w = { x: env.x0 + (env.x1 - env.x0) * 0.5 - 70, y: G - 170, w: 140, h: 104 };
      room(g, env, '#D9CCE8', '#C9A77A', w); rr(g, w.x - 14, G - 60, w.w + 28, 18, 6, '#B79CEB'); for (var k = 0; k < 4; k++) rr(g, w.x - 6 + k * 38, G - 70, 30, 14, 6, ['#F7C9D4', '#FFF3C9', '#C9E4F7', '#F7C9D4'][k]);
      var px = env.x0 + 30; rr(g, px - 10, G - 44, 20, 22, 3, '#C9674E'); circ(g, px, G - 56, 12, '#6FAE6A'); circ(g, px - 8, G - 50, 8, '#7FBE72'); circ(g, px + 8, G - 52, 8, '#7FBE72');
      var lx = env.x1 - 34; line(g, lx, G - 20, lx, G - 110, '#6B5A70', 2.4); g.fillStyle = '#F2D39A'; g.beginPath(); g.moveTo(lx - 14, G - 112); g.lineTo(lx + 14, G - 112); g.lineTo(lx + 9, G - 128); g.lineTo(lx - 9, G - 128); g.closePath(); g.fill();
    }, lights: function (g, env) { lampGlow(g, env, env.x1 - 34, G - 110); },
      ambient: function (g, env, t, layer) { if (layer !== 'front') return; var w = { x: env.x0 + (env.x1 - env.x0) * 0.5 - 70, y: G - 170, w: 140, h: 104 }; g.save(); g.beginPath(); g.rect(w.x, w.y, w.w, w.h); g.clip(); g.strokeStyle = 'rgba(210,230,250,.55)'; g.lineWidth = 1; for (var i = 0; i < 22; i++) { var x = w.x + rnd(i) * w.w, y = w.y + ((t / 5 + rnd(i + 40) * 200) % (w.h + 20)) - 10; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 1.5, y + 7); g.stroke(); } for (var j = 0; j < 7; j++) { var dx = w.x + rnd(j + 90) * w.w, dy = w.y + ((t / 30 + rnd(j + 70) * 100) % w.h); circ(g, dx, dy, 1.6, 'rgba(230,240,255,.7)'); } g.restore(); } },

    { id: 'carnival', name: 'the carnival', draw: function (g, env) {
      hills(g, env, G - 60, 16, '#A6D494', 4);
      [[env.x0 + 40, '#E4566E'], [env.x1 - 44, '#7FB8F0']].forEach(function (q) { var x = q[0]; for (var k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#FFFFFF' : q[1]; g.beginPath(); g.moveTo(x, G - 92); g.lineTo(x - 30 + k * 10, G - 40); g.lineTo(x - 20 + k * 10, G - 40); g.closePath(); g.fill(); } rr(g, x - 30, G - 40, 60, 18, 0, q[1]); rr(g, x - 8, G - 38, 16, 16, 8, '#4A3F63'); circ(g, x, G - 94, 3, '#F7DC6F'); });
      ground(g, env, G - 24, '#D8B98A', '#C9A77A'); stringLights(g, env, env.x0, env.x1, G - 120, 20, 16);
    }, lights: function (g, env) { stringLights(g, env, env.x0, env.x1, G - 120, 20, 16); },
      ambient: function (g, env, t, layer) { if (layer !== 'back') return; var cx = env.x0 + (env.x1 - env.x0) * 0.5, cy = G - 110, r = 46, a = t / 6000; line(g, cx - 20, G - 22, cx, cy, '#8E6B9E', 3); line(g, cx + 20, G - 22, cx, cy, '#8E6B9E', 3); g.strokeStyle = '#B79CEB'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke(); for (var k = 0; k < 8; k++) { var an = a + k * TAU / 8, px = cx + Math.cos(an) * r, py = cy + Math.sin(an) * r; line(g, cx, cy, px, py, 'rgba(183,156,235,.7)', 1); rr(g, px - 5, py, 10, 8, 2, ['#E4566E', '#F7DC6F', '#7FB8F0', '#8FD694'][k % 4]); } circ(g, cx, cy, 4, '#F7DC6F'); } },

    { id: 'library', name: 'the library', indoor: true, draw: function (g, env) {
      room(g, env, '#E9DCC4', '#9B6B45', { x: env.x0 + (env.x1 - env.x0) * 0.5 - 30, y: G - 180, w: 60, h: 60 });
      [[env.x0 + 6, env.x0 + (env.x1 - env.x0) * 0.5 - 44], [env.x0 + (env.x1 - env.x0) * 0.5 + 44, env.x1 - 6]].forEach(function (q, j) { rr(g, q[0], G - 170, q[1] - q[0], 150, 3, '#7A5638'); for (var r = 0; r < 5; r++) { rr(g, q[0] + 4, G - 164 + r * 29, q[1] - q[0] - 8, 25, 1, '#5E4230'); books(g, q[0] + 6, G - 162 + r * 29, q[1] - q[0] - 12, 22, r * 10 + j * 50); } });
      rr(g, env.x0 + (env.x1 - env.x0) * 0.5 - 60, G - 12, 120, 12, 6, '#B79CEB');
    }, lights: function (g, env) { var cx = env.x0 + (env.x1 - env.x0) * 0.5; line(g, cx, G - 110, cx, G - 90, '#6B5A70', 1.4); g.fillStyle = '#8FD694'; g.beginPath(); g.moveTo(cx - 12, G - 88); g.lineTo(cx + 12, G - 88); g.lineTo(cx, G - 98); g.closePath(); g.fill(); lampGlow(g, env, cx, G - 80); } },

    { id: 'bakery', name: 'the bakery', indoor: true, draw: function (g, env) {
      room(g, env, '#F7E3CF', '#E8D6BE', { x: env.x0 + 20, y: G - 176, w: 80, h: 70 });
      for (var x = env.x0; x < env.x1; x += 12) for (var y = G - 18; y < env.y1; y += 12) if (((x + y) / 12) % 2 === 0) rr(g, x, y, 12, 12, 0, 'rgba(255,255,255,.35)');
      var cx = env.x1 - 110; rr(g, cx, G - 70, 104, 50, 3, '#C9674E'); rr(g, cx - 4, G - 74, 112, 6, 2, '#8E3F33'); rr(g, cx + 6, G - 64, 92, 24, 2, 'rgba(220,240,252,.7)');
      [[cx + 16, '#E3A85C'], [cx + 38, '#F2C987'], [cx + 60, '#D98F4E'], [cx + 82, '#E3A85C']].forEach(function (b) { ell(g, b[0], G - 50, 9, 5, b[1]); line(g, b[0] - 5, G - 52, b[0] + 5, G - 52, 'rgba(255,255,255,.5)', 1); });
      var ox = env.x0 + 34; rr(g, ox - 22, G - 110, 44, 90, 4, '#8E8A9A'); rr(g, ox - 16, G - 90, 32, 26, 4, '#3C3350'); rr(g, env.x0 + (env.x1 - env.x0) * 0.45 - 36, G - 170, 72, 34, 3, '#3C3350');
      var t = window.TOLPalsCam && window.TOLPalsCam.U; if (t) t.text(g, 'FRESH TODAY', env.x0 + (env.x1 - env.x0) * 0.45, G - 158, 7, '#FFF3C9', '800');
    }, lights: function (g, env) { var ox = env.x0 + 34; rr(g, ox - 16, G - 90, 32, 26, 4, 'rgba(255,160,80,.55)'); glow(g, ox, G - 77, 30, '255,170,90', 0.35); lampGlow(g, env, env.x0 + (env.x1 - env.x0) * 0.6, G - 150); } },

    { id: 'gardenparty', name: 'the garden party', draw: function (g, env) {
      hills(g, env, G - 58, 14, '#A6D494', 8); for (var k = 0; k < 8; k++) circ(g, env.x0 + 20 + k * ((env.x1 - env.x0) / 7), G - 34, 18, '#6FAE6A');
      ground(g, env, G - 24, '#9AD17F', '#86C46B'); bunting(g, env.x0, env.x1, G - 140, 24, ['#F28AA8', '#F7DC6F', '#7FB8F0', '#8FD694', '#B79CEB']);
      var tx = env.x1 - 60; rr(g, tx - 30, G - 44, 60, 6, 2, '#FFFFFF'); g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(tx - 30, G - 38); g.lineTo(tx + 30, G - 38); g.lineTo(tx + 34, G - 22); g.lineTo(tx - 34, G - 22); g.fill(); rr(g, tx - 10, G - 60, 20, 16, 3, '#F7C9D4'); rr(g, tx - 10, G - 60, 20, 5, 3, '#FFFFFF');
    }, lights: function (g, env) { [0.2, 0.45, 0.7].forEach(function (p, k) { var x = mix(env.x0, env.x1, p), y = G - 118 + k * 4; line(g, x, y - 12, x, y - 4, 'rgba(90,80,110,.5)', 0.8); ell(g, x, y + 4, 8, 9, ['#F7A8C2', '#FCE38A', '#A8E0F7'][k]); if (env.dark > 0.2) glow(g, x, y + 4, 24, '255,230,160', (0.3 * env.dark).toFixed(2)); }); } },

    { id: 'campsite', name: 'the campsite', fireflies: true, draw: function (g, env) {
      for (var i = 0; i < 8; i++) pine(g, env.x0 + i * ((env.x1 - env.x0) / 7), G - 30 - (i % 3) * 6, 1.1 + (i % 2) * 0.3, i % 2 ? '#3F7A58' : '#4D8C63', false);
      ground(g, env, G - 24, '#8FB873', '#7AA55F');
      var tx = env.x0 + 56; g.fillStyle = '#F6A04D'; g.beginPath(); g.moveTo(tx - 34, G - 16); g.lineTo(tx, G - 70); g.lineTo(tx + 34, G - 16); g.closePath(); g.fill(); g.fillStyle = '#C9742E'; g.beginPath(); g.moveTo(tx - 8, G - 16); g.lineTo(tx, G - 50); g.lineTo(tx + 8, G - 16); g.closePath(); g.fill();
      var fx = env.x1 - 60; rr(g, fx - 16, G - 18, 32, 5, 2, '#7A5638'); rr(g, fx - 36, G - 14, 16, 8, 4, '#8A6340'); rr(g, fx + 20, G - 14, 16, 8, 4, '#8A6340');
    }, lights: function (g, env) { var fx = env.x1 - 60; glow(g, fx, G - 26, 70, '255,180,100', (0.2 + 0.3 * env.dark).toFixed(2)); },
      ambient: function (g, env, t, layer) { if (layer !== 'back') return; var fx = env.x1 - 60; flame(g, fx - 4, G - 16, 1.3, t); flame(g, fx + 4, G - 16, 1, t + 70); } },

    { id: 'lighthouse', name: 'the lighthouse', water: true, draw: function (g, env) {
      ground(g, env, G - 64, '#6FB0D6', '#4E90B6'); for (var k = 0; k < 7; k++) rr(g, env.x0 + ((k * 83) % (env.x1 - env.x0)), G - 56 + k * 6, 22, 1.4, 1, 'rgba(255,255,255,.35)');
      var lx = env.x1 - 50; g.fillStyle = '#8E8A9A'; g.beginPath(); g.moveTo(lx - 60, G - 20); g.quadraticCurveTo(lx - 30, G - 60, lx + 10, G - 58); g.lineTo(env.x1 + 10, G - 50); g.lineTo(env.x1 + 10, G - 20); g.closePath(); g.fill();
      g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(lx - 14, G - 58); g.lineTo(lx - 9, G - 150); g.lineTo(lx + 9, G - 150); g.lineTo(lx + 14, G - 58); g.closePath(); g.fill(); for (var s = 0; s < 3; s++) { g.fillStyle = '#E4566E'; g.beginPath(); g.moveTo(lx - 13 + s * 1.6, G - 70 - s * 28); g.lineTo(lx - 12 + s * 1.6, G - 82 - s * 28); g.lineTo(lx + 12 - s * 1.6, G - 82 - s * 28); g.lineTo(lx + 13 - s * 1.6, G - 70 - s * 28); g.fill(); }
      rr(g, lx - 11, G - 164, 22, 14, 2, '#FFF3C9'); g.fillStyle = '#E4566E'; g.beginPath(); g.moveTo(lx - 13, G - 164); g.lineTo(lx, G - 176); g.lineTo(lx + 13, G - 164); g.fill();
      ground(g, env, G - 22, '#E8D7B0', '#D9C49A');
    }, lights: function (g, env) { var lx = env.x1 - 50; if (env.dark > 0.1) glow(g, lx, G - 157, 30, '255,236,170', (0.6 * env.dark).toFixed(2)); },
      ambient: function (g, env, t, layer) { if (layer !== 'back') return; var night = env.phase || ''; if (!/night|dusk/.test(night)) return; var lx = env.x1 - 50, a = Math.sin(t / 2600) * 0.9 - 2.2; g.fillStyle = 'rgba(255,240,180,.16)'; g.beginPath(); g.moveTo(lx, G - 157); g.lineTo(lx + Math.cos(a - 0.12) * 400, G - 157 + Math.sin(a - 0.12) * 400); g.lineTo(lx + Math.cos(a + 0.12) * 400, G - 157 + Math.sin(a + 0.12) * 400); g.closePath(); g.fill(); } },

    { id: 'underwater', name: 'an underwater dream', water: true, dream: true,
      sky: function (g, env) { var gr = g.createLinearGradient(0, env.y0, 0, env.y1); gr.addColorStop(0, '#4FB0D8'); gr.addColorStop(0.6, '#2E7FB4'); gr.addColorStop(1, '#1F5E8E'); g.fillStyle = gr; g.fillRect(env.x0, env.y0, env.x1 - env.x0, env.y1 - env.y0); for (var i = 0; i < 5; i++) { g.fillStyle = 'rgba(255,255,255,.07)'; var x = env.x0 + i * (env.x1 - env.x0) / 4; g.beginPath(); g.moveTo(x - 10, env.y0); g.lineTo(x + 20, env.y0); g.lineTo(x + 70, G); g.lineTo(x + 20, G); g.closePath(); g.fill(); } },
      draw: function (g, env) {
        ground(g, env, G - 20, '#E8D7B0', '#D0B98A');
        for (var k = 0; k < 7; k++) { var x = env.x0 + 18 + k * ((env.x1 - env.x0 - 30) / 6); g.strokeStyle = '#3E9A6A'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, G - 16); for (var j = 1; j < 6; j++) g.lineTo(x + Math.sin(j + k) * 5, G - 16 - j * 12); g.stroke(); }
        [[env.x0 + 60, '#F28AA8'], [env.x1 - 70, '#F6B26B']].forEach(function (c) { for (var j = 0; j < 5; j++) { circ(g, c[0] - 10 + j * 5, G - 26 - (j % 2) * 8, 6, c[1]); } });
        ell(g, env.x0 + (env.x1 - env.x0) * 0.35, G - 8, 12, 5, '#F7C9D4'); ell(g, env.x0 + (env.x1 - env.x0) * 0.35, G - 11, 9, 3, '#FFFFFF');
      },
      ambient: function (g, env, t, layer) { if (layer === 'back') { for (var i = 0; i < 5; i++) { var p = ((t / (9000 + i * 1300)) + rnd(i)) % 1, dir = i % 2 ? 1 : -1, x = dir > 0 ? mix(env.x0 - 20, env.x1 + 20, p) : mix(env.x1 + 20, env.x0 - 20, p); fish(g, x, 60 + i * 26 + Math.sin(t / 700 + i) * 6, 1 + (i % 3) * 0.3, dir, ['#F6A04D', '#F7DC6F', '#F28AA8', '#8FD694', '#B79CEB'][i]); } } else { for (var j = 0; j < 10; j++) { var q = ((t / 5000) + rnd(j + 20)) % 1; g.strokeStyle = 'rgba(220,245,255,.6)'; g.lineWidth = 1; g.beginPath(); g.arc(env.x0 + rnd(j) * (env.x1 - env.x0) + Math.sin(t / 500 + j) * 4, mix(G, env.y0, q), 2 + (j % 3), 0, TAU); g.stroke(); } } } },

    { id: 'space', name: 'the space station', dream: true,
      sky: function (g, env) { var gr = g.createLinearGradient(0, env.y0, 0, G); gr.addColorStop(0, '#0B0B24'); gr.addColorStop(1, '#2A1F4E'); g.fillStyle = gr; g.fillRect(env.x0, env.y0, env.x1 - env.x0, env.y1 - env.y0); for (var i = 0; i < 90; i++) circ(g, env.x0 + rnd(i) * (env.x1 - env.x0), env.y0 + rnd(i + 300) * (G - env.y0), i % 7 ? 0.8 : 1.4, 'rgba(255,250,235,' + (0.4 + rnd(i + 9) * 0.6).toFixed(2) + ')'); var px = env.x0 + (env.x1 - env.x0) * 0.72, py = 80; circ(g, px, py, 30, '#E6A86A'); ell(g, px, py, 50, 8, 'rgba(240,200,150,.6)', -0.2); circ(g, px - 8, py - 8, 8, 'rgba(255,255,255,.18)'); circ(g, env.x0 + 50, 60, 14, '#7FB8F0'); circ(g, env.x0 + 46, 56, 5, '#8FD694'); },
      draw: function (g, env) {
        ground(g, env, G - 20, '#9AA3B8', '#6B7388'); for (var x = env.x0; x < env.x1; x += 30) rr(g, x, G - 20, 1.2, env.y1 - G + 20, 0, 'rgba(0,0,0,.18)'); rr(g, env.x0, G - 22, env.x1 - env.x0, 3, 0, '#C9CEDA');
        for (var k = 0; k < 4; k++) { var sx = mix(env.x0, env.x1, k / 3); rr(g, sx - 5, env.y0, 10, G - 20 - env.y0, 0, '#5B6380'); rr(g, sx - 3, env.y0, 6, G - 20 - env.y0, 0, '#6B7388'); }
        rr(g, env.x0, env.y0, env.x1 - env.x0, 14 - env.y0 + env.y0, 0, '#5B6380');
      },
      lights: function (g, env) { for (var k = 0; k < 4; k++) { var sx = mix(env.x0, env.x1, k / 3); circ(g, sx, G - 60, 2.4, k % 2 ? '#8FD694' : '#7FE0F7'); } } },

    { id: 'farm', name: 'the farm', draw: function (g, env) {
      hills(g, env, G - 66, 22, '#A6D494', 9); var bx = env.x1 - 80; rr(g, bx - 40, G - 90, 80, 70, 2, '#C9474F'); g.fillStyle = '#A83A42'; g.beginPath(); g.moveTo(bx - 46, G - 88); g.lineTo(bx, G - 120); g.lineTo(bx + 46, G - 88); g.closePath(); g.fill(); rr(g, bx - 14, G - 50, 28, 30, 2, '#FFFFFF'); line(g, bx - 14, G - 50, bx + 14, G - 20, '#FFFFFF', 2); rr(g, bx - 12, G - 48, 24, 26, 1, '#8E3F33'); line(g, bx - 12, G - 48, bx + 12, G - 22, '#FFFFFF', 2); line(g, bx + 12, G - 48, bx - 12, G - 22, '#FFFFFF', 2);
      rr(g, bx + 44, G - 110, 22, 90, 10, '#9AA3B8'); ell(g, bx + 55, G - 110, 11, 6, '#7C8298');
      ground(g, env, G - 26, '#9AD17F', '#86C46B'); for (var x = env.x0; x < env.x0 + (env.x1 - env.x0) * 0.55; x += 22) rr(g, x, G - 50, 3, 28, 1, '#E9D2AE'); rr(g, env.x0, G - 44, (env.x1 - env.x0) * 0.55, 3, 0, '#E9D2AE'); rr(g, env.x0, G - 34, (env.x1 - env.x0) * 0.55, 3, 0, '#E9D2AE');
      sheep(g, env.x0 + 40, G - 54, 1); sheep(g, env.x0 + 90, G - 58, 0.8);
    } },

    { id: 'orchard', name: 'the fall orchard', leaves: true, draw: function (g, env) {
      hills(g, env, G - 64, 18, '#D9B77A', 5); for (var k = 0; k < 5; k++) { var x = env.x0 + 20 + k * ((env.x1 - env.x0 - 40) / 4); tree(g, x, G - 30 - (k % 2) * 4, 1.1, k % 2 ? '#E8913F' : '#8FB05A', '#7A5638'); for (var a = 0; a < 5; a++) circ(g, x - 14 + a * 7, G - 70 - (a % 2) * 10 - (k % 2) * 4, 2.6, '#E4566E'); }
      ground(g, env, G - 26, '#C9A15E', '#B78D57'); [[env.x0 + 50], [env.x1 - 50]].forEach(function (q) { rr(g, q[0] - 12, G - 16, 24, 14, 3, '#9B6B45'); for (var a = 0; a < 4; a++) circ(g, q[0] - 7 + a * 5, G - 17, 3, '#E4566E'); });
    } },

    { id: 'festival', name: 'the fireworks festival', draw: function (g, env) {
      hills(g, env, G - 56, 12, '#8FB873', 6); ground(g, env, G - 26, '#9AD17F', '#86C46B');
      [[env.x0 + 44, '#F7DC6F'], [env.x1 - 44, '#F28AA8']].forEach(function (s) { rr(g, s[0] - 26, G - 56, 52, 34, 2, '#FFF8EE'); for (var k = 0; k < 6; k++) rr(g, s[0] - 26 + k * 9, G - 64, 9, 10, 0, k % 2 ? '#FFFFFF' : s[1]); rr(g, s[0] - 22, G - 38, 44, 3, 1, '#C9A77A'); });
      bunting(g, env.x0, env.x1, G - 118, 14, ['#F27D7D', '#F7DC6F', '#8FD694', '#7FB8F0']);
    }, lights: function (g, env) { for (var i = 0; i < 6; i++) { var x = mix(env.x0 + 20, env.x1 - 20, i / 5), y = G - 100 + (i % 2) * 6; ell(g, x, y, 6, 8, ['#F28AA8', '#F7DC6F', '#F6A04D'][i % 3]); if (env.dark > 0.2) glow(g, x, y, 20, '255,210,140', (0.3 * env.dark).toFixed(2)); } },
      ambient: function (g, env, t, layer) {
        if (layer !== 'back') return; var ph = env.phase || ''; if (!/night|dusk/.test(ph)) return;
        var RM = env.reduced;
        for (var k = 0; k < 3; k++) { var per = 3400 + k * 900, q = ((t + k * 1300) % per) / per, cx = mix(env.x0 + 40, env.x1 - 40, rnd(Math.floor((t + k * 1300) / per) + k * 11)), cy = 50 + k * 18; if (q < 0.3) { circ(g, cx, mix(G - 40, cy, q / 0.3), 1.6, '#FFF3C9'); continue; } var r = (q - 0.3) / 0.7, a = (1 - r) * (RM ? 0.5 : 0.85); for (var s = 0; s < 14; s++) { var an = s / 14 * TAU; circ(g, cx + Math.cos(an) * r * 30, cy + Math.sin(an) * r * 30 + r * r * 8, 1.8, 'rgba(' + ['247,168,194', '247,220,111', '127,184,240'][k] + ',' + a.toFixed(2) + ')'); } }
      } },

    { id: 'aquarium', name: 'the aquarium', indoor: true, draw: function (g, env) {
      g.fillStyle = '#2F3E5C'; g.fillRect(env.x0, env.y0, env.x1 - env.x0, G - 20 - env.y0);
      var tk = { x: env.x0 + 10, y: G - 190, w: env.x1 - env.x0 - 20, h: 160 }; var gr = g.createLinearGradient(0, tk.y, 0, tk.y + tk.h); gr.addColorStop(0, '#5CC0E8'); gr.addColorStop(1, '#2E7FB4'); g.fillStyle = gr; g.fillRect(tk.x, tk.y, tk.w, tk.h);
      for (var k = 0; k < 6; k++) { var x = tk.x + 20 + k * (tk.w - 40) / 5; g.strokeStyle = '#3E9A6A'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, tk.y + tk.h); for (var j = 1; j < 5; j++) g.lineTo(x + Math.sin(j + k) * 4, tk.y + tk.h - j * 14); g.stroke(); }
      rr(g, tk.x, tk.y + tk.h - 10, tk.w, 10, 0, '#E8D7B0'); g.strokeStyle = '#1E2A40'; g.lineWidth = 6; g.strokeRect(tk.x, tk.y, tk.w, tk.h);
      ground(g, env, G - 20, '#5B6380', '#4A5170'); rr(g, env.x0 + (env.x1 - env.x0) * 0.5 - 40, G - 30, 80, 8, 3, '#8A6340');
    }, ambient: function (g, env, t, layer) { if (layer !== 'back') return; var tk = { x: env.x0 + 10, y: G - 190, w: env.x1 - env.x0 - 20, h: 160 }; g.save(); g.beginPath(); g.rect(tk.x + 3, tk.y + 3, tk.w - 6, tk.h - 6); g.clip(); for (var i = 0; i < 7; i++) { var p = ((t / (8000 + i * 1100)) + rnd(i + 5)) % 1, dir = i % 2 ? 1 : -1, x = dir > 0 ? mix(tk.x - 20, tk.x + tk.w + 20, p) : mix(tk.x + tk.w + 20, tk.x - 20, p); fish(g, x, tk.y + 24 + i * 17 + Math.sin(t / 600 + i) * 5, 1.1 + (i % 3) * 0.35, dir, ['#F6A04D', '#F7DC6F', '#F28AA8', '#8FD694', '#B79CEB', '#FFFFFF', '#F27D7D'][i]); } if (Math.floor(t / 20000) % 2 === 0) { var wp = (t % 20000) / 20000, wx = mix(tk.x + tk.w + 90, tk.x - 90, wp); ell(g, wx, tk.y + 60, 60, 22, 'rgba(90,130,190,.55)'); circ(g, wx - 40, tk.y + 55, 2.4, '#1E2A40'); } g.restore(); } },

    { id: 'studio', name: 'the art studio', indoor: true, draw: function (g, env) {
      room(g, env, '#F4EFE6', '#D9C49A', { x: env.x0 + (env.x1 - env.x0) * 0.5 - 60, y: G - 190, w: 120, h: 50 });
      for (var i = 0; i < 14; i++) circ(g, env.x0 + rnd(i) * (env.x1 - env.x0), G - 10 + rnd(i + 7) * 30, 3 + rnd(i + 3) * 4, ['#E4566E', '#7FB8F0', '#F7DC6F', '#8FD694', '#B79CEB'][i % 5]);
      [[env.x0 + 44, '#F7C9D4'], [env.x1 - 44, '#C9E4F7']].forEach(function (e) { line(g, e[0] - 14, G - 20, e[0], G - 100, '#8A6340', 2.4); line(g, e[0] + 14, G - 20, e[0], G - 100, '#8A6340', 2.4); rr(g, e[0] - 20, G - 96, 40, 34, 1, '#FFFFFF'); rr(g, e[0] - 16, G - 92, 32, 26, 0, e[1]); circ(g, e[0] + 4, G - 80, 6, '#F7DC6F'); });
      rr(g, env.x0 + (env.x1 - env.x0) * 0.5 - 50, G - 120, 100, 6, 2, '#9B6B45'); for (var j = 0; j < 6; j++) rr(g, env.x0 + (env.x1 - env.x0) * 0.5 - 44 + j * 16, G - 134, 10, 14, 2, ['#E4566E', '#7FB8F0', '#F7DC6F', '#8FD694', '#B79CEB', '#F6B26B'][j]);
    } },

    { id: 'bonfire', name: 'the beach bonfire', water: true, draw: function (g, env) {
      ground(g, env, G - 58, '#6FC0E0', '#4FA7CE'); ground(g, env, G - 24, '#F3DEA8', '#EACB85');
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3; g.beginPath(); for (var x = env.x0; x < env.x1; x += 6) g.lineTo(x, G - 24 + Math.sin(x / 14) * 1.5); g.stroke();
      var fx = env.x0 + env.x1 - 96; for (var k = 0; k < 8; k++) { var a = k / 8 * TAU; circ(g, fx + Math.cos(a) * 18, G - 6 + Math.sin(a) * 5, 4, '#9AA3B8'); } rr(g, env.x0 + 20, G - 12, 40, 9, 4, '#9B6B45'); rr(g, env.x1 - 52, G - 12, 40, 9, 4, '#9B6B45');
    }, // the fire sits to the right, so the middle stays free for whatever the pals get up to
    lights: function (g, env) { var fx = env.x0 + env.x1 - 96; glow(g, fx, G - 20, 80, '255,180,100', (0.25 + 0.35 * env.dark).toFixed(2)); },
      ambient: function (g, env, t, layer) { if (layer !== 'back') return; var fx = env.x0 + env.x1 - 96; rr(g, fx - 12, G - 10, 24, 4, 2, '#7A5638'); flame(g, fx - 5, G - 8, 1.5, t); flame(g, fx + 5, G - 8, 1.2, t + 60); for (var i = 0; i < 4; i++) { var q = ((t / 1800) + i / 4) % 1; circ(g, fx + Math.sin(q * 8 + i) * 8, G - 30 - q * 70, 1.2, 'rgba(255,200,120,' + (1 - q).toFixed(2) + ')'); } } },

    { id: 'treehouse', name: 'the treehouse', draw: function (g, env) {
      hills(g, env, G - 60, 16, '#A6D494', 11); ground(g, env, G - 24, '#9AD17F', '#86C46B');
      var tx = env.x0 + 64; rr(g, tx - 14, G - 170, 28, 150, 6, '#8A6340'); circ(g, tx, G - 190, 50, '#6FAE6A'); circ(g, tx - 40, G - 160, 32, '#7FBE72'); circ(g, tx + 42, G - 166, 34, '#7FBE72');
      if (env.bare) return; // env.bare (the Frequency Buddies player): just the tree, the pals build the house themselves
      rr(g, tx - 44, G - 130, 88, 6, 2, '#9B6B45'); rr(g, tx - 36, G - 170, 72, 40, 2, '#C9A77A'); g.fillStyle = '#C9674E'; g.beginPath(); g.moveTo(tx - 44, G - 170); g.lineTo(tx, G - 196); g.lineTo(tx + 44, G - 170); g.fill(); rr(g, tx - 8, G - 160, 16, 16, 2, '#6B4A3A');
      line(g, tx + 30, G - 124, tx + 32, G - 22, '#C9A77A', 1.6); line(g, tx + 44, G - 124, tx + 46, G - 22, '#C9A77A', 1.6); for (var k = 0; k < 7; k++) line(g, tx + 31, G - 116 + k * 14, tx + 45, G - 116 + k * 14, '#9B6B45', 2);
    }, lights: function (g, env) { var tx = env.x0 + 64; if (env.dark > 0.15 && !env.bare) { rr(g, tx - 6, G - 158, 12, 12, 2, 'rgba(255,214,140,' + (0.8 * env.dark).toFixed(2) + ')'); glow(g, tx, G - 152, 30, '255,214,140', (0.35 * env.dark).toFixed(2)); } } }
  );

  // ---------------- a kit of routines, so every setting gets its own specials ----------------
  function laugh(A, T, S, t0) { A.say(T, 'Ha!', t0, t0 + 900); A.say(S, 'Ha!', t0 + 250, t0 + 1150); A.hop(T, t0, 300, 12); A.hop(S, t0 + 250, 300, 12); T.wag = S.wag = 3; }
  function gold(A, x, y, t, n) { if (A.once(t)) A.burst(x, y, n || 6, 'gold', { speed: 0.07 }); }
  function hearts(A, x, y, t, n) { if (A.once(t)) A.burst(x, y, n || 6, 'heart'); }
  function rear(A, d, a, b, amt) { if (A.in(a, b)) { d.pivot = 'hind'; d.rot = -(amt || 0.4) * A.bump(a, b); } }
  function who(o, T, S) { return o === 'S' ? S : T; }
  // show and tell: one of them finds something, the other comes to look, and it does something wonderful
  function showTell(o) {
    return { id: o.id, name: o.name, kind: o.kind || 'sweet', where: o.where, time: o.time, dur: 8000, cap: o.cap, punch: [4200, o.punch],
      run: function (A, T, S) {
        var f = who(o.who, T, S), g2 = f === T ? S : T, fx = A.cx - 20 * (f === T ? 1 : -1);
        A.walk(f, f === T ? A.x0 : A.x1, fx, 300, 1100); if (A.in(1100, 1900)) { f.pose = 'bow'; } A.say(f, o.find || '!', 1800, 2600);
        if (A.t > 1900) { f.x = fx; f.face = f === T ? 1 : -1; rear(A, f, 2000, 3600, 0.3); }
        A.walk(g2, g2 === T ? A.x0 : A.x1, A.cx + 44 * (f === T ? 1 : -1), 2400, 3300); if (A.t > 3300) { g2.face = f === T ? -1 : 1; g2.tilt = 0.25; }
        A.say(g2, o.react || 'Ooh!', 3400, 4200);
        if (A.t > 4200) { T.wag = S.wag = 3.5; g2.tilt = 0; } A.say(f, o.last || '<3', 5600, 6600);
        if (o.gold) gold(A, A.cx, A.G - 90, 4300); else hearts(A, A.cx, A.G - 90, 4300);
        if (A.once(4200)) A.burst(A.cx, A.G - 70, 10, 'spark', { spread: TAU, speed: 0.08 });
      },
      front: function (g, A) { if (A.t < 1700) return; var i = o.who === 'S' ? 1 : 0, m = A.mouth(i), p = A.back(1700, 2200), x = A.t < 4200 ? m.x + m.face * 8 : mix(m.x + m.face * 8, A.cx, A.e(4200, 4800)), y = A.t < 4200 ? m.y - 6 : mix(m.y - 6, A.G - 60, A.e(4200, 4800)); g.save(); g.translate(x, y); g.scale(p, p); o.item(g, u(), A.t, A.t > 4200 ? A.e(4200, 5000) : 0); g.restore(); } };
  }
  // watching something together: side by side, leaning in, with reactions
  function watch(o) {
    return { id: o.id, name: o.name, kind: o.kind || 'sweet', where: o.where, time: o.time, dur: o.dur || 8200, cap: o.cap, punch: [o.punchAt || 4400, o.punch],
      at: function (A) { return [A.cx - 30, A.cx + 30]; },
      run: function (A, T, S) {
        T.x = A.cx - 30 + (o.dx || 0); S.x = A.cx + 30 + (o.dx || 0); T.face = S.face = o.face || 1; T.tilt = S.tilt = o.tilt == null ? -0.2 : o.tilt; if (o.lie) T.pose = S.pose = 'lie';
        (o.says || []).forEach(function (q) { A.say(q[1] === 'S' ? S : T, q[2], q[0], q[0] + 900); if (q[3]) A.hop(q[1] === 'S' ? S : T, q[0], 300, 16); });
        if (A.t > (o.punchAt || 4400) + 800) { S.pivot = 'hind'; S.rot = 0.1 * A.e((o.punchAt || 4400) + 800, (o.punchAt || 4400) + 1300); T.wag = 3.5; }
        hearts(A, A.cx, A.G - 80, (o.punchAt || 4400) + 1200); if (o.gold) gold(A, A.cx, A.G - 90, (o.punchAt || 4400) + 1400);
      }, back: o.show };
  }
  // riding something along a path
  function ride(o) {
    return { id: o.id, name: o.name, kind: o.kind || 'cool', where: o.where, time: o.time, dur: o.dur || 8400, cap: o.cap, punch: [o.punchAt || 4200, o.punch],
      run: function (A, T, S) {
        var p = A.p(700, (o.dur || 8400) - 1200), q = o.path(A, p);
        if (A.t < 700) { T.x = mix(A.x0, q.x - 12, A.e(0, 700)); S.x = mix(A.x1, q.x + 12, A.e(0, 700)); A.hop(T, 300, 400, 20); A.hop(S, 400, 400, 20); return; }
        if (A.t > (o.dur || 8400) - 1200) { var r = A.e((o.dur || 8400) - 1200, (o.dur || 8400) - 600); T.x = mix(q.x - 12, A.x0, r); S.x = mix(q.x + 12, A.x1, r); T.lift = mix(q.lift, 0, r) + 20 * Math.sin(r * PI); S.lift = T.lift; return; }
        T.x = q.x - 12; S.x = q.x + 12; T.lift = S.lift = q.lift; T.face = S.face = q.face || 1; T.pose = S.pose = o.pose || 'sit'; T.rot = S.rot = q.rot || 0; T.dy = -2; S.dy = 2;
        (o.says || []).forEach(function (s) { A.say(s[1] === 'S' ? S : T, s[2], s[0], s[0] + 900); });
        if (o.wave && A.in(o.wave, o.wave + 900)) { rear(A, T, o.wave, o.wave + 900, 0.35); rear(A, S, o.wave + 100, o.wave + 1000, 0.35); }
      },
      back: function (g, A) { if (o.draw) { var p = A.p(700, (o.dur || 8400) - 1200), q = o.path(A, p); o.draw(g, u(), A, q, 'back'); } },
      front: function (g, A) { if (o.drawFront) { var p = A.p(700, (o.dur || 8400) - 1200), q = o.path(A, p); o.drawFront(g, u(), A, q); } } };
  }
  // making something together (cooking, crafting, building), then sharing it
  // toasting happens at the beach bonfire itself, which sits to the right of the stage (at cx + span - 44, so Sugarfoot fits beyond it)
  function toFire(a) { var run = a.run; a.at = function (A) { var fx = A.cx + A.span - 44; return [fx - 44, fx + 44]; }; a.run = function (A, T, S) { run(A, T, S); var off = A.span - 44; T.x += off; S.x += off; }; return a; }
  function make(o) {
    return { id: o.id, name: o.name, kind: o.kind || 'sweet', where: o.where, time: o.time, dur: 8400, cap: o.cap, punch: [4800, o.punch],
      run: function (A, T, S) {
        T.x = A.cx - 44; S.x = A.cx + 44;
        for (var k = 0; k < 6; k++) { var d = k % 2 ? S : T, t0 = 500 + k * 600; rear(A, d, t0, t0 + 450, 0.35); }
        if (A.tick(300, 500, 4200)) A.burst(A.cx, A.G - 30, 1, o.particle || 'spark', { speed: 0.05 });
        A.say(T, o.say1 || 'Mix!', 900, 1700); A.say(S, o.say2 || 'Stir!', 1500, 2300);
        if (A.t > 4800) { T.wag = S.wag = 3.5; A.say(S, o.last || 'For you!', 5400, 6400); A.say(T, '<3', 5800, 6800); if (A.t > 6200) { T.pose = S.pose = 'lie'; } }
        gold(A, A.cx, A.G - 80, 5200); if (A.once(4800)) A.burst(A.cx, A.G - 50, 12, 'spark', { spread: TAU, speed: 0.08 });
      },
      front: function (g, A) { var U2 = u(); o.draw(g, U2, A, A.e(500, 4400), A.t >= 4800 ? A.back(4800, 5400) : 0); } };
  }
  // catching things that fall
  function catcher(o) {
    return { id: o.id, name: o.name, kind: o.kind || 'silly', where: o.where, time: o.time, dur: 7800, cap: o.cap, punch: [4600, o.punch],
      run: function (A, T, S) {
        if (A.in(600, 5200)) { T.x = A.cx + Math.sin(A.t / 500) * (A.span - 14); T.face = Math.cos(A.t / 500) >= 0 ? 1 : -1; T.pose = 'run'; S.x = A.cx - Math.sin(A.t / 800) * (A.span - 30); S.face = Math.cos(A.t / 800) >= 0 ? -1 : 1; S.pose = 'run'; T.dy = -6; S.dy = 6; A.hop(T, 1800, 300, 26); A.hop(S, 2600, 400, 20); A.hop(T, 3400, 300, 26); A.hop(S, 4300, 400, 20); }
        A.say(T, o.count || 'Got one!', 1900, 2700); A.say(S, 'Me too!', 2700, 3500);
        if (A.t > 5200) { T.x = A.x0; S.x = A.x1; laugh(A, T, S, 5600); }
      },
      front: function (g, A) { if (A.t > 5400) return; var n = A.R ? 6 : 10; for (var i = 0; i < n; i++) { var per = 1600 + (i * 137) % 900, ph = ((A.t + i * 311) % per) / per, x = A.cx - A.span - 10 + ((i * 97) % (A.span * 2 + 20)) + Math.sin(A.t / 400 + i) * 8, y = o.rise ? mix(A.G - 6, -10, ph) : mix(-10, A.G, ph), k = o.size || 1.5; g.save(); g.globalAlpha *= A.e(0, 600) * (1 - Math.max(0, (ph - 0.85) / 0.15)); g.translate(x, y); g.scale(k, k); g.translate(-x, -y); o.thing(g, u(), x, y, A.t + i * 100); g.restore(); } } }; // o.rise: bubbles and floaty things go up, not down; o.size: drawn bigger so they read on a TV
  }
  // a little game with throws at a target and a prize
  function game(o) {
    return { id: o.id, name: o.name, kind: o.kind || 'silly', where: o.where, time: o.time, dur: 8200, cap: o.cap, punch: [5200, o.punch],
      at: function (A) { return [A.cx - 60, A.cx - 20]; },
      run: function (A, T, S) {
        T.x = A.cx - 60; S.x = A.cx - 20; T.face = S.face = 1;
        [800, 1800, 2800, 3800].forEach(function (t0, k) { rear(A, k % 2 ? S : T, t0 - 250, t0 + 200, 0.4); });
        A.say(T, 'Miss!', 1400, 2000); A.say(S, 'Almost!', 2400, 3000); A.say(T, 'Hit!', 3400, 4000);
        if (A.t > 5200) { T.wag = S.wag = 4; A.hop(T, 5200, 400, 30); A.hop(S, 5300, 400, 30); A.say(S, 'We won!', 5600, 6600); }
        if (A.once(4400)) A.burst(A.cx + 60, A.G - 50, 14, 'confetti', { speed: 0.12, spread: 2.6 });
      },
      back: function (g, A) { o.target(g, u(), A.cx + 64, A.G + 2, A.t); },
      front: function (g, A) {
        [800, 1800, 2800, 3800].forEach(function (t0, k) { var p = A.p(t0, t0 + 600); if (p <= 0 || p >= 1) return; var m = A.mouth(k % 2), tx = A.cx + 64 + (k === 3 || k === 2 ? 0 : (k ? 14 : -18)), q = { x: mix(m.x, tx, p), y: mix(m.y, A.G - 30, p) - Math.sin(p * PI) * 50 }; o.thing(g, u(), q.x, q.y, A.t); });
        if (A.t > 5200) { var s = A.back(5200, 5700), x = A.cx - 40, y = A.G - 70; g.save(); g.translate(x, y - 10 * s); g.scale(s, s); o.prize(g, u(), 0, 0, A.t); g.restore(); }
      } };
  }

  // item drawers for show and tell
  var I = {
    shell: function (g, U, t, k) { g.fillStyle = '#F7C9D4'; g.beginPath(); g.moveTo(-8, 4); for (var i = 0; i <= 8; i++) { var a = PI + i / 8 * PI; g.lineTo(Math.cos(a) * 8, 4 + Math.sin(a) * 9); } g.closePath(); g.fill(); for (var j = 1; j < 5; j++) line(g, 0, 4, -8 + j * 3.2, -3, 'rgba(200,120,140,.6)', 0.8); if (k) U.star(g, 6, -8, 3 * k, '#FFF3B0'); },
    acorn: function (g, U, t, k) { ell(g, 0, 2, 5, 6, '#B7865A'); ell(g, 0, -3, 6, 3.4, '#7A5638'); line(g, 0, -6, 1, -9, '#7A5638', 1.4); if (k) { g.save(); g.scale(k, k); U.line(g, 0, -12, 0, -26, '#6FA15A', 1.4); U.ell(g, 3, -22, 4, 2, '#8FC46B', -0.5); g.restore(); } },
    book: function (g, U, t, k) { rr(g, -10, -7, 20, 14, 1, '#7C97E8'); rr(g, -9, -6, 9, 12, 0, '#FFF8EE'); rr(g, 0, -6, 9, 12, 0, '#FFF8EE'); if (k) { for (var i = 0; i < 3; i++) U.star(g, -6 + i * 6, -12 - k * 10 - i * 3, 2.4, ['#F7DC6F', '#F28AA8', '#7FB8F0'][i]); } },
    muffin: function (g, U, t, k) { rr(g, -6, -2, 12, 8, 2, '#C9965F'); circ(g, 0, -3, 7, '#F2C987'); circ(g, -2, -5, 1, '#6B4228'); circ(g, 3, -3, 1, '#6B4228'); if (k) { g.globalAlpha *= 0.7; for (var i = 0; i < 3; i++) { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-3 + i * 3, -10); g.quadraticCurveTo(-1 + i * 3, -14 - k * 4, -3 + i * 3, -18 - k * 6); g.stroke(); } } },
    lantern: function (g, U, t, k) { rr(g, -4, -6, 8, 11, 2, '#FCE38A'); rr(g, -5, -8, 10, 2.4, 1, '#6B5A70'); if (k) glow(g, 0, 0, 24 * k + 4, '255,230,150', 0.5); },
    pinecone: function (g, U, t, k) { for (var i = 0; i < 4; i++) ell(g, 0, -6 + i * 3.4, 5 - i * 0.6, 2.4, '#8A6340'); if (k) { U.star(g, 0, -12 - k * 6, 3, '#FFFFFF'); } },
    ticket: function (g, U, t, k) { rr(g, -10, -5, 20, 10, 2, '#F7DC6F'); U.text(g, 'ADMIT 2', 0, 0.5, 5, '#8E3F33', '800'); if (k) U.heart(g, 12, -8, 3 + k * 2, '#E4566E'); },
    starfish: function (g, U, t, k) { U.star(g, 0, 0, 8, '#F6A04D', t / 2000 * k); circ(g, 0, 0, 2, '#FFE69A'); },
    feather: function (g, U, t, k) { g.save(); g.rotate(-0.6 + Math.sin(t / 300) * 0.2 * k); ell(g, 0, 0, 3, 10, '#B79CEB'); line(g, 0, 10, 0, -9, '#8E6B9E', 0.8); g.restore(); },
    apple: function (g, U, t, k) { circ(g, 0, 0, 6, '#E4566E'); circ(g, -2, -2, 1.6, 'rgba(255,255,255,.5)'); line(g, 0, -5, 1, -9, '#7A5638', 1.2); ell(g, 3, -8, 3, 1.4, '#8FC46B', -0.4); if (k) U.heart(g, 0, -16 - k * 6, 3 + k * 2, '#F6CB4C'); },
    egg: function (g, U, t, k) { ell(g, 0, 0, 5, 6.5, '#FFF8E6'); circ(g, -1.6, -2, 1, '#E3D6C0'); if (k > 0.3) { ell(g, 0, -2, 4.6, 3.4, '#F7DC6F'); circ(g, 1.4, -3, 0.8, '#2C2638'); } },
    rock: function (g, U, t, k) { ell(g, 0, 0, 8, 6, '#9AA3B8'); U.heart(g, 0, 0.5, 3.4, '#E4566E'); if (k) U.star(g, 7, -7, 2 * k + 1, '#FFFFFF'); },
    crystal: function (g, U, t, k) { g.fillStyle = '#B79CEB'; g.beginPath(); g.moveTo(0, -9); g.lineTo(5, -2); g.lineTo(3, 6); g.lineTo(-3, 6); g.lineTo(-5, -2); g.closePath(); g.fill(); if (k) glow(g, 0, 0, 20 * k + 4, '183,156,235', 0.5); },
    brush: function (g, U, t, k) { rr(g, -1, -10, 2, 14, 1, '#8A6340'); ell(g, 0, -12, 2.4, 3.4, ['#E4566E', '#7FB8F0', '#F7DC6F'][Math.floor(t / 400) % 3]); if (k) for (var i = 0; i < 3; i++) circ(g, -8 + i * 8, -18 - k * 6, 2.2, ['#E4566E', '#7FB8F0', '#F7DC6F'][i]); },
    bolt: function (g, U, t, k) { rr(g, -6, -3, 12, 6, 2, '#C9CEDA'); circ(g, -6, 0, 4, '#9AA3B8'); if (k) U.star(g, 8, -6, 3, '#7FE0F7', t / 300); },
    marble: function (g, U, t, k) { circ(g, 0, 0, 5, '#7FB8F0'); g.strokeStyle = '#F7DC6F'; g.lineWidth = 1.4; g.beginPath(); g.arc(0, 0, 3, 0.5, 2.6); g.stroke(); circ(g, -1.6, -1.6, 1.2, 'rgba(255,255,255,.7)'); }
  };
  function add(o) { X.acts.push(o); }

  // ---- the snowy cabin ----
  add(showTell({ id: 'cabin-mitten', name: 'The lost mitten', where: ['cabin'], who: 'T', cap: 'Tidbit digs something out of the snow by the cabin door…', find: 'A mitten!', punch: 'Inside the mitten: a sleepy mouse, who says thank you.', gold: true, item: function (g, U, t, k) { rr(g, -7, -6, 12, 12, 5, '#E4566E'); rr(g, 3, -8, 5, 6, 2.4, '#E4566E'); rr(g, -7, 4, 12, 3, 1, '#FFFFFF'); if (k > 0.3) { circ(g, -2, -8, 3.4, '#B8B1BD'); circ(g, -4, -11, 1.8, '#F2B8C6'); circ(g, -1, -8.6, 0.6, '#2C2638'); } } }));
  add(make({ id: 'cabin-cocoa', name: 'Warm-up treats', where: ['cabinin'], cap: 'Back inside after the snow: Sugarfoot warms up two little treats', punch: 'Toasty paws and warm cookies. The coziest.', say1: 'Brrr!', say2: 'Warm soon!', last: 'Toasty!', draw: function (g, U, A, p, done) { var x = A.cx, y = A.G + 4; rr(g, x - 22, y - 14, 44, 14, 3, '#8E8A9A'); if (p > 0) { ell(g, x - 8, y - 18, 7, 3, '#E0B77F'); ell(g, x + 8, y - 18, 7, 3, '#E0B77F'); } if (done > 0) for (var i = 0; i < 2; i++) { g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 8 + i * 16, y - 22); g.quadraticCurveTo(x - 5 + i * 16, y - 28, x - 8 + i * 16, y - 34 * done); g.stroke(); } } }));
  add(watch({ id: 'cabin-northern', name: 'Northern lights', where: ['cabin'], time: 'night', cap: 'Ribbons of green and violet light ripple over the snowy cabin', punch: 'The sky is dancing. So are their tails.', says: [[1400, 'T', 'Ooh!', true], [2600, 'S', 'Wow…']], show: function (g, A) { for (var k = 0; k < 3; k++) { g.fillStyle = ['rgba(143,214,148,', 'rgba(127,224,247,', 'rgba(183,156,235,'][k] + (0.28 * A.e(0, 1500)).toFixed(2) + ')'; g.beginPath(); g.moveTo(A.cx - A.span - 40, 40 + k * 16); for (var x = -A.span - 40; x <= A.span + 40; x += 10) g.lineTo(A.cx + x, 40 + k * 16 + Math.sin(x / 30 + A.t / 900 + k) * 14); for (var x2 = A.span + 40; x2 >= -A.span - 40; x2 -= 10) g.lineTo(A.cx + x2, 70 + k * 16 + Math.sin(x2 / 30 + A.t / 900 + k + 1) * 10); g.closePath(); g.fill(); } } }));
  add(catcher({ id: 'cabin-flakes', name: 'Snowflake catch', where: ['cabin'], cap: 'Big, slow snowflakes. Catch one on your tongue!', punch: 'Every snowflake is different. Every one tastes like… snow.', count: 'Got one!', thing: function (g, U, x, y, t) { U.star(g, x, y, 3.4, '#FFFFFF', t / 500); } }));

  // ---- the rainy window seat ----
  add(watch({ id: 'rainy-drops', name: 'Raindrop races', where: ['rainy'], face: 1, cap: 'Two raindrops race down the window. Tidbit picks the left one…', punch: 'A tie! The raindrops join and slide down together.', says: [[1200, 'T', 'Left!'], [1600, 'S', 'Right!'], [4600, 'T', 'Tie!', true], [5000, 'S', 'Together!']], gold: true, show: function (g, A) { var wx = A.cx, top = A.G - 160, p = A.e(1800, 4400); [-16, 16].forEach(function (dx, k) { var x = wx + dx * (1 - A.e(4000, 4400)), y = top + 6 + p * 86 + Math.sin(A.t / 200 + k) * 2; U2(g).ell(g, x, y, 2.4, 3.2, 'rgba(230,240,255,.95)'); g.strokeStyle = 'rgba(230,240,255,.5)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(wx + dx, top + 4); g.lineTo(x, y - 4); g.stroke(); }); } }));
  add(make({ id: 'rainy-fort', name: 'Cushion fort', where: ['rainy'], cap: 'Rainy day plan: build a cushion fort, obviously', punch: 'Fort complete! Rain sounds even better from inside.', say1: 'Up!', say2: 'Careful…', last: 'Cozy!', draw: function (g, U, A, p, done) { var x = A.cx, y = A.G + 4, n = Math.floor(p * 6); for (var i = 0; i < n; i++) { var r = Math.floor(i / 3), c = i % 3; rr(g, x - 30 + c * 20 + r * 10, y - 12 - r * 12, 18, 11, 5, ['#F7C9D4', '#FFF3C9', '#C9E4F7'][i % 3]); } if (done > 0) { g.fillStyle = 'rgba(183,156,235,' + (0.9 * done) + ')'; g.beginPath(); g.moveTo(x - 36, y - 24); g.quadraticCurveTo(x, y - 60 * done, x + 36, y - 24); g.lineTo(x + 36, y - 20); g.lineTo(x - 36, y - 20); g.fill(); } } }));
  add(showTell({ id: 'rainy-book', name: 'Story time', where: ['rainy', 'library'], who: 'S', cap: 'Sugarfoot finds a book of stories about two brave pups', find: 'A story!', react: 'Read it!', punch: 'It’s a story about two best friends. Sound familiar?', item: I.book }));
  add(watch({ id: 'rainy-rainbow', name: 'After the rain', where: ['rainy'], time: 'day', face: 1, cap: 'The rain slows… stops… and out comes the sun', punch: 'A rainbow, right in their window!', says: [[1600, 'T', 'Look!'], [4800, 'S', 'Ahh.'], [5400, 'T', 'Outside?', true]], show: function (g, A) { var U = u(); g.save(); g.beginPath(); g.rect(A.cx - 70, A.G - 170, 140, 104); g.clip(); U.rainbow(g, A.cx, A.G - 60, 90, 5, A.e(3400, 4600) * 0.9); g.restore(); } }));

  // ---- the carnival ----
  add(game({ id: 'carnival-rings', name: 'Ring toss', where: ['carnival'], cap: 'Ring toss! Three tries each to win a prize', punch: 'A ringer! The prize: one enormous plush bone.', thing: function (g, U, x, y) { g.strokeStyle = '#E4566E'; g.lineWidth = 2; g.beginPath(); g.ellipse(x, y, 6, 2.6, 0, 0, TAU); g.stroke(); }, target: function (g, U, x, y) { rr(g, x - 22, y - 10, 44, 10, 2, '#FFF3C9'); for (var i = 0; i < 3; i++) { rr(g, x - 16 + i * 14, y - 26, 3, 16, 1, '#7FB8F0'); } }, prize: function (g, U) { U.bone(g, 0, 0, 34, -0.2, '#F7C9D4'); } }));
  add(ride({ id: 'carnival-carousel', name: 'Carousel ride', where: ['carnival'], cap: 'Round and round on the carousel', punch: 'Up and down, around and around. Wheee!', says: [[2200, 'T', 'Wheee!'], [3400, 'S', 'Hee!']], wave: 4600, path: function (A, p) { var a = p * TAU * 2; return { x: A.cx + Math.sin(a) * (A.span - 40), lift: 18 + Math.sin(a * 3) * 8, face: Math.cos(a) >= 0 ? 1 : -1 }; }, draw: function (g, U, A, q) { var c = A.cx, y = A.G + 2; rr(g, c - A.span + 10, y - 10, A.span * 2 - 20, 10, 5, '#B79CEB'); g.fillStyle = '#E4566E'; g.beginPath(); g.moveTo(c - A.span + 6, y - 110); g.lineTo(c, y - 140); g.lineTo(c + A.span - 6, y - 110); g.closePath(); g.fill(); for (var k = 0; k < 7; k++) rr(g, c - A.span + 14 + k * (A.span * 2 - 28) / 6, y - 110, 2, 100, 1, '#F2C14E'); line(g, q.x, y - 110, q.x, y - 20 - q.lift, '#F2C14E', 1.6); } }));
  add(make({ id: 'carnival-candy', name: 'Cotton candy', where: ['carnival'], kind: 'silly', cap: 'Cotton candy! Around and around the cone it goes…', punch: 'It’s as big as a cloud! They share it, one fluffy bite at a time.', say1: 'Pink!', say2: 'Bigger!', last: 'Fluffy!', draw: function (g, U, A, p, done) { var x = A.cx, y = A.G - 20; line(g, x, y + 20, x, y - 2, '#F4EFE6', 2); var r = 4 + p * 16 + done * 6; for (var k = 0; k < 6; k++) circ(g, x + Math.cos(k) * r * 0.5, y - r * 0.6 + Math.sin(k) * r * 0.4, r * 0.6, 'rgba(247,168,194,.95)'); } }));
  add(watch({ id: 'carnival-wheel', name: 'Top of the wheel', where: ['carnival'], time: 'night', cap: 'The big wheel lights up for the night', punch: 'Every light twinkles. It feels like the whole sky came to the carnival.', says: [[1500, 'S', 'Pretty!'], [2600, 'T', 'So many!']], gold: true, show: function (g, A) { var cx = A.cx, cy = A.G - 110; for (var k = 0; k < 16; k++) { var an = A.t / 6000 + k * TAU / 16; circ(g, cx + Math.cos(an) * 46, cy + Math.sin(an) * 46, 2, ['#FCE38A', '#F7A8C2', '#A8E0F7'][k % 3]); } } }));

  // ---- the library ----
  add(showTell({ id: 'library-map', name: 'A map in a book', where: ['library'], who: 'T', kind: 'cool', cap: 'Tidbit pulls a very old book off a shelf. Something falls out…', find: 'A map!', react: 'Where to?', punch: 'It’s a map of… the library. X marks the comfiest chair.', item: function (g, U, t, k) { rr(g, -10, -7, 20, 14, 2, '#F3E3B6'); g.setLineDash([2, 2]); g.strokeStyle = '#8A6340'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-7, 4); g.quadraticCurveTo(0, -6, 6, 0); g.stroke(); g.setLineDash([]); line(g, 4, -3, 8, 1, '#E4566E', 1.2); line(g, 8, -3, 4, 1, '#E4566E', 1.2); } }));
  add(watch({ id: 'library-quiet', name: 'Shh, reading', where: ['library'], lie: true, tilt: 0.1, cap: 'Library rules: very quiet. Tidbit tries very, very hard', punch: 'A tiny sneeze. Everybody giggles very, very quietly.', punchAt: 4600, says: [[1200, 'S', 'Shh.'], [2800, 'T', '…'], [4600, 'T', 'Achoo!'], [5200, 'S', 'Hee!']], show: function (g, A) { var U = u(); [A.cx - 30, A.cx + 30].forEach(function (x, i) { rr(g, x + (i ? -18 : 6), A.G - 8, 16, 11, 1, i ? '#E4566E' : '#7C97E8'); rr(g, x + (i ? -17 : 7), A.G - 7, 7, 9, 0, '#FFF8EE'); rr(g, x + (i ? -9 : 15), A.G - 7, 7, 9, 0, '#FFF8EE'); }); } }));
  add(make({ id: 'library-sort', name: 'Book tidy-up', where: ['library'], kind: 'silly', cap: 'The books have fallen over. Time to tidy, by color!', punch: 'A rainbow bookshelf. The librarian would be proud.', say1: 'Red!', say2: 'Blue!', last: 'Rainbow!', draw: function (g, U, A, p, done) { var x = A.cx - 30, y = A.G + 2, cols = ['#E4566E', '#F6B26B', '#F7DC6F', '#8FD694', '#7FB8F0', '#B79CEB']; for (var i = 0; i < 6; i++) { var st = p * 6 > i; g.save(); g.translate(x + i * 11, y); g.rotate(st ? 0 : 0.9 + i * 0.2); rr(g, -4, -16, 8, 16, 1, cols[i]); g.restore(); } } }));
  add(watch({ id: 'library-globe', name: 'Spinning the globe', where: ['library'], kind: 'cool', face: 1, dx: -20, cap: 'A big globe. Tidbit gives it a spin, and Sugarfoot points…', punch: '“There! Let’s go there together someday.”', says: [[1200, 'T', 'Spin!', true], [3800, 'S', 'There!'], [5000, 'T', 'Together!']], show: function (g, A) { var x = A.cx + 60, y = A.G - 40, a = A.t / (A.t < 3600 ? 120 : 1200); line(g, x, A.G, x, y + 20, '#8A6340', 3); circ(g, x, y, 20, '#7FB8F0'); for (var k = 0; k < 3; k++) { var off = ((a + k * 2) % TAU) - PI; if (Math.abs(off) < 1.4) ell(g, x + Math.sin(off) * 14, y - 6 + k * 6, 6 * Math.cos(off), 4, '#8FD694'); } g.strokeStyle = '#C9A77A'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 23, -PI * 0.8, PI * 0.8); g.stroke(); } }));

  // ---- the bakery ----
  add(make({ id: 'bakery-bread', name: 'Baking bread', where: ['bakery'], cap: 'Knead, knead, knead. Tidbit and Sugarfoot are baking bread', punch: 'Out of the oven: a golden loaf shaped like a heart.', say1: 'Knead!', say2: 'Rise!', last: 'Fresh bread!', particle: 'crumb', draw: function (g, U, A, p, done) { var x = A.cx, y = A.G - 6; rr(g, x - 26, y - 4, 52, 8, 3, '#C9A77A'); if (!done) ell(g, x, y - 8 - p * 6, 12 + p * 6, 7 + p * 5, '#F4E3C3'); else U.heart(g, x, y - 16, 14 * done, '#D98F4E'); } }));
  add(showTell({ id: 'bakery-muffin', name: 'The last muffin', where: ['bakery'], who: 'S', cap: 'One muffin left on the tray. Sugarfoot saw it first…', find: 'Muffin!', react: 'Ooh…', punch: 'She breaks it in half, the bigger half for Tidbit. A heart of gold.', gold: true, item: I.muffin }));
  add(make({ id: 'bakery-decorate', name: 'Cookie decorating', where: ['bakery'], kind: 'silly', cap: 'Cookie decorating! Sprinkles everywhere (including on Tidbit)', punch: 'Two cookies: one looks like Tidbit, one looks like Sugarfoot.', say1: 'Sprinkles!', say2: 'Icing!', last: 'It’s us!', particle: 'confetti', draw: function (g, U, A, p, done) { var y = A.G - 12; [A.cx - 16, A.cx + 16].forEach(function (x, i) { circ(g, x, y, 11, '#E0B77F'); if (p > 0.3) circ(g, x, y, 9, i ? '#F7C9D4' : '#FFF3C9'); if (p > 0.6) { circ(g, x - 3, y - 2, 1.2, '#3C3350'); circ(g, x + 3, y - 2, 1.2, '#3C3350'); g.strokeStyle = '#3C3350'; g.lineWidth = 1; g.beginPath(); g.arc(x, y + 1, 3, 0.3, PI - 0.3); g.stroke(); } }); } }));
  add(game({ id: 'bakery-dough', name: 'Dough toss', where: ['bakery'], cap: 'Pizza dough toss! Who can land it on the tray?', punch: 'Splat! Right on target. Pizza party!', thing: function (g, U, x, y, t) { ell(g, x, y, 7, 2.4 + Math.abs(Math.sin(t / 80)) * 2, '#F4DDA6'); }, target: function (g, U, x, y) { rr(g, x - 20, y - 6, 40, 6, 3, '#9AA3B8'); }, prize: function (g, U) { circ(g, 0, 0, 14, '#F4DDA6'); circ(g, 0, 0, 11, '#E4566E'); for (var i = 0; i < 5; i++) circ(g, Math.cos(i * 1.3) * 6, Math.sin(i * 1.3) * 6, 1.8, '#FFF3C9'); } }));

  // ---- the garden party ----
  add(watch({ id: 'party-toast', name: 'A toast to friends', where: ['gardenparty'], cap: 'Everyone raises a glass of lemonade to friendship', punch: 'To best friends! Clink!', says: [[1400, 'T', 'To friends!'], [2000, 'S', 'To us!'], [4600, 'T', 'Clink!', true]], gold: true, show: function (g, A) { var U = u(); [A.cx - 14, A.cx + 14].forEach(function (x, i) { var y = A.G - 60 - A.bump(4200, 5200) * 10; rr(g, x - 3, y, 6, 9, 1, 'rgba(252,227,138,.9)'); }); if (A.in(4500, 5200)) U.star(g, A.cx, A.G - 72, 4, '#FFFFFF', A.t / 200); } }));
  add(showTell({ id: 'party-flower', name: 'A flower for you', where: ['gardenparty', 'meadow'], who: 'T', cap: 'Tidbit finds the most perfect flower of all', find: 'Perfect!', react: 'For me?', punch: 'She gives it to Sugarfoot, who tucks it behind her ear.', gold: true, item: function (g, U, t, k) { line(g, 0, 8, 0, -2, '#6FA15A', 1.2); for (var i = 0; i < 6; i++) circ(g, Math.cos(i) * 4, -4 + Math.sin(i) * 4, 3, '#F28AA8'); circ(g, 0, -4, 2, '#F7DC6F'); } }));
  add(make({ id: 'party-cake', name: 'Party cake', where: ['gardenparty'], cap: 'A three-layer cake for the garden party. Frosting duty: both pals', punch: 'Ta-da! A cake with two little pups on top.', say1: 'Layer!', say2: 'Frosting!', last: 'Ta-da!', draw: function (g, U, A, p, done) { var x = A.cx, y = A.G + 2; for (var i = 0; i < 3; i++) if (p > i / 3) rr(g, x - 22 + i * 5, y - 12 - i * 11, 44 - i * 10, 11, 3, ['#F7C9D4', '#FFF3C9', '#C9E4F7'][i]); if (done > 0) { g.save(); g.translate(x, y - 34); g.scale(done, done); A.pup(g, 'drop', -6, 0, 0.2, 1, 'sit', 0); A.pup(g, 'collar', 6, 0, 0.2, -1, 'sit', 0); g.restore(); } } }));
  add(catcher({ id: 'party-petals', name: 'Petal shower', where: ['gardenparty'], kind: 'sweet', cap: 'A breeze sends flower petals floating down over the party', punch: 'Petals on their noses. Petals on their tails. Petals everywhere!', count: 'Pretty!', thing: function (g, U, x, y, t) { g.save(); g.translate(x, y); g.rotate(t / 300); U.ell(g, 0, 0, 3.4, 2, '#F7A8C2'); g.restore(); } }));

  // ---- the campsite ----
  add(make({ id: 'camp-tent', name: 'Pitching the tent', where: ['campsite'], kind: 'silly', cap: 'Pitching a tiny tent. Poles, pegs and a lot of wiggling', punch: 'It’s up! A tent just the right size for two.', say1: 'Pole!', say2: 'Peg!', last: 'Home!', draw: function (g, U, A, p, done) { var x = A.cx, y = A.G + 4, h = 30 * p; if (p > 0.05) { g.fillStyle = '#7FB8F0'; g.beginPath(); g.moveTo(x - 24, y); g.lineTo(x, y - h); g.lineTo(x + 24, y); g.closePath(); g.fill(); } if (done > 0) { U.star(g, x, y - h - 6, 3 * done, '#F8D76A'); } } }));
  add(watch({ id: 'camp-stars', name: 'Counting stars', where: ['campsite'], time: 'night', lie: true, tilt: -0.35, cap: 'Lying outside the tent, counting stars. One, two, three…', punch: '…a hundred and forty-two. They lost count. It doesn’t matter.', says: [[1000, 'T', 'One!'], [1800, 'S', 'Two…'], [2800, 'T', 'Fifty!'], [5600, 'S', 'Lots.']], show: function (g, A) { for (var i = 0; i < 20; i++) { var tw = 0.5 + 0.5 * Math.sin(A.t / 400 + i * 1.7); u().star(g, A.cx - A.span + ((i * 53) % (A.span * 2)), 30 + ((i * 37) % 90), 1.6 + tw, 'rgba(255,245,200,' + (0.4 + 0.5 * tw).toFixed(2) + ')'); } } }));
  add(showTell({ id: 'camp-pinecone', name: 'The perfect pinecone', where: ['campsite', 'forest'], who: 'S', cap: 'Sugarfoot has found the roundest, most perfect pinecone', find: 'Look!', react: 'Wow!', punch: 'She gives it to Tidbit. Tidbit keeps it forever (it’s in her collection).', item: I.pinecone }));
  add(catcher({ id: 'camp-fireflies', name: 'Firefly hello', where: ['campsite'], time: 'night', kind: 'sweet', cap: 'Fireflies drift down from the pines to say hello', punch: 'Nobody catches anybody. They just glow together.', count: 'Hello!', thing: function (g, U, x, y, t) { circ(g, x, y, 5, 'rgba(255,240,140,.25)'); circ(g, x, y, 1.8, '#FFF3B0'); } }));

  // ---- the lighthouse ----
  add(watch({ id: 'lighthouse-ships', name: 'Guiding the boats', where: ['lighthouse'], cap: 'A little boat is heading home. The lighthouse shows the way', punch: 'Safely home! The boat toots its horn twice: thank you.', says: [[1400, 'T', 'A boat!'], [4600, 'S', 'Home safe.'], [5200, 'T', 'Toot toot!', true]], gold: true, show: function (g, A) { var U = u(), p = A.e(600, 4400), x = mix(A.cx - A.span, A.cx + A.span - 90, p), y = A.G - 52; g.fillStyle = '#E4566E'; g.beginPath(); g.moveTo(x - 12, y); g.lineTo(x + 12, y); g.lineTo(x + 8, y + 6); g.lineTo(x - 8, y + 6); g.fill(); g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(x, y - 16); g.lineTo(x, y - 1); g.lineTo(x + 10, y - 1); g.fill(); } }));
  add(catcher({ id: 'lighthouse-gulls', name: 'Seagull hello', where: ['lighthouse', 'beach', 'bonfire'], cap: 'Seagulls swoop down to see what the pals are up to', punch: 'The seagulls just wanted to say hi. (And look for chips.)', count: 'Hi, gull!', thing: function (g, U, x, y, t) { var f = Math.sin(t / 90) * 4; g.strokeStyle = '#FFFFFF'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - 8, y - f); g.quadraticCurveTo(x - 4, y - 4, x, y); g.quadraticCurveTo(x + 4, y - 4, x + 8, y - f); g.stroke(); } }));
  add(showTell({ id: 'lighthouse-bottle', name: 'Message in a bottle', where: ['lighthouse', 'beach', 'bonfire'], who: 'T', kind: 'cool', cap: 'Tidbit spots a bottle bobbing in the waves…', find: 'A bottle!', react: 'A message?', punch: 'It says: “Be kind. Pass it on.” So they will.', gold: true, item: function (g, U, t, k) { g.save(); g.rotate(-0.4); rr(g, -8, -3.4, 14, 7, 3, 'rgba(160,220,200,.9)'); rr(g, 6, -1.8, 4, 3.6, 1, '#9B6B45'); rr(g, -5, -1.6, 8, 3, 1, '#FFF8E6'); g.restore(); } }));
  add(watch({ id: 'lighthouse-beam', name: 'Keepers of the light', where: ['lighthouse'], time: 'night', kind: 'cool', cap: 'Night falls. Sugarfoot isn’t afraid of the dark, and the lamp comes on', punch: 'The beam sweeps the sea. Every boat will find its way.', says: [[1400, 'S', 'Brave paws.'], [3000, 'T', 'Ooh!'], [5200, 'T', '<3']], show: function (g, A) { } }));

  // ---- underwater dream ----
  add(ride({ id: 'sea-turtle', name: 'Turtle ride', where: ['underwater'], cap: 'A friendly sea turtle offers them a ride through the dream sea', punch: 'Gliding past coral and fish. Slow, and smooth, and happy.', pose: 'run', says: [[2200, 'T', 'Wheee!'], [3600, 'S', 'So calm.']], wave: 4800, path: function (A, p) { return { x: A.cx + Math.sin(p * TAU) * (A.span - 40), lift: 60 + Math.sin(p * TAU * 2) * 20, face: Math.cos(p * TAU) >= 0 ? 1 : -1 }; }, draw: function (g, U, A, q) { var y = A.G - q.lift + 6; g.save(); g.translate(q.x, y); g.scale(q.face, 1); ell(g, 0, 0, 30, 11, '#6FAE6A'); ell(g, 0, -3, 24, 8, '#8FC46B'); for (var i = 0; i < 4; i++) circ(g, -12 + i * 8, -4, 3, 'rgba(60,110,70,.4)'); circ(g, 30, 0, 6, '#8FC46B'); circ(g, 33, -1, 1, '#2C2638'); ell(g, -20, 8 + Math.sin(A.t / 300) * 2, 8, 3, '#6FAE6A', 0.4); ell(g, 20, 8 - Math.sin(A.t / 300) * 2, 8, 3, '#6FAE6A', -0.4); g.restore(); } }));
  add(showTell({ id: 'sea-pearl', name: 'The glowing pearl', where: ['underwater'], who: 'S', kind: 'cool', cap: 'A clam on the sea floor opens a crack. Something is glowing…', find: 'A pearl!', react: 'It glows!', punch: 'The clam lets them borrow it for a nightlight. Just for tonight.', item: function (g, U, t, k) { circ(g, 0, 0, 5, '#FFF8F0'); glow(g, 0, 0, 14 + k * 10, '255,240,220', 0.6); circ(g, -1.6, -1.6, 1.4, '#FFFFFF'); } }));
  add(catcher({ id: 'sea-bubbles', name: 'Bubble chase', where: ['underwater'], cap: 'Bubbles everywhere! Boop them with your nose', punch: 'Boop, boop, boop! Bubble-booping champions.', count: 'Boop!', thing: function (g, U, x, y, t) { g.strokeStyle = 'rgba(220,245,255,.9)'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, 260 - y, 5, 0, TAU); g.stroke(); } }));
  add(watch({ id: 'sea-whale', name: 'The gentle whale', where: ['underwater'], kind: 'surprising', cap: 'A shadow passes overhead. Something very big, and very gentle…', punch: 'A whale! It sings them a low, happy song.', says: [[1600, 'T', '!!'], [2400, 'S', 'Hello…'], [4800, 'T', '<3']], gold: true, show: function (g, A) { var p = A.p(600, 7400), x = mix(A.cx + A.span + 120, A.cx - A.span - 120, p); ell(g, x, 70, 90, 30, 'rgba(70,110,170,.8)'); ell(g, x + 10, 84, 70, 14, 'rgba(200,220,240,.5)'); circ(g, x - 60, 64, 3, '#1E2A40'); g.fillStyle = 'rgba(70,110,170,.8)'; g.beginPath(); g.moveTo(x + 84, 70); g.lineTo(x + 116, 50); g.lineTo(x + 112, 90); g.fill(); if (A.in(3600, 6400)) for (var k = 0; k < 3; k++) u().note(g, x - 80 - k * 12, 40 - ((A.t / 20 + k * 20) % 40), 1, '#FFFFFF'); } }));

  // ---- the space station ----
  add(ride({ id: 'space-float', name: 'Zero-gravity float', where: ['space'], kind: 'cool', cap: 'Gravity switched off! Tidbit and Sugarfoot float up…', punch: 'Slow-motion somersaults in space. The coolest.', pose: 'run', says: [[1800, 'T', 'Whoa!'], [3200, 'S', 'Floaty!']], path: function (A, p) { return { x: A.cx + Math.sin(p * TAU) * 30, lift: 30 + Math.sin(p * PI) * 90, face: 1, rot: p * TAU }; } }));
  add(watch({ id: 'space-earth', name: 'Earthrise', where: ['space'], cap: 'Out of the big window: a blue-green world rising slowly', punch: 'Somewhere down there is their garden. They wave.', says: [[1600, 'S', 'Home.'], [3000, 'T', 'Wave!', true], [5200, 'S', '<3']], gold: true, show: function (g, A) { var y = mix(A.G + 60, 120, A.e(0, 4200)); circ(g, A.cx + 10, y, 42, '#4FA7CE'); ell(g, A.cx - 4, y - 10, 16, 10, '#8FD694'); ell(g, A.cx + 24, y + 12, 12, 7, '#8FD694'); circ(g, A.cx + 10, y, 46, 'rgba(160,210,255,.15)'); } }));
  add(make({ id: 'space-robot', name: 'Helper robot', where: ['space'], cap: 'The station’s little helper robot has a loose bolt. Tidbit to the rescue', punch: 'Fixed! The robot beeps a happy song and does a spin.', say1: 'Wrench!', say2: 'Gently…', last: 'Beep!', draw: function (g, U, A, p, done) { var x = A.cx, y = A.G + 2 - done * 10, spin = done * TAU; g.save(); g.translate(x, y); g.rotate(Math.sin(spin) * 0.3); rr(g, -10, -24, 20, 20, 4, '#C9CEDA'); circ(g, -4, -16, 2.4, done ? '#7FE0F7' : '#6B7388'); circ(g, 4, -16, 2.4, done ? '#7FE0F7' : '#6B7388'); rr(g, -4, -9, 8, 2, 1, '#6B7388'); line(g, 0, -24, 0, -30, '#6B7388', 1.2); circ(g, 0, -31, 2, done ? '#F7DC6F' : '#E4566E'); circ(g, -6, 0, 3, '#6B7388'); circ(g, 6, 0, 3, '#6B7388'); g.restore(); } }));
  add(catcher({ id: 'space-stars', name: 'Stardust', where: ['space'], kind: 'sweet', cap: 'Glittering stardust drifts past the window', punch: 'They each keep one sparkle. To make a wish on later.', count: 'Sparkle!', thing: function (g, U, x, y, t) { U.star(g, x, y, 2.6, '#FFF3B0', t / 300); } }));

  // ---- the farm ----
  add(ride({ id: 'farm-tractor', name: 'Tractor ride', where: ['farm'], kind: 'silly', cap: 'All aboard the little red tractor! Put-put-put…', punch: 'Put-put-put… honk honk! Best ride on the farm.', says: [[2000, 'T', 'Honk!'], [3200, 'S', 'Put-put!']], wave: 4600, path: function (A, p) { return { x: A.cx + Math.sin(p * PI * 2 - PI / 2) * (A.span - 40) * -1, lift: 14 + Math.abs(Math.sin(A.t / 200)) * 2, face: Math.cos(p * TAU - PI / 2) >= 0 ? -1 : 1 }; }, draw: function (g, U, A, q) { var y = A.G + 2; g.save(); g.translate(q.x, y); g.scale(q.face, 1); rr(g, -26, -22, 44, 14, 3, '#E4566E'); rr(g, 6, -34, 14, 14, 2, '#E4566E'); circ(g, -16, -6, 8, '#3C3350'); circ(g, 14, -4, 6, '#3C3350'); circ(g, -16, -6, 3, '#F7DC6F'); circ(g, 14, -4, 2.4, '#F7DC6F'); g.restore(); } }));
  add(showTell({ id: 'farm-egg', name: 'A surprise egg', where: ['farm'], who: 'S', cap: 'Sugarfoot finds an egg in the hay. It’s… wiggling?', find: 'An egg!', react: 'It moved!', punch: 'Crack! A fluffy chick, who decides Sugarfoot is her new best friend.', gold: true, item: I.egg }));
  add(watch({ id: 'farm-sheep', name: 'Sheep parade', where: ['farm'], kind: 'silly', face: 1, dx: -40, cap: 'The sheep are going for a walk. Tidbit counts them…', punch: '…one, two, three… Sugarfoot is yawning. Counting sheep works!', says: [[1400, 'T', 'One!'], [2400, 'T', 'Two!'], [3400, 'T', 'Three…'], [4800, 'S', 'Yaaawn']], show: function (g, A) { for (var i = 0; i < 4; i++) { var p = A.p(600 + i * 900, 5000 + i * 900), x = mix(A.cx + A.span + 30, A.cx - A.span - 40, p), hop = Math.abs(Math.sin((A.t + i * 200) / 180)) * 4; sheep(g, x, A.G - 14 - hop, 1.1); } } }));
  add(make({ id: 'farm-garden', name: 'Veggie patch', where: ['farm', 'backyard'], cap: 'Planting a veggie patch in neat little rows', punch: 'Carrots already? That’s one very fast garden.', say1: 'Dig!', say2: 'Plant!', last: 'Carrots!', particle: 'dirt', draw: function (g, U, A, p, done) { var y = A.G + 4; for (var i = 0; i < 5; i++) { var x = A.cx - 32 + i * 16; ell(g, x, y, 6, 2.4, '#8A6B45'); if (p > i / 5) { line(g, x, y - 2, x, y - 8 - done * 4, '#6FA15A', 1.4); ell(g, x + 2, y - 8 - done * 4, 3, 1.4, '#8FC46B', -0.5); } if (done > 0.5) { g.fillStyle = '#F6A04D'; g.beginPath(); g.moveTo(x - 2.4, y - 1); g.lineTo(x + 2.4, y - 1); g.lineTo(x, y + 8 * done); g.fill(); } } } }));

  // ---- the autumn orchard ----
  add(catcher({ id: 'orchard-apples', name: 'Apple drop', where: ['orchard'], cap: 'A breeze shakes the trees. Apples everywhere!', punch: 'Two baskets full. One to keep, one to share with the neighbors.', count: 'Apple!', thing: function (g, U, x, y, t) { circ(g, x, y, 4.4, '#E4566E'); line(g, x, y - 4, x + 1, y - 7, '#7A5638', 1); } }));
  add(showTell({ id: 'orchard-apple', name: 'The biggest apple', where: ['orchard'], who: 'T', cap: 'Tidbit has found the biggest, shiniest apple in the whole orchard', find: 'Huge!', react: 'Wow!', punch: 'She could eat it all. She saves half for Sugarfoot instead.', gold: true, item: I.apple }));
  add(make({ id: 'orchard-pie', name: 'Apple pie', where: ['orchard', 'bakery'], cap: 'Apples, a bowl and a very big plan: pie!', punch: 'A lattice-top apple pie. The whole orchard smells wonderful.', say1: 'Slice!', say2: 'Pie!', last: 'Mmm!', draw: function (g, U, A, p, done) { var x = A.cx, y = A.G; ell(g, x, y, 22, 7, '#C9965F'); if (p > 0.4) ell(g, x, y - 2, 19, 5, '#E4566E'); if (p > 0.7) { g.strokeStyle = '#E0B77F'; g.lineWidth = 2; for (var i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(x + i * 7, y - 6); g.lineTo(x + i * 7, y + 2); g.stroke(); } } if (done > 0) for (var k = 0; k < 3; k++) { g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 8 + k * 8, y - 8); g.quadraticCurveTo(x - 5 + k * 8, y - 14, x - 8 + k * 8, y - 8 - 14 * done); g.stroke(); } } }));
  add(catcher({ id: 'orchard-leaves', name: 'Leaf twirl', where: ['orchard', 'pumpkins'], kind: 'sweet', cap: 'Golden leaves twirl down. Can you catch one before it lands?', punch: 'Caught! Catching a falling leaf is lucky, everybody knows that.', count: 'Lucky!', thing: function (g, U, x, y, t) { g.save(); g.translate(x, y); g.rotate(t / 260); U.ell(g, 0, 0, 5, 2.4, ['#E8913F', '#F2C14E', '#D8643F'][Math.floor(x) % 3]); g.restore(); } }));

  // ---- the fireworks festival ----
  add(watch({ id: 'fest-show', name: 'The big show', where: ['festival'], time: 'night', kind: 'cool', cap: 'The festival fireworks begin! Boom… sparkle… boom…', punch: 'A firework shaped like a heart. The crowd goes “aww.”', says: [[1400, 'T', 'Ooh!'], [2400, 'S', 'Aah!'], [4600, 'T', 'A heart!', true]], gold: true, show: function (g, A) { if (A.in(4200, 6400)) { var s = A.e(4200, 4800), a = 1 - A.e(5800, 6400), n = 18; for (var i = 0; i < n; i++) { var th = i / n * TAU, hx = A.cx + 16 * Math.pow(Math.sin(th), 3) * 2.4 * s, hy = 70 - (13 * Math.cos(th) - 5 * Math.cos(2 * th) - 2 * Math.cos(3 * th) - Math.cos(4 * th)) * 2.4 * s; circ(g, hx, hy, 2, 'rgba(247,168,194,' + a.toFixed(2) + ')'); } } } }));
  add(game({ id: 'fest-ducks', name: 'Hook-a-duck', where: ['festival', 'carnival'], cap: 'Hook-a-duck! The ducks bob around and around', punch: 'Every duck gets a turn. Everybody wins!', thing: function (g, U, x, y) { line(g, x - 6, y - 6, x, y, '#8A6340', 1.4); g.strokeStyle = '#6B5A70'; g.lineWidth = 1; g.beginPath(); g.arc(x + 1, y + 2, 2, 0, PI); g.stroke(); }, target: function (g, U, x, y, t) { rr(g, x - 26, y - 10, 52, 10, 5, '#7FB8F0'); for (var i = 0; i < 3; i++) { var dx = Math.sin(t / 700 + i * 2) * 14; U.ell(g, x + dx - 10 + i * 10, y - 12, 4, 3, '#F7DC6F'); U.circle(g, x + dx - 8 + i * 10, y - 15, 2.2, '#F7DC6F'); } }, prize: function (g, U) { U.ell(g, 0, 0, 10, 7, '#F7DC6F'); U.circle(g, 7, -7, 5, '#F7DC6F'); U.circle(g, 8.6, -8, 1, '#2C2638'); } }));
  add(make({ id: 'fest-lanterns', name: 'Paper lanterns', where: ['festival', 'gardenparty'], cap: 'Folding paper lanterns for the festival', punch: 'Two lanterns, glowing side by side. Just like them.', say1: 'Fold!', say2: 'Glue!', last: 'Glowy!', draw: function (g, U, A, p, done) { [A.cx - 14, A.cx + 14].forEach(function (x, i) { var y = A.G - 18 - done * 30; if (p > i * 0.4) { ell(g, x, y, 8 * Math.min(1, p * 2), 10, i ? '#F7A8C2' : '#FCE38A'); if (done > 0) glow(g, x, y, 22, '255,230,160', (0.5 * done).toFixed(2)); } }); } }));
  add(catcher({ id: 'fest-confetti', name: 'Confetti cannon', where: ['festival'], kind: 'surprising', cap: 'Pop! Festival confetti comes raining down right on top of them', punch: 'Confetti in their fur for a week. Worth it.', count: 'Confetti!', thing: function (g, U, x, y, t) { g.save(); g.translate(x, y); g.rotate(t / 200); rr(g, -2.4, -1.4, 4.8, 2.8, 0.5, ['#F27D7D', '#F7DC6F', '#8FD694', '#7FB8F0', '#B79CEB'][Math.floor(x) % 5]); g.restore(); } }));

  // ---- the aquarium ----
  add(watch({ id: 'aq-octopus', name: 'The octopus wave', where: ['aquarium'], kind: 'silly', face: 1, cap: 'An octopus drifts up to the glass. It’s looking at them…', punch: 'It waves with all eight arms! They wave back with all eight paws. (Well, four.)', says: [[1600, 'T', '!'], [3600, 'S', 'Hello!', true], [4600, 'T', 'Hi!', true]], show: function (g, A) { var x = A.cx + 30, y = mix(A.G - 40, A.G - 130, A.e(600, 2600)); ell(g, x, y, 16, 14, '#F28AA8'); circ(g, x - 5, y - 2, 2, '#2C2638'); circ(g, x + 5, y - 2, 2, '#2C2638'); for (var i = 0; i < 8; i++) { var a = PI * 0.15 + i / 7 * PI * 0.7, w = A.in(4000, 6400) ? Math.sin(A.t / 120 + i) * 6 : Math.sin(A.t / 400 + i) * 2; g.strokeStyle = '#F28AA8'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + Math.cos(a) * 12, y + Math.sin(a) * 10); g.quadraticCurveTo(x + Math.cos(a) * 22 + w, y + 16, x + Math.cos(a) * 28 + w, y + 24); g.stroke(); } } }));
  add(watch({ id: 'aq-jelly', name: 'Jellyfish glow', where: ['aquarium'], cap: 'The lights dim. The jellyfish begin to glow, soft and slow', punch: 'Pink, blue, violet… a slow, glowing dance. So calm.', says: [[1600, 'S', 'Ooh.'], [3400, 'T', 'Pretty!']], show: function (g, A) { for (var i = 0; i < 5; i++) { var x = A.cx - A.span + 30 + i * (A.span * 2 - 60) / 4, y = A.G - 90 - Math.sin(A.t / 1400 + i) * 30, col = ['247,168,194', '127,224,247', '183,156,235'][i % 3]; glow(g, x, y, 20, col, 0.35); ell(g, x, y, 9, 6, 'rgba(' + col + ',.7)'); for (var k = 0; k < 3; k++) line(g, x - 4 + k * 4, y + 4, x - 4 + k * 4 + Math.sin(A.t / 300 + k) * 3, y + 18, 'rgba(' + col + ',.6)', 1); } } }));
  add(showTell({ id: 'aq-star', name: 'Starfish friend', where: ['aquarium', 'beach'], who: 'T', cap: 'At the touch pool, a starfish is waving hello', find: 'A starfish!', react: 'Gently…', punch: 'They say hello, very gently, and put it back home.', gold: true, item: I.starfish }));
  add(catcher({ id: 'aq-bubbles', name: 'Tank bubbles', where: ['aquarium'], kind: 'silly', cap: 'The tank’s bubbler goes blub-blub-blub. Tidbit tries to follow every bubble', punch: 'Dizzy! That’s a lot of bubbles.', count: 'Blub!', thing: function (g, U, x, y, t) { g.strokeStyle = 'rgba(220,245,255,.9)'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, 250 - y, 4, 0, TAU); g.stroke(); } }));

  // ---- the art studio ----
  add(make({ id: 'studio-portrait', name: 'Portraits of each other', where: ['studio'], kind: 'cool', cap: 'Easels up. They’re painting portraits of each other', punch: 'Tidbit’s painting of Sugarfoot is mostly a big heart. Accurate!', say1: 'Hold still!', say2: 'You too!', last: 'It’s you!', particle: 'confetti', draw: function (g, U, A, p, done) { var x = A.cx, y = A.G - 56; rr(g, x - 26, y - 20, 52, 38, 2, '#FFFFFF'); g.save(); g.beginPath(); g.rect(x - 24, y - 18, 48 * p, 34); g.clip(); rr(g, x - 24, y - 18, 48, 34, 0, '#CFE8F7'); U.heart(g, x, y, 12, '#E4566E'); A.pup(g, 'collar', x + 12, y + 14, 0.28, -1, 'sit', 0); g.restore(); if (done > 0) { g.strokeStyle = '#E3AE2F'; g.lineWidth = 3 * done; g.strokeRect(x - 27, y - 21, 54, 40); } } }));
  add(showTell({ id: 'studio-brush', name: 'The rainbow brush', where: ['studio'], who: 'S', kind: 'surprising', cap: 'Sugarfoot picks up a brush. Every stroke comes out a different color!', find: 'Ooh!', react: 'Magic!', punch: 'She paints a rainbow on the wall. It glows, just a little.', item: I.brush }));
  add(make({ id: 'studio-clay', name: 'Clay pots', where: ['studio'], kind: 'silly', cap: 'Clay time! Around and around on the potter’s wheel', punch: 'One pot, one… very interesting shape. Both perfect.', say1: 'Spin!', say2: 'Squish!', last: 'Art!', draw: function (g, U, A, p, done) { var x = A.cx, y = A.G; ell(g, x, y, 16, 4, '#9AA3B8'); g.fillStyle = '#C9742E'; g.beginPath(); g.moveTo(x - 10, y - 2); g.quadraticCurveTo(x - 14 - p * 4, y - 12 - p * 8, x - 5 + Math.sin(A.t / 100) * p, y - 18 - p * 10); g.lineTo(x + 5 + Math.sin(A.t / 100) * p, y - 18 - p * 10); g.quadraticCurveTo(x + 14 + p * 4, y - 12 - p * 8, x + 10, y - 2); g.fill(); if (done > 0) U.heart(g, x, y - 12, 4 * done, '#FFF3C9'); } }));
  add(catcher({ id: 'studio-splat', name: 'Paint splatter', where: ['studio'], cap: 'The paint jars on the top shelf tip over. Splat! Splat! Splat!', punch: 'Polka-dot pals. Honestly, it suits them.', count: 'Splat!', thing: function (g, U, x, y, t) { U.circle(g, x, y, 3.4, ['#E4566E', '#7FB8F0', '#F7DC6F', '#8FD694'][Math.floor(x / 7) % 4]); } }));

  // ---- the beach bonfire ----
  add(toFire(watch({ id: 'bonfire-stories', name: 'Campfire stories', where: ['bonfire', 'campsite'], cap: 'By the fire, Tidbit tells a story about a brave pup in the dark…', punch: '…and the brave pup was Sugarfoot! Sugarfoot blushes.', says: [[1200, 'T', 'Once upon…'], [2600, 'T', 'In the dark…'], [4600, 'T', 'It was you!'], [5400, 'S', 'Aww.']], gold: true, show: function (g, A) { } })));
  add(catcher({ id: 'bonfire-stars', name: 'Shooting stars', size: 1, where: ['bonfire', 'beach'], time: 'night', kind: 'sweet', cap: 'Lie back on the warm sand: shooting stars!', punch: 'One wish each. They wish the same thing, without telling.', count: 'A wish!', thing: function (g, U, x, y, t) { g.strokeStyle = 'rgba(255,250,220,.8)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y * 0.4); g.lineTo(x + 14, y * 0.4 - 6); g.stroke(); U.circle(g, x, y * 0.4, 1.6, '#FFF6D6'); } }));
  add(toFire(make({ id: 'bonfire-smores', name: 'Toasty treats', where: ['bonfire'], cap: 'Toasting treats by the bonfire, very carefully', punch: 'Golden brown, perfectly toasty. One for each paw.', say1: 'Careful…', say2: 'Golden!', last: 'Toasty!', draw: function (g, U, A, p, done) { var fx = A.cx + A.span - 44; [fx - 14, fx + 14].forEach(function (x, i) { line(g, x + (i ? 20 : -20), A.G - 30, x, A.G - 44, '#9B6B45', 1.4); rr(g, x - 3.6, A.G - 48, 7.2, 6.4, 2, 'rgb(' + Math.round(mix(255, 236, p)) + ',' + Math.round(mix(255, 200, p)) + ',' + Math.round(mix(255, 130, p)) + ')'); }); } })));
  add(showTell({ id: 'bonfire-shell', name: 'The singing shell', where: ['bonfire', 'beach', 'lighthouse'], who: 'S', kind: 'surprising', cap: 'Sugarfoot finds a big spiral shell and holds it to her ear…', find: 'Listen!', react: 'What is it?', punch: 'It sounds like the sea… humming their favorite song.', item: I.shell }));

  // ---- the treehouse ----
  add(ride({ id: 'tree-pulley', name: 'The basket lift', where: ['treehouse'], kind: 'cool', cap: 'Tidbit invented a basket lift for the treehouse. Going up!', punch: 'Up to the treehouse, the easy way. Tidbit’s best invention yet.', says: [[1600, 'T', 'Pull!'], [3000, 'S', 'Wheee!']], wave: 4800, path: function (A, p) { var up = Math.sin(Math.min(1, p * 1.4) * PI * 0.5) * (p < 0.75 ? 1 : 1 - (p - 0.75) * 4); return { x: A.cx - A.span + 90, lift: up * 110, face: 1 }; }, draw: function (g, U, A, q) { var x = A.cx - A.span + 90, y = A.G + 2 - q.lift; line(g, x, 40, x, y - 16, '#C9A77A', 1.2); rr(g, x - 28, y - 16, 56, 18, 4, '#C8955A'); } }));
  add(watch({ id: 'tree-view', name: 'The view from up top', where: ['treehouse'], cap: 'Tidbit points up at the treehouse. From up there, you can see the whole world (almost)', punch: 'Tomorrow they’ll climb up and look. Today, the best view is each other.', says: [[1400, 'T', 'Look!'], [2800, 'S', 'So far…'], [4800, 'S', 'Us.']], gold: true, show: function (g, A) { } }));
  add(showTell({ id: 'tree-nest', name: 'Bird’s nest neighbors', where: ['treehouse', 'forest'], who: 'T', cap: 'Tidbit discovers they have neighbors: a nest with three eggs', find: 'Shh!', react: 'Aww…', punch: 'They promise to be the quietest, kindest neighbors ever.', gold: true, item: function (g, U, t, k) { ell(g, 0, 2, 10, 4, '#9B6B45'); for (var i = 0; i < 3; i++) ell(g, -4 + i * 4, -1, 2.4, 3, '#C9E4F7'); } }));
  add(make({ id: 'tree-sign', name: 'The treehouse sign', where: ['treehouse'], cap: 'Every treehouse needs a sign. Paint, paws and big letters', punch: '“BEST FRIENDS ONLY” (and anyone who needs a friend).', say1: 'Paint!', say2: 'Letters!', last: 'Perfect!', draw: function (g, U, A, p, done) { var x = A.cx, y = A.G - 40; rr(g, x - 34, y - 12, 68, 22, 3, '#C9A77A'); line(g, x, y + 10, x, A.G + 2, '#8A6340', 3); g.save(); g.beginPath(); g.rect(x - 34, y - 12, 68 * p, 22); g.clip(); U.text(g, 'BEST FRIENDS', x, y - 3, 7.4, '#E4566E', '800'); U.text(g, 'ONLY', x, y + 5, 6, '#5B4A86', '800'); g.restore(); if (done > 0) U.heart(g, x + 38, y - 12, 4 * done, '#F6CB4C'); } }));

  function U2() { return u(); }
  // the routine kit, shared with pals-cam-pack-extra.js
  X.kit = { showTell: showTell, watch: watch, ride: ride, make: make, catcher: catcher, game: game, items: I, rr: rr, circ: circ, ell: ell, line: line, glow: glow, flame: flame, fish: fish, sheep: sheep, gold: gold, hearts: hearts, laugh: laugh, rear: rear, u: u };
})();
