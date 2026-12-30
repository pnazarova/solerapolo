/* Solera Polo · the turning globe on the home page.
   Drag it to turn it. Choose a place, on the globe or in the list, and it turns there, comes closer
   and opens the card. On a phone the four names stand in one row under the globe and the cards lie on
   top of each other, so nothing on the page moves. It starts at the place that is in season now. The places themselves are in
   _data/places.yml, the coastlines in globe-data.js. Draws only while something moves. */
(function () {
  'use strict';

  var root = document.querySelector('[data-globe]');
  if (!root) { return; }
  var RAD = Math.PI / 180;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var box = root.querySelector('.globe-box'), canvas = box.querySelector('canvas');
  var out = root.querySelector('.globe-out'), hint = root.querySelector('.globe-hint');
  var ctx = canvas.getContext && canvas.getContext('2d');
  var data = window.SOLERA_WORLD;

  /* ---------- the places, read from the page ---------- */

  var month = new Date().getMonth() + 1;
  var spots = Array.prototype.map.call(root.querySelectorAll('.spot[data-spot]'), function (el) {
    var look = el.dataset.look.split(',').map(Number);
    var s = {
      key: el.dataset.spot, el: el, lat: +el.dataset.lat, lon: +el.dataset.lon,
      look: { lat: look[0], lon: look[1], zoom: +el.dataset.zoom },
      now: el.dataset.months.split(',').map(Number).indexOf(month) >= 0,
      button: el.querySelector('.spot-name'), body: el.querySelector('.spot-body'),
      pin: box.querySelector('[data-pin="' + el.dataset.spot + '"]')
    };
    s.v = vector(s.lon, s.lat);
    el.classList.toggle('in-season', s.now);
    Array.prototype.forEach.call(el.querySelectorAll('.spot-now'), function (n) { n.hidden = !s.now; });
    return s;
  });
  var open = null;

  function show(spot) {
    open = spot;
    spots.forEach(function (s) {
      var on = s === spot;
      s.el.classList.toggle('open', on);
      s.button.setAttribute('aria-expanded', on ? 'true' : 'false');
      s.pin.classList.toggle('on', on);
    });
  }

  /* on a computer one card closes while another opens. The old one closes at once and the page is set
     right in the same moment, so what was pressed stays where it is. A phone needs none of this. */
  var phone = window.matchMedia('(max-width:820px)');

  function change(spot, el) {
    if (phone.matches) { show(spot); return; }
    var top = el.getBoundingClientRect().top;
    show(spot);
    var d = el.getBoundingClientRect().top - top;
    if (Math.abs(d) > 0.5) { window.scrollBy({ top: d, left: 0, behavior: 'instant' }); }
  }

  root.classList.add('ready');
  show(spots.filter(function (s) { return s.now; })[0] || spots[0]);

  if (!ctx || !data) {
    root.classList.add('no-globe');
    spots.forEach(function (s) { s.button.addEventListener('click', function () { change(open === s && !phone.matches ? null : s, s.button); }); });
    return;
  }

  /* ---------- lines as points on a ball ---------- */

  function vector(lon, lat) {
    var c = Math.cos(lat * RAD);
    return [c * Math.sin(lon * RAD), Math.sin(lat * RAD), c * Math.cos(lon * RAD)];
  }
  function unpack(list, scale) {
    return list.map(function (l) {
      var o = new Float32Array(l.length / 2 * 3), x = 0, y = 0;
      for (var i = 0, k = 0; i < l.length; i += 2) {
        x += l[i]; y += l[i + 1];
        var v = vector(x / scale, y / scale); o[k++] = v[0]; o[k++] = v[1]; o[k++] = v[2];
      }
      return o;
    });
  }
  function lines(fn, count) {
    var o = new Float32Array((count + 1) * 3);
    for (var i = 0; i <= count; i++) { var v = fn(i / count); o[i * 3] = v[0]; o[i * 3 + 1] = v[1]; o[i * 3 + 2] = v[2]; }
    return o;
  }

  var world = unpack(data.world, 10);
  var near = data.near.map(function (n) { return { box: n.box, coast: unpack(n.coast, 100), borders: unpack(n.borders, 100) }; });
  var grid = [], g;
  for (g = -180; g < 180; g += 30) { (function (lon) { grid.push(lines(function (t) { return vector(lon, -80 + 160 * t); }, 40)); })(g); }
  for (g = -60; g <= 60; g += 30) { (function (lat) { grid.push(lines(function (t) { return vector(-180 + 360 * t, lat); }, 72)); })(g); }

  /* the way between the two homes, lifted a little off the ground */
  function byKey(k) { return spots.filter(function (s) { return s.key === k; })[0]; }
  var from = byKey('sotogrande'), to = byKey('pilar'), route = null;
  if (from && to) {
    var w = Math.acos(from.v[0] * to.v[0] + from.v[1] * to.v[1] + from.v[2] * to.v[2]);
    route = lines(function (t) {
      var a = Math.sin((1 - t) * w) / Math.sin(w), b = Math.sin(t * w) / Math.sin(w), up = 1 + 0.13 * Math.sin(Math.PI * t);
      return [0, 1, 2].map(function (i) { return (a * from.v[i] + b * to.v[i]) * up; });
    }, 60);
  }

  /* ---------- drawing ---------- */

  var size = 0, dpr = 1, view = { lon: 0, lat: 0, zoom: 1 }, m = [], R = 0, mid = 0, lens = 0, fine = 0;

  function turnTo() {
    /* rows of the rotation that brings (lon, lat) to the front */
    var cl = Math.cos(view.lon * RAD), sl = Math.sin(view.lon * RAD), cp = Math.cos(view.lat * RAD), sp = Math.sin(view.lat * RAD);
    m = [cl, 0, -sl, -sp * sl, cp, -sp * cl, cp * sl, sp, cp * cl];
  }
  function stroke(list, colour, width, alpha) {
    if (alpha <= 0.01) { return; }
    ctx.beginPath();
    for (var n = 0; n < list.length; n++) {
      var l = list[n], pen = false, px = 0, py = 0, pz = 0;
      for (var i = 0; i < l.length; i += 3) {
        var a = l[i], b = l[i + 1], c = l[i + 2];
        var x = m[0] * a + m[1] * b + m[2] * c, y = m[3] * a + m[4] * b + m[5] * c, z = m[6] * a + m[7] * b + m[8] * c;
        if (z >= 0) {
          if (!pen) {
            if (i && pz < 0) { edge(px, py, pz, x, y, z, true); ctx.lineTo(mid + x * R, mid - y * R); }
            else { ctx.moveTo(mid + x * R, mid - y * R); }
            pen = true;
          } else { ctx.lineTo(mid + x * R, mid - y * R); }
        } else if (pen) { edge(px, py, pz, x, y, z, false); pen = false; }
        px = x; py = y; pz = z;
      }
    }
    ctx.globalAlpha = alpha; ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke(); ctx.globalAlpha = 1;
  }
  function edge(ax, ay, az, bx, by, bz, start) {
    /* where a line passes behind the globe, end it exactly at the rim */
    var t = az / (az - bz), x = ax + (bx - ax) * t, y = ay + (by - ay) * t, d = Math.sqrt(x * x + y * y) || 1;
    if (start) { ctx.moveTo(mid + x / d * R, mid - y / d * R); } else { ctx.lineTo(mid + x / d * R, mid - y / d * R); }
  }
  function place(v) {
    return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  }
  function closeUp() {
    if (view.zoom < 2.4) { return null; }
    return near.filter(function (n) { return view.lon > n.box[0] + 5 && view.lon < n.box[2] - 5 && view.lat > n.box[1] + 4 && view.lat < n.box[3] - 4; })[0] || null;
  }
  var shown = near[0];

  function draw() {
    if (!size) { return; }
    turnTo();
    R = lens * view.zoom;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    ctx.save();
    ctx.beginPath(); ctx.arc(mid, mid, lens, 0, 7); ctx.clip();
    var shade = ctx.createRadialGradient(mid - lens * 0.35, mid - lens * 0.4, lens * 0.1, mid, mid, lens);
    shade.addColorStop(0, '#FDFCF9'); shade.addColorStop(1, '#F3F0E8');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, size, size);

    stroke(grid, '#E3DED2', 0.8, 1);
    stroke(world, '#A09A8B', 1, 1 - fine);
    if (fine > 0.01) { stroke(shown.borders, '#CFC9BA', 1, fine); stroke(shown.coast, '#8A8578', 1.2, fine); }

    if (route) {
      ctx.beginPath();
      var pen = false;
      for (var i = 0; i < route.length; i += 3) {
        var p = place([route[i], route[i + 1], route[i + 2]]);
        var seen = p[2] > 0 || p[0] * p[0] + p[1] * p[1] > 1;
        if (seen) { if (pen) { ctx.lineTo(mid + p[0] * R, mid - p[1] * R); } else { ctx.moveTo(mid + p[0] * R, mid - p[1] * R); } }
        pen = seen;
      }
      ctx.strokeStyle = '#C8B891'; ctx.lineWidth = 1.8; ctx.globalAlpha = 1 - 0.55 * fine; ctx.stroke(); ctx.globalAlpha = 1;
    }

    spots.forEach(function (s) {
      var p = place(s.v), x = mid + p[0] * R, y = mid - p[1] * R;
      s.x = x; s.y = y;
      s.seen = p[2] > 0.08 && Math.pow(x - mid, 2) + Math.pow(y - mid, 2) < Math.pow(lens - 6, 2);
      if (s.seen && s.now) { ctx.fillStyle = 'rgba(200,184,145,.5)'; ctx.beginPath(); ctx.arc(x, y, 12, 0, 7); ctx.fill(); }
    });
    spots.forEach(function (s) {
      if (!s.seen) { return; }
      var on = s === open;
      ctx.fillStyle = on || s.now ? '#1A1A18' : '#A09A8B';
      ctx.beginPath(); ctx.arc(s.x, s.y, on ? 4.6 : 3.4, 0, 7); ctx.fill();
      if (on) { ctx.strokeStyle = '#1A1A18'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(s.x, s.y, 9, 0, 7); ctx.stroke(); }
    });
    ctx.restore();

    ctx.strokeStyle = '#CFC9BA'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(mid, mid, lens, 0, 7); ctx.stroke();

    spots.forEach(function (s) {
      s.pin.style.visibility = s.seen ? 'visible' : 'hidden';
      s.pin.style.transform = 'translate(' + s.x.toFixed(1) + 'px,' + s.y.toFixed(1) + 'px)' + (s.pin.classList.contains('left') ? ' translate(-100%,-50%)' : ' translate(0,-50%)');
    });
  }

  /* ---------- movement ---------- */

  var trip = null, spin = { lon: 0, lat: 0 }, held = false, frame = 0, visible = false, last = 0;

  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function wrap(d) { return ((d + 540) % 360) - 180; }

  function tick(now) {
    frame = 0;
    var dt = Math.min(50, now - last || 16); last = now;
    var busy = false;
    if (trip) {
      var t = Math.min(1, (now - trip.start) / trip.time), e = ease(t);
      view.lon = trip.a.lon + trip.dlon * e;
      view.lat = trip.a.lat + (trip.b.lat - trip.a.lat) * e;
      /* a long way is flown from further out */
      view.zoom = Math.exp(Math.log(trip.a.zoom) + Math.log(trip.b.zoom / trip.a.zoom) * e) * Math.pow(trip.dip, Math.sin(Math.PI * e));
      if (t === 1) { trip = null; view.lon = wrap(view.lon); }
      busy = true;
    } else if (!held && (Math.abs(spin.lon) > 0.002 || Math.abs(spin.lat) > 0.002)) {
      view.lon += spin.lon * dt; view.lat = clamp(view.lat + spin.lat * dt);
      var slow = Math.pow(0.995, dt); spin.lon *= slow; spin.lat *= slow;
      busy = true;
    }
    var c = closeUp(); if (c) { shown = c; }
    var goal = c ? 1 : 0;
    if (Math.abs(goal - fine) > 0.01) { fine += (goal - fine) * (1 - Math.pow(0.992, dt)); busy = true; } else { fine = goal; }
    draw();
    if (busy && visible) { frame = requestAnimationFrame(tick); }
  }
  function wake() { if (!frame && visible) { last = performance.now(); frame = requestAnimationFrame(tick); } }
  function clamp(lat) { return Math.max(-70, Math.min(70, lat)); }

  function travel(b, time) {
    spin.lon = spin.lat = 0;
    out.hidden = b.zoom <= 1.05;
    if (still.matches || !size) { trip = null; view = { lon: b.lon, lat: b.lat, zoom: b.zoom }; var c = closeUp(); if (c) { shown = c; } fine = c ? 1 : 0; draw(); return; }
    var dlon = wrap(b.lon - view.lon), far = Math.abs(dlon) + Math.abs(b.lat - view.lat);
    trip = {
      a: { lon: view.lon, lat: view.lat, zoom: view.zoom }, b: b, dlon: dlon, start: performance.now(),
      dip: far > 25 ? Math.min(1, 1.05 / Math.sqrt(view.zoom * b.zoom)) : 1,
      time: time || (far > 25 ? 2000 : 1300)
    };
    wake();
  }
  function whole(s) { return { lon: s.look.lon + (s.lat > 0 ? -14 : 12), lat: s.look.lat * 0.45, zoom: 1 }; }

  function choose(s, onGlobe) {
    change(s, onGlobe ? box : s.button);
    travel(s.look);
    if (phone.matches) { return; }
    /* if the card has opened below the edge of the screen, bring it up.
       After a choice on the globe, wait until the globe has arrived. */
    setTimeout(function () {
      var r = s.el.getBoundingClientRect(), space = window.innerHeight;
      if (open === s && (r.top < 60 || (r.top > space * 0.5 && r.bottom > space))) {
        window.scrollBy({ top: r.top - Math.min(space * 0.4, 320), left: 0, behavior: still.matches ? 'instant' : 'smooth' });
      }
    }, still.matches ? 0 : onGlobe ? 1500 : 620);
  }

  spots.forEach(function (s) {
    s.button.addEventListener('click', function () { if (open === s && view.zoom > 1.05 && !trip) { travel(whole(s)); } else { choose(s, false); } });
    s.pin.addEventListener('click', function () { if (!moved) { choose(s, true); } });
  });
  out.addEventListener('click', function () { travel(whole(open || spots[0])); });

  /* ---------- turning it by hand ---------- */

  var grip = null, moved = false;

  box.addEventListener('pointerdown', function (e) {
    if (e.button) { return; }
    grip = { x: e.clientX, y: e.clientY, id: e.pointerId, t: performance.now() };
    moved = false; spin.lon = spin.lat = 0;
  });
  window.addEventListener('pointermove', function (e) {
    if (!grip || e.pointerId !== grip.id) { return; }
    var dx = e.clientX - grip.x, dy = e.clientY - grip.y;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 5) { return; }
    /* a finger moving up or down is scrolling the page, not turning the globe */
    if (!moved && e.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) { grip = null; return; }
    if (!moved) { moved = held = true; trip = null; box.classList.add('held'); hint.classList.add('done'); }
    var now = performance.now(), dt = Math.max(8, now - grip.t), k = 1 / R / RAD;
    view.lon -= dx * k; view.lat = clamp(view.lat + dy * k);
    spin.lon = spin.lon * 0.6 - dx * k / dt * 0.4; spin.lat = spin.lat * 0.6 + dy * k / dt * 0.4;
    grip.x = e.clientX; grip.y = e.clientY; grip.t = now;
    wake();
  });
  function release(e) {
    if (!grip || e.pointerId !== grip.id) { return; }
    if (moved && (still.matches || performance.now() - grip.t > 90)) { spin.lon = spin.lat = 0; }
    grip = null; held = false; box.classList.remove('held');
    wake();
    setTimeout(function () { moved = false; }, 0);
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);

  canvas.addEventListener('click', function (e) {
    if (moved) { return; }
    var r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = null, far = 24;
    spots.forEach(function (s) { var d = Math.sqrt(Math.pow(s.x - x, 2) + Math.pow(s.y - y, 2)); if (s.seen && d < far) { far = d; best = s; } });
    if (best) { choose(best, true); }
  });

  /* ---------- starting, resizing, resting ---------- */

  function layout() {
    var w = box.clientWidth;
    if (!w) { return; }
    size = w; mid = w / 2; lens = w / 2 - 4; dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.height = Math.round(w * dpr);
    draw();
  }
  var first = whole(open), started = false;
  view = { lon: first.lon, lat: first.lat, zoom: 1 };

  function begin() {
    if (started) { return; }
    started = true;
    if (still.matches) { draw(); return; }
    /* comes into view turning, and stops at the place that is in season */
    view.lon = first.lon + 95;
    travel(first, 2400);
  }

  if ('ResizeObserver' in window) { new ResizeObserver(layout).observe(box); } else { window.addEventListener('resize', layout); }
  layout();
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) {
      var e = en[en.length - 1];
      visible = e.isIntersecting;
      if (visible) { if (e.intersectionRatio > 0.3) { begin(); } wake(); }
    }, { threshold: [0, 0.35] }).observe(box);
  } else { visible = started = true; draw(); }
})();
