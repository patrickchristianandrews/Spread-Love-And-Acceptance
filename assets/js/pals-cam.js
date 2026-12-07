/* pals-cam.js — "Check in on Tidbit & Sugarfoot": a full-screen pal cam for the Frequency Journey.
   Any element with [data-palcam-open] opens it. The two pals are drawn by pups.js, exactly as
   everywhere else in the journey, and act out little scripted activities from pals-cam-acts.js.

   How it stays smooth:
   - one requestAnimationFrame loop, time-based (dt clamped to 50 ms), paused when the overlay is
     closed or the tab is hidden, and resumed without a jump;
   - every activity is a pure function of its own clock, so nothing can pile up or drift, and the
     engine eases each pal's drawn position, turn, squash and tilt toward that target;
   - legs move with the distance walked, and between activities the pals walk or hop to their
     next spots instead of snapping there;
   - a watchdog eases them home and moves on if an activity overruns, throws, or strays off stage.

   The setting rotates each time it opens (a shuffled bag), and the light follows the viewer's own
   clock. What the cam remembers (no-repeat bags, story progress) is kept in this browser only (localStorage), as a
   small convenience. Nothing is sent anywhere. */
(function () {
  'use strict';
  var LH = 300, G = 248, LW_MIN = 320, LW_MAX = 560, S = 1.15, KEY = 'tol-palcam-v1';
  // reduced motion: the system setting, or the site's own "Keep the page still" switch
  // PACE: the cam's overall tempo, in one place so it can be tuned. 1 is the original lively speed; below 1 is
  // calmer. It scales activity and travel timing (walks, runs, hops, spins), tail wags, particle drift and the
  // clouds. DWELL is a short rest (ms) after each activity before the pals move on to the next one.
  // Next, Surprise and the tricks still start straight away.
  var PACE = 0.62, DWELL = 1500; // calm and easy to follow, still playful
  var RM0 = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches), RM = RM0, SPEED = PACE, PMAX = 140;
  function stillNow() { return !!((window.TOLStill && (window.TOLStill.chosen ? window.TOLStill.chosen() : window.TOLStill.on()))); }
  function motionMode() { RM = RM0 || stillNow(); SPEED = (RM ? 0.72 : 1) * PACE; PMAX = RM ? 50 : 140; if (typeof A !== 'undefined' && A) { A.R = RM; AO.R = RM; AP.R = RM; AT.R = RM; } }
  motionMode();
  document.addEventListener('tol-still', function () { motionMode(); });
  var NAMES = ['Tidbit', 'Sugarfoot'], LOOKS = ['collar', 'drop']; // Tidbit: the black mask (looks.collar); Sugarfoot: the white feet (looks.drop)
  function leanOf(i) { var P = window.TOLPups; return !!(P && P.looks[LOOKS[i]] && P.looks[LOOKS[i]].build === 'lean'); }
  var LEAN = [false, true];
  // who they are, in how they fidget: Tidbit quick and busy, Sugarfoot slow, steady and leaning on her pal
  var PERS = [
    { wag: 1.3, tilt: [1600, 3200], tiltAmp: 0.24, tiltDur: 600, flick: [700, 1700], blink: 110, sniff: true },
    { wag: 0.72, tilt: [4200, 6800], tiltAmp: 0.15, tiltDur: 1400, flick: [3200, 5600], blink: 240, lean: true }
  ];

  // ---------- small maths ----------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, p) { return a + (b - a) * p; }
  function eio(p) { p = clamp(p, 0, 1); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function eout(p) { p = clamp(p, 0, 1); return 1 - Math.pow(1 - p, 3); }
  function ein(p) { p = clamp(p, 0, 1); return p * p * p; }
  function eback(p) { p = clamp(p, 0, 1); var c = 1.70158; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); }
  function sgn(v) { return v < 0 ? -1 : 1; }
  function angDiff(a, b) { var d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
  function rnd(i) { var x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); } // steady pseudo-random, for star fields
  function fin(v) { return typeof v === 'number' && isFinite(v); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function hexRgb(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
  function mixHex(a, b, p) { var x = hexRgb(a), y = hexRgb(b); return 'rgb(' + Math.round(mix(x[0], y[0], p)) + ',' + Math.round(mix(x[1], y[1], p)) + ',' + Math.round(mix(x[2], y[2], p)) + ')'; }
  function todayKey() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

  // ---------- per-viewer memory (a convenience only; it can fail and that's fine) ----------
  function load() { try { var o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* private mode: fine */ } }
  var mem = load();

  // ---------- drawing helpers, shared with the activity scripts ----------
  var U = {
    circle: function (g, x, y, r, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, Math.max(0.01, r), 0, Math.PI * 2); g.fill(); },
    ell: function (g, x, y, rx, ry, col, rot) { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot || 0, 0, Math.PI * 2); g.fill(); },
    rr: function (g, x, y, w, h, r, col) { g.fillStyle = col; g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); },
    line: function (g, x1, y1, x2, y2, col, w) { g.strokeStyle = col; g.lineWidth = w || 2; g.lineCap = 'round'; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); },
    heart: function (g, x, y, r, col) {
      g.fillStyle = col || '#F28AA8'; g.beginPath(); g.moveTo(x, y + r * 0.9);
      g.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.7, y - r * 1.5, x, y - r * 0.5);
      g.bezierCurveTo(x + r * 0.7, y - r * 1.5, x + r * 1.6, y - r * 0.2, x, y + r * 0.9); g.fill();
    },
    star: function (g, x, y, r, col, rot) {
      g.fillStyle = col || '#F8D76A'; g.beginPath();
      for (var i = 0; i < 10; i++) { var a = (rot || 0) - Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      g.closePath(); g.fill();
    },
    bone: function (g, x, y, len, rot, col) {
      g.save(); g.translate(x, y); g.rotate(rot || 0); g.fillStyle = col || '#F6EEDD';
      var h = len / 2; g.fillRect(-h, -len * 0.09, len, len * 0.18);
      [[-h, -1], [-h, 1], [h, -1], [h, 1]].forEach(function (p) { g.beginPath(); g.arc(p[0], p[1] * len * 0.12, len * 0.14, 0, Math.PI * 2); g.fill(); });
      g.restore();
    },
    ball: function (g, x, y, r, col, seam) {
      U.circle(g, x, y, r, col || '#D7E857');
      if (seam !== false) { g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = Math.max(0.8, r * 0.16); g.beginPath(); g.arc(x - r * 0.9, y, r * 0.75, -0.9, 0.9); g.stroke(); g.beginPath(); g.arc(x + r * 0.9, y, r * 0.75, Math.PI - 0.9, Math.PI + 0.9); g.stroke(); }
      U.circle(g, x - r * 0.35, y - r * 0.4, r * 0.22, 'rgba(255,255,255,.5)');
    },
    cloud: function (g, x, y, s, col) {
      g.fillStyle = col || 'rgba(255,255,255,.92)'; g.beginPath();
      g.arc(x, y, 12 * s, 0, Math.PI * 2); g.arc(x + 14 * s, y - 6 * s, 14 * s, 0, Math.PI * 2); g.arc(x + 30 * s, y, 11 * s, 0, Math.PI * 2);
      g.rect(x, y, 30 * s, 10 * s); g.fill();
    },
    note: function (g, x, y, s, col) {
      g.fillStyle = col || '#6E5AA8'; g.strokeStyle = col || '#6E5AA8'; g.lineWidth = 1.6 * s;
      g.beginPath(); g.ellipse(x, y, 3.6 * s, 2.7 * s, -0.4, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(x + 3.2 * s, y - 1); g.lineTo(x + 3.2 * s, y - 13 * s); g.quadraticCurveTo(x + 7 * s, y - 10 * s, x + 8 * s, y - 7 * s); g.stroke();
    },
    text: function (g, str, x, y, size, col, weight) {
      g.font = (weight || '700') + ' ' + size + 'px Fraunces, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col || '#3C3350'; g.fillText(str, x, y);
    },
    rainbow: function (g, x, y, r, w, a, a0, a1) {
      var cols = ['#F27D7D', '#F6B26B', '#F7DC6F', '#8FD694', '#7FB8F0', '#B79CEB'];
      g.save(); g.globalAlpha *= a == null ? 1 : a; g.lineCap = 'butt';
      for (var i = 0; i < cols.length; i++) { g.strokeStyle = cols[i]; g.lineWidth = w; g.beginPath(); g.arc(x, y, r - i * w, a0 == null ? Math.PI : a0, a1 == null ? Math.PI * 2 : a1); g.stroke(); }
      g.restore();
    },
    flame: function (g, x, y, s, t) {
      var f = 1 + Math.sin(t / 40) * 0.15 + Math.sin(t / 23) * 0.08;
      U.ell(g, x, y + 6 * s * f, 4 * s, 9 * s * f, '#F6A04D'); U.ell(g, x, y + 4 * s * f, 2.2 * s, 5.5 * s * f, '#FFE69A');
    },
    hat: function (g, x, y, s, col) {
      U.rr(g, x - 9 * s, y - 16 * s, 18 * s, 16 * s, 2 * s, col || '#2C2638'); U.rr(g, x - 13 * s, y - 2 * s, 26 * s, 4 * s, 2 * s, col || '#2C2638');
      U.rr(g, x - 9 * s, y - 6 * s, 18 * s, 3 * s, 0, '#E4566E');
    },
    crown: function (g, x, y, s) {
      g.fillStyle = '#F6CB4C'; g.beginPath(); g.moveTo(x - 8 * s, y); g.lineTo(x - 9 * s, y - 9 * s); g.lineTo(x - 4 * s, y - 4 * s); g.lineTo(x, y - 11 * s); g.lineTo(x + 4 * s, y - 4 * s); g.lineTo(x + 9 * s, y - 9 * s); g.lineTo(x + 8 * s, y); g.closePath(); g.fill();
      U.circle(g, x, y - 3 * s, 1.5 * s, '#E4566E');
    },
    // a pal drawn anywhere at any size (for tiny dogs, portraits and photos)
    pup: function (g, key, x, y, s, face, pose, t, wag) {
      var P = window.TOLPups; if (!P) return;
      key = key === 'drop' ? LOOKS[0] : key === 'collar' ? LOOKS[1] : key; // in the acts, 'drop' means Tidbit's look and 'collar' Sugarfoot's
      g.save(); g.translate(x, y); g.scale(s * (face || 1), s); P.draw(g, P.looks[key], pose || 'sit', t / 90, wag == null ? Math.sin(t / 110) * 0.5 : wag, false, t, 0); g.restore();
    }
  };

  // ---------- time of day, from the viewer's own clock ----------
  var SKY = [ // hour, top, bottom, light (0 night .. 1 midday)
    [0, '#0B1030', '#1F2552', 0], [4.6, '#0E1436', '#28305E', 0.02], [5.6, '#3B3F7C', '#E7A2A6', 0.35], [6.6, '#7FA7D9', '#FAD4B2', 0.7],
    [8.5, '#79BDEC', '#DDF0FB', 0.95], [12, '#5AAEEA', '#CFEBFA', 1], [15.5, '#68B2E7', '#D8EEF8', 0.97], [17.3, '#7AA2D6', '#FCDDA9', 0.82],
    [18.8, '#8A76B6', '#F7B084', 0.55], [19.8, '#3F3C7C', '#D88B8C', 0.25], [20.8, '#141A40', '#3A3565', 0.05], [24, '#0B1030', '#1F2552', 0]
  ];
  function skyAt(h) {
    for (var i = 0; i < SKY.length - 1; i++) {
      var a = SKY[i], b = SKY[i + 1];
      if (h >= a[0] && h <= b[0]) { var p = eio((h - a[0]) / (b[0] - a[0])); return { top: mixHex(a[1], b[1], p), bot: mixHex(a[2], b[2], p), light: mix(a[3], b[3], p) }; }
    }
    return { top: SKY[0][1], bot: SKY[0][2], light: 0 };
  }
  function phaseOf(h) {
    if (h >= 5 && h < 7) return 'dawn'; if (h >= 7 && h < 11) return 'morning'; if (h >= 11 && h < 14) return 'midday';
    if (h >= 14 && h < 17) return 'afternoon'; if (h >= 17 && h < 19) return 'golden hour'; if (h >= 19 && h < 20.75) return 'dusk'; return 'night';
  }
  function isDark(h) { var p = phaseOf(h); return p === 'night' || p === 'dusk'; }

  // ---------- seasons and special days (gentle, and not tied to any religion) ----------
  var EVENT = null;
  function eventFor(d) {
    var m = d.getMonth() + 1, day = d.getDate(), north = true, ev;
    if (m === 12 || m <= 2) ev = { season: 'winter', name: 'First snow', ambient: 'snow' };
    else if (m <= 5) ev = { season: 'spring', name: 'Spring blossoms', ambient: 'petal' };
    else if (m <= 8) ev = { season: 'summer', name: 'Summer days', ambient: null };
    else ev = { season: 'autumn', name: 'Fall leaves', ambient: 'leaf' };
    if (m === 6 && day >= 20 && day <= 22) { ev.special = 'longday'; ev.name = 'The longest day'; }
    if (m === 12 && day >= 20 && day <= 22) { ev.special = 'longnight'; ev.name = 'The longest night'; }
    return ev;
  }

  // ---------- the settings (a new one each time the cam opens) ----------
  function hills(g, env, y, amp, col, seed) {
    g.fillStyle = col; g.beginPath(); g.moveTo(env.x0, env.y1);
    for (var x = env.x0; x <= env.x1 + 8; x += 8) g.lineTo(x, y - amp * (0.55 + 0.45 * Math.sin(x / 57 + seed) * Math.cos(x / 131 + seed * 2)));
    g.lineTo(env.x1, env.y1); g.closePath(); g.fill();
  }
  function ground(g, env, top, col, col2) {
    var gr = g.createLinearGradient(0, top, 0, env.y1); gr.addColorStop(0, col); gr.addColorStop(1, col2 || col);
    g.fillStyle = gr; g.fillRect(env.x0, top, env.x1 - env.x0, env.y1 - top);
  }
  function tree(g, x, y, s, col, trunk) { U.rr(g, x - 3 * s, y - 26 * s, 6 * s, 28 * s, 2 * s, trunk || '#8A6340'); U.circle(g, x, y - 38 * s, 20 * s, col); U.circle(g, x - 13 * s, y - 28 * s, 13 * s, col); U.circle(g, x + 13 * s, y - 29 * s, 14 * s, col); }
  function pine(g, x, y, s, col, snow) {
    U.rr(g, x - 2.5 * s, y - 8 * s, 5 * s, 10 * s, 1, '#7A5638');
    for (var i = 0; i < 3; i++) { var yy = y - 8 * s - i * 14 * s, w = (22 - i * 5) * s; g.fillStyle = col; g.beginPath(); g.moveTo(x - w, yy); g.lineTo(x, yy - 22 * s); g.lineTo(x + w, yy); g.closePath(); g.fill();
      if (snow) { g.fillStyle = '#F7FBFF'; g.beginPath(); g.moveTo(x - w * 0.45, yy - 12 * s); g.lineTo(x, yy - 22 * s); g.lineTo(x + w * 0.45, yy - 12 * s); g.closePath(); g.fill(); } }
  }
  function skyline(g, env, base, col, winCol, lit) {
    var x = env.x0 - 10, i = 0;
    while (x < env.x1) {
      var w = 26 + ((i * 37) % 23), h = 40 + ((i * 53) % 60);
      U.rr(g, x, base - h, w, h + 2, 2, col);
      if (lit > 0.05) { g.fillStyle = winCol; for (var wy = base - h + 6; wy < base - 8; wy += 10) for (var wx = x + 5; wx < x + w - 6; wx += 8) if (((wx * 7 + wy * 3 + i) % 5) < 2) g.fillRect(wx, wy, 4, 5); }
      x += w + 4; i++;
    }
  }
  function flowers(g, env, y0, y1, n, cols) {
    for (var i = 0; i < n; i++) { var x = env.x0 + ((i * 97.3) % (env.x1 - env.x0)), y = y0 + ((i * 41.7) % (y1 - y0)); U.line(g, x, y, x, y + 5, '#6FA15A', 1); U.circle(g, x, y, 2.4, cols[i % cols.length]); U.circle(g, x, y, 0.9, '#FFF3B0'); }
  }
  function pumpkin(g, x, y, s) { U.ell(g, x - 5 * s, y, 7 * s, 8 * s, '#E98A3A'); U.ell(g, x + 5 * s, y, 7 * s, 8 * s, '#E98A3A'); U.ell(g, x, y, 7 * s, 8.5 * s, '#F29A45'); U.rr(g, x - 1.2 * s, y - 11 * s, 2.4 * s, 4 * s, 1, '#5E7A3A'); }

  var SETTINGS = [
    { id: 'backyard', name: 'the backyard', draw: function (g, env) {
      hills(g, env, G - 64, 20, '#9BCB8A', 1); tree(g, env.x0 + 40, G - 30, 1.4, '#6FAE6A');
      g.fillStyle = '#E9D2AE'; for (var x = env.x0; x < env.x1; x += 14) { g.beginPath(); g.moveTo(x, G - 18); g.lineTo(x, G - 58); g.lineTo(x + 5, G - 64); g.lineTo(x + 10, G - 58); g.lineTo(x + 10, G - 18); g.fill(); }
      U.rr(g, env.x0, G - 50, env.x1 - env.x0, 5, 0, '#D5BA90'); U.rr(g, env.x0, G - 30, env.x1 - env.x0, 5, 0, '#D5BA90');
      var dx = env.x1 - 70; U.rr(g, dx, G - 56, 48, 40, 3, '#C9674E'); g.fillStyle = '#8E3F33'; g.beginPath(); g.moveTo(dx - 6, G - 54); g.lineTo(dx + 24, G - 78); g.lineTo(dx + 54, G - 54); g.fill(); U.ell(g, dx + 24, G - 30, 11, 14, '#4A2C28');
      ground(g, env, G - 20, '#8FCB76', '#76B561'); for (var i = 0; i < 9; i++) U.rr(g, env.x0 + i * 70, G - 20, 34, env.y1 - G + 20, 0, 'rgba(255,255,255,.06)');
    } },
    { id: 'beach', name: 'the beach', water: true, draw: function (g, env) {
      ground(g, env, G - 58, '#6FC0E0', '#4FA7CE'); U.cloud(g, env.x1 - 120, G - 72, 0.5, 'rgba(255,255,255,.7)');
      g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(env.x0 + 60, G - 66); g.lineTo(env.x0 + 74, G - 90); g.lineTo(env.x0 + 74, G - 64); g.fill(); U.rr(g, env.x0 + 52, G - 64, 30, 5, 2, '#C9674E');
      ground(g, env, G - 24, '#F3DEA8', '#EACB85');
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3; g.beginPath(); for (var x = env.x0; x < env.x1; x += 6) g.lineTo(x, G - 24 + Math.sin(x / 14) * 1.5); g.stroke();
      var ux = env.x1 - 56; U.line(g, ux, G - 8, ux + 4, G - 70, '#8A6340', 3); g.fillStyle = '#E4566E'; g.beginPath(); g.moveTo(ux - 30, G - 62); g.quadraticCurveTo(ux + 4, G - 96, ux + 38, G - 70); g.closePath(); g.fill();
      g.fillStyle = '#FFF6E0'; g.beginPath(); g.moveTo(ux - 8, G - 70); g.quadraticCurveTo(ux + 4, G - 90, ux + 16, G - 68); g.closePath(); g.fill();
    } },
    { id: 'snow', name: 'a snowy hill', snow: true, draw: function (g, env) {
      hills(g, env, G - 70, 36, '#DDE8F4', 3); pine(g, env.x0 + 30, G - 40, 1.2, '#4E8A6A', true); pine(g, env.x1 - 40, G - 44, 1.4, '#4E8A6A', true); pine(g, env.x1 - 90, G - 36, 0.9, '#5B9676', true);
      ground(g, env, G - 26, '#F5F9FD', '#E4EDF7'); for (var i = 0; i < 6; i++) U.ell(g, env.x0 + 40 + i * 90, G + 10 + (i % 2) * 14, 30, 4, 'rgba(160,185,220,.25)');
    } },
    { id: 'pond', name: 'the park by the pond', water: true, draw: function (g, env) {
      hills(g, env, G - 60, 16, '#A6D494', 5); tree(g, env.x1 - 40, G - 38, 1.2, '#78B46B');
      ground(g, env, G - 34, '#96CF7C', '#7CBB66');
      U.ell(g, env.x0 + (env.x1 - env.x0) * 0.32, G - 26, 90, 12, '#7CC3DE'); U.ell(g, env.x0 + (env.x1 - env.x0) * 0.32 - 10, G - 28, 60, 5, 'rgba(255,255,255,.35)');
      for (var i = 0; i < 5; i++) { var rx = env.x0 + 20 + i * 13; U.line(g, rx, G - 22, rx + 2, G - 48 - (i % 2) * 8, '#5E8E4A', 2); U.ell(g, rx + 2, G - 46 - (i % 2) * 8, 2, 5, '#8A5E3A'); }
      var px = env.x0 + (env.x1 - env.x0) * 0.4; U.ell(g, px, G - 26, 8, 3, '#FFFFFF'); U.circle(g, px + 6, G - 31, 3.4, '#FFFFFF'); U.ell(g, px + 10, G - 31, 2, 1, '#F2A84B');
    } },
    { id: 'forest', name: 'a forest clearing', leaves: true, draw: function (g, env) {
      for (var i = 0; i < 9; i++) pine(g, env.x0 + i * ((env.x1 - env.x0) / 8), G - 34 - (i % 3) * 6, 1.2 + (i % 2) * 0.3, i % 2 ? '#3F7A58' : '#4D8C63', false);
      for (var j = 0; j < 4; j++) tree(g, env.x0 + 30 + j * ((env.x1 - env.x0) / 3.3), G - 24, 1.1, '#5F9E5E', '#7A5638');
      ground(g, env, G - 24, '#7FB866', '#6AA555');
      [[env.x0 + 26, G + 12], [env.x1 - 30, G + 20], [env.x1 - 50, G + 24]].forEach(function (m) { U.rr(g, m[0] - 1.5, m[1] - 6, 3, 6, 1, '#F3E9D6'); U.ell(g, m[0], m[1] - 7, 6, 4, '#E4566E'); U.circle(g, m[0] - 2, m[1] - 8, 1, '#fff'); });
    } },
    { id: 'rooftop', name: 'the rooftop garden', city: true, draw: function (g, env) {
      skyline(g, env, G - 30, '#8D8AAE', '#FCE5A0', env.dark); skyline(g, { x0: env.x0 + 17, x1: env.x1 }, G - 30, 'rgba(110,105,145,.9)', '#FDEBB2', env.dark * 0.8);
      U.rr(g, env.x0, G - 36, env.x1 - env.x0, 6, 0, '#9E6E5C'); for (var x = env.x0; x < env.x1; x += 16) U.rr(g, x, G - 58, 3, 24, 1, '#6B5A70'); U.rr(g, env.x0, G - 60, env.x1 - env.x0, 4, 2, '#6B5A70');
      ground(g, env, G - 30, '#C98A6E', '#B7765C'); for (var y = G - 24; y < env.y1; y += 12) U.rr(g, env.x0, y, env.x1 - env.x0, 1.2, 0, 'rgba(0,0,0,.08)');
      [env.x0 + 34, env.x1 - 44].forEach(function (px, i) { U.rr(g, px - 18, G - 34, 36, 18, 3, '#8C5A46'); flowers(g, { x0: px - 16, x1: px + 16 }, G - 40, G - 36, 6, i ? ['#F7DC6F', '#F28AA8'] : ['#B79CEB', '#F6B26B']); });
      g.strokeStyle = 'rgba(80,70,90,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(env.x0, G - 96); g.quadraticCurveTo((env.x0 + env.x1) / 2, G - 70, env.x1, G - 96); g.stroke();
    }, lights: function (g, env) { // string lights, glowing at dusk and night
      for (var i = 0; i < 18; i++) { var p = i / 17, x = mix(env.x0, env.x1, p), y = (1 - p) * (1 - p) * (G - 96) + 2 * (1 - p) * p * (G - 70) + p * p * (G - 96) + 3;
        U.circle(g, x, y, 2.4, ['#FCE38A', '#F7A8C2', '#A8E0F7'][i % 3]); if (env.dark > 0.2) U.circle(g, x, y, 6, 'rgba(255,230,150,' + (0.25 * env.dark).toFixed(2) + ')'); }
    } },
    { id: 'meadow', name: 'the meadow', fireflies: true, draw: function (g, env) {
      hills(g, env, G - 80, 30, '#B7DDA0', 7); hills(g, env, G - 50, 20, '#A2D48A', 2);
      ground(g, env, G - 26, '#9AD17F', '#86C46B'); flowers(g, env, G - 40, env.y1 - 6, 44, ['#F28AA8', '#F7DC6F', '#B79CEB', '#FFFFFF', '#F6B26B']);
    } },
    { id: 'dock', name: 'the lakeside dock', water: true, draw: function (g, env) {
      hills(g, env, G - 64, 18, '#6E9F7E', 4); for (var i = 0; i < 7; i++) pine(g, env.x0 + 20 + i * 70, G - 58, 0.8, '#4F7F62', false);
      ground(g, env, G - 58, '#79B8D6', '#4E90B6');
      for (var k = 0; k < 8; k++) U.rr(g, env.x0 + ((k * 83) % (env.x1 - env.x0)), G - 50 + k * 8, 26, 1.6, 1, 'rgba(255,255,255,.35)');
      U.rr(g, env.x0, G - 16, env.x1 - env.x0, 30, 0, '#B98B5E'); for (var x = env.x0; x < env.x1; x += 22) U.rr(g, x, G - 16, 1.4, 30, 0, 'rgba(80,50,30,.35)');
      U.rr(g, env.x0, G + 14, env.x1 - env.x0, 6, 0, '#8A6340'); [env.x0 + 20, env.x1 - 24].forEach(function (x) { U.rr(g, x - 4, G - 30, 8, 60, 2, '#8A6340'); });
    } },
    { id: 'citypark', name: 'the city park', city: true, draw: function (g, env) {
      skyline(g, env, G - 40, '#A9B4CF', '#FCE5A0', env.dark); tree(g, env.x0 + 34, G - 36, 1.1, '#6FAE6A'); tree(g, env.x1 - 34, G - 36, 1.2, '#78B46B');
      ground(g, env, G - 40, '#94CC7C', '#7FBB68'); U.rr(g, env.x0, G - 10, env.x1 - env.x0, 22, 0, '#E6D9C0');
      var bx = env.x0 + (env.x1 - env.x0) * 0.72; U.rr(g, bx - 26, G - 44, 52, 5, 2, '#9B6B45'); U.rr(g, bx - 26, G - 54, 52, 5, 2, '#9B6B45'); U.rr(g, bx - 22, G - 40, 3, 12, 1, '#4B4A55'); U.rr(g, bx + 19, G - 40, 3, 12, 1, '#4B4A55');
    }, lights: function (g, env) {
      var lx = env.x0 + (env.x1 - env.x0) * 0.2; U.rr(g, lx - 1.5, G - 100, 3, 76, 1, '#4B4A55'); U.rr(g, lx - 6, G - 106, 12, 8, 3, '#4B4A55');
      U.circle(g, lx, G - 96, 4, env.dark > 0.2 ? '#FFE9A8' : '#EDE6D2'); if (env.dark > 0.2) U.circle(g, lx, G - 96, 16, 'rgba(255,230,150,' + (0.22 * env.dark).toFixed(2) + ')');
    } },
    { id: 'pumpkins', name: 'the pumpkin patch', leaves: true, draw: function (g, env) {
      hills(g, env, G - 64, 20, '#D9B77A', 6); tree(g, env.x0 + 30, G - 40, 1.2, '#E8913F'); tree(g, env.x1 - 30, G - 44, 1.3, '#D8643F');
      ground(g, env, G - 34, '#B78D57', '#A07A48');
      [[env.x0 + 70, G - 40], [env.x1 - 100, G - 42]].forEach(function (h) { U.rr(g, h[0] - 20, h[1] - 14, 40, 18, 3, '#E9C96B'); U.line(g, h[0] - 20, h[1] - 6, h[0] + 20, h[1] - 6, 'rgba(150,110,40,.5)', 1); });
      for (var i = 0; i < 9; i++) pumpkin(g, env.x0 + 22 + i * ((env.x1 - env.x0 - 40) / 8), G - 26 + (i % 2) * 5, 0.8 + (i % 3) * 0.15);
      for (var j = 0; j < 4; j++) pumpkin(g, env.x0 + 30 + j * ((env.x1 - env.x0) / 4), G + 26 + (j % 2) * 8, 0.9);
    } },
    // the little movie theater: the pals watch Frequency Buddies on the big screen (the screen is painted live,
    // every frame, by theaterScreen below, using the Frequency Buddies player at a small size, silently)
    { id: 'theater', name: 'the little movie theater', indoor: true, draw: function (g, env) {
      var gr = g.createLinearGradient(0, env.y0, 0, G); gr.addColorStop(0, '#2B1A33'); gr.addColorStop(1, '#43263F');
      g.fillStyle = gr; g.fillRect(env.x0, env.y0, env.x1 - env.x0, G - env.y0);
      var sc = theaterRect(env);
      // soft wall panels and the stage under the screen
      for (var x = env.x0 + 10; x < env.x1; x += 46) U.rr(g, x, sc.y + sc.h + 16, 30, G - sc.y - sc.h - 52, 6, 'rgba(255,255,255,.035)');
      U.rr(g, sc.x - 16, sc.y - 10, sc.w + 32, sc.h + 20, 6, '#1B1220'); U.rr(g, sc.x - 3, sc.y - 3, sc.w + 6, sc.h + 6, 3, '#6B4C2E');
      U.rr(g, sc.x, sc.y, sc.w, sc.h, 2, '#EDE6F2');
      U.rr(g, sc.x - 30, sc.y + sc.h + 10, sc.w + 60, 8, 3, '#5A3448');
      // velvet curtains, gathered at each side, and a scalloped valance
      [[env.x0 - 6, 1], [env.x1 + 6, -1]].forEach(function (c) {
        var w = Math.max(34, (env.x1 - env.x0) * 0.12);
        g.fillStyle = '#8E2436'; g.beginPath(); g.moveTo(c[0], env.y0); g.lineTo(c[0] + c[1] * w, env.y0); g.quadraticCurveTo(c[0] + c[1] * w * 0.55, G - 120, c[0] + c[1] * w * 0.9, G - 34); g.lineTo(c[0], G - 34); g.closePath(); g.fill();
        for (var f = 1; f < 4; f++) U.line(g, c[0] + c[1] * w * f / 4.2, env.y0, c[0] + c[1] * w * f / 5, G - 36, 'rgba(40,6,20,.35)', 2);
        U.rr(g, c[0] + c[1] * w * 0.45 - 6, G - 128, 12, 5, 2, '#E8B04F');
      });
      g.fillStyle = '#A12E42'; g.beginPath(); g.moveTo(env.x0, env.y0); g.lineTo(env.x1, env.y0); g.lineTo(env.x1, sc.y - 22);
      for (var v = env.x1; v > env.x0; v -= 24) g.quadraticCurveTo(v - 12, sc.y - 8, v - 24, sc.y - 22);
      g.closePath(); g.fill(); U.rr(g, env.x0, sc.y - 26, env.x1 - env.x0, 3, 1, '#E8B04F');
      // the carpet, and rows of seats further back
      ground(g, env, G - 34, '#5E2233', '#4A1B2A');
      for (var i = 0; i < 40; i++) U.circle(g, env.x0 + rnd(i) * (env.x1 - env.x0), G - 26 + rnd(i + 40) * (env.y1 - G + 20), 1, 'rgba(232,176,79,.18)');
      for (var sx = env.x0 + 8; sx < env.x1; sx += 26) { U.rr(g, sx, G - 52, 20, 20, 5, '#6E2638'); U.rr(g, sx + 1, G - 36, 18, 6, 3, '#57202F'); }
    }, lights: function (g, env) {
      var sc = theaterRect(env);
      [env.x0 + 40, env.x1 - 40].forEach(function (x) { U.rr(g, x - 4, G - 150, 8, 10, 3, '#E8B04F'); U.circle(g, x, G - 152, 12, 'rgba(255,214,150,.16)'); });
      for (var i = 0; i < 14; i++) { var p = i / 13; U.circle(g, mix(sc.x - 24, sc.x + sc.w + 24, p), sc.y + sc.h + 14, 1.4, 'rgba(255,226,160,.8)'); }
    }, ambient: function (g, env, t, layer) {
      if (layer !== 'back') return;
      var sc = theaterRect(env);
      theaterScreen(g, sc.x, sc.y, sc.w, sc.h, t);
      // the projector's soft beam from the back of the room
      var bx = env.x1 - 10, by = env.y0 + 14, bm = g.createLinearGradient(bx, by, sc.x + sc.w / 2, sc.y + sc.h / 2);
      bm.addColorStop(0, 'rgba(255,248,220,.16)'); bm.addColorStop(1, 'rgba(255,248,220,0)');
      g.fillStyle = bm; g.beginPath(); g.moveTo(bx, by - 3); g.lineTo(sc.x + sc.w, sc.y); g.lineTo(sc.x + sc.w, sc.y + sc.h); g.lineTo(bx, by + 3); g.closePath(); g.fill();
    } }
  ];
  function theaterRect(env) {
    var w = Math.min(250, (env.x1 - env.x0) * 0.64), h = w * 9 / 16, c = (env.x0 + env.x1) / 2;
    return { x: c - w / 2, y: Math.max(env.y0 + 34, G - 222), w: w, h: h };
  }
  // the screen: short, silent clips of the Frequency Buddies episodes (the player and the episode files are
  // fetched the first time the theater opens, never before); until they're ready, an old film countdown
  var TH = { st: 0, clip: null, last: 0, cv: null };
  function theaterLoad() {
    if (TH.st) return; TH.st = 1;
    function add(src) { return new Promise(function (ok) { var sc = document.createElement('script'); sc.src = src; sc.onload = sc.onerror = function () { ok(); }; document.head.appendChild(sc); }); }
    (window.TOLBuddiesPlayer ? Promise.resolve() : add('/assets/js/buddies-player.js')).then(function () {
      var P = window.TOLBuddiesPlayer, ids = P && P.catalogIds ? P.catalogIds() : [];
      var eps = window.TOLBuddies && window.TOLBuddies.episodes || {};
      return Promise.all(ids.filter(function (id) { return !eps[id]; }).map(function (id) { return add('/assets/js/buddies/' + id + '.js'); }));
    }).then(function () { TH.st = 2; });
  }
  function theaterTitle() { return TH.clip && TH.clip.title() ? TH.clip.title() : 'a Frequency Buddies adventure'; }
  function theaterScreen(g, x, y, w, h, t) {
    if (!TH.st) theaterLoad();
    var P = window.TOLBuddiesPlayer;
    if (TH.st === 2 && P && P.clip && !TH.clip) { try { TH.clip = P.clip({ reduced: RM }); } catch (e) { TH.clip = null; TH.st = 3; } }
    var dt = TH.last ? clamp(t - TH.last, 0, 60) : 16; TH.last = t;
    if (TH.clip && TH.clip.ready() && !TH.busy) { // (busy: a movie inside the movie just shows the countdown)
      var m = g.getTransform ? g.getTransform() : { a: 2 }, px = Math.max(80, Math.round(w * m.a)), py = Math.max(45, Math.round(h * m.a));
      var img = null; TH.busy = true; try { img = TH.clip.frame(dt * (RM ? 0.8 : 1), px, py); } catch (e) { img = null; } TH.busy = false;
      if (img) {
        g.drawImage(img, x, y, w, h);
        // the caption names the movie that's actually on the screen
        var tt = TH.clip.title(); if (tt && tt !== TH.shown && cur && cur.act === MOVIE && capMain) { TH.shown = tt; capMain.textContent = 'Movie night: ' + tt; }
        return;
      }
    }
    // the countdown leader
    U.rr(g, x, y, w, h, 2, '#CFC4B4'); var n = 3 - Math.floor(t / 1000) % 3, a = (t % 1000) / 1000 * Math.PI * 2;
    g.strokeStyle = 'rgba(60,50,40,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke();
    g.beginPath(); g.arc(x + w / 2, y + h / 2, h * 0.36, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(60,50,40,.18)'; g.beginPath(); g.moveTo(x + w / 2, y + h / 2); g.arc(x + w / 2, y + h / 2, h * 0.36, -Math.PI / 2, -Math.PI / 2 + a); g.closePath(); g.fill();
    U.text(g, String(n), x + w / 2, y + h / 2 + 1, h * 0.34, '#3C3350', '700');
  }
  // the pals' own movie night: into their seats with a bucket of popcorn, heads up to the screen
  var MOVIE = { id: 'movie-night', name: 'Movie night', kind: 'sweet', where: ['theater'], dur: 60000,
    get cap() { return 'Movie night: ' + theaterTitle(); },
    punch: [30000, 'Best seats in the house, and the best company too'],
    seat: function (A, i) { return A.cx + (i ? 56 : -56); },
    run: function (A, T, S) {
      var me = this;
      [T, S].forEach(function (d, i) {
        var sx = me.seat(A, i), f = i ? -1 : 1;
        A.walk(d, i ? A.x1 : A.x0, sx, 200 + i * 160, 1500 + i * 160);
        if (A.t > 1500 + i * 160) { d.x = sx; d.face = f; d.pose = 'sit'; d.dy = -15; d.tilt = -0.26 + A.osc(5200, 0.03, i * 2); }
      });
      // lights down: they hush everyone so the movie can start
      A.say(T, 'Shh! The movie\u2019s starting!', 2000, 4300); A.say(S, 'Shh\u2026 quiet, everyone!', 3600, 5800);
      if (A.in(2000, 3200)) T.lift += 2 * Math.abs(Math.sin((A.t - 2000) / 150));
      // Tidbit dips into the popcorn, and later tosses one up and catches it
      if (A.in(9000, 10400)) T.tilt = 0.45 * A.bump(9000, 10400) - 0.26 * (1 - A.bump(9000, 10400));
      A.say(T, 'Popcorn!', 10400, 11600);
      if (A.in(16000, 18800)) S.tilt = -0.26 + 0.1 * A.bump(16000, 18800);
      if (A.in(24000, 25600)) { T.lift += 3 * Math.abs(Math.sin((A.t - 24000) / 160)); S.lift += 2 * Math.abs(Math.sin((A.t - 24100) / 190)); T.wag = S.wag = 3; }
      A.say(T, 'Ha!', 24000, 25000); A.say(S, 'Hee hee!', 24300, 25500);
      A.say(S, '<3', 38000, 39400); if (A.once(38200)) A.burst(A.cx, A.G - 100, 6, 'heart');
      if (A.in(47000, 49000)) T.tilt = -0.26 - 0.4 * A.bump(47000, 49000);
      A.say(T, 'One more episode?', 56000, 57800); A.say(S, 'Okay, one more.', 57000, 59000);
    },
    back: function (g, A) {
      var U2 = A.U;
      for (var i = 0; i < 2; i++) {
        var sx = this.seat(A, i), f = i ? -1 : 1, c = A.G;
        U2.rr(g, sx - f * 30 - 5, c - 64, 10, 52, 5, '#B0344A');           // the seat back, behind her
        U2.rr(g, Math.min(sx - f * 28, sx + f * 18), c - 16, 46, 10, 5, '#C84458'); // the cushion
        U2.rr(g, sx - 14, c - 8, 28, 8, 2, '#3A1E28');
      }
    },
    front: function (g, A) {
      var U2 = A.U, c = A.G, x = A.cx;
      U2.rr(g, x - 7, c - 30, 14, 30, 3, '#5A2233'); // the armrest between them, with the popcorn on top
      g.fillStyle = '#F4EEE6'; g.beginPath(); g.moveTo(x - 11, c - 52); g.lineTo(x + 11, c - 52); g.lineTo(x + 8, c - 30); g.lineTo(x - 8, c - 30); g.closePath(); g.fill();
      g.fillStyle = '#D8434F'; [-7, 0, 7].forEach(function (k) { g.beginPath(); g.moveTo(x + k - 2, c - 52); g.lineTo(x + k + 2, c - 52); g.lineTo(x + k * 0.72 + 1.5, c - 30); g.lineTo(x + k * 0.72 - 1.5, c - 30); g.closePath(); g.fill(); });
      [[-7, -54], [-2, -57], [4, -55], [8, -53], [1, -53], [-5, -51]].forEach(function (p) { U2.circle(g, x + p[0], c + p[1], 3.2, '#FFF6D8'); U2.circle(g, x + p[0] + 1, c + p[1] - 1, 1.2, '#F6DA8A'); });
      // one kernel on its way into Tidbit's mouth, then one tossed up and caught
      var m = A.mouth(0);
      if (A.in(5000, 5700)) { var q = A.p(5000, 5700); U2.circle(g, A.mix(x, m.x, q), A.mix(c - 56, m.y, q) - 18 * Math.sin(q * Math.PI), 2.6, '#FFF6D8'); }
      if (A.in(19200, 20600)) { var r = A.p(19200, 20600); U2.circle(g, m.x, m.y - 46 * Math.sin(r * Math.PI), 2.6, '#FFF6D8'); }
    }
  };

  // ---------- state ----------
  var STORIES = [], ACTS = [], BYID = {}, COMBOS = {}, INTER = [], QUIPS = { travel: [[], []], react: [[], []] }, FACTS = [[], []], lastInter = null;
  var liveEl = null, factLists = null, shownFacts = [[], []];
  var ov, box, cv, g, capEl, capMain, capPunch, whereEl, badge, tallyN, tallyTot, chips, btnPause, openerEl = null;
  var DPR = 1, CW = 0, CH = 0, LW = 400, K = 1, OX = 0, OY = 0, bg = null, bgKey = '';
  var isOpen = false, paused = false, raf = 0, last = 0, clock = 0, hour = 12, setting = SETTINGS[0];
  var pendingNext = null, mode = 'travel', cur = null, trav = null, outgoing = null, trick = null, comboLeft = 0, lastActId = null;
  var R = [], parts = [], bubbles = [], ambient = [], shake = 0, outTime = 0;
  var frames = [], stats = { acts: 0, recovers: 0, errors: 0, maxOut: 0 };
  var lastOver = [null, null], lastUnder = [null, null], lastCape = [null, null];

  function dogDefaults(i) {
    return { i: i, x: 0, lift: 0, face: i ? -1 : 1, pose: 'sit', ph: null, rot: 0, pivot: 'center', sx: 1, sy: 1, tilt: 0, wag: 1, blink: null,
      alpha: 1, scale: 1, dy: i ? 3 : -3, cape: null, capeFly: false, under: null, over: null, ear: 0, noEar: false, z: i };
  }
  function renderDefaults(i) {
    var d = dogDefaults(i); d.x = home(i); d.ph = 0; d.wph = i * 2; d.wagS = 1; d.pose = 'sit'; d.popT = -1e9;
    d.blinkAt = 800 + Math.random() * 2500; d.tiltAt = 2500 + Math.random() * 3000; d.flickAt = 1500 + Math.random() * 2000; d.idleTilt = 0;
    return d;
  }
  function span() { return LW / 2 - 52; }
  function cx() { return LW / 2; }
  function home(i) { return cx() + (i ? 62 : -62); }

  // ---------- the API every activity script gets ----------
  function makeA() {
    var A = { t: 0, prevT: -1, dur: 1, k: 0, probe: false, U: U, R: RM, fired: null };
    A.e = function (a, b) { return eio((A.t - a) / (b - a)); };
    A.p = function (a, b) { return clamp((A.t - a) / (b - a), 0, 1); };
    A.out = function (a, b) { return eout((A.t - a) / (b - a)); };
    A.back = function (a, b) { return A.t < a ? 0 : eback((A.t - a) / (b - a)); };
    A.bump = function (a, b) { return A.t > a && A.t < b ? Math.sin(Math.PI * (A.t - a) / (b - a)) : 0; };
    A.in = function (a, b) { return A.t >= a && A.t < b; };
    A.osc = function (period, amp, ph) { return Math.sin(Math.PI * 2 * A.t / period + (ph || 0)) * (amp == null ? 1 : amp); };
    A.mix = mix; A.clamp = clamp; A.eio = eio; A.eout = eout;
    A.once = function (t0) { if (A.probe) return false; if (A.prevT < t0 && A.t >= t0) { if (A.fired[t0]) return false; A.fired[t0] = 1; return true; } return false; };
    A.walk = function (d, xa, xb, a, b) {
      if (A.t < a) return 0; var p = clamp((A.t - a) / (b - a), 0, 1);
      d.x = mix(xa, xb, eio(p)); if (p < 1 && Math.abs(xb - xa) > 1) { d.pose = 'run'; d.face = sgn(xb - xa); } return p;
    };
    A.hop = function (d, t0, dur, h) {
      var t = A.t, pre = RM ? 90 : 150, post = RM ? 180 : 260;
      if (t < t0 - pre || t > t0 + dur + post) return t > t0 + dur ? 1 : 0;
      if (t < t0) { var q = (t - (t0 - pre)) / pre, s = Math.sin(q * Math.PI / 2) * 0.13; d.sy *= 1 - s; d.sx *= 1 + s * 0.7; return 0; } // anticipation
      if (t < t0 + dur) { var p = (t - t0) / dur, st = Math.abs(1 - 2 * p); d.lift += h * 4 * p * (1 - p); d.sy *= 1 + 0.1 * st * (1 - p * 0.6); d.sx *= 1 - 0.06 * st; return p; }
      var r = (t - t0 - dur) / post, sq = Math.sin(r * Math.PI * 1.6) * (1 - r) * 0.15; d.sy *= 1 - sq; d.sx *= 1 + sq * 0.7; return 1; // landing squash with overshoot
    };
    A.flip = function (d, t0, dur, h, turns, dir) {
      var p = A.hop(d, t0, dur, h); if (A.t >= t0 && A.t <= t0 + dur) d.rot += (dir || -1) * Math.PI * 2 * (turns || 1) * eio(p); return p;
    };
    A.spin = function (d, t0, dur, turns) {
      if (A.t < t0 || A.t > t0 + dur) return; var p = eio((A.t - t0) / dur); d.face = (d.face || 1) * Math.cos(Math.PI * 2 * (turns || 1) * p);
    };
    A.faceTo = function (d, o) { d.face = sgn(o.x - d.x); };
    A.tick = function (period, from, to) { if (A.probe || A.t < (from || 0) || (to != null && A.t > to)) return false; return Math.floor(A.prevT / period) !== Math.floor(A.t / period) && A.prevT >= 0 && A.t !== A.prevT; };
    A.say = function (who, text, a, b, opt) {
      if (A.probe || A.t < a || A.t > b) return;
      if (who && typeof who === 'object' && who.i != null && who.x != null && who.pose != null) who = who.i;
      bubbles.push({ who: who, text: text, p: (A.t - a), rem: b - A.t, opt: opt || {} });
    };
    A.burst = function (x, y, n, kind, o) { if (!A.probe) burst(x, y, n, kind, o); };
    A.shake = function (px) { if (!A.probe && !RM) shake = Math.max(shake, px); };
    A.head = function (i) { return headPos(i); };
    A.mouth = function (i) { var h = headPos(i), sc = S * R[i].scale; return { x: h.x + h.face * 12 * sc, y: h.y + 7 * sc, face: h.face }; };
    A.rpose = function (i) { return R[i].pose; };
    A.headL = function (i) {
      var P = window.TOLPups, r = R[i]; // painted pups: her own head, as the music video does, so a hat sits on top of it
      if (P && P.painted && P.headPos) { var hp = P.headPos(P.looks[LOOKS[i]], r.pose, r.ph); return { x: hp.x, y: hp.y - 2 }; }
      var p = r.pose; return p === 'sit' ? { x: 18, y: -38 } : p === 'bow' ? { x: 22, y: -14 } : p === 'lie' ? { x: 19, y: -19 } : { x: 21, y: LEAN[i] ? -33 : -30.5 }; };
    A.pos = function (i) { var r = R[i]; return { x: r.x, y: G + r.dy - r.lift, face: sgn(r.face) }; };
    A.pup = function (g2, key, x, y, s, face, pose, wag) { U.pup(g2, key, x, y, s, face, pose, clock, wag); };
    return A;
  }
  var A = makeA(), AO = makeA(), AP = makeA();
  function syncA(a) { a.W = LW; a.H = LH; a.G = G; a.cx = cx(); a.span = span(); a.x0 = home(0); a.x1 = home(1); a.S = S; a.now = clock; a.dark = isDark(hour); a.hour = hour; a.setting = setting.id; a.water = !!setting.water; a.snow = !!setting.snow; }

  function headPos(i) {
    // where her head is on the stage: the painted pup's own head when the pups are painted (the same point
    // headL gives in her own frame), so a leaf, a butterfly or a hat finds her real nose, not the old drawing's
    var r = R[i], sc = S * r.scale, f = sgn(r.face), fa = clamp(Math.abs(r.face), 0.15, 1), P = window.TOLPups, hx, hy;
    if (P && P.painted && P.headPos) { var hp = P.headPos(P.looks[LOOKS[i]], r.pose, r.ph); hx = hp.x; hy = hp.y; }
    else { hx = r.pose === 'sit' ? 18 : r.pose === 'bow' ? 22 : r.pose === 'lie' ? 19 : 21; hy = r.pose === 'sit' ? -38 : r.pose === 'bow' ? -14 : r.pose === 'lie' ? -19 : (LEAN[i] ? -33 : -30.5); }
    var lx = hx * fa * sc * r.sx, ly = hy * sc * r.sy;
    if (r.rot) { var px = r.pivot === 'hind' ? -12 * sc : 0, py = r.pivot === 'hind' ? 0 : -22 * sc, c = Math.cos(r.rot), sn = Math.sin(r.rot), dx = lx - px, dy = ly - py;
      lx = px + dx * c - dy * sn; ly = py + dx * sn + dy * c; }
    return { x: r.x + f * lx, y: G + r.dy - r.lift + ly, face: f };
  }

  // ---------- particles (capped) ----------
  var PCOL = { heart: ['#F28AA8', '#F7A8C2', '#E4566E'], spark: ['#F8D76A', '#FFF1B0', '#FFFFFF'], confetti: ['#F27D7D', '#F6B26B', '#F7DC6F', '#8FD694', '#7FB8F0', '#B79CEB'],
    star: ['#F8D76A', '#FFE9A8'], gold: ['#F6CB4C', '#FFE08A', '#E3AE2F'], puff: ['rgba(255,255,255,.9)'], drop: ['#8CCBF0', '#B5E0F7'], note: ['#6E5AA8', '#E4566E', '#3E8FB0'], leaf: ['#8FC46B', '#E8913F', '#D8643F', '#F2C14E'],
    dirt: ['#A98A5C', '#8A6B45'], snow: ['#FFFFFF', '#EAF3FC'], crumb: ['#C9965F', '#E0B77F'], bubble: ['rgba(180,220,255,.9)'], fw: ['#F27D7D', '#F7DC6F', '#8FD694', '#7FB8F0', '#B79CEB', '#F7A8C2'] };
  function burst(x, y, n, kind, o) {
    o = o || {}; n = Math.round(n * (RM ? 0.5 : 1));
    for (var i = 0; i < n; i++) {
      if (parts.length >= PMAX) parts.shift();
      var a = o.angle != null ? o.angle + (Math.random() - 0.5) * (o.spread || 1) : -Math.PI / 2 + (Math.random() - 0.5) * (o.spread || 2.4), sp = (o.speed || 0.12) * (0.5 + Math.random());
      var cols = o.col ? [o.col] : PCOL[kind] || PCOL.spark;
      parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: o.grav != null ? o.grav : (kind === 'confetti' ? 0.00012 : kind === 'heart' || kind === 'gold' || kind === 'note' || kind === 'bubble' || kind === 'star' ? -0.00002 : kind === 'puff' ? -0.00003 : 0.00025),
        life: 0, ttl: (o.life || (kind === 'puff' ? 700 : 1300)) * (0.75 + Math.random() * 0.5), k: kind, col: cols[i % cols.length], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.012, s: (o.size || 1) * (0.8 + Math.random() * 0.4) });
    }
  }
  function stepParts(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i]; p.life += dt; if (p.life >= p.ttl) { parts.splice(i, 1); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.k === 'confetti' || p.k === 'leaf' || p.k === 'snow') { p.vx *= 0.995; p.x += Math.sin((p.life + p.rot * 100) / 180) * 0.02 * dt; }
      if (p.y > G + 40 && p.vy > 0 && p.k !== 'drop') { p.y = G + 40; p.vy = 0; p.vx *= 0.5; }
    }
  }
  function drawParts() {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], q = p.life / p.ttl, a = q < 0.1 ? q / 0.1 : 1 - Math.max(0, (q - 0.6) / 0.4); g.globalAlpha = clamp(a, 0, 1);
      if (p.k === 'heart') U.heart(g, p.x, p.y, 4.5 * p.s, p.col);
      else if (p.k === 'gold') { U.circle(g, p.x, p.y - 1, 7 * p.s, 'rgba(255,215,110,.28)'); U.heart(g, p.x, p.y, 5 * p.s, p.col); } // a heart of gold
      else if (p.k === 'confetti' || p.k === 'fwc') { g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillStyle = p.col; g.fillRect(-2.5 * p.s, -1.5 * p.s, 5 * p.s, 3 * p.s); g.restore(); }
      else if (p.k === 'star') U.star(g, p.x, p.y, 4 * p.s, p.col, p.rot);
      else if (p.k === 'puff') U.circle(g, p.x, p.y, (5 + q * 9) * p.s, p.col);
      else if (p.k === 'note') U.note(g, p.x, p.y, 0.9 * p.s, p.col);
      else if (p.k === 'leaf') { g.save(); g.translate(p.x, p.y); g.rotate(p.rot); U.ell(g, 0, 0, 4 * p.s, 2 * p.s, p.col); g.restore(); }
      else if (p.k === 'bubble') { g.strokeStyle = p.col; g.lineWidth = 1; g.beginPath(); g.arc(p.x, p.y, 4 * p.s, 0, Math.PI * 2); g.stroke(); }
      else if (p.k === 'fw') U.circle(g, p.x, p.y, 1.8 * p.s, p.col);
      else U.circle(g, p.x, p.y, (p.k === 'snow' ? 2.2 : p.k === 'drop' ? 1.8 : 1.6) * p.s, p.col);
    }
    g.globalAlpha = 1;
  }

  // ---------- choosing what's next: a shuffled bag, no repeats until all are seen ----------
  // Moments without their own list of places: indoors (the library, the bakery, the cabin…) and in the two dreams
  // (underwater, the space station) only the ones that make sense there; outdoors, all but the few that don't fit a place.
  var INSIDE = {}, DREAMY = {}, AVOID = {}, ONLY = {};
  ('noodle sockshow copycat pancakes dance limbo pizza hula tooslow moonwalk share boop photo gift party dj magic paint disco piano drums juggle ' +
   'pawprints shrink teleport balloondog popcorn scheme jigsaw detective launcher dominoes checkers robot fiveline cookiecode bearhug mouseride ' +
   'blanketfort teaparty jokes sillywalks talentshow handshake waltz mirror sandwich sculpt pillowfight cheer bubblebath bubblewrap leanarch ' +
   'tailchase piggyback bowling jumprope shadowpuppets x-note x-bracelets x-crowns x-scrapbook x-snowglobe x-stickers m-nicethings m-blocks ' +
   'm-puzzle m-glasses m-cards m-cafe m-weather m-yawn m-hum m-lullaby m-freeze m-dance m-phone m-thankyou m-boost ' +
   'i-zoom i-sniff i-lean i-wags i-stretch').split(' ').forEach(function (id) { INSIDE[id] = 1; });
  ('dance copycat boop handshake waltz tooslow bearhug leanarch jokes sillywalks mirror magic teleport moonwalk photo m-nicethings m-hum ' +
   'm-dance m-freeze m-thankyou x-note i-zoom i-sniff i-lean i-wags i-stretch').split(' ').forEach(function (id) { DREAMY[id] = 1; });
  var NOT_GREEN = ['snow', 'cabin', 'beach', 'bonfire', 'lighthouse', 'dock'];
  AVOID = {
    leafpile: NOT_GREEN, sunflower: NOT_GREEN, 'x-dandelion': NOT_GREEN, 'x-seeds': NOT_GREEN, 'ev-autumn': NOT_GREEN, lemonade: ['snow', 'cabin'],
    flowercrown: ['snow', 'cabin'], butterfly: ['snow', 'cabin'], critternap: ['snow', 'cabin'], fireflies: ['snow', 'cabin'], sneeze: ['snow', 'cabin'],
    'ev-blossom': ['snow', 'cabin'], 'ev-bud': ['snow', 'cabin'], 'ev-firstsnow': ['snow', 'cabin'], 'rare-summersnow': ['snow', 'cabin'],
    'ev-sprinkler': ['snow', 'cabin', 'beach', 'bonfire', 'lighthouse', 'dock'], 'x-chalk': ['snow', 'cabin', 'beach', 'bonfire'], hopscotch: ['snow', 'cabin', 'beach', 'bonfire']
  };
  ONLY = { sandcastle: ['beach', 'bonfire', 'lighthouse'] };
  function placeOk(a) {
    var id = setting.id;
    if (setting.indoor) return !!(a.inside || INSIDE[a.id]);
    if (setting.dream) return !!(a.dreamy || DREAMY[a.id]);
    if (ONLY[a.id]) return ONLY[a.id].indexOf(id) >= 0;
    return !(AVOID[a.id] && AVOID[a.id].indexOf(id) >= 0);
  }
  function fits(a) {
    if (!a) return false; if (a.broken) return false;
    if (a.time === 'night' && !isDark(hour)) return false;
    if (a.time === 'day' && isDark(hour)) return false;
    if (a.where && a.where.indexOf(setting.id) < 0) return false;
    if (!a.where && !placeOk(a)) return false;
    if (a.event && !(EVENT && (a.event === EVENT.season || a.event === EVENT.special))) return false;
    return true;
  }
  function inBag(a) { return !a.story && !a.rare && !a.ad; }
  function refillBag() {
    var ids = shuffle(ACTS.filter(inBag).map(function (a) { return a.id; })); mem.played = [];
    if (ids.length > 1 && ids[0] === lastActId) { ids.push(ids.shift()); }
    mem.bag = ids; persist();
  }
  function takeFromBag(prefer) {
    if (!Array.isArray(mem.bag) || !mem.bag.length) refillBag();
    for (var pass = 0; pass < 2; pass++) {
      var best = -1;
      for (var i = 0; i < mem.bag.length; i++) {
        var a = BYID[mem.bag[i]]; if (!fits(a) || a.id === lastActId) continue;
        if (!prefer || prefer(a)) { best = i; break; }
        if (best < 0 && pass === 1) best = i;
      }
      if (best < 0 && prefer && pass === 0) { for (var j = 0; j < mem.bag.length; j++) { var b = BYID[mem.bag[j]]; if (fits(b) && b.id !== lastActId) { best = j; break; } } }
      if (best >= 0) { var id = mem.bag.splice(best, 1)[0]; (mem.played = mem.played || []).push(id); persist(); return BYID[id]; }
      refillBag();
    }
    var ok = ACTS.filter(function (a) { return inBag(a) && fits(a) && a.id !== lastActId; });
    return ok[Math.floor(Math.random() * ok.length)] || ACTS[0];
  }
  function mergeBag() {
    if (!Array.isArray(mem.bag)) return; var have = {}; mem.bag.concat(mem.played || []).forEach(function (id) { have[id] = 1; });
    ACTS.forEach(function (a) { if (inBag(a) && !have[a.id]) mem.bag.splice(Math.floor(Math.random() * (mem.bag.length + 1)), 0, a.id); });
    mem.bag = mem.bag.filter(function (id) { return BYID[id] && inBag(BYID[id]); }); persist();
  }
  // what comes next: now and then a rare moment (about 1 in 50), otherwise the shuffled bag
  function pickNext(prefer) {
    // in the theater, most of the time it's back to the movie (with other moments in between)
    if (setting && setting.id === 'theater' && !prefer && BYID[MOVIE.id] && lastActId !== MOVIE.id && Math.random() < 0.6) return BYID[MOVIE.id];
    var rares = ACTS.filter(function (a) { return a.rare && fits(a) && a.id !== lastActId && a.id !== mem.lastRare; });
    if (rares.length && (Math.random() < 1 / 50 || forceRare)) { forceRare = false; var r = rares[Math.floor(Math.random() * rares.length)]; mem.lastRare = r.id; persist(); return r; }
    return takeFromBag(prefer);
  }
  var forceRare = false, storyPlayed = false, recentInter = [];
  function nextStoryPart() {
    var st = mem.story || {}, arcs = STORIES.filter(function (a) { return (st[a.id] || 0) < a.parts.length; });
    if (!arcs.length) return null;
    // only stories whose next part belongs in this place (no secret garden on the beach)
    arcs = arcs.filter(function (a) { return fits(BYID[a.parts[st[a.id] || 0]]); });
    if (!arcs.length) return null;
    var arc = arcs.filter(function (a) { return a.id === mem.storyArc; })[0] || arcs[Math.floor(Math.random() * arcs.length)];
    return BYID[arc.parts[st[arc.id] || 0]];
  }
  function removeFromBag(id) { if (Array.isArray(mem.bag)) { var i = mem.bag.indexOf(id); if (i >= 0) { mem.bag.splice(i, 1); persist(); } } }

  // ---------- running activities ----------
  function frameDogs(act, a) {
    var D = [dogDefaults(0), dogDefaults(1)];
    var st = act.at ? act.at(a) : null;
    D[0].x = st ? st[0] : a.x0; D[1].x = st ? st[1] : a.x1;
    D[0].face = sgn(D[1].x - D[0].x); D[1].face = -D[0].face;
    act.run(a, D[0], D[1]);
    return D;
  }
  function probeStart(act) {
    syncA(AP); AP.t = 0; AP.prevT = 0; AP.dur = act.dur; AP.k = 0; AP.probe = true; AP.fired = {};
    try { return frameDogs(act, AP); } catch (e) { act.broken = true; stats.errors++; return [dogDefaults(0), dogDefaults(1)].map(function (d, i) { d.x = home(i); return d; }); }
  }
  function startTravel(act, opt) {
    opt = opt || {};
    if (mode === 'act' && cur) { outgoing = { act: cur.act, t: cur.t, a: 1 }; }
    for (var i = 0; i < 2; i++) { if (cur && cur.lastD) { lastOver[i] = cur.lastD[i].over; lastUnder[i] = cur.lastD[i].under; lastCape[i] = cur.lastD[i].cape; } }
    var to = probeStart(act), maxd = 0;
    var from = R.map(function (r) { return { x: r.x, lift: r.lift, face: r.face }; });
    for (var j = 0; j < 2; j++) maxd = Math.max(maxd, Math.abs(to[j].x - from[j].x));
    var cross = (from[0].x - from[1].x) * (to[0].x - to[1].x) < 0;
    trav = { t: 0, act: act, from: from, to: to, cross: cross, dur: clamp(420 + maxd * 6, 650, 1700) * (RM ? 1.25 : 1), intro: opt.intro, combo: opt.combo };
    // now and then one of them says something on the way, in her own voice
    if (!opt.intro && Math.random() < 0.45) { var qi = Math.random() < 0.55 ? 0 : 1, ql = QUIPS.travel[qi]; if (ql.length) trav.quip = { who: qi, text: ql[Math.floor(Math.random() * ql.length)] }; }
    mode = 'travel'; cur = null;
    setCaption(act, opt);
  }
  function startAct(act) {
    cur = { act: act, t: 0, prevT: -1, fired: {}, counted: false, lastD: null };
    mode = 'act'; if (!act.interlude) lastActId = act.id; stats.acts++;
    if (SND()) SND().act(act);
  }
  // ---------- movie breaks: now and then the pals head to the little theater for a random mini movie ----------
  // ---------- a commercial break: the Frequency Buddies theme song, as a music video ----------
  // Now and then the pals put on a show: a "Commercial break" sign goes up, the theme song plays, and they
  // dance and sing their parts, with the words in the captions, ending on a card for the episodes.
  var AD = { id: 'ad-break', name: 'Commercial break', kind: 'sweet', ad: true, dur: 36000, // set to the song (51 s) and a short end card, in real seconds, as each break starts (the pal cam's clock runs a little slow) buf: null, loading: false, src: null, on: false, last: -1e9, songAt: 0,
    lyrics: [[4.07, 'both', 'Tune in, turn it up, here we go!'],
      [8.94, 'tidbit', 'Yo, it’s Tidbit, black mask, eyebrows tan,'], [11.33, 'tidbit', 'first one out the door with a big ol’ plan!'],
      [13.25, 'tidbit', 'Tail on spin, I’m a zoom-zoom pup,'], [14.92, 'tidbit', 'if the sky gets gray, I’m still lookin’ up!'],
      [16.6, 'sugarfoot', 'And I’m Sugarfoot, white paws, slow and sweet,'], [18.67, 'sugarfoot', 'I take my time with my four little feet.'],
      [20.43, 'sugarfoot', 'When it gets too loud, I take a breath,'], [22.42, 'sugarfoot', 'say what I feel, then I try my best!'],
      [24.34, 'both', 'Different, different, that’s okay,'], [27.29, 'both', 'we find the way together every day!'],
      [30.56, 'both', 'Frequency Buddies! (Ooh-ooh!)'], [34.07, 'both', 'Two pals, one big heart each!'], [39.1, 'both', 'Frequency Buddies! (Arf arf!)'],
      [41.41, 'both', 'Every frequency an adventure, you’ll see!'], [45.96, 'both', 'Turn it up, tune in, come along with me,'], [49.63, 'both', 'we’re the Frequency Buddies!']],
    get cap() { return 'Commercial break! A song from Frequency Buddies'; },
    // the song's own clock, so the dancing and the words keep time with the music
    songT: function () { var c = window.__pcAudio; return AD.src && c ? c.currentTime - AD.songAt : (cur && cur.act === AD ? cur.t / 1000 / SPEED : 0); },
    load: function () {
      var c = window.__pcAudio; if (AD.buf || AD.loading || !c) return; AD.loading = true;
      fetch('/assets/audio/buddies/theme-open.mp3').then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (ab) {
        if (!ab) return; return new Promise(function (ok) { try { var pr = c.decodeAudioData(ab, function (b) { AD.buf = b; ok(); }, function () { ok(); }); if (pr && pr.catch) pr.catch(function () { ok(); }); } catch (e) { ok(); } });
      }).catch(function () {}).then(function () { AD.loading = false; });
    },
    play: function (from) {
      AD.stop(); var c = window.__pcAudio; if (!c || !AD.buf || !soundOn() || (MUS() && !MUS().on()) || from >= AD.buf.duration) return; // the Music button and Sound both have their say
      try { if (c.state === 'suspended') c.resume(); } catch (e) {}
      var g0 = c.createGain(), t0 = c.currentTime + 0.05; g0.connect(c.destination);
      // a short fade in (picking the song up partway would otherwise start mid-wave, with a click)
      g0.gain.value = 0.0001; g0.gain.setValueAtTime(0.0001, t0); g0.gain.linearRampToValueAtTime(0.9, t0 + (from > 0.05 ? 0.25 : 0.02));
      var src = c.createBufferSource(); src.buffer = AD.buf; src.connect(g0); src.start(t0, Math.max(0, from || 0));
      AD.src = src; AD.gain = g0; AD.songAt = t0 - Math.max(0, from || 0);
    },
    // a quick fade out before it stops, never a hard cut
    stop: function () {
      if (AD.src) {
        var c = window.__pcAudio, s0 = AD.src, g0 = AD.gain;
        try { var t = c.currentTime; g0.gain.cancelScheduledValues(t); g0.gain.setValueAtTime(g0.gain.value, t); g0.gain.linearRampToValueAtTime(0.0001, t + 0.12); s0.stop(t + 0.14); } catch (e) { try { s0.stop(); } catch (e2) {} }
        setTimeout(function () { try { g0.disconnect(); } catch (e) {} }, 300);
      }
      AD.src = null;
    },
    // a different outfit pair for every break: [Tidbit's, Sugarfoot's], drawn in each pal's own frame (over), plus capes
    fits: [
      { name: 'top hats', head: true, over: [function (g, A2, i) { var h = A2.headL(i); ADfit.topHat(g, h, '#8A5CD0'); }, function (g, A2, i) { var h = A2.headL(i); ADfit.topHat(g, h, '#F0739F'); }] },
      { name: 'sunglasses and star headbands', head: true, over: [function (g, A2, i) { var h = A2.headL(i); ADfit.shades(g, h); ADfit.stars(g, h, A2.now, '#A57BE6'); }, function (g, A2, i) { var h = A2.headL(i); ADfit.shades(g, h); ADfit.stars(g, h, A2.now, '#F7A8C2'); }] },
      { name: 'superstar capes', head: true, cape: ['#8A5CD0', '#F0739F'], over: [function (g, A2, i) { ADfit.stars(g, A2.headL(i), A2.now, '#FFFFFF'); }, function (g, A2, i) { ADfit.stars(g, A2.headL(i), A2.now, '#FFFFFF'); }] },
      { name: 'sparkly vests', over: [function (g, A2, i) { ADfit.vest(g, A2.headL(i), '#7C4FC0', A2.now, i); }, function (g, A2, i) { ADfit.vest(g, A2.headL(i), '#F0739F', A2.now, i); }] },
      { name: 'band hats', head: true, over: [function (g, A2, i) { ADfit.shako(g, A2.headL(i), '#6A3FB0'); }, function (g, A2, i) { ADfit.shako(g, A2.headL(i), '#E25A8E'); }] },
      { name: 'crowns and capes', head: true, cape: ['#7C4FC0', '#F0739F'], over: [function (g, A2, i) { var h = A2.headL(i); A2.U.crown(g, h.x - 1, h.y - 9, 0.75); }, function (g, A2, i) { var h = A2.headL(i); A2.U.crown(g, h.x - 1, h.y - 9, 0.75); }] },
      { name: 'flower crowns', head: true, over: [function (g, A2, i) { ADfit.flowers(g, A2.headL(i), ['#B79CEB', '#8A5CD0', '#FFFFFF']); }, function (g, A2, i) { ADfit.flowers(g, A2.headL(i), ['#F7A8C2', '#F0739F', '#FFFFFF']); }] }
    ], fit: -1,
    begin: function () { var n = AD.fits.length; AD.fit = AD.forceFit != null ? AD.forceFit % n : AD.fit < 0 ? Math.floor(Math.random() * n) : (AD.fit + 1 + Math.floor(Math.random() * (n - 1))) % n; AD.on = true; if (MUS()) MUS().pause(); if (AMB() && AMB().duck) AMB().duck(true); AD.play(0); },
    end: function () { AD.on = false; AD.stop(); if (AMB() && AMB().duck) AMB().duck(false); if (MUS() && isOpen) MUS().resume(); if (capPunch) capPunch.textContent = ''; },
    run: function (A, T, S) {
      var st = A.probe ? 0 : AD.songT(), beat = 0.47, k = SPEED; // about 128 beats a minute; k turns real time into the pal cam's clock
      if (A.once(1)) AD.begin();
      // into place, side by side, facing the viewer a little
      A.walk(T, T.x, A.cx - 58, 0, 1100); A.walk(S, S.x, A.cx + 58, 0, 1300);
      if (A.t > 1300) { T.x = A.cx - 58; S.x = A.cx + 58; T.face = 1; S.face = -1; T.pose = S.pose = 'wiggle'; T.wag = S.wag = 3; }
      // dressed up for the show
      var fit = AD.fits[AD.fit < 0 ? 0 : AD.fit];
      if (A.t > 300) { T.over = fit.over[0]; S.over = fit.over[1]; T.hat = S.hat = !!fit.head; if (fit.cape) { T.cape = fit.cape[0]; S.cape = fit.cape[1]; T.capeFly = S.capeFly = true; } }
      // dancing all around the stage, in time with the song: places at moments in the song (offsets from the middle)
      if (A.t > 1300) {
        var fs = Math.min(1, (A.span - 12) / 96), kf = ADfit.keys, ki = 0;
        while (ki < kf.length - 2 && st >= kf[ki + 1][0]) ki++;
        var ka = kf[ki], kb = kf[ki + 1], kp = A.eio(A.clamp((st - ka[0]) / (kb[0] - ka[0]), 0, 1)), tx0 = A.mix(ka[1], kb[1], kp), sx0 = A.mix(ka[2], kb[2], kp);
        var tmv = Math.abs(kb[1] - ka[1]) > 4 && kp > 0.02 && kp < 0.98, smv = Math.abs(kb[2] - ka[2]) > 4 && kp > 0.02 && kp < 0.98;
        var env = function (a, b) { return A.clamp((st - a) / 0.5, 0, 1) * A.clamp((b - st) / 0.5, 0, 1); };
        // Tidbit's zoom-zoom, side to side, in her verse
        var zz = env(13.25, 16.2), zo = Math.sin((st - 13.25) * Math.PI * 2 / 1.88) * 34 * zz;
        // in the chorus they sway across the stage together
        var sw = (env(30.6, 41.3) + env(46, 49.5)) * Math.sin((st - 30.3) * Math.PI / (beat * 4)) * 30;
        T.x = A.cx + (tx0 + zo + sw) * fs; S.x = A.cx + (sx0 + sw) * fs;
        if (tmv) { T.pose = 'run'; T.face = kb[1] > ka[1] ? 1 : -1; }
        if (smv) { S.pose = 'run'; S.face = kb[2] > ka[2] ? 1 : -1; }
        if (zz > 0.3) { T.pose = 'run'; T.face = Math.cos((st - 13.25) * Math.PI * 2 / 1.88) >= 0 ? 1 : -1; }
        // "every frequency an adventure": round and round each other
        var ci = env(41.5, 45.9); if (ci > 0) { var ca = (st - 41.41) / 4.55 * Math.PI * 4, cr = (24 + 18 * ci) * fs; T.x = A.cx - cr * Math.cos(ca); S.x = A.cx + cr * Math.cos(ca); T.dy = -3 - 7 * Math.sin(ca) * ci; S.dy = 3 + 7 * Math.sin(ca) * ci; T.z = Math.sin(ca) < 0 ? 2 : 0; S.z = 1; T.face = Math.sin(ca) >= 0 ? 1 : -1; S.face = -T.face; T.pose = S.pose = 'run'; }
        if (!tmv && !smv && zz < 0.3 && ci <= 0) { T.face = T.x <= S.x ? 1 : -1; S.face = -T.face; }
      }
      if (A.t > 1300 && st > 0 && st < 51.5) {
        var bi = Math.floor(st / beat), inB = (st % beat) / beat, chorus = st > 30.3 && st < 51.5, verseT = st > 8.7 && st < 16.4, verseS = st > 16.4 && st < 24.2;
        // each pal bounces on the beat; the one singing bounces higher, and in the chorus they both go for it
        var hT = chorus ? 9 : verseT ? 11 : 4, hS = chorus ? 9 : verseS ? 11 : 4;
        T.lift += hT * Math.max(0, Math.sin(Math.PI * inB)); S.lift += hS * Math.max(0, Math.sin(Math.PI * ((inB + 0.5) % 1)));
        T.tilt = 0.12 * Math.sin(st * 6.7); S.tilt = -0.12 * Math.sin(st * 6.7 + 1);
        // a spin at the end of every four bars of the chorus, and a big jump on "Frequency Buddies!"
        if (chorus && bi % 16 === 15) { T.face = Math.cos(Math.PI * 2 * inB); S.face = -Math.cos(Math.PI * 2 * inB); }
        if ((st > 30.5 && st < 31.4) || (st > 39.1 && st < 40) || (st > 49.6 && st < 50.6)) { T.lift += 10; S.lift += 10; }
        if (A.tick(940 * k, 30500 * k, 51000 * k) && !A.probe) A.burst(A.cx, A.G - 120, 4, 'note');
        if (!A.probe && capMain) { var line = ''; AD.lyrics.forEach(function (l) { if (st >= l[0] - 0.15) line = '♪ ' + l[2] + ' ♪'; }); if (line && capMain.textContent !== line) capMain.textContent = line; }
        // a little note over whoever's singing
        var cl = null; AD.lyrics.forEach(function (l) { if (st >= l[0] - 0.15) cl = l; });
        if (cl && !A.probe) { if (cl[1] !== 'sugarfoot') A.say(T, '♪', A.t, A.t + 60); if (cl[1] !== 'tidbit') A.say(S, '♪', A.t, A.t + 60); }
      }
      // the end card
      if (st >= 51.5 || A.t > 52500 * k) {
        T.pose = S.pose = 'sit'; T.wag = S.wag = 2; T.face = T.x <= S.x ? 1 : -1; S.face = -T.face;
        if (A.once(Math.round(52000 * k))) A.burst(A.cx, A.G - 130, 14, 'confetti', { speed: 0.14, spread: 3 });
        if (!A.probe && capMain && capMain.textContent.indexOf('Frequency Buddies:') !== 0) { capMain.textContent = 'Frequency Buddies: eight cartoon adventures with Tidbit and Sugarfoot'; capPunch.textContent = 'Watch them free at spreadloveandacceptance.com'; }
        A.say(T, 'Watch with us!', 52600 * k, 55200 * k); A.say(S, 'See you there!', 55400 * k, 58400 * k); // one at a time, so they never overlap on a narrow screen
      }
    },
    back: function (g, A) {
      var U2 = A.U, st = A.probe ? 0 : AD.songT(), w = Math.min(300, A.W * 0.8), x = A.cx - w / 2, y = Math.max(16, A.G - 250), h = 74;
      // a stage glow, two spotlights swaying to the music, and the marquee sign with chasing bulbs
      g.save();
      ADfit.stage(g, A, st);
      var gl = g.createRadialGradient(A.cx, A.G, 10, A.cx, A.G, 260); gl.addColorStop(0, 'rgba(255,228,160,.35)'); gl.addColorStop(1, 'rgba(255,228,160,0)'); g.fillStyle = gl; g.fillRect(A.cx - 280, A.G - 260, 560, 300);
      [-1, 1].forEach(function (sd) {
        var ax = A.cx + sd * (w / 2 + 30), sw = Math.sin(st * 1.3 + (sd > 0 ? 1.4 : 0)) * 40, tx = A.cx + sd * 58 + sw;
        var bm = g.createLinearGradient(ax, y, tx, A.G); bm.addColorStop(0, 'rgba(255,248,214,.32)'); bm.addColorStop(1, 'rgba(255,248,214,0)');
        g.fillStyle = bm; g.beginPath(); g.moveTo(ax - 6, y - 6); g.lineTo(ax + 6, y - 6); g.lineTo(tx + 34, A.G + 4); g.lineTo(tx - 34, A.G + 4); g.closePath(); g.fill();
      });
      U2.rr(g, x - 4, y - 4, w + 8, h + 8, 14, '#3C2A5A'); U2.rr(g, x, y, w, h, 11, '#5B3F8C');
      var n = 22, on = Math.floor(st / 0.24);
      for (var i = 0; i < n; i++) { var bx = x + 8 + i * (w - 16) / (n - 1); U2.circle(g, bx, y + 7, 3, (i + on) % 3 ? '#FFE9A8' : '#F28AA8'); U2.circle(g, bx, y + h - 7, 3, (i + on) % 3 === 1 ? '#FFE9A8' : '#7FB8F0'); }
      U2.text(g, st >= 51.5 ? 'WATCH THE EPISODES' : 'COMMERCIAL BREAK', A.cx, y + 25, 10, '#F7C98B', '700');
      U2.text(g, 'Frequency Buddies', A.cx, y + 48, 21, '#FFF6E6', '700');
      g.restore();
    },
    front: function (g, A) { ADfit.crowd(g, A, A.probe ? 0 : AD.songT()); }
  };
  // the commercial break's show: the stage, the crowd, the outfits and the dance (pure drawing, no state)
  var ADfit = {
    // [song seconds, Tidbit's place, Sugarfoot's place] (offsets from the middle of the stage)
    keys: [[0, -58, 58], [8.5, -58, 58], [9.4, -14, 84], [16.1, -14, 84], [17.1, -84, 14], [24.0, -84, 14], [25.6, 72, -72], [27.0, 72, -72], [28.6, -24, 24], [41.0, -24, 24], [46.2, -24, 24], [51.5, -24, 24], [52.8, -58, 58], [999, -58, 58]],
    topHat: function (g, h, band) { g.save(); g.translate(h.x - 1, h.y - 8); g.rotate(-0.12); g.scale(0.62, 0.62); U.rr(g, -9, -17, 18, 17, 2, '#2C2638'); U.rr(g, -14, -2.5, 28, 4.5, 2, '#2C2638'); U.rr(g, -9, -6.5, 18, 3.5, 0, band); U.ell(g, -4, -12, 1.6, 4, 'rgba(255,255,255,.18)'); g.restore(); },
    bow: function (g, h, col) { var x = h.x - 5, y = h.y + 13; g.fillStyle = col; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 5, y - 3.4); g.lineTo(x - 5, y + 3.4); g.closePath(); g.fill(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 5, y - 3.4); g.lineTo(x + 5, y + 3.4); g.closePath(); g.fill(); U.circle(g, x, y, 1.6, col); },
    shades: function (g, h) { U.rr(g, h.x + 1, h.y - 4, 7, 4, 2, '#2C2638'); U.rr(g, h.x + 9, h.y - 4, 5, 4, 2, '#2C2638'); U.line(g, h.x - 4, h.y - 3, h.x + 1, h.y - 3, '#2C2638', 1); U.circle(g, h.x + 3, h.y - 3.4, 0.8, 'rgba(255,255,255,.7)'); },
    stars: function (g, h, t, col) { g.strokeStyle = '#2C2638'; g.lineWidth = 1; for (var k = -1; k <= 1; k += 2) { var bx = h.x - 2 + k * 5 + Math.sin(t / 180 + k) * 1.5, by = h.y - 22; g.beginPath(); g.moveTo(h.x - 2 + k * 3, h.y - 10); g.lineTo(bx, by); g.stroke(); U.star(g, bx, by, 3.4, col, t / 600); } },
    vest: function (g, h, col, t, i) {
      // painted pups: the vest is painted onto her body (as in the music video), so it fits her shape in every frame
      var P = window.TOLPups;
      if (i != null && P && P.painted && P.fitBody && P.headPos) {
        var L = P.looks[LOOKS[i]], r = R[i];
        P.fitBody(g, L, function (o) {
          var hp = P.headPos(L, r.pose, r.ph), fx = hp.x >= 0 ? 1 : -1, RR = Math.max(40, Math.abs(hp.y) * 1.6), chestX = hp.x * 0.62;
          o.fillStyle = col; o.fillRect(-RR * 1.5, hp.y * 2, RR * 3, RR * 2.2);
          for (var k = 0; k < 40; k++) { var a = t / 330 + k * 1.7; U.star(o, -RR + (k % 8) * RR / 4 + (Math.floor(k / 8) % 2) * RR / 8, hp.y * 1.1 + Math.floor(k / 8) * RR / 6, 1.3 + 0.8 * Math.max(0, Math.sin(a)), '#FFF6C9', a * 0.3); }
          U.line(o, chestX - fx * 3, hp.y, chestX - fx * 3, RR, '#F6CB4C', 1.8);   // the gold edge of the vest
        });
        return;
      } var x = h.x - 12, y = h.y + 17; U.ell(g, x, y, 9, 7, col); U.ell(g, x + 4, y - 1, 3, 5, 'rgba(255,255,255,.25)'); for (var k = 0; k < 4; k++) { var a = t / 250 + k * 1.7; U.star(g, x - 5 + k * 3.4, y - 2 + (k % 2) * 4, 1.2 + 0.6 * Math.max(0, Math.sin(a)), '#FFF6C9', a); } },
    shako: function (g, h, col) { var x = h.x - 1, y = h.y - 8; U.rr(g, x - 6, y - 14, 12, 14, 2, col); U.rr(g, x - 7, y - 2, 14, 3, 1, '#2C2638'); U.rr(g, x - 6, y - 9, 12, 2, 0, '#F6CB4C'); U.ell(g, x, y - 18, 2.4, 5, '#FFFFFF'); },
    flowers: function (g, h, cols) { for (var k = 0; k < 5; k++) { var x = h.x - 9 + k * 4.4, y = h.y - 10 - Math.sin(k / 4 * Math.PI) * 3; U.circle(g, x, y, 2.4, cols[k % cols.length]); U.circle(g, x, y, 0.9, '#F8D76A'); } },
    stage: function (g, A, st) {
      var L = -200, R2 = A.W + 200, top = -60, fl = A.G - 10;
      // the backdrop: a deep, starry curtain wall
      var bd = g.createLinearGradient(0, 0, 0, fl); bd.addColorStop(0, '#20163A'); bd.addColorStop(1, '#3D2A63'); g.fillStyle = bd; g.fillRect(L, top, R2 - L, fl - top + 2);
      for (var k = 0; k < 26; k++) { var sx = (k * 97.3) % (A.W + 40) - 20, sy = 20 + (k * 53.7) % (fl - 60), tw = 0.4 + 0.4 * Math.sin(st * 2.2 + k); U.star(g, sx, sy, 1.4 + tw, 'rgba(255,240,200,' + (0.25 + 0.3 * tw).toFixed(2) + ')'); }
      // red curtains swagged at the sides, with a scalloped valance along the top
      [-1, 1].forEach(function (sd) {
        var ex = sd < 0 ? -210 : A.W + 210, inner = A.cx + sd * Math.max(A.span + 16, A.W * 0.5 - 34);
        g.fillStyle = '#9E2F48'; g.beginPath(); g.moveTo(ex, top); g.lineTo(inner, top); g.quadraticCurveTo(inner - sd * 6, fl * 0.55, inner + sd * 18, fl * 0.62); g.quadraticCurveTo(inner + sd * 4, fl * 0.8, inner + sd * 14, fl + 2); g.lineTo(ex, fl + 2); g.closePath(); g.fill();
        for (var f = 1; f < 4; f++) U.line(g, inner + sd * f * 9, 0, inner + sd * (f * 9 + 8), fl, 'rgba(60,10,30,.28)', 2);
      });
      for (var v = 0; v * 28 < A.W + 28; v++) { U.circle(g, v * 28, 2, 16, '#B23B57'); } g.fillStyle = '#B23B57'; g.fillRect(L, top, R2 - L, 2 - top);
      // the raised stage: wooden floor, a front edge and footlights
      U.rr(g, L, fl, R2 - L, 14, 0, '#9B6B45'); for (var p = 0; p < 14; p++) U.line(g, A.cx + (p - 7) * 40, fl, A.cx + (p - 7) * 52, fl + 14, 'rgba(60,35,20,.25)', 1);
      U.rr(g, L, fl + 13, R2 - L, 3, 0, '#C9A77A'); U.rr(g, L, fl + 16, R2 - L, 90, 0, '#4A2E2A');
      var nb = Math.max(6, Math.round(A.W / 34));
      for (var b = 0; b < nb; b++) { var bx2 = (b + 0.5) * A.W / nb, on = 0.75 + 0.25 * Math.sin(st * 6 + b); var gl = g.createRadialGradient(bx2, fl + 18, 1, bx2, fl + 18, 14); gl.addColorStop(0, 'rgba(255,230,160,' + (0.55 * on).toFixed(2) + ')'); gl.addColorStop(1, 'rgba(255,230,160,0)'); g.fillStyle = gl; g.fillRect(bx2 - 14, fl + 4, 28, 28); U.circle(g, bx2, fl + 18, 2.4, '#FFF1C2'); }
    },
    crowd: function (g, A, st) {
      var beat = 0.47, chorus = st > 30.3 && st < 51.5, end = st >= 51.5 || A.t > 52500 * SPEED, cols = ['#2B2140', '#35294F', '#3F3060', '#2F2547', '#46356A'], glowC = ['#7FE0F7', '#F7A8C2', '#F8D76A', '#8FD694'];
      var n = Math.min(36, Math.max(18, Math.round(A.W / 15))), hit = Math.floor(st / beat);
      g.save();
      for (var i = 0; i < n; i++) {
        var row = i % 2, x = (i + 0.5) * A.W / n * 1.0 + (row ? 6 : -6), y = A.G + (row ? 50 : 36), c = cols[(i * 7) % cols.length];
        var ph = ((st / beat) + (i % 4) * 0.25) % 1, bob = (chorus || end ? 4 : 2) * Math.abs(Math.sin(Math.PI * ph)) * (st > 0.5 ? 1 : 0);
        var wave = end || (chorus && (i * 5 + Math.floor(hit / 8)) % 3 === 0), hy = y - 14 - bob;
        if (wave) { var sway = Math.sin(st * 4 + i) * 4, ax = x + 7 + sway, ay = hy - 16, stick = !end && i % 2 === 0;
          U.line(g, x + 5, y - 6 - bob, ax, ay, c, 3.4);
          if (stick) { var gc = glowC[i % glowC.length]; U.line(g, ax, ay, ax + sway * 0.6, ay - 10, gc, 2.4); U.circle(g, ax + sway * 0.6, ay - 10, 4, 'rgba(255,255,255,.25)'); } else U.circle(g, ax, ay, 2.6, c); }
        U.ell(g, x, y - bob * 0.5, 11, 9, c); U.circle(g, x, hy, 7, c); U.circle(g, x - 2, hy - 2, 2.4, 'rgba(255,255,255,.06)');
      }
      g.restore();
    }
  };
  function adDue(a) {
    if (!a || a.interlude || a === AD || MB.prev || setting.id === 'theater' || !soundOn()) return false;
    if (stats.acts < 4) return false;
    AD.load(); if (!AD.buf) return false; // the song is fetched the first time it might be needed, and the break waits until it's here
    if (clock - AD.last < 20 * 60000) return false; // a break now and then, not every few minutes
    return Math.random() < 0.08;
  }
  var MB = { prev: null, last: 0 }, wantPlace = false;
  // the local time in the top corner, like a real camera's timestamp
  var timeEl = null;
  // the real weather where you are: asked for once (your phone or browser asks you first), kept only on this device as a rounded spot, read from Open-Meteo
  var WX = null, wxEl = null, wxKey = 'tol-pc-wx', wxBusy = false;
  function wxKind(c) { return c === 0 ? ['clear', 'Clear', '☀️'] : c <= 2 ? ['clouds', 'Partly cloudy', '⛅'] : c === 3 ? ['clouds', 'Cloudy', '☁️'] : c <= 48 ? ['clouds', 'Foggy', '🌫️'] : c <= 57 ? ['rain', 'Drizzle', '🌦️'] : c <= 67 ? ['rain', 'Rain', '🌧️'] : c <= 77 ? ['snow', 'Snow', '❄️'] : c <= 82 ? ['rain', 'Showers', '🌦️'] : c <= 86 ? ['snow', 'Snow showers', '🌨️'] : ['storm', 'Thunderstorm', '⛈️']; }
  function wxShow() {
    if (!wxEl) return;
    if (!WX) { wxEl.textContent = '📍 Allow location for weather'; wxEl.classList.remove('is-set'); return; }
    wxEl.textContent = WX.icon + ' ' + WX.deg + '° ' + WX.text; wxEl.classList.add('is-set'); wxEl.setAttribute('aria-label', WX.deg + ' degrees, ' + WX.text + '. Tap to stop using your location.'); wxEl.title = 'Weather where you are right now. Tap to stop using your location.';
  }
  function wxApply(d) { WX = d; wxShow(); ambient = []; }
  function wxFetch(lat, lon) {
    if (wxBusy || !window.fetch) return; wxBusy = true;
    var f = /^en-US/i.test(navigator.language || '') ? 'fahrenheit' : 'celsius';
    fetch('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon + '&current=temperature_2m,weather_code&timezone=auto&temperature_unit=' + f).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      wxBusy = false; if (!j || !j.current) return; var k = wxKind(j.current.weather_code);
      var d = { kind: k[0], text: k[1], icon: k[2], deg: Math.round(j.current.temperature_2m), tz: j.timezone || '' };
      try { localStorage.setItem(wxKey, JSON.stringify({ lat: lat, lon: lon, at: Date.now(), d: d })); } catch (e) {}
      var fresh = !WX; wxApply(d); if (fresh && typeof castWx === 'function') castWx();
    }).catch(function () { wxBusy = false; });
  }
  function wxStart(ask) {
    var c = null; try { c = JSON.parse(localStorage.getItem(wxKey) || 'null'); } catch (e) {}
    if (c && c.d) { if (!WX) wxApply(c.d); if (Date.now() - c.at > 20 * 60 * 1000) wxFetch(c.lat, c.lon); return; }
    if (c && isFinite(c.lat) && isFinite(c.lon)) { wxFetch(c.lat, c.lon); return; } // a spot kept without a reading yet (shared for the TV)
    if (!ask || !navigator.geolocation) return;
    if (wxEl) wxEl.textContent = '📍 Finding the weather…';
    navigator.geolocation.getCurrentPosition(function (pos) { wxFetch(Math.round(pos.coords.latitude * 10) / 10, Math.round(pos.coords.longitude * 10) / 10); }, function () { if (wxEl) wxEl.textContent = '📍 Location was not shared. Tap to try again'; }, { timeout: 8000, maximumAge: 3600000 });
  }
  // the hour where you are: your own time zone when the location is on (a TV may not know it), else this device's clock
  function localHour() { if (window.TOLCamLoc && TOLCamLoc.spot()) return TOLCamLoc.hour(); var n = new Date(); return n.getHours() + n.getMinutes() / 60; }
  function showTime() {
    if (!timeEl || !isOpen) return;
    try { timeEl.textContent = window.TOLCamLoc && TOLCamLoc.spot() ? TOLCamLoc.time() : new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) { timeEl.textContent = ''; }   // with the location on: your own time zone, even on a TV
  }
  function whereText() { var ph = phaseOf(hour); return 'Pal cam · ' + (EVENT && EVENT.special ? EVENT.name + ' · ' : '') + ph.charAt(0).toUpperCase() + ph.slice(1) + ' at ' + setting.name; }
  function toSetting(st) {
    setting = st; bgKey = ''; ambient = []; if (whereEl) whereEl.textContent = whereText();
    if (MUS()) MUS().scene(setting.id, hour); syncMusBtn(); ambSync();
  }
  function movieBreakDue(a) {
    if (!BYID[MOVIE.id] || !a || a.interlude || MB.prev || setting.id === 'theater') return false;
    var th = SETTINGS.filter(function (x) { return x.id === 'theater'; })[0]; if (!th) return false;
    if (stats.acts < 5 || clock - MB.last < 5 * 60000) return false;
    return Math.random() < 0.16;
  }
  function finishAct() {
    var a = cur && cur.act, next = null, combo = false;
    if (a === AD) { AD.end(); AD.last = clock; }
    if (a === MOVIE && MB.prev) { var back = MB.prev; MB.prev = null; MB.last = clock; toSetting(back); } // the movie's over: back outside
    else if (wantPlace && !MB.prev) { // time for a new place: the pals just go there, and the music and sounds carry on
      wantPlace = false; var ns = pickSetting();
      if (ns && ns.id !== setting.id && ns.id !== 'theater') { hour = localHour(); toSetting(ns); }
    }
    else if (adDue(a)) { AD.last = clock; AD.dur = 58500 * SPEED; startTravel(AD, {}); return; }
    else if (movieBreakDue(a)) {
      MB.prev = setting; MB.last = clock; TH.clip = null; // a fresh, random movie each time
      toSetting(SETTINGS.filter(function (x) { return x.id === 'theater'; })[0]);
      startTravel(BYID[MOVIE.id], {}); return;
    }
    if (a && a.interlude && pendingNext) { var pn = pendingNext; pendingNext = null; startTravel(pn, {}); return; }
    if (a && COMBOS[a.id] && Math.random() < 0.6) { var b = BYID[COMBOS[a.id]]; if (fits(b) && b.id !== a.id) { next = b; removeFromBag(b.id); combo = true; } }
    // a story carries on: once one has begun, its next part comes along after a few other moments
    if (!next && stats.acts > 3 && (storyPlayed === false || stats.acts - storyPlayed >= 5) && Math.random() < (mem.storyArc ? 0.4 : 0.12)) { var sp2 = nextStoryPart(); if (sp2) { next = sp2; storyPlayed = stats.acts; } }
    if (!next) { combo = comboLeft > 0 || Math.random() < 0.2; next = pickNext(); }
    comboLeft = combo && comboLeft <= 0 ? 1 : 0;
    // sometimes a little personality moment in between (never inside a combo, never twice running)
    if (!combo && a && !a.interlude && INTER.length && Math.random() < 0.3) {
      // the little in-between moments are spread out: none of the last few comes back yet
      var pool = INTER.filter(function (x) { return x.id !== lastInter && recentInter.indexOf(x.id) < 0 && fits(x); });
      if (!pool.length) pool = INTER.filter(function (x) { return x.id !== lastInter && fits(x); });
      if (pool.length) { var it = pool[Math.floor(Math.random() * pool.length)]; lastInter = it.id; recentInter.push(it.id); if (recentInter.length > Math.min(6, INTER.length - 1)) recentInter.shift(); pendingNext = next; startTravel(it, {}); return; }
    }
    pendingNext = null;
    startTravel(next, { combo: combo });
  }
  function recover(why) {
    stats.recovers++;
    for (var i = 0; i < 2; i++) { var r = R[i]; if (!fin(r.x) || !fin(r.lift) || !fin(r.rot) || !fin(r.face) || !fin(r.sx) || !fin(r.sy) || !fin(r.scale)) R[i] = renderDefaults(i); }
    trick = null; outTime = 0;
    var next = takeFromBag();
    startTravel(next, {});
    return why;
  }

  // ---------- caption, badge and today's tally ----------
  function setCaption(act, opt) {
    if (!capEl) return;
    var txt = act.cap;
    var arc = act.story ? STORIES.filter(function (a) { return a.id === act.story; })[0] : null, lbl = arc ? arc.name + ', part ' + act.part + ' of ' + arc.parts.length : '';
    capMain.textContent = (act.rare ? 'A special moment: ' : opt.combo ? 'Together: ' : opt.intro ? 'A little surprise: ' : '') + (lbl ? lbl + ': ' : '') + txt;
    capPunch.textContent = '';
    cv.setAttribute('aria-label', 'Tidbit and Sugarfoot in ' + setting.name + ': ' + txt);
    // narration stays quiet while it plays on its own; it speaks up only when the viewer asks for something
    if (opt.user && liveEl) liveEl.textContent = capMain.textContent;
    badge.hidden = !opt.combo && !opt.intro && !act.rare && !arc && !act.event; badge.textContent = act.rare ? 'A special moment' : arc ? 'Story ' + act.part + '/' + arc.parts.length : act.event && EVENT ? EVENT.name : opt.combo ? 'Together' : 'A little surprise';
    if (act.rare) burst(cx(), 80, 14, 'star', { spread: TAU0, speed: 0.1 });
    if (!badge.hidden) { badge.classList.remove('is-pop'); void badge.offsetWidth; badge.classList.add('is-pop'); }
  }
  var TAU0 = Math.PI * 2;
  function countSeen(act) {
    if (act.story) { mem.story = mem.story || {}; mem.story[act.story] = Math.max(mem.story[act.story] || 0, act.part); mem.storyArc = act.story; }
    if (!mem.day || mem.day !== todayKey()) { mem.day = todayKey(); mem.seen = {}; }
    mem.seen = mem.seen || {}; var isNew = !mem.seen[act.id]; mem.seen[act.id] = (mem.seen[act.id] || 0) + 1; persist(); renderTally(isNew ? act.id : null);
  }
  function renderTally(newId) {
    if (!chips) return;
    if (!mem.day || mem.day !== todayKey()) { mem.day = todayKey(); mem.seen = {}; }
    var seen = mem.seen || {}, ids = Object.keys(seen).filter(function (id) { return BYID[id]; });
    tallyN.textContent = ids.length; tallyTot.textContent = ACTS.length;
    var tsr = ov && ov.querySelector('.pc-tsr'); if (tsr) tsr.textContent = 'What they’ve done today: ' + ids.length + (ids.length === 1 ? ' activity' : ' activities') + ' of ' + ACTS.length;
    chips.innerHTML = '';
    ids.sort(function (a, b) { return ACTS.indexOf(BYID[a]) - ACTS.indexOf(BYID[b]); }).forEach(function (id) {
      var li = document.createElement('li'); li.textContent = (BYID[id].rare ? '\u2605 ' : '') + BYID[id].name + (seen[id] > 1 ? ' ×' + seen[id] : '');
      if (id === newId) li.className = 'is-new'; chips.appendChild(li);
    });
    if (!ids.length) { var li = document.createElement('li'); li.className = 'is-empty'; li.textContent = 'Nothing yet. Keep watching!'; chips.appendChild(li); }
    if (newId) { tallyN.classList.remove('is-pop'); void tallyN.offsetWidth; tallyN.classList.add('is-pop'); }
  }

  // ---------- one frame ----------
  var stepDepth = 0;
  function step(dt) {
    // never recurse more than a few times in one frame: if something keeps going wrong, try again next frame
    if (stepDepth > 4) return;
    stepDepth++;
    try { return stepInner(dt); } finally { stepDepth--; }
  }
  function stepInner(dt) {
    var sdt = dt * SPEED;
    clock += dt;
    if (trick) { trick.prevT = trick.t; trick.t += sdt; if (trick.t >= trick.dur) endTrick(); }
    var D, frozen = !!trick;
    if (outgoing) { outgoing.a -= dt / 450; if (outgoing.a <= 0) outgoing = null; }

    if (mode === 'act' && cur) {
      if (!frozen) { cur.prevT = cur.t; cur.t = Math.min(cur.t + sdt, cur.act.dur); if (cur.t >= cur.act.dur) cur.dwell = (cur.dwell || 0) + dt; }
      syncA(A); A.t = cur.t; A.prevT = frozen ? cur.t : cur.prevT; A.dur = cur.act.dur; A.k = clamp(cur.t / cur.act.dur, 0, 1); A.probe = false; A.fired = cur.fired;
      try { D = frameDogs(cur.act, A); } catch (e) { cur.act.broken = true; stats.errors++; if (window.console) console.warn('pal cam: ' + cur.act.id, e); recover('error'); return step(0); }
      cur.lastD = D;
      if (cur.act.punch && cur.t >= cur.act.punch[0] && !trick && capPunch.textContent !== cur.act.punch[1]) capPunch.textContent = cur.act.punch[1]; // a trick's name keeps the line while it plays
      if (!cur.counted && cur.t >= cur.act.dur * 0.55) { cur.counted = true; if (!cur.act.interlude) countSeen(cur.act); }
      if (cur.t >= cur.act.dur && (cur.dwell || 0) >= (cur.act.interlude ? DWELL * 0.5 : DWELL)) { finishAct(); return step(0); } // a little rest, then on to the next
      if ((cur.dwell || 0) > DWELL + 2500) { recover('overtime'); return step(0); } // watchdog (belt and braces)
    } else if (trav) {
      if (!frozen) trav.t += sdt;
      D = travelDogs(trav);
      if (trav.t >= trav.dur + 110) { var a = trav.act; trav = null; startAct(a); return step(0); }
      if (trav.t > trav.dur + 3000) { recover('travel'); return step(0); }
    } else { recover('idle'); return step(0); }

    if (trick) applyTrick(D);
    // watchdog: anything non-finite, or a pal far off stage, and they ease home and move on
    var sp = span(), c = cx(), bad = false, out = false;
    for (var i = 0; i < 2; i++) {
      var d = D[i];
      if (!fin(d.x) || !fin(d.lift) || !fin(d.rot) || !fin(d.face) || !fin(d.sx) || !fin(d.sy) || !fin(d.scale)) { bad = true; break; }
      if (d.x < c - sp - 30 || d.x > c + sp + 30 || d.lift > 200 || d.lift < -40) out = true;
      d.x = clamp(d.x, c - sp, c + sp); d.lift = clamp(d.lift, -12, 172); d.scale = clamp(d.scale, 0.2, 1.5);
    }
    if (bad) { stats.errors++; if (cur) cur.act.broken = true; recover('nan'); return step(0); }
    outTime = out ? outTime + dt : 0; stats.maxOut = Math.max(stats.maxOut, outTime);
    if (outTime > 350) { recover('bounds'); return step(0); }

    keepApart(D);
    idle(D, dt);
    smooth(D, dt);
    stepParts(dt * PACE);
    shake = Math.max(0, shake - dt * 0.02);
  }

  // ---------- heads never on top of each other ----------
  // When the pals face each other, each head reaches out in front of her middle (its centre about 18-22 units, the
  // snout another 19, times her drawn size), so their middles need that much room between them. Closer than that and
  // the heads would sit inside each other; at exactly that they touch noses, which is as close as any moment gets.
  // Pals passing each other (facing the same way), or one up in the air over the other, are left as they are.
  var REACH_X = { sit: 18, bow: 22, lie: 19 }, SNOUT = 19, TOUCH = 3;
  function reachOf(d) { return ((REACH_X[d.pose] || 21) + SNOUT) * S * d.scale * clamp(Math.abs(d.face), 0.15, 1) * (d.sx || 1); }
  function headY(d, i) { var p = d.pose, hy = p === 'sit' ? -38 : p === 'bow' ? -14 : p === 'lie' ? -19 : (LEAN[i] ? -33 : -30.5); return G + d.dy - d.lift + hy * S * d.scale * (d.sy || 1); }
  function keepApart(D) {
    var a = D[0], b = D[1]; if (!a || !b || a.hide || b.hide || a.alpha < 0.3 || b.alpha < 0.3) return;
    var dx = b.x - a.x, side = dx < 0 ? -1 : 1;
    if (sgn(a.face) !== side || sgn(b.face) !== -side) return;                    // not facing each other
    if (Math.abs(headY(a, 0) - headY(b, 1)) > 24 * S * Math.min(a.scale, b.scale)) return; // one head well above the other
    var need = reachOf(a) + reachOf(b) - TOUCH * S, have = Math.abs(dx); if (have >= need) return;
    var c = cx(), sp = span(), mid = clamp((a.x + b.x) / 2, c - sp + need / 2, c + sp - need / 2);
    a.x = mid - side * need / 2; b.x = mid + side * need / 2;
  }

  function travelDogs(tv) {
    var D = [dogDefaults(0), dogDefaults(1)];
    for (var i = 0; i < 2; i++) {
      var d = D[i], f = tv.from[i], to = tv.to[i], lag = i ? 110 : 0, p = clamp((tv.t - lag) / tv.dur, 0, 1), e = eio(p), dist = Math.abs(to.x - f.x);
      d.x = mix(f.x, to.x, e);
      d.lift = f.lift * (1 - eout(Math.min(1, p * 2.2)));
      if (dist > 20) { var hops = Math.max(1, Math.round(dist / 55)); d.lift += Math.abs(Math.sin(p * Math.PI * hops)) * (RM ? 4 : 8) * (1 - p * 0.3); }
      else d.lift += Math.sin(clamp((p - 0.2) / 0.6, 0, 1) * Math.PI) * (RM ? 6 : 12); // a ready-steady hop in place
      if (tv.cross && i === 1) d.lift += Math.sin(p * Math.PI) * 46; // leapfrog instead of walking through her pal
      d.pose = dist > 8 && p < 0.97 ? 'run' : to.pose === 'run' ? 'run' : p < 0.9 ? 'run' : to.pose;
      d.face = dist > 8 && p < 0.86 ? sgn(to.x - f.x) : to.face;
      d.dy = to.dy; d.scale = mix(1, to.scale, e); d.alpha = mix(1, to.alpha, e);
      d.wag = 1.6;
      if (tv.t < 320) { d.overPrev = lastOver[i]; d.underPrev = lastUnder[i]; d.capePrev = lastCape[i]; d.prevA = 1 - tv.t / 320; }
      if (tv.intro) { if (tv.t < 900 && !RM) d.lift += 0; }
    }
    if (tv.quip && tv.t > 120 && tv.t < 1150) bubbles.push({ who: tv.quip.who, text: tv.quip.text, p: tv.t - 120, rem: 1150 - tv.t, opt: {} });
    if (tv.intro) { if (tv.t < 700) { bubbles.push({ who: 0, text: '!', p: tv.t, rem: 700 - tv.t, opt: {} }); bubbles.push({ who: 1, text: '!', p: Math.max(0, tv.t - 80), rem: 700 - tv.t, opt: {} }); } }
    return D;
  }

  // ---------- tricks: tap a pal (or use her button) and she shows off, in her own style ----------
  var FALLBACK_TRICKS = [
    { id: 'spin', name: 'A happy spin', dur: 1100, run: function (A, d) { A.spin(d, 0, 1000, 2); d.pose = 'run'; d.ph = 0; d.lift += A.bump(0, 1000) * 10; } },
    { id: 'hop', name: 'Triple hop', dur: 1100, run: function (A, d) { A.hop(d, 0, 300, 20); A.hop(d, 360, 300, 20); A.hop(d, 720, 300, 20); } }
  ];
  var TRICKS = [FALLBACK_TRICKS, FALLBACK_TRICKS], trickBag = [[], []], lastTrick = [null, null], AT = makeA(), trickLog = [], punchKeep = '';
  function pickTrick(i, id) {
    var list = TRICKS[i], k;
    if (id) { for (k = 0; k < list.length; k++) if (list[k].id === id) return list[k]; }
    if (!trickBag[i].length) { trickBag[i] = shuffle(list.slice()); if (trickBag[i].length > 1 && trickBag[i][0] === lastTrick[i]) trickBag[i].push(trickBag[i].shift()); }
    return trickBag[i].shift();
  }
  function applyTrick(D) {
    var d = D[trick.i], o = D[1 - trick.i];
    syncA(AT); AT.t = trick.t; AT.prevT = trick.prevT; AT.dur = trick.dur; AT.k = clamp(trick.t / trick.dur, 0, 1); AT.probe = false; AT.fired = trick.fired;
    // the other pal looks over and wags hard
    o.face = sgn(d.x - o.x) || o.face; o.wag = 3;
    try { trick.def.run(AT, d, o, AT.k); }
    catch (e) { stats.errors++; if (window.console) console.warn('pal cam trick: ' + trick.def.id, e); endTrick(); return; }
    if (trick.react && trick.t > trick.dur * 0.55 && trick.t < trick.dur * 0.55 + 900) bubbles.push({ who: 1 - trick.i, text: trick.react, p: trick.t - trick.dur * 0.55, rem: trick.dur * 0.55 + 900 - trick.t, opt: {} });
  }
  function endTrick() { if (trick && capPunch && capPunch.textContent === trick.label) capPunch.textContent = punchKeep; trick = null; }
  function doTrick(i, id) {
    if (!isOpen || tuning || !R.length || (trick && trick.t < trick.dur * 0.85)) return false;
    if (trick) endTrick();
    var def = pickTrick(i, id); if (!def) return false;
    lastTrick[i] = def;
    var rl = QUIPS.react[1 - i];
    trick = { i: i, def: def, t: 0, prevT: -1, fired: {}, dur: def.dur || 1300, react: rl.length && Math.random() < 0.8 ? rl[Math.floor(Math.random() * rl.length)] : null };
    trick.label = NAMES[i] + '’s trick: ' + def.name + '!';
    if (capPunch) { punchKeep = capPunch.textContent; capPunch.textContent = trick.label; }
    if (liveEl) liveEl.textContent = trick.label;
    stats.tricks = (stats.tricks || 0) + 1; trickLog.push(i + ':' + def.id); if (trickLog.length > 400) trickLog.shift();
    var h = headPos(i); burst(h.x, h.y - 10, 4, 'heart'); burst(h.x, h.y - 6, 5, 'spark');
    if (SND()) SND().trick(i);
    return true;
  }

  function idle(D, dt) {
    for (var i = 0; i < 2; i++) {
      var d = D[i], r = R[i], P = PERS[i], o = D[1 - i];
      // blinks, curious head tilts and ear flicks on their own little timers, so they are never still
      if (clock > r.blinkAt + P.blink + 10) r.blinkAt = clock + 1800 + Math.random() * 3200;
      if (d.blink == null) d.blink = clock > r.blinkAt && clock < r.blinkAt + P.blink;
      if (clock > r.tiltAt + P.tiltDur) { r.tiltAt = clock + P.tilt[0] + Math.random() * (P.tilt[1] - P.tilt[0]); r.tiltDir = Math.random() < 0.5 ? -1 : 1; }
      var tq = clamp((clock - r.tiltAt) / P.tiltDur, 0, 1); d.tilt += (r.tiltDir || 1) * P.tiltAmp * Math.sin(tq * Math.PI);
      if (clock > r.flickAt + 260) r.flickAt = clock + P.flick[0] + Math.random() * (P.flick[1] - P.flick[0]);
      var fq = clamp((clock - r.flickAt) / 260, 0, 1); d.ear += Math.sin(fq * Math.PI * 2) * 0.28 * (1 - fq);
      d.wag *= P.wag;
      if (P.sniff) { // Tidbit: little sniffing nods, as if she's always onto something
        if (!r.sniffAt || clock > r.sniffAt + 700) r.sniffAt = clock + 3600 + Math.random() * 3600;
        var sq = clamp((clock - r.sniffAt) / 700, 0, 1); if (sq > 0 && sq < 1) { d.tilt += Math.abs(Math.sin(sq * Math.PI * 4)) * 0.14 * Math.sin(sq * Math.PI); d.ear += Math.sin(sq * Math.PI * 6) * 0.1; }
      }
      if (P.lean) { // Sugarfoot: when they sit side by side, she leans in toward her pal
        var want = d.pose === 'sit' && o.pose === 'sit' && !d.rot && d.pivot === 'center' && !d.lift && Math.abs(o.x - d.x) < 100 && sgn(d.face) === sgn(o.x - d.x) && !trick ? 1 : 0;
        r.lean = (r.lean || 0) + (want - (r.lean || 0)) * (1 - Math.exp(-dt / 500));
        if (want && r.lean > 0.01) { d.pivot = 'hind'; d.rot = 0.09 * r.lean; }
      }
      if (d.pose !== 'lie') d.sy *= 1 + (i ? 0.018 : 0.012) * Math.sin(clock / (i ? 560 : 380) + i * 1.7); // breathing: slow for Sugarfoot, quick for Tidbit
    }
  }

  function smooth(D, dt) {
    function ex(tau) { return 1 - Math.exp(-dt / tau); }
    var kx = ex(42), kf = ex(70), ks = ex(34), ka = ex(90);
    for (var i = 0; i < 2; i++) {
      var d = D[i], r = R[i], ox = r.x, ol = r.lift;
      r.x += (d.x - r.x) * kx; r.lift += (d.lift - r.lift) * kx;
      r.rot += angDiff(r.rot, d.rot) * kx; if (Math.abs(r.rot) > Math.PI * 2) r.rot = r.rot % (Math.PI * 2);
      r.face += (d.face - r.face) * kf; r.sx += (d.sx - r.sx) * ks; r.sy += (d.sy - r.sy) * ks; r.scale += (d.scale - r.scale) * ka;
      r.alpha += (d.alpha - r.alpha) * ka; r.tilt += (d.tilt - r.tilt) * kx; r.dy += (d.dy - r.dy) * ka; r.ear = d.ear;
      r.wagS += (d.wag - r.wagS) * ex(200); r.wph += dt * 0.0105 * r.wagS * (RM ? 0.6 : 1) * PACE;
      if (d.pose !== r.pose) { r.popT = clock; r.pose = d.pose; }
      // legs follow the ground covered, never a clock, and settle when she stops
      var moved = Math.abs(r.x - ox) + Math.abs(r.lift - ol) * 0.25;
      if (d.ph != null) r.ph = d.ph;
      else if (r.pose === 'run' && moved > dt * 0.004) r.ph += moved * 0.2 / (S * r.scale);
      else { var tgt = Math.round(r.ph / Math.PI) * Math.PI; r.ph += (tgt - r.ph) * ex(120); }
      r.blink = d.blink; r.pivot = d.pivot; r.cape = d.cape; r.capeFly = d.capeFly; r.under = d.under; r.over = d.over; r.noEar = d.noEar; r.hat = d.hat; r.z = d.z;
      r.overPrev = d.overPrev; r.underPrev = d.underPrev; r.capePrev = d.capePrev; r.prevA = d.prevA || 0; r.hide = d.hide;
    }
  }

  // ---------- drawing ----------
  function drawDog(i) {
    var r = R[i], P = window.TOLPups; if (!P || r.hide || r.alpha < 0.02) return;
    var sc = S * r.scale, baseY = G + r.dy, y = baseY - r.lift, f = r.face, fa = Math.abs(f) < 0.15 ? 0.15 : Math.abs(f), fs = sgn(f);
    var pq = clamp((clock - r.popT) / 200, 0, 1), pop = Math.sin(pq * Math.PI) * 0.07; // a small squash hides a change of pose
    g.save(); g.globalAlpha = r.alpha;
    var sh = clamp(1 - r.lift / 200, 0.3, 1);
    U.ell(g, r.x, baseY + 1, 20 * sc * sh, 3.8 * sc * sh, 'rgba(40,30,60,' + (0.16 * sh).toFixed(3) + ')');
    g.translate(r.x, y); g.scale(fs, 1);
    if (r.rot) { var px = r.pivot === 'hind' ? -12 * sc : 0, py = r.pivot === 'hind' ? 0 : -22 * sc; g.translate(px, py); g.rotate(r.rot); g.translate(-px, -py); }
    g.scale(fa * sc * r.sx * (1 + pop * 0.6), sc * r.sy * (1 - pop));
    var L = P.looks[LOOKS[i]];
    if (r.underPrev && r.prevA > 0) { g.save(); g.globalAlpha *= r.prevA; safeCall(r.underPrev, i); g.restore(); }
    if (r.under) safeCall(r.under, i);
    if (r.cape) P.cape(g, L, clock, r.cape, r.capeFly);
    else if (r.capePrev && r.prevA > 0) { g.save(); g.globalAlpha *= r.prevA; P.cape(g, L, clock, r.capePrev, false); g.restore(); }
    P.draw(g, L, r.pose, r.ph, Math.sin(r.wph) * (i ? 0.4 : 0.55), /* Sugarfoot's wag is gentler */ !!r.blink, clock, r.tilt, { ear: r.ear, noEar: r.noEar, hat: !!r.hat });
    var hl = A.headL(i); r.headM = g.getTransform().translate(hl.x, hl.y); // where her head is (for the test pages)
    if (r.over) safeCall(r.over, i);
    if (r.overPrev && r.prevA > 0) { g.save(); g.globalAlpha *= r.prevA; safeCall(r.overPrev, i); g.restore(); }
    g.restore();
  }
  function safeCall(fn, i) { try { g.save(); fn(g, A, i, clock); g.restore(); } catch (e) { g.restore(); stats.errors++; } }

  function drawBubbles() {
    var placed = [];   // where this frame's bubbles already are, so two never sit on top of each other
    for (var j = 0; j < bubbles.length; j++) {
      var b = bubbles[j], pos = typeof b.who === 'number' ? headPos(b.who) : b.who;
      if (b.p < 80 && typeof b.who === 'number' && SND()) SND().bubble(b.who, b.text);
      var pin = RM ? clamp(b.p / 200, 0, 1) : eback(clamp(b.p / 260, 0, 1)), fade = clamp(b.rem / 180, 0, 1), s = RM ? 1 : pin;
      if (s <= 0.01) continue;
      var txt = b.text, heart = txt === '<3', big = txt.length <= 2;
      g.save(); g.globalAlpha = fade * clamp(pin * 1.4, 0, 1);
      g.font = '700 ' + (big ? 16 : 12.5) + 'px Fraunces, Georgia, serif';
      var w = heart ? 26 : Math.max(24, g.measureText(txt).width + 14), h = 24;
      var bx = clamp(pos.x + (b.opt.dx || (pos.face || 1) * 8), w / 2 + 4, LW - w / 2 - 4), by = clamp(pos.y - 30 + (b.opt.dy || 0), h / 2 + 4, LH - 10);
      // if it would land on a bubble already drawn, stack it above (or below, if there's no room above) instead
      for (var tries = 0; tries < 4; tries++) {
        var hit = null;
        for (var q = 0; q < placed.length; q++) {
          var o = placed[q];
          if (Math.abs(bx - o.x) < (w + o.w) / 2 + 4 && Math.abs(by - o.y) < (h + o.h) / 2 + 4) { hit = o; break; }
        }
        if (!hit) break;
        var up = hit.y - (h + hit.h) / 2 - 6, down = hit.y + (h + hit.h) / 2 + 6;
        by = up >= h / 2 + 4 ? up : Math.min(down, LH - 10);
      }
      placed.push({ x: bx, y: by, w: w, h: h });
      g.translate(bx, by); g.scale(s, s);
      g.fillStyle = '#FFFDF8'; g.strokeStyle = 'rgba(92,74,134,.55)'; g.lineWidth = 1.2;
      g.beginPath(); if (g.roundRect) g.roundRect(-w / 2, -h / 2, w, h, 12); else g.rect(-w / 2, -h / 2, w, h); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-4, h / 2 - 1); g.lineTo(0, h / 2 + 7); g.lineTo(5, h / 2 - 1); g.closePath(); g.fill();
      if (heart) U.heart(g, 0, 1, 6.5, '#E4566E'); else U.text(g, txt, 0, 1, big ? 16 : 12.5, txt === '!' || txt === '!!' ? '#D0485F' : txt === '?' ? '#3E7FB0' : '#4E3F6B');
      g.restore();
    }
  }

  function resize() {
    if (!cv) return;
    var r = cv.parentNode.getBoundingClientRect();
    // TV sticks (Chromecast) draw at plain resolution
    DPR = window.__pcLite ? 1 : Math.min(2, window.devicePixelRatio || 1); CW = Math.max(200, Math.round(r.width)); CH = Math.max(180, Math.round(r.height));
    cv.width = Math.round(CW * DPR); cv.height = Math.round(CH * DPR); cv.style.width = CW + 'px'; cv.style.height = CH + 'px';
    // on the TV the captions sit over the bottom of the picture, so the stage keeps a strip of open ground below it
    // (nothing on the ground, a puddle or a pair of paws, ever hides behind the words)
    var foot = ov && ov.classList.contains('is-tv') ? 44 : 0;
    LW = clamp(CW / CH * (LH + foot), LW_MIN, LW_MAX); K = Math.min(CW / LW, CH / (LH + foot)); OX = (CW - LW * K) / 2; OY = foot ? 0 : (CH - LH * K) * 0.62;
    bgKey = ''; // the backdrop is redrawn to fit
  }
  function envBox() { return { x0: -OX / K - 4, x1: (CW - OX) / K + 4, y0: -OY / K - 4, y1: (CH - OY) / K + 4, dark: clamp(1 - skyAt(hour).light * 1.6, 0, 1), phase: phaseOf(hour), reduced: RM }; }
  function buildBg() {
    var key = CW + 'x' + CH + '@' + DPR + setting.id + Math.round(hour * 12);
    if (key === bgKey && bg) return; bgKey = key;
    bg = bg || document.createElement('canvas'); bg.width = cv.width; bg.height = cv.height;
    paintBg(bg.getContext('2d'), setting, hour, bg.width, bg.height, DPR * K, DPR * OX, DPR * OY, RM, null);
  }
  // paints a setting (sky, the place, the night tint, then anything that glows) into a 2D context of pw x ph
  // pixels, where one stage unit is s pixels and the stage's origin sits at (ox, oy). Shared by the cam and by
  // paintScene below (the Frequency Buddies player and the theater screen).
  function paintBg(b, st, hr, pw, ph, s, ox, oy, reduced, opt) {
    var sky = skyAt(hr);
    var env = { x0: -ox / s - 4, x1: (pw - ox) / s + 4, y0: -oy / s - 4, y1: (ph - oy) / s + 4, dark: clamp(1 - sky.light * 1.6, 0, 1), phase: phaseOf(hr), reduced: reduced };
    if (opt) { for (var ok in opt) if (Object.prototype.hasOwnProperty.call(opt, ok) && !(ok in env)) env[ok] = opt[ok]; }
    b.setTransform(s, 0, 0, s, ox, oy);
    var gr = b.createLinearGradient(0, env.y0, 0, G); gr.addColorStop(0, sky.top); gr.addColorStop(1, sky.bot);
    b.fillStyle = gr; b.fillRect(env.x0, env.y0, env.x1 - env.x0, env.y1 - env.y0);
    if (st.sky) { try { st.sky(b, env, sky); } catch (e) { stats.errors++; } }
    else {
    // stars and the moon at night, the sun by day, where the clock says they'd be
    if (env.dark > 0.1) { for (var i = 0; i < 70; i++) { var sx = env.x0 + rnd(i) * (env.x1 - env.x0), sy = env.y0 + rnd(i + 500) * (G - 70 - env.y0); U.circle(b, sx, sy, (i % 5 === 0 ? 1.3 : 0.8), 'rgba(255,250,230,' + (env.dark * (0.45 + (i % 3) * 0.2)).toFixed(2) + ')'); } }
    var h = hr, sunP = (h - 5.8) / (20.2 - 5.8);
    if (sunP > 0 && sunP < 1 && !(opt && opt.noSun)) { var sx2 = mix(env.x0 + 30, env.x1 - 30, sunP), sy2 = G - 50 - Math.sin(sunP * Math.PI) * 170;
      var sg = b.createRadialGradient(sx2, sy2, 4, sx2, sy2, 44); sg.addColorStop(0, 'rgba(255,248,210,.9)'); sg.addColorStop(1, 'rgba(255,240,190,0)'); b.fillStyle = sg; b.fillRect(sx2 - 44, sy2 - 44, 88, 88);
      U.circle(b, sx2, sy2, 15, sunP < 0.12 || sunP > 0.86 ? '#FFC98A' : '#FFE68A'); }
    var mh = h < 12 ? h + 24 : h, moonP = (mh - 19.5) / (30.5 - 19.5);
    if (moonP > 0 && moonP < 1 && !(opt && opt.noMoon)) { var mx = mix(env.x0 + 40, env.x1 - 40, moonP), my = G - 60 - Math.sin(moonP * Math.PI) * 160;
      U.circle(b, mx, my, 20, 'rgba(255,250,220,.12)');
      // tonight's real phase, worked out the same way as the Night Garden's moon (0 new, 0.5 full)
      var syn = 29.530588853, age = ((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 % syn + syn) % syn / syn, lit = age <= 0.5 ? age * 2 : (1 - age) * 2;
      b.save(); b.beginPath(); b.arc(mx, my, 12, 0, Math.PI * 2); b.clip(); b.fillStyle = '#FBF3D5'; b.fillRect(mx - 12, my - 12, 24, 24);
      b.fillStyle = sky.top; b.globalAlpha = 0.92; b.beginPath(); b.arc(mx + (age < 0.5 ? -1 : 1) * 12 * lit * 2, my, 12.3, 0, Math.PI * 2); b.fill(); b.restore(); }
    }
    // the setting, then dimmed for the hour, then anything that glows
    var lay = document.createElement('canvas'); lay.width = pw; lay.height = ph; var l = lay.getContext('2d');
    l.setTransform(s, 0, 0, s, ox, oy);
    try { st.draw(l, env); } catch (e) { stats.errors++; }
    var warm = phaseOf(hr) === 'golden hour' || phaseOf(hr) === 'dawn';
    l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'source-atop';
    var dim = st.indoor || st.dream ? 0.25 : 0.55; // rooms have their lamps on; dreams keep their own light
    if (env.dark > 0) { l.fillStyle = 'rgba(22,24,64,' + (env.dark * dim).toFixed(3) + ')'; l.fillRect(0, 0, lay.width, lay.height); }
    if (warm) { l.fillStyle = 'rgba(255,170,90,.12)'; l.fillRect(0, 0, lay.width, lay.height); }
    b.setTransform(1, 0, 0, 1, 0, 0); b.drawImage(lay, 0, 0);
    b.setTransform(s, 0, 0, s, ox, oy);
    if (st.lights) try { st.lights(b, env); } catch (e) { stats.errors++; }
    return env;
  }
  // the stage geometry for a canvas of w x h pixels, laid out exactly the way the cam lays itself out
  function geoFor(w, h, o) {
    o = o || {};
    var lw = clamp(w / h * LH, o.lwMin || LW_MIN, o.lwMax || LW_MAX), k = Math.min(w / lw, h / LH), ox = (w - lw * k) / 2, oy = (h - LH * k) * (o.oyRatio == null ? 0.62 : o.oyRatio);
    return { LW: lw, LH: LH, G: G, k: k, ox: ox, oy: oy, x0: -ox / k, x1: (w - ox) / k, y0: -oy / k, y1: (h - oy) / k };
  }
  function settingById(id) { for (var i = 0; i < SETTINGS.length; i++) if (SETTINGS[i].id === id) return SETTINGS[i]; return null; }
  function ambientStep(dt) {
    // drifting clouds by day, fireflies after dark, snow on the hill, leaves in autumn places
    var env = envBox(), dark = isDark(hour), want = [];
    if (!ambient.length) {
      if (!setting.indoor && !setting.dream) for (var i = 0; i < 3; i++) ambient.push({ k: 'cloud', x: mix(env.x0, env.x1, Math.random()), y: 30 + i * 28, s: 0.6 + Math.random() * 0.5, v: 0.004 + Math.random() * 0.004 });
      if (dark || setting.fireflies) for (var f = 0; f < (RM ? 5 : 9); f++) ambient.push({ k: 'fly', x: mix(env.x0, env.x1, Math.random()), y: G - 30 - Math.random() * 110, s: Math.random() * 6, v: 0 });
      var evk = !setting.indoor && !setting.dream && EVENT ? EVENT.ambient : null;
      if (evk === 'petal') for (var pe = 0; pe < (RM ? 4 : 8); pe++) ambient.push({ k: 'petal', x: mix(env.x0, env.x1, Math.random()), y: mix(env.y0, G, Math.random()), s: Math.random() * 6, v: 0.008 + Math.random() * 0.008 });
      if (evk === 'leaf' && !setting.leaves) for (var le = 0; le < (RM ? 3 : 6); le++) ambient.push({ k: 'leaf', x: mix(env.x0, env.x1, Math.random()), y: mix(env.y0, G, Math.random()), s: Math.random() * 6, v: 0.01 + Math.random() * 0.01 });
      if (evk === 'snow' && !setting.snow) for (var sn = 0; sn < (RM ? 6 : 12); sn++) ambient.push({ k: 'snow', x: mix(env.x0, env.x1, Math.random()), y: mix(env.y0, G + 30, Math.random()), s: Math.random() * 6, v: 0.01 + Math.random() * 0.01 });
      if (setting.snow) for (var s = 0; s < (RM ? 10 : 22); s++) ambient.push({ k: 'snow', x: mix(env.x0, env.x1, Math.random()), y: mix(env.y0, G + 30, Math.random()), s: Math.random() * 6, v: 0.012 + Math.random() * 0.012 });
      if (WX && !setting.indoor && !setting.dream) {
        if (WX.kind === 'rain' || WX.kind === 'storm') for (var rn = 0; rn < (RM ? 14 : 34); rn++) ambient.push({ k: 'rain', x: mix(env.x0, env.x1, Math.random()), y: mix(env.y0, G + 30, Math.random()), s: Math.random() * 6, v: 0.2 + Math.random() * 0.12 });
        if (WX.kind === 'snow' && !setting.snow) for (var sw = 0; sw < (RM ? 8 : 18); sw++) ambient.push({ k: 'snow', x: mix(env.x0, env.x1, Math.random()), y: mix(env.y0, G + 30, Math.random()), s: Math.random() * 6, v: 0.012 + Math.random() * 0.012 });
        if (WX.kind === 'clouds' || WX.kind === 'rain' || WX.kind === 'storm' || WX.kind === 'snow') for (var wc = 0; wc < 3; wc++) ambient.push({ k: 'cloud', x: mix(env.x0, env.x1, Math.random()), y: 22 + wc * 20, s: 0.9 + Math.random() * 0.4, v: 0.005 + Math.random() * 0.004 });
      }
      if (setting.leaves) for (var l2 = 0; l2 < (RM ? 3 : 6); l2++) ambient.push({ k: 'leaf', x: mix(env.x0, env.x1, Math.random()), y: mix(env.y0, G, Math.random()), s: Math.random() * 6, v: 0.01 + Math.random() * 0.01 });
    }
    for (var j = 0; j < ambient.length; j++) {
      var a = ambient[j];
      if (a.k === 'cloud') { a.x += a.v * dt * (RM ? 0.5 : 1); if (a.x > env.x1 + 10) a.x = env.x0 - 60; }
      else if (a.k === 'rain') { a.y += a.v * dt; a.x -= a.v * dt * 0.12; if (a.y > G + 40) { a.y = env.y0; a.x = mix(env.x0, env.x1, Math.random()); } }
      else if (a.k === 'snow' || a.k === 'leaf' || a.k === 'petal') { a.y += a.v * dt; a.x += Math.sin(clock / 900 + a.s) * 0.01 * dt; if (a.y > G + 40) { a.y = env.y0; a.x = mix(env.x0, env.x1, Math.random()); } }
    }
  }
  function drawAmbientBack() {
    var dark = isDark(hour), light = skyAt(hour).light;
    for (var j = 0; j < ambient.length; j++) { var a = ambient[j]; if (a.k === 'cloud') U.cloud(g, a.x, a.y, a.s, dark ? 'rgba(160,160,200,.18)' : 'rgba(255,255,255,' + (0.55 + light * 0.35).toFixed(2) + ')'); }
    if (setting.ambient) { try { setting.ambient(g, envBox(), clock, 'back'); } catch (e) { stats.errors++; } }
    if (setting.water && !setting.dream) { g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.2; var env = envBox(); for (var w = 0; w < 4; w++) { var wx = env.x0 + ((clock * 0.01 + w * 97) % (env.x1 - env.x0)); g.beginPath(); g.moveTo(wx, G - 40 + w * 5); g.lineTo(wx + 16, G - 40 + w * 5); g.stroke(); } }
  }
  function drawAmbientFront() {
    var dark = isDark(hour);
    for (var j = 0; j < ambient.length; j++) {
      var a = ambient[j];
      if (a.k === 'fly' && dark) { var fx = a.x + Math.sin(clock / 1300 + a.s) * 14, fy = a.y + Math.cos(clock / 1700 + a.s * 2) * 9, gl = 0.5 + 0.5 * Math.sin(clock / 700 + a.s * 3); U.circle(g, fx, fy, 5, 'rgba(255,240,140,' + (0.18 * gl).toFixed(2) + ')'); U.circle(g, fx, fy, 1.6, 'rgba(255,245,170,' + (0.5 + 0.5 * gl).toFixed(2) + ')'); }
      else if (a.k === 'rain') { g.strokeStyle = 'rgba(190,220,255,.7)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(a.x - 1.6, a.y + 7); g.stroke(); }
      else if (a.k === 'snow') U.circle(g, a.x, a.y, 1.6 + (a.s % 1), 'rgba(255,255,255,.85)');
      else if (a.k === 'leaf') { g.save(); g.translate(a.x, a.y); g.rotate(clock / 600 + a.s); U.ell(g, 0, 0, 3.6, 1.8, ['#E8913F', '#D8643F', '#F2C14E'][Math.floor(a.s) % 3]); g.restore(); }
      else if (a.k === 'petal') { g.save(); g.translate(a.x, a.y); g.rotate(clock / 700 + a.s); U.ell(g, 0, 0, 3.2, 1.8, a.s > 3 ? '#F7C9D4' : '#FFFFFF'); g.restore(); }
    }
    if (setting.ambient) { try { setting.ambient(g, envBox(), clock, 'front'); } catch (e) { stats.errors++; } }
  }

  function drawActLayer(state, aObj, layer, alpha) {
    var act = state.act, fn = act[layer]; if (!fn) return;
    syncA(aObj); aObj.t = state.t; aObj.prevT = state.t; aObj.dur = act.dur; aObj.k = clamp(state.t / act.dur, 0, 1); aObj.probe = aObj !== A; aObj.fired = aObj.fired || {};
    g.save(); g.globalAlpha = alpha;
    try { fn.call(act, g, aObj); } catch (e) { stats.errors++; act.broken = true; if (window.console) console.warn('pal cam: ' + act.id, e); }
    g.restore();
  }
  function draw() {
    buildBg();
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(bg, 0, 0);
    var sx = shake ? Math.sin(clock * 0.07) * shake : 0, sy = shake ? Math.cos(clock * 0.09) * shake * 0.6 : 0;
    g.setTransform(DPR * K, 0, 0, DPR * K, DPR * (OX + sx * K), DPR * (OY + sy * K));
    drawAmbientBack();
    if (outgoing) drawActLayer(outgoing, AO, 'back', clamp(outgoing.a, 0, 1));
    if (cur) drawActLayer(cur, A, 'back', 1);
    var order = R[0].z <= R[1].z ? [0, 1] : [1, 0];
    drawDog(order[0]); if (cur && cur.act.mid) drawActLayer(cur, A, 'mid', 1); drawDog(order[1]);
    if (outgoing) drawActLayer(outgoing, AO, 'front', clamp(outgoing.a, 0, 1));
    if (cur) drawActLayer(cur, A, 'front', 1);
    if (trick && trick.def.front) { syncA(AT); AT.t = trick.t; AT.prevT = trick.t; AT.k = clamp(trick.t / trick.dur, 0, 1); AT.fired = trick.fired; g.save(); try { trick.def.front.call(trick.def, g, AT, trick.i); } catch (e) { stats.errors++; if (window.console) console.warn('pal cam trick: ' + trick.def.id, e); } g.restore(); }
    drawParts();
    drawAmbientFront();
    drawBubbles();
    bubbles.length = 0;
  }

  function loop(now) {
    raf = 0;
    if (!isOpen || paused || document.hidden) return;
    raf = requestAnimationFrame(loop);
    if (window.__pcLite && last && now - last < 30) return; // light mode: a steady 30 frames a second
    var dt = last ? now - last : 16; last = now;
    if (frames.length < 20000) frames.push(dt);
    dt = clamp(dt, 0, 50); // after a hiccup or a tab switch nothing jumps
    if (tuning) { clock += dt; drawTuning(); return; }
    ambientStep(dt * PACE);
    step(dt);
    draw();
    if (SND()) SND().tick(dt, true);
  }
  function run() { if (!raf && isOpen && !paused && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); if (SND()) SND().wake(); if (cur && cur.act === AD && AD.on) AD.play(cur.t / 1000 / SPEED); else if (MUS()) MUS().resume(); } }
  function halt() { if (raf) cancelAnimationFrame(raf); raf = 0; last = 0; if (SND()) SND().hush(); if (MUS()) MUS().pause(); if (AD.src) AD.stop(); }

  // ---------- sounds: soft, synthesized dog noises (pals-cam-sounds.js, fetched the first time the cam opens) ----------
  function SND() { return window.TOLPalsCamSounds || null; }
  function MUS() { return window.TOLPalsCamMusic || null; }
  function AMB() { return window.TOLPalsCamAmbience || null; }
  var ambP = null;
  function ambSync() { if (!AMB()) return; AMB().set(soundOn() && !quietHold && (!SND() || SND().on())); if (isOpen && setting) AMB().scene(setting.id, hour); }
  var musP = null, quietHold = false;
  var sndP = null;
  function soundOn() { if (quietHold) return false; try { return localStorage.getItem('tol-pc-sound') !== 'off'; } catch (e) { return true; } }
  // iPhones treat web sound as "ambient" and mute it with the silent switch. Asking for media playback
  // (and briefly playing a moment of silence through a media element) lets the music be heard.
  var unlocked = false;
  function unlockMediaAudio() {
    if (unlocked) return; unlocked = true;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    try {
      var n = 800, buf = new Uint8Array(44 + n), dv = new DataView(buf.buffer), w = function (o, str) { for (var i = 0; i < str.length; i++) buf[o + i] = str.charCodeAt(i); };
      w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); w(36, 'data'); dv.setUint32(40, n, true);
      for (var i = 44; i < 44 + n; i++) buf[i] = 128;
      var el = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
      el.setAttribute('playsinline', ''); var pr = el.play(); if (pr && pr.catch) pr.catch(function () { unlocked = false; });
    } catch (e) {}
  }
  function primeSound() {
    unlockMediaAudio();
    // made inside the tap that opens the cam, so the browser lets it play
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC) { try { if (!window.__pcAudio) window.__pcAudio = new AC(); if (window.__pcAudio.state === 'suspended') window.__pcAudio.resume(); } catch (e) {} }
    if (!musP && !MUS()) musP = new Promise(function (ok) { var sc = document.createElement('script'); sc.src = '/assets/js/pals-cam-music.js'; sc.onload = sc.onerror = function () { ok(); syncMusBtn(); if (isOpen && MUS() && setting) MUS().scene(setting.id, hour); }; document.head.appendChild(sc); });
    if (!ambP && !AMB()) ambP = new Promise(function (ok) { var sc = document.createElement('script'); sc.src = '/assets/js/pals-cam-ambience.js'; sc.onload = sc.onerror = function () { ok(); ambSync(); }; document.head.appendChild(sc); });
    if (!sndP && !SND()) sndP = new Promise(function (ok) { var sc = document.createElement('script'); sc.src = '/assets/js/pals-cam-sounds.js'; sc.onload = sc.onerror = function () { if (SND() && SND().hold) SND().hold(quietHold); ok(); syncSndBtn(); }; document.head.appendChild(sc); });
    syncSndBtn();
  }
  function musOn() { return MUS() ? MUS().on() : (function () { try { return localStorage.getItem('tol-pc-music') !== 'off'; } catch (e) { return false; } })(); }
  function syncMusBtn() {
    var b = ov && ov.querySelector('.pc-mus'); if (!b) return;
    var on = musOn();
    b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.innerHTML = '🎵<span class="pc-lbl"> Music</span> <span class="pc-st">' + (on ? 'On' : 'Off') + '</span>';
    b.setAttribute('aria-label', on ? 'Music is on. Turn the background music off' : 'Music is off. Turn on gentle background music');
    b.title = MUS() && !MUS().has(setting && setting.id) ? 'This scene is quiet for now. More music is on the way' : '';
  }
  function syncSndBtn() {
    var b = ov && ov.querySelector('.pc-snd'); if (!b) return;
    var on = SND() ? SND().on() : soundOn();
    b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.innerHTML = (on ? '🔊' : '🔇') + '<span class="pc-lbl"> Sound</span> <span class="pc-st">' + (on ? 'On' : 'Off') + '</span>';
    b.setAttribute('aria-label', on ? 'Sound is on. Turn the pups’ sounds off' : 'Sound is off. Turn the pups’ sounds on');
  }

  // ---------- the overlay ----------
  var CSS = '' +
    '.pc-launch{display:inline-flex;align-items:center;justify-content:center;gap:.55rem;min-height:48px;padding:.55rem 1.15rem .55rem .7rem;border-radius:999px;border:2px solid #F3C6D3;background:linear-gradient(135deg,#FFF6E8,#FBE6F0 60%,#E9E2FB);color:#3C3350;font:600 1rem/1.2 Lora,Georgia,serif;cursor:pointer;box-shadow:0 6px 18px rgba(92,74,134,.16);text-decoration:none;touch-action:manipulation;max-width:100%;box-sizing:border-box}' +
    '.pc-launch:hover{box-shadow:0 10px 24px rgba(92,74,134,.22);background:linear-gradient(135deg,#FFF1DC,#F9DCE9 60%,#E2D8FA)}' +
    '.pc-launch:focus-visible{outline:3px solid #7C6BB0;outline-offset:3px}' +
    '.pc-launch .pc-paw{flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#3C3350;color:#FFF3D6}' +
    '.pc-launch .pc-paw svg{width:20px;height:20px}' +
    '.pc-launch small{display:block;font:500 14px/1.25 Lora,Georgia,serif;letter-spacing:0;color:#6E5A86;white-space:nowrap}' +
    '.pc-launch-row{position:relative;z-index:97;display:flex;justify-content:center;margin:.2rem 0 .9rem}' +
    // the game shows full-screen cards (z-index 95); the launcher stays above their veil, and they make room below it
    '.fj-card{padding-top:max(.8rem,var(--pc-row-b,0px))}' +
    // on phones and short screens there isn't room to keep the launcher clear, so the card just clears the site bar (the launcher sits under the veil)
    '@media (max-width:700px),(max-height:820px){.fj-card{padding-top:max(.8rem,4.4rem)}}' +
    '.pc-launch-row[hidden]{display:none}' +
    '.pc-launch .pc-lt{display:block}' +
    '.pc-launch small .pc-dot{display:inline-block;margin-right:.35rem;vertical-align:1px}' +
    '.pc-launch .pc-dot{width:8px;height:8px;border-radius:50%;background:#E4566E;box-shadow:0 0 0 3px rgba(228,86,110,.2);animation:pcDot 2s ease-in-out infinite}' +
    '@keyframes pcDot{50%{opacity:.35}}' +
    '.pc-ov{position:fixed;inset:0;z-index:10000;display:flex;align-items:stretch;justify-content:center;background:#4A3F63;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);box-sizing:border-box;overscroll-behavior:contain}' +
    '.pc-ov[hidden]{display:none}' +
    '.pc-tr8{display:flex;align-items:center;gap:.4rem;flex:none}.pc-snd,.pc-mus{min-height:44px;padding:.35rem .75rem;border-radius:999px;border:1px solid #E6D6EE;background:#fff;color:#3C3350;font:600 .9rem Lora,Georgia,serif;cursor:pointer;white-space:nowrap}.pc-snd:focus-visible,.pc-mus:focus-visible{outline:3px solid #7C6BB0;outline-offset:2px}.pc-snd .pc-st,.pc-mus .pc-st{display:inline-block;margin-left:.15rem;padding:.08rem .5rem;border-radius:999px;font:700 .72rem/1.3 "IBM Plex Mono",ui-monospace,monospace;letter-spacing:.06em;text-transform:uppercase;background:#ECE7F1;color:#6A6275}.pc-snd[aria-pressed="true"],.pc-mus[aria-pressed="true"]{background:#EAF7EE;border-color:#3E8E5A;box-shadow:0 0 0 2px rgba(62,142,90,.18)}.pc-snd[aria-pressed="true"] .pc-st,.pc-mus[aria-pressed="true"] .pc-st{background:#2F7A4B;color:#fff}.pc-snd[aria-pressed="false"],.pc-mus[aria-pressed="false"]{background:#F7F5F9;border-style:dashed;border-color:#B9B0C4;color:#6A6275}@media (max-width:420px){.pc-snd .pc-lbl,.pc-mus .pc-lbl{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}}' +
    '.pc-tvl{flex:none;margin:0;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.35rem .9rem;text-align:center;font-size:.88rem}.pc-tvl a{color:#5B4A86;display:inline-flex;align-items:center;min-height:44px}.pc-ov.is-tv .pc-tvl,.pc-ov.is-tv .pc-cmsg{display:none}' +
    '.pc-cast,.pc-cstop{min-height:44px;padding:.35rem .95rem;border-radius:999px;border:1px solid #E6D6EE;background:#fff;color:#3C3350;font:600 .92rem Lora,Georgia,serif;cursor:pointer}.pc-cstop[hidden]{display:none}' +
    '.pc-cast:focus-visible,.pc-cstop:focus-visible{outline:3px solid #B39BE0;outline-offset:2px}' +
    '.pc-cmsg{flex:none;margin:0;text-align:center;font-size:.85rem;line-height:1.4;color:#5B4A86}.pc-cmsg:empty{display:none}.pc-cmsg a{color:#5B4A86}' +
    '.pc-box{display:flex;flex-direction:column;width:100%;max-width:1000px;height:100%;background:#FFFBF4;color:#3C3350;box-sizing:border-box;padding:.6rem .7rem .7rem;gap:.5rem;overflow:hidden;font-family:Lora,Georgia,serif}' +
    '@media (max-width:759px){.pc-box{justify-content:center}}' +
    '@media (min-width:760px){.pc-ov{align-items:center;padding:1.2rem}.pc-box{height:min(100%,860px);border-radius:26px;box-shadow:0 24px 70px rgba(30,20,50,.4);padding:.9rem 1.1rem 1rem}}' +
    '.pc-top{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex:none}' +
    '.pc-top h2{margin:0;font:600 1.12rem/1.2 Fraunces,Georgia,serif;color:#3C3350}' +
    '.pc-k{margin:0 0 .1rem;font:500 .68rem/1.25 "IBM Plex Mono",monospace;letter-spacing:.08em;text-transform:uppercase;color:#8A6D8F}' +
    '.pc-x{flex:none;display:inline-flex;align-items:center;gap:.3rem;min-width:48px;min-height:48px;padding:0 .9rem;border-radius:999px;border:1px solid #E6D6EE;background:#fff;color:#3C3350;font:600 .95rem Lora,Georgia,serif;cursor:pointer}' +
    '.pc-x svg{width:18px;height:18px}' +
    '.pc-stage{position:relative;flex:1 1 auto;min-height:220px;max-height:118vw;border-radius:20px;overflow:hidden;background:#CFE6F7;box-shadow:inset 0 0 0 1px rgba(60,40,90,.08)}' +
    '.pc-cv{position:absolute;left:0;top:0;display:block;touch-action:manipulation;cursor:pointer;-webkit-user-select:none;user-select:none}' +
    '.pc-rec{position:absolute;left:.6rem;top:.55rem;display:inline-flex;align-items:center;gap:.35rem;padding:.2rem .55rem;border-radius:999px;background:rgba(255,253,248,.85);font:600 .66rem/1.2 "IBM Plex Mono",monospace;letter-spacing:.08em;color:#8A3E52;pointer-events:none}' +
    '.pc-rec i{width:7px;height:7px;border-radius:50%;background:#E4566E;animation:pcDot 2s ease-in-out infinite}' +
    '.pc-time{position:absolute;right:.6rem;top:.55rem;padding:.2rem .55rem;border-radius:999px;background:rgba(255,253,248,.9);font:700 .72rem/1.2 "IBM Plex Mono",monospace;letter-spacing:.05em;color:#3B1D6E;pointer-events:none;font-variant-numeric:tabular-nums}' +
    '.pc-time:empty{display:none}' +
    '.pc-wx{position:absolute;left:.6rem;top:2.1rem;padding:.2rem .6rem;border:0;border-radius:999px;background:rgba(255,253,248,.88);font:700 .76rem/1.2 "IBM Plex Mono",monospace;letter-spacing:.03em;color:#3B1D6E;cursor:pointer;max-width:70%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.pc-wx.is-set{cursor:pointer}' +

    '.pc-badge{position:absolute;right:.6rem;top:2.1rem;padding:.25rem .7rem;border-radius:999px;background:#3C3350;color:#FFF3D6;font:700 .8rem/1.2 Fraunces,Georgia,serif;pointer-events:none}' +
    '.pc-badge.is-pop{animation:pcPop .5s cubic-bezier(.2,1.6,.4,1) both}' +
    '@keyframes pcPop{from{transform:scale(.4);opacity:0}to{transform:scale(1);opacity:1}}' +
    '.pc-cap{flex:none;margin:0;min-height:2.7em;text-align:center;font:500 1.05rem/1.35 Fraunces,Georgia,serif;color:#3C3350;text-wrap:balance}' +
    '.pc-cap .pc-punch{display:block;font:italic 500 .95rem/1.3 Fraunces,Georgia,serif;color:#8A3E52;min-height:1.3em}' +
    '.pc-btns{flex:none;display:grid;grid-template-columns:1.2fr 1.2fr .8fr;gap:.45rem}' +
    '.pc-b{min-height:50px;padding:.4rem .6rem;border-radius:16px;border:1px solid #E6D6EE;background:#fff;color:#3C3350;font:600 1rem/1.15 Lora,Georgia,serif;cursor:pointer;touch-action:manipulation}' +
    '.pc-b.is-main{background:#3C3350;border-color:#3C3350;color:#FFF8EE}' +
    '.pc-b.is-sur{background:linear-gradient(135deg,#FFE7A8,#F9C6D6);border-color:transparent}' +
    '.pc-b[aria-pressed="true"]{background:#EFE7FB;border-color:#B9A6DA}' +
    '.pc-b:focus-visible,.pc-x:focus-visible,.pc-tr:focus-visible,.pc-tally summary:focus-visible{outline:3px solid #7C6BB0;outline-offset:2px}' +
    '.pc-trs{flex:none;display:grid;grid-template-columns:1fr 1fr;gap:.45rem}' +
    '.pc-tr{min-height:44px;padding:.3rem .5rem;border-radius:14px;border:1px dashed #D9C8F0;background:rgba(255,255,255,.7);color:#5B4A86;font:600 .86rem/1.15 Lora,Georgia,serif;cursor:pointer;touch-action:manipulation}' +
    '.pc-tally{flex:none;border-radius:14px;background:#F6EFFB;padding:0 .8rem}' +
    '.pc-tally summary{min-height:44px;display:flex;align-items:center;gap:.4rem;cursor:pointer;font:600 .92rem Lora,Georgia,serif;list-style:none}' +
    '.pc-tally summary::-webkit-details-marker{display:none}' +
    '.pc-tally summary::after{content:"▾";margin-left:auto;color:#8A6D8F}' +
    '.pc-tally[open] summary::after{content:"▴"}' +
    '.pc-tally b{display:inline-grid;place-items:center;min-width:1.8rem;height:1.6rem;padding:0 .35rem;border-radius:999px;background:#3C3350;color:#FFF3D6;font:600 .8rem "IBM Plex Mono",monospace}' +
    '.pc-tally b.is-pop{animation:pcPop .5s cubic-bezier(.2,1.6,.4,1) both}' +
    '.pc-chips{list-style:none;margin:0 0 .5rem;padding:0;display:flex;flex-wrap:wrap;gap:.3rem;max-height:7.5rem;overflow:auto}' +
    '.pc-chips li{padding:.2rem .6rem;border-radius:999px;background:#fff;border:1px solid #E6D6EE;font-size:.8rem;line-height:1.3}' +
    '.pc-chips li.is-new{background:#FFF3C9;border-color:#F0D680}' +
    '.pc-chips li.is-empty{border-style:dashed;color:#8A7F92}' +
    '.pc-note{margin:0 0 .6rem;font-size:.78rem;color:#7A6E86}' +
    '.pc-facts{background:#FFF4E4}' +
    '.pc-fnote{font:500 .7rem/1.2 "IBM Plex Mono",monospace;color:#8A6D8F;letter-spacing:.03em}' +
    '.pc-fgrid{display:grid;grid-template-columns:1fr 1fr;gap:.3rem .9rem;padding:0 0 .6rem;max-height:9.5rem;overflow:auto}' +
    '.pc-fgrid h3{margin:0 0 .15rem;font:600 .92rem/1.2 Fraunces,Georgia,serif;color:#3C3350}' +
    '.pc-fl{list-style:none;margin:0;padding:0;display:grid;gap:.25rem}' +
    '.pc-fl li{font-size:.8rem;line-height:1.3;color:#4E3F6B}' +
    '.pc-fl b{font-weight:600;color:#8A3E52}' +
    '@media (max-width:380px){.pc-fgrid{grid-template-columns:1fr}}' +
    '.pc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
    '@media (max-width:420px){.pc-box{gap:.4rem;padding:.5rem .55rem .6rem}.pc-cap{font-size:.98rem}.pc-b{font-size:.95rem}.pc-top h2{font-size:1rem}}' +
    '@media (max-height:640px){.pc-trs{display:none}.pc-cap{min-height:2.4em}}' +
    '@media (max-height:760px){.pc-box{gap:.35rem}.pc-tally summary{min-height:40px}}' +
    '@media (prefers-reduced-motion: reduce){.pc-launch .pc-dot,.pc-rec i{animation:none}.pc-badge.is-pop,.pc-tally b.is-pop{animation:none}}' +
    'html.tol-still .pc-launch .pc-dot,html.tol-still .pc-rec i,html.tol-still .pc-badge.is-pop,html.tol-still .pc-tally b.is-pop{animation:none}' +
    'html.pc-lock,html.pc-lock body{overflow:hidden}' +
    // the friendly "sound is on" notice (the first few visits), and a soft glow on the Sound button while it shows
    '.pc-snote{flex:none;display:flex;align-items:center;justify-content:space-between;gap:.5rem .8rem;flex-wrap:wrap;margin:0;padding:.5rem .75rem;border-radius:16px;background:#FFF4D9;border:1px solid #F0D680;color:#3C3350;font-size:.9rem;line-height:1.35}' +
    '.pc-snote[hidden]{display:none}.pc-snote p{margin:0;flex:1 1 16rem}.pc-snote-b{display:flex;gap:.4rem}' +
    '.pc-snote button{min-height:44px;padding:.3rem .8rem;border-radius:999px;border:1px solid #E6D6EE;background:#fff;color:#3C3350;font:600 .88rem Lora,Georgia,serif;cursor:pointer}' +
    '.pc-snote button.pc-snote-ok{background:#3C3350;border-color:#3C3350;color:#FFF8EE}.pc-snote button:focus-visible{outline:3px solid #7C6BB0;outline-offset:2px}' +
    '.pc-snd.pc-glow{box-shadow:0 0 0 3px #F6CB4C;animation:pcGlow 1.6s ease-in-out 3}@keyframes pcGlow{50%{box-shadow:0 0 0 6px rgba(246,203,76,.45)}}' +
    '@media (prefers-reduced-motion: reduce){.pc-snd.pc-glow{animation:none}}html.tol-still .pc-snd.pc-glow{animation:none}' +
    // the page underneath is fully covered, so it stops painting while the cam is open (smoother frames)
    'html.pc-lock body > :not(.pc-ov){visibility:hidden !important}';

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  (function styles() { var st = el('style'); st.setAttribute('data-palcam', ''); st.textContent = CSS; (document.head || document.documentElement).appendChild(st); })();
  // the buttons wait, hidden, until the cam is ready (so nothing on the page is a dead end)
  function reveal() { if (!window.TOLPups) return; Array.prototype.forEach.call(document.querySelectorAll('[data-palcam-row][hidden], [data-palcam-open][hidden]'), function (b) { b.hidden = false; }); }
  // keep the game's full-screen cards clear of the launcher at the top of the page
  var rowQ = 0;
  function rowRoom() {
    rowQ = 0; var row = document.querySelector('[data-palcam-row]:not([hidden])'); if (!row) return;
    var b = row.getBoundingClientRect().bottom; document.documentElement.style.setProperty('--pc-row-b', (b > 0 ? Math.round(b + 8) : 0) + 'px');
  }
  function rowSoon() { if (!rowQ) rowQ = requestAnimationFrame(rowRoom); }
  window.addEventListener('scroll', rowSoon, { passive: true }); window.addEventListener('resize', rowSoon);
  function ready() { reveal(); rowRoom(); setTimeout(rowRoom, 400); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
  function build() {
    if (ov) return;
    ov = el('div', 'pc-ov'); ov.hidden = true; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'pc-h'); ov.setAttribute('aria-describedby', 'pc-cap');
    ov.innerHTML =
      '<div class="pc-box">' +
        '<div class="pc-top"><div><p class="pc-k" id="pc-where">Pal cam</p><h2 id="pc-h">Checking in on Tidbit &amp; Sugarfoot</h2></div>' +
        '<div class="pc-tr8"><button type="button" class="pc-mus" aria-pressed="false">🎵<span class="pc-lbl"> Music</span> <span class="pc-st">Off</span></button><button type="button" class="pc-snd" aria-pressed="true">🔊<span class="pc-lbl"> Sound</span> <span class="pc-st">On</span></button>' +
        '<button type="button" class="pc-x" aria-label="Close the pal cam"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>Close</button></div></div>' +
        '<div class="pc-snote" role="status" hidden><p class="pc-snote-t"></p><div class="pc-snote-b"><button type="button" class="pc-snote-off">Turn sound off</button><button type="button" class="pc-snote-ok">Got it</button></div></div>' +
        '<div class="pc-stage"><canvas class="pc-cv" role="img" aria-label="Tidbit and Sugarfoot playing"></canvas><span class="pc-rec" aria-hidden="true"><i></i>PAL CAM</span><span class="pc-time" aria-hidden="true"></span><button type="button" class="pc-wx" aria-live="polite">📍 Allow location for weather</button><span class="pc-badge" hidden></span></div>' +
        '<p class="pc-cap" id="pc-cap"><span class="pc-main"></span><span class="pc-punch"></span></p>' +
        '<div class="pc-btns"><button type="button" class="pc-b is-main pc-next">Next!</button><button type="button" class="pc-b is-sur pc-sur">Surprise me</button><button type="button" class="pc-b pc-pause" aria-pressed="false">Pause</button></div>' +
        '<div class="pc-trs"><button type="button" class="pc-tr" data-trick="0">Tidbit, do a trick!</button><button type="button" class="pc-tr" data-trick="1">Sugarfoot, do a trick!</button></div>' +
        '<details class="pc-tally pc-facts"><summary>Pal facts <span class="pc-fnote">three new ones each visit</span></summary><div class="pc-fgrid"><div><h3>Tidbit</h3><ul class="pc-fl"></ul></div><div><h3>Sugarfoot</h3><ul class="pc-fl"></ul></div></div></details>' +
        '<p class="pc-tvl"><button type="button" class="pc-cast">📺 Cast to your TV</button><button type="button" class="pc-cstop" hidden>Stop casting</button><a href="/pal-cam-tv.html">Full screen all day →</a></p>' +
        '<p class="pc-cmsg" role="status" aria-live="polite"></p>' +
        '<p class="pc-sr pc-live" aria-live="polite"></p>' +
      '</div>';
    document.body.appendChild(ov);
    box = ov.querySelector('.pc-box'); cv = ov.querySelector('.pc-cv'); g = cv.getContext('2d');
    capEl = ov.querySelector('.pc-cap'); capMain = ov.querySelector('.pc-main'); capPunch = ov.querySelector('.pc-punch'); whereEl = ov.querySelector('#pc-where');
    liveEl = ov.querySelector('.pc-live'); factLists = ov.querySelectorAll('.pc-fl');
    timeEl = ov.querySelector('.pc-time'); showTime(); setInterval(showTime, 1000);
    wxEl = ov.querySelector('.pc-wx'); wxEl.addEventListener('click', function () { if (!WX) wxStart(true); else { try { localStorage.removeItem(wxKey); } catch (e) {} WX = null; ambient = []; wxShow(); } }); wxStart(false);
    badge = ov.querySelector('.pc-badge'); tallyN = ov.querySelector('.pc-n'); tallyTot = ov.querySelector('.pc-tot'); chips = ov.querySelector('.pc-chips'); btnPause = ov.querySelector('.pc-pause');
    ov.querySelector('.pc-x').addEventListener('click', close);
    ov.querySelector('.pc-cast').addEventListener('click', castPress);
    ov.querySelector('.pc-cstop').addEventListener('click', function () { try { PCAST.ctx.endCurrentSession(true); } catch (e) {} });
    ov.querySelector('.pc-mus').addEventListener('click', function () { primeSound(); var go = function () { if (MUS()) { MUS().toggle(); if (setting) MUS().scene(setting.id, hour); } syncMusBtn(); ambSync(); }; if (MUS()) go(); else if (musP) musP.then(go); });
    ov.querySelector('.pc-snd').addEventListener('click', function () { quietHold = false; primeSound(); if (SND()) SND().toggle(); else { try { localStorage.setItem('tol-pc-sound', soundOn() ? 'off' : 'on'); } catch (e) {} } ambSync(); syncSndBtn(); hideNote(false); });
    ov.querySelector('.pc-snote-ok').addEventListener('click', function () { hideNote(true); });
    ov.querySelector('.pc-snote-off').addEventListener('click', function () { primeSound(); if (SND()) SND().set(false); else { try { localStorage.setItem('tol-pc-sound', 'off'); } catch (e) {} } syncSndBtn(); hideNote(true); });
    ov.querySelector('.pc-next').addEventListener('click', function () { next(false); });
    ov.querySelector('.pc-sur').addEventListener('click', function () { next(true); });
    btnPause.addEventListener('click', function () { setPaused(!paused); });
    Array.prototype.forEach.call(ov.querySelectorAll('.pc-tr'), function (b) { b.addEventListener('click', function () { if (paused) setPaused(false); doTrick(+b.getAttribute('data-trick')); }); });
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    cv.addEventListener('pointerdown', function (e) {
      var r = cv.getBoundingClientRect(), lx = (e.clientX - r.left - OX) / K, ly = (e.clientY - r.top - OY) / K, best = -1, bd = 1e9;
      for (var i = 0; i < 2; i++) { var q = R[i], d = Math.hypot(lx - q.x, ly - (G + q.dy - q.lift - 24 * S * q.scale)); if (d < 48 * S * q.scale && d < bd) { bd = d; best = i; } }
      if (best >= 0) { if (paused) setPaused(false); doTrick(best); }
    });
    window.addEventListener('resize', function () { if (isOpen) { resize(); if (paused) draw(); } });
    if (window.ResizeObserver) new ResizeObserver(function () { if (isOpen) { var r = cv.parentNode.getBoundingClientRect(); if (Math.round(r.width) !== CW || Math.round(r.height) !== CH) { resize(); if (paused) draw(); } } }).observe(cv.parentNode);
    document.addEventListener('visibilitychange', function () { if (document.hidden) halt(); else run(); });
    // while the cam is open, keys belong to it (so the game underneath never moves), Esc closes, Tab stays inside
    window.addEventListener('keydown', function (e) {
      if (!isOpen) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (noteOpen()) hideNote(true); else close(); return; }
      if (e.key === 'Tab') {
        var f = Array.prototype.filter.call(ov.querySelectorAll('button, summary, [href], [tabindex]:not([tabindex="-1"])'), function (x) { return !x.disabled && x.offsetParent !== null; });
        if (f.length) { var i = f.indexOf(document.activeElement); if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); } }
      }
      e.stopPropagation();
    }, true);
    window.addEventListener('keyup', function (e) { if (isOpen) e.stopPropagation(); }, true);
    document.addEventListener('focusin', function (e) { if (isOpen && !ov.contains(e.target)) { var x = ov.querySelector('.pc-x'); if (x) x.focus(); } });
  }
  // ---------------------------------------------------------------- Cast to your TV, right from the cam
  // The TV runs the live Pal Cam TV (the same Google Cast app as pal-cam-tv.html, whose TV side is that page with
  // ?receiver=1). Google's Cast library loads only when this button is pressed. Once the TV joins, it is told "day"
  // on the pal cam's own channel (so a TV showing the Sleeping Pals Cam switches over). Chrome on a computer or an
  // Android phone; elsewhere it says what works instead.
  var PALCAM_APP = '26DCEDE9', PALCAM_NS = 'urn:x-cast:com.spreadloveandacceptance.palcam', PCAST = { st: 'idle', ctx: null, want: false, w: [] };
  function castSay(t, connected, more) {
    var m = ov && ov.querySelector('.pc-cmsg'), sb = ov && ov.querySelector('.pc-cstop'); if (!m) return;
    m.textContent = t || '';
    if (more) { m.appendChild(document.createTextNode(' ')); var a = document.createElement('a'); a.href = '/pal-cam-tv.html'; a.textContent = 'More ways to watch on a TV'; m.appendChild(a); }
    if (sb && connected != null) sb.hidden = !connected;
  }
  function castTv(ses) { try { return ses.getCastDevice().friendlyName; } catch (e) { return 'your TV'; } }
  // the rounded spot the weather uses on this device, if the weather is on (the TV can't ask where it is)
  function wxSpot() { var c = null; try { c = JSON.parse(localStorage.getItem(wxKey) || 'null'); } catch (e) {} return c && isFinite(c.lat) && isFinite(c.lon) ? { lat: c.lat, lon: c.lon } : null; }
  function castDay(ses) {
    if (!ses) return;
    var spot = wxSpot(), msg = { mode: 'day' }; if (spot) msg.wx = spot;
    try { var p = ses.sendMessage(PALCAM_NS, msg); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    castSay('Playing on ' + castTv(ses) + '. You can close this, and the TV keeps going.' + (spot ? '' : ' To show the weather on the TV too, tap 📍 Allow location for weather.'), true);
  }
  // weather turned on here while casting: send it to the TV as well
  function castWx() {
    var c = PCAST.ctx, ses = c && PCAST.want && c.getCurrentSession(), spot = wxSpot(); if (!ses || !spot) return;
    try { var p = ses.sendMessage(PALCAM_NS, { mode: 'wx', wx: spot }); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    castSay('Playing on ' + castTv(ses) + ', with the weather. You can close this, and the TV keeps going.', true);
  }
  function castSdk(cb) {
    if (PCAST.st === 'ready') { cb(true); return; } if (PCAST.st === 'failed') { cb(false); return; }
    PCAST.w.push(cb); if (PCAST.st === 'loading') return; PCAST.st = 'loading';
    var done = function (ok) { if (PCAST.st !== 'loading') return; PCAST.st = ok ? 'ready' : 'failed'; clearTimeout(PCAST.t); var w = PCAST.w; PCAST.w = []; w.forEach(function (f) { try { f(ok); } catch (e) {} }); };
    var init = function (ok) {
      if (!ok || !window.cast || !cast.framework || !window.chrome || !chrome.cast) { done(false); return; }
      try {
        var c = PCAST.ctx = cast.framework.CastContext.getInstance();
        c.setOptions({ receiverApplicationId: PALCAM_APP, autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED });
        c.addEventListener(cast.framework.CastContextEventType.SESSION_STATE_CHANGED, function (ev) {
          var SS = cast.framework.SessionState;
          if (PCAST.want && (ev.sessionState === SS.SESSION_STARTED || ev.sessionState === SS.SESSION_RESUMED)) castDay(ev.session || c.getCurrentSession());
          if (ev.sessionState === SS.SESSION_ENDED && PCAST.want) { PCAST.want = false; castSay('Stopped casting.', false); }
        });
        done(true);
      } catch (e) { done(false); }
    };
    PCAST.t = setTimeout(function () { done(false); }, 9000);
    if (window.cast && cast.framework && window.chrome && chrome.cast) { init(true); return; } // another part of the page loaded it already
    var prev = window.__onGCastApiAvailable;
    window.__onGCastApiAvailable = function (ok) { if (typeof prev === 'function') try { prev(ok); } catch (e) {} init(ok); };
    try { var sc = document.createElement('script'); sc.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'; sc.async = true; sc.onerror = function () { done(false); }; document.head.appendChild(sc); } catch (e) { done(false); }
  }
  function castPress() {
    var ua = navigator.userAgent || '', ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var chromeOK = !!window.chrome && /(Chrome|Chromium)\/\d/.test(ua) && !ios && !window.WebKitPlaybackTargetAvailabilityEvent;
    if (!chromeOK) {
      castSay(ios ? 'On an iPhone or iPad: open Control Center, tap Screen Mirroring and pick your TV. The cam shows on the TV.' : 'Casting from here needs Chrome on a computer or an Android phone, on the same Wi-Fi as a Chromecast or Google TV.', null, true);
      return;
    }
    var t0 = Date.now(); if (PCAST.st !== 'ready') castSay('Looking for your TV…');
    castSdk(function (ok) {
      if (!ok) { castSay('Casting couldn’t start in this browser. Try again in a minute.', null, true); return; }
      var c = PCAST.ctx; PCAST.want = true;
      var ses = c.getCurrentSession(); if (ses) { castDay(ses); return; }
      if (Date.now() - t0 > 4500) { castSay('Ready. Press Cast to your TV again and pick your TV.'); return; } // the browser only opens the TV list right after a tap
      try {
        if (c.getCastState() === cast.framework.CastState.NO_DEVICES_AVAILABLE) castSay('No Chromecast or Google TV found yet. Check that the TV is on the same Wi-Fi.', null, true);
        var p = c.requestSession();
        if (p && p.then) p.then(function (e) { if (e) castSay(e === 'cancel' ? 'No TV was picked. Press Cast to your TV to try again.' : 'The TV didn’t answer. Try again in a minute.', false); }, function (e) { castSay(e === 'cancel' ? 'No TV was picked. Press Cast to your TV to try again.' : 'No TV answered. Check that it is on the same Wi-Fi.', false, e !== 'cancel'); });
      } catch (e) { castSay('The TV didn’t answer. Try again in a minute.', false); }
    });
  }
  function renderFacts() {
    if (!factLists) return;
    for (var i = 0; i < 2; i++) {
      var pool = shuffle(FACTS[i].slice()), used = {}, pick = [];
      for (var k = 0; k < pool.length && pick.length < 3; k++) if (!used[pool[k].k]) { used[pool[k].k] = 1; pick.push(pool[k]); }
      shownFacts[i] = pick; factLists[i].innerHTML = '';
      pick.forEach(function (fct) { var li = document.createElement('li'), b = document.createElement('b'); b.textContent = fct.k + ': '; li.appendChild(b); li.appendChild(document.createTextNode(fct.v)); factLists[i].appendChild(li); });
    }
  }
  function setPaused(v) {
    paused = v; btnPause.setAttribute('aria-pressed', v ? 'true' : 'false'); btnPause.textContent = v ? 'Play' : 'Pause';
    if (v) halt(); else run();
  }
  function pickSetting(forceId) {
    if (forceId) { for (var i = 0; i < SETTINGS.length; i++) if (SETTINGS[i].id === forceId) return SETTINGS[i]; }
    var bag = Array.isArray(mem.sbag) ? mem.sbag.filter(function (id) { return SETTINGS.some(function (s) { return s.id === id; }); }) : [];
    if (!bag.length) { bag = shuffle(SETTINGS.map(function (s) { return s.id; })); if (bag[0] === mem.lastSet) bag.push(bag.shift()); }
    var id = bag.shift(); if (id === mem.lastSet && bag.length) { bag.push(id); id = bag.shift(); }
    mem.sbag = bag; mem.lastSet = id; persist();
    for (var j = 0; j < SETTINGS.length; j++) if (SETTINGS[j].id === id) return SETTINGS[j];
    return SETTINGS[0];
  }
  function okTrick(t) { return t && t.id && t.name && typeof t.run === 'function'; }
  function loadActs() {
    var src = window.TOLPalsCamActs || { acts: [], combos: [] };
    ACTS = (src.acts || []).filter(function (a) { return a && a.id && typeof a.run === 'function'; });
    if (!ACTS.some(function (a) { return a.id === MOVIE.id; })) ACTS.push(MOVIE);
    if (!ACTS.some(function (a) { return a.id === AD.id; })) ACTS.push(AD);
    BYID = {}; ACTS.forEach(function (a) { a.dur = a.dur || 7000; BYID[a.id] = a; });
    COMBOS = {}; (src.combos || []).forEach(function (c) { if (BYID[c[0]] && BYID[c[1]]) COMBOS[c[0]] = c[1]; });
    INTER = (src.interludes || []).filter(function (a) { return a && a.id && typeof a.run === 'function'; });
    INTER.forEach(function (a) { a.interlude = true; a.dur = a.dur || 2600; BYID[a.id] = a; });
    var tr = src.tricks || {};
    TRICKS = [(tr.tidbit || []).filter(okTrick), (tr.sugarfoot || []).filter(okTrick)].map(function (l) { return l.length ? l : FALLBACK_TRICKS; });
    var q = src.quips || {}; QUIPS = { travel: [q.tidbit || [], q.sugarfoot || []], react: [q.tidbitReacts || [], q.sugarfootReacts || []] };
    var f = src.facts || {}; FACTS = [f.tidbit || [], f.sugarfoot || []];
    LEAN = [leanOf(0), leanOf(1)];
    STORIES = (src.stories || []).filter(function (a) { return a && a.id && a.parts && a.parts.every(function (id) { return BYID[id]; }); });
  }
  var PACKS = ['/assets/js/pals-cam-pack-scenes.js', '/assets/js/pals-cam-pack-extra.js', '/assets/js/pals-cam-pack-more.js'], packsP = null, packsDone = false, tuning = false;
  function loadPacks() {
    if (packsP) return packsP;
    packsP = PACKS.reduce(function (pr, src) { return pr.then(function () { return new Promise(function (ok) { var sc = document.createElement('script'); sc.src = src; sc.onload = sc.onerror = function () { ok(); }; document.head.appendChild(sc); }); }); }, Promise.resolve())
      .then(function () { packsDone = true; mergeScenes(); loadActs(); mergeBag(); });
    return packsP;
  }
  function mergeScenes() { (window.TOLPalsCamScenes || []).forEach(function (sc) { if (sc && sc.id && typeof sc.draw === 'function' && !SETTINGS.some(function (x) { return x.id === sc.id; })) SETTINGS.push(sc); }); }
  function drawTuning() {
    g.setTransform(1, 0, 0, 1, 0, 0); var gr = g.createLinearGradient(0, 0, 0, cv.height); gr.addColorStop(0, '#E9E2FB'); gr.addColorStop(1, '#FBE6F0'); g.fillStyle = gr; g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(DPR, 0, 0, DPR, 0, 0); var n = Math.floor(clock / 300) % 4; U.text(g, 'Tuning in' + '...'.slice(0, n), CW / 2, CH / 2, 16, '#5B4A86', '600');
  }
  // ---------- "Sound is on" notice: the first 3 times the cam opens on this device, never when sound is off ----------
  var NOTE_KEY = 'tol-palcam-soundnote';
  function quietOn() { try { return !!(window.TOLQuiet && window.TOLQuiet.on && window.TOLQuiet.on()); } catch (e) { return false; } }
  function noteOpen() { var n = ov && ov.querySelector('.pc-snote'); return !!(n && !n.hidden); }
  function hideNote(focus) {
    var n = ov && ov.querySelector('.pc-snote'); if (!n || n.hidden) return;
    n.hidden = true; var sb = ov.querySelector('.pc-snd'); if (sb) { sb.classList.remove('pc-glow'); if (focus) sb.focus(); }
  }
  function maybeNote() {
    var n = ov.querySelector('.pc-snote'), sb = ov.querySelector('.pc-snd'), count = 0;
    n.hidden = true; if (sb) sb.classList.remove('pc-glow');
    if (!soundNow()) return;
    try { count = +(localStorage.getItem(NOTE_KEY) || 0) || 0; } catch (e) { count = 0; }
    if (count >= 3) return;
    try { localStorage.setItem(NOTE_KEY, String(count + 1)); } catch (e) {}
    noteText(); n.hidden = false; if (sb) sb.classList.add('pc-glow');
  }
  // the notice names the button exactly as it looks right now (on phones the word "Sound" is hidden, so it reads "🔊 On")
  function noteText() {
    var t = ov && ov.querySelector('.pc-snote-t'); if (!t) return;
    var narrow = window.matchMedia && window.matchMedia('(max-width:420px)').matches;
    var sndLbl = narrow ? '🔊 On' : '🔊 Sound On', musLbl = narrow ? '🎵' : '🎵 Music';
    t.innerHTML = '<b>Sound is on.</b> You’ll hear soft barks, little chimes, playful game sounds (coins, cards, dice and a small bell), and quiet sounds of the place, like birds or waves. ' +
      (musOn() ? 'Music is on too. Tap <b>' + musLbl + ' On</b> to turn it off. ' : 'Music stays off unless you turn it on with <b>' + musLbl + '</b>. ') + 'Tap <b>' + sndLbl + '</b> at the top, or “Turn sound off” here, to stop the sounds anytime.';
  }
  function soundNow() { return SND() ? SND().on() : soundOn() && !quietOn(); }
  function open(opts) {
    opts = opts || {};
    if (!window.TOLPups) return;
    if (!ACTS.length) loadActs();
    if (!ACTS.length) return;
    build();
    if (isOpen) return;
    openerEl = opts.opener || document.activeElement;
    quietHold = quietOn(); if (SND() && SND().hold) SND().hold(quietHold);
    if (opts.noNote) { var nn = ov.querySelector('.pc-snote'); nn.hidden = true; } else maybeNote();
    primeSound();
    ov.hidden = false; isOpen = true; showTime(); document.documentElement.classList.add('pc-lock'); resize();
    setPaused(false); ov.querySelector('.pc-x').focus();
    if (!packsDone) {
      tuning = true; cur = null; trav = null; run();
      var go = function () { if (!tuning) return; tuning = false; if (isOpen) finishOpen(opts); };
      loadPacks().then(go); setTimeout(go, 2500); // never wait long: the base cam is ready either way
      return;
    }
    finishOpen(opts);
  }
  function finishOpen(opts) {
    motionMode();
    hour = opts.hour != null ? +opts.hour : localHour();
    setting = pickSetting(opts.setting);
    if (MUS()) MUS().scene(setting.id, hour); syncMusBtn(); ambSync();
    ambient = []; parts = []; bubbles = []; outgoing = null; trick = null; comboLeft = 0; bgKey = ''; clock = 0; stats.maxOut = 0;
    EVENT = opts.event !== undefined ? (opts.event ? eventFor(new Date(opts.event)) : null) : eventFor(new Date()); storyPlayed = false; forceRare = !!opts.rare;
    var ph = phaseOf(hour); whereEl.textContent = 'Pal cam · ' + (EVENT && EVENT.special ? EVENT.name + ' · ' : '') + ph.charAt(0).toUpperCase() + ph.slice(1) + ' at ' + setting.name;
    resize();
    R = [renderDefaults(0), renderDefaults(1)];
    // they come running in from either side, then the first activity (a random one) begins
    R[0].x = cx() - span() + 4; R[1].x = cx() + span() - 4;
    var first = opts.act && BYID[opts.act] ? BYID[opts.act] : null;
    if (first) removeFromBag(opts.act);
    if (!first && setting.id === 'theater' && BYID[MOVIE.id]) first = BYID[MOVIE.id]; // the theater opens on the movie
    // sometimes the story continues where it left off, or the season says hello first
    if (!first && !opts.noStory && Math.random() < 0.35) { first = nextStoryPart(); if (first) storyPlayed = stats.acts; }
    if (!first && EVENT && Math.random() < 0.35) { var evs = ACTS.filter(function (a) { return a.event && fits(a); }); if (evs.length) first = evs[Math.floor(Math.random() * evs.length)]; }
    if (!first) first = pickNext();
    cur = null; mode = 'travel'; startTravel(first, { user: true });
    renderTally(null); renderFacts();
    run();
  }
  function close() {
    if (!isOpen) return;
    if (AD.on) AD.end();
    isOpen = false; halt(); if (MUS()) MUS().stop(); if (AMB()) AMB().stop(); ov.hidden = true; document.documentElement.classList.remove('pc-lock');
    var o = openerEl; openerEl = null;
    if (o && o.focus && document.contains(o)) { try { o.focus({ preventScroll: true }); } catch (e) { o.focus(); } }
  }
  function next(surprise) {
    if (!isOpen || tuning) return;
    if (paused) setPaused(false);
    trick = null;
    var act = surprise ? pickNext(function (a) { return a.kind === 'surprising' || a.kind === 'cool'; }) : pickNext();
    if (surprise) { burst(cx(), 90, 16, 'confetti', { speed: 0.16, spread: 3 }); }
    comboLeft = 0; pendingNext = null; startTravel(act, { intro: surprise, user: true });
  }

  // ---------- hooking up the buttons ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-palcam-open]');
    if (!b) return; e.preventDefault(); open({ opener: b });
  });

  // For testing and for the curious. Nothing is sent anywhere.
  window.TOLPalsCam = {
    open: open, close: close, next: function () { next(false); }, surprise: function () { next(true); }, trick: function (i, id) { return doTrick(i, id); },
    trickBusy: function () { return !!trick; }, trickLog: function () { return trickLog.slice(); }, caption: function () { return capMain ? capMain.textContent + ' | ' + capPunch.textContent : ''; },
    tricks: function () { if (!ACTS.length) loadActs(); return TRICKS.map(function (l) { return l.map(function (t) { return { id: t.id, name: t.name }; }); }); },
    facts: function () { return shownFacts.map(function (l) { return l.map(function (f) { return f.k; }); }); }, factCounts: function () { if (!ACTS.length) loadActs(); return [FACTS[0].length, FACTS[1].length]; },
    isOpen: function () { return isOpen; },
    // the TV (pal-cam-tv.html?receiver=1) can't ask where it is: the phone that cast it sends its rounded spot instead
    weatherAt: function (lat, lon) { lat = Math.round(+lat * 10) / 10; lon = Math.round(+lon * 10) / 10; if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return false; wxBusy = false; wxFetch(lat, lon); return true; },
    weatherRefresh: function () { wxStart(false); }, // fetched again when the last reading is over 20 minutes old
    newPlace: function () { if (!isOpen) return false; wantPlace = true; return true; }, // after the current moment, on to a new place
    adBreak: function (fit) { if (!isOpen || MB.prev || setting.id === 'theater') return false; AD.forceFit = fit == null ? null : Math.max(0, Math.floor(+fit) || 0); AD.load(); var go = function () { AD.last = clock; AD.dur = 58500 * SPEED; startTravel(AD, {}); }; if (AD.buf) go(); else { var n = 0, w = setInterval(function () { if (AD.buf || ++n > 40) { clearInterval(w); go(); } }, 150); } return true; },
    movieBreak: function () { if (!isOpen || MB.prev || setting.id === 'theater' || !BYID[MOVIE.id]) return false; MB.prev = setting; MB.last = clock; TH.clip = null; toSetting(SETTINGS.filter(function (x) { return x.id === 'theater'; })[0]); startTravel(BYID[MOVIE.id], {}); return true; },
    // for testing: play one activity now (moving to a place it belongs, if it has one)
    playAct: function (id, place) { var a = BYID[id]; if (!isOpen || !a || MB.prev || a.ad) return false; var st = place ? settingById(place) : null; if (st && st !== setting) toSetting(st); else if (a.where && a.where.indexOf(setting.id) < 0) { st = settingById(a.where[0]); if (st) toSetting(st); } startTravel(a, {}); return true; },
    settingId: function () { return setting && setting.id; }, soundNote: function () { return noteOpen(); }, hideSoundNote: function () { hideNote(false); },
    frames: function () { return frames.slice(); }, resetFrames: function () { frames.length = 0; },
    heads: function () { return R.map(function (r) { return r.hide || r.alpha < 0.3 ? null : r.headM || null; }); }, // for testing: each pal's head (canvas transform)
    state: function () {
      var r = cv ? cv.getBoundingClientRect() : { left: 0, top: 0 };
      function toClient(x, y) { return [r.left + OX + x * K, r.top + OY + y * K]; }
      return {
        open: isOpen, tuning: tuning, event: EVENT && (EVENT.special || EVENT.season), reduced: RM, mode: mode, trick: trick ? trick.def.id : null, act: cur ? cur.act.id : trav ? trav.act.id : null, t: cur ? cur.t : trav ? trav.t : 0, setting: setting.id, hour: hour, phase: phaseOf(hour),
        count: ACTS.length, stats: JSON.parse(JSON.stringify(stats)), particles: parts.length,
        stage: { l: toClient(0, 0)[0], t: toClient(0, 0)[1], r: toClient(LW, LH)[0], b: toClient(LW, LH)[1] },
        dogs: R.map(function (q) {
          var sc = S * q.scale, y = G + q.dy - q.lift, a = toClient(q.x - 42 * sc, y - 62 * sc), b = toClient(q.x + 42 * sc, y + 4);
          return { x: q.x, lift: q.lift, pose: q.pose, l: a[0], t: a[1], r: b[0], b: b[1] };
        })
      };
    },
    acts: function () { if (!ACTS.length) loadActs(); return ACTS.map(function (a) { return { id: a.id, name: a.name, kind: a.kind, time: a.time || 'any', where: a.where || null, event: a.event || null, story: a.story || null, rare: !!a.rare }; }); },
    interludes: function () { if (!ACTS.length) loadActs(); return INTER.map(function (a) { return a.id; }); },
    settings: function () { return SETTINGS.map(function (s) { return s.id; }); },
    // Read-only painting API (used by the Frequency Buddies player, buddies-player.js):
    // paintScene(ctx, id, w, h, hour, opts) paints setting `id` into ctx (w x h pixels) and returns the stage
    // geometry { LW, LH, G, k, ox, oy, x0, x1, y0, y1, dark, env }: draw on the stage with
    // ctx.setTransform(k, 0, 0, k, ox, oy). opts: lwMin, lwMax, oyRatio (layout), env: extra fields for the
    // painter (e.g. { bare: true } leaves the treehouse off its tree), reduced. Returns null for an unknown id.
    paintScene: function (ctx, id, w, h, hour, opts) {
      var st = settingById(id); if (!st || !ctx) return null; opts = opts || {};
      var geo = geoFor(w, h, opts), env = paintBg(ctx, st, hour == null ? 12 : +hour, w, h, geo.k, geo.ox, geo.oy, !!opts.reduced, opts.env || null);
      geo.dark = env.dark; geo.env = env; return geo;
    },
    paintAmbient: function (ctx, id, env, t, layer) { var st = settingById(id); if (st && st.ambient) { try { st.ambient(ctx, env, t, layer); } catch (e) { /* a painter's hiccup never stops the show */ } } },
    sceneInfo: function (id) { var st = settingById(id); return st ? { id: st.id, name: st.name, indoor: !!st.indoor, water: !!st.water, snow: !!st.snow, dream: !!st.dream, leaves: !!st.leaves, fireflies: !!st.fireflies, ambient: !!st.ambient } : null; },
    skyAt: function (h) { return skyAt(h); },
    packsReady: function () { return packsDone; },
    loadPacks: function () { return loadPacks().then(function () { return ACTS.length; }); },
    stories: function () { return STORIES.map(function (a) { return { id: a.id, parts: a.parts.slice(), done: (mem.story || {})[a.id] || 0 }; }); },
    event: function () { return EVENT; },
    U: U, rnd: rnd
  };
})();
