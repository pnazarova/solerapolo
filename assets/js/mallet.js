/* Solera Polo · the mallet and ball at the top of the home page.
   The pictures are rendered from a true to life model: manau cane, wooden head, gold tips and gold binding.
   The mallet hangs from above the frame like the L in the logo, swings once when the page starts to
   scroll, and always comes back to rest upright. It strikes with the long side of the head, as in polo,
   so the ball travels towards the viewer. Between two pictures the script bends the nearest ones to the
   exact angle, so the movement is smooth with only a few files. Draws only while something moves.
   Stays still when the visitor has asked for less motion. The list of pictures is in mallet-data.js. */
(function () {
  'use strict';

  var host = document.querySelector('[data-mallet]'), data = window.SOLERA_MALLET;
  if (!host || !data) { return; }
  var canvas = host.querySelector('canvas'), ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) { return; }

  var RAD = Math.PI / 180, L = 1.26, HEAD_Y = 0.040, BALL_R = 0.0415, BALL_Z = 0.128;   /* metres */
  var TURN = -24 * RAD, TILT = 12 * RAD, FAR = 2.7;                                       /* the camera */
  var START_AFTER = 60;                                                                  /* pixels of scroll before it swings */
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var small = window.innerWidth <= 820;

  /* ---------- where a point in the scene appears, in metres from the point the camera looks at ---------- */

  var cy = Math.cos(TURN), sy = Math.sin(TURN), cx = Math.cos(TILT), sx = Math.sin(TILT);
  function seen(x, y, z) {
    y -= 0.05;
    var k = FAR / (FAR - (-cx * sy * x + sx * y + cx * cy * z));
    return { x: (cy * x + sy * z) * k, y: (sx * sy * x + cx * y - sx * cy * z) * k, k: k };
  }
  var hand = seen(0, HEAD_Y + L, 0);
  function headAt(a) { return seen(0, HEAD_Y + L - Math.cos(a * RAD) * L, Math.sin(a * RAD) * L); }

  /* the lamp, and where it throws the shadow of a point on the ground */
  var LAMP = [-1.35, 2.3, 1.35];
  function shadowOf(x, y, z) { var t = LAMP[1] / (LAMP[1] - y); return seen(LAMP[0] + (x - LAMP[0]) * t, 0, LAMP[2] + (z - LAMP[2]) * t); }
  var handShadow = shadowOf(0, HEAD_Y + L, 0);
  function headShadowAt(a) { return shadowOf(0, HEAD_Y + L - Math.cos(a * RAD) * L, Math.sin(a * RAD) * L); }

  /* ---------- the pictures ---------- */

  var set = small ? data.small : data.large, folder = data.folder + (small ? 'small/' : 'large/');
  /* each picture: where it goes (x, y, width, height), then its sheet and its place on that sheet */
  var sheets = {}, waiting = 0;
  function load(name, then) {
    var i = new Image(), s = { img: i, ok: false };
    function done() { s.ok = true; waiting--; then(); }
    sheets[name] = s; waiting++;
    i.onload = function () { if (i.decode) { i.decode().then(done, done); } else { done(); } };
    i.src = data.src ? data.src[(small ? 'small/' : 'large/') + name] : folder + name + '.webp';
  }
  function put(name, x, y, k) {
    var p = set[name];
    ctx.drawImage(sheets[p[4]].img, p[5], p[6], p[7], p[8], x + p[0] * k, y + p[1] * k, p[2] * k, p[3] * k);
  }
  function there(name) { var p = set[name]; return p && sheets[p[4]] && sheets[p[4]].ok; }

  /* ---------- where it stands on the page ---------- */

  var W = 0, H = 0, dpr = 1, stage = { x: 0, y: 0, scale: 700 };
  function layout() {
    var box = host.getBoundingClientRect();
    if (!box.width || !box.height) { return false; }
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = box.width; H = box.height;
    var w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (window.innerWidth > 820) {
      var inner = document.querySelector('.opener .container').getBoundingClientRect();
      stage.x = inner.right - 24 - Math.max(130, Math.min(225, inner.width * 0.2)) - box.left;
      stage.y = H - 158;
      stage.scale = Math.max(560, Math.min(790, inner.width * 0.7));
    } else {
      stage.x = W * 0.74; stage.y = H - 78; stage.scale = 560;
    }
    return true;
  }

  /* ---------- drawing ---------- */

  function picture(name, at, angle, alpha) {
    /* the picture shows the mallet at the angle "at": lean it round the hand until it stands at "angle".
       The shadow (h) lies on the ground, so it leans round the shadow of the hand. */
    if (alpha <= 0 || !there(name)) { return; }
    var flat = name.charAt(0) === 'h', a = flat ? headShadowAt(at) : headAt(at), b = flat ? headShadowAt(angle) : headAt(angle), o = flat ? handShadow : hand;
    var s = stage.scale * dpr, q = s / data.scale;
    /* page: x = X * s + stage.x, y = stage.y - Y * s. X and Y are metres in the scene. */
    var ox = stage.x * dpr + o.x * s, oy = stage.y * dpr - o.y * s;
    var vx = (a.x - o.x) * s, vy = -(a.y - o.y) * s, dx = (b.x - a.x) * s, dy = -(b.y - a.y) * s, n = vx * vx + vy * vy, c = (ox * vx + oy * vy) / n;
    ctx.setTransform(1 + dx * vx / n, dy * vx / n, dx * vy / n, 1 + dy * vy / n, -dx * c, -dy * c);
    ctx.globalAlpha = alpha;
    put(name, stage.x * dpr, stage.y * dpr, q);
  }

  function draw() {
    if (!W) { return; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.globalCompositeOperation = 'lighter';      /* two pictures mixed in this way give one, without showing through */
    if (blur) { picture(blur.name, blur.at, angle, show); }
    else {
      var step = data.step, lo = Math.max(data.from, Math.min(data.to - step, Math.floor(angle / step) * step));
      var w = Math.max(0, Math.min(1, ((angle - lo) / step - 0.3) / 0.4)); w = w * w * (3 - 2 * w);
      if (!ready) { picture('h0', 0, angle, show); ctx.globalCompositeOperation = 'source-over'; picture('a0', 0, angle, show); }
      else {
        ['h', 'a'].forEach(function (k) {
          if (k === 'a' && (w === 0 || w === 1)) { ctx.globalCompositeOperation = 'source-over'; }
          picture(k + lo, lo, angle, show * (1 - w)); picture(k + (lo + step), lo + step, angle, show * w);
        });
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    if (ball.show > 0 && there('ball')) {
      var o = seen(0, BALL_R, BALL_Z), n = seen(0, ball.y, ball.z), s = stage.scale * dpr, q = s / data.scale, g = n.k / o.k;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = show * ball.show;
      put('ball', stage.x * dpr + (n.x - o.x * g) * s, stage.y * dpr - (n.y - o.y * g) * s, q * g);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- the movement ---------- */

  var state = 'wait', since = 0, show = 0, angle = 0, blur = null, ready = false;
  var ball = { z: BALL_Z, y: BALL_R, show: 1 };
  var BACK = 0.70, HOLD = 0.07, DOWN = data.down, THROUGH = data.through, REST = 2.1;
  var STRIKE = BACK + HOLD + DOWN, CONTACT = STRIKE + 0.013;

  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function setState(s, now) { state = s; since = now; }
  function swingAngle(t) {
    var b = data.from, f = data.to;
    if (t < BACK) { return b * easeInOut(t / BACK); }
    t -= BACK; if (t < HOLD) { return b; }
    t -= HOLD; if (t < DOWN) { return b * (1 - Math.pow(t / DOWN, 2.1)); }
    t -= DOWN; if (t < THROUGH) { return f * (1 - Math.pow(1 - t / THROUGH, 2.6)); }
    t -= THROUGH; if (t < REST) { return f * Math.exp(-2.4 * t) * Math.cos(4.1 * t) * (1 - Math.pow(t / REST, 3)); }
    return 0;
  }

  function step(now) {
    var t = (now - since) / 1000;
    blur = null;
    if (state === 'arrive') {
      show = Math.min(1, t / 0.6);
      angle = -9 * Math.exp(-1.3 * t) * Math.cos(3.2 * t);
      if (t > 3.4) { angle = 0; setState('ready', now); }
      return true;
    }
    if (state === 'swing') {
      show = 1; angle = swingAngle(t);
      var f = Math.round((t - BACK - HOLD) * data.fps);
      if (f >= 1 && f <= data.blurred) { blur = { name: 's' + f, at: swingAngle(BACK + HOLD + f / data.fps) }; }
      var u = t - CONTACT;
      if (u > 0) { ball.z = BALL_Z + 3.3 * u; ball.y = BALL_R + Math.max(0, 0.75 * u - 4.9 * u * u); ball.show = ball.z < 2 ? 1 : 0; }
      if (t > STRIKE + THROUGH + REST) { angle = 0; setState('done', now); }
      return true;
    }
    if (state === 'back') {
      /* the page is at the top again: a new ball is put down */
      ball.z = BALL_Z; ball.y = BALL_R; ball.show = Math.min(1, t / 0.7);
      if (t > 0.7) { setState('ready', now); }
      return true;
    }
    return false;
  }

  var frame = 0, visible = true;
  function tick(now) { frame = 0; var busy = step(now); draw(); if (busy && visible) { frame = requestAnimationFrame(tick); } }
  function wake() { if (!frame && visible && !still.matches) { frame = requestAnimationFrame(tick); } }

  function onScroll() {
    if (still.matches || !W || !ready || !host.offsetHeight) { return; }
    var y = window.scrollY, foot = host.getBoundingClientRect().top + stage.y;
    if ((state === 'ready' || state === 'arrive') && y > START_AFTER && foot < window.innerHeight * 0.88 && foot > 0) {
      setState('swing', performance.now()); wake();
    } else if (state === 'done' && y < 12) { setState('back', performance.now()); wake(); }
  }

  /* first the resting picture, then, when the page has finished loading, the ones for the swing */
  function first() {
    if (waiting) { return; }
    if (!layout()) { return; }
    if (still.matches) { show = 1; state = 'ready'; draw(); return; }
    setState('arrive', performance.now()); wake();
    if (document.readyState === 'complete') { rest(); } else { window.addEventListener('load', rest); }
  }
  function rest() {
    Object.keys(set).forEach(function (n) { if (!sheets[set[n][4]]) { load(set[n][4], function () { if (!waiting) { warm(Object.keys(sheets)); } }); } });
  }
  /* touch every sheet once, one at a time, so that nothing has to be opened in the middle of the swing */
  function warm(names) {
    var n = names.shift();
    if (!n) { ready = true; onScroll(); return; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    ctx.drawImage(sheets[n].img, 0, 0, 2, 2, 0, 0, 1, 1); draw();
    setTimeout(function () { warm(names); }, 40);
  }
  load('rest', first);

  window.addEventListener('scroll', onScroll, { passive: true });
  function refresh() { if (layout() && state !== 'wait') { draw(); wake(); onScroll(); } }
  if ('ResizeObserver' in window) { new ResizeObserver(refresh).observe(host); } else { window.addEventListener('resize', refresh); }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) { visible = en[en.length - 1].isIntersecting; if (visible) { wake(); } }).observe(host);
  }
})();
