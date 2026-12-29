/* Solera Polo · the 3D mallet and ball at the top of the home page.
   Plain WebGL, no library. The mallet hangs from above the frame like the L in the logo,
   swings once when the page starts to scroll, and always comes back to rest upright.
   It strikes with the long side of the head, as in polo, so the ball travels towards the viewer.
   Draws only while something moves. Stays still when the visitor has asked for less motion.

   Things that are easy to change are in SETTINGS. Lengths are in metres, angles in degrees. */
(function () {
  'use strict';

  var host = document.querySelector('[data-mallet3d]');
  if (!host) { return; }
  var canvas = host.querySelector('canvas');
  var gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) { host.classList.add('unavailable'); return; }

  var SETTINGS = {
    length: 1.26,          /* from the hand to the middle of the head */
    head: 0.25,            /* length of the head */
    ball: 0.0415,          /* radius of the ball */
    backswing: -62,        /* how far the head goes back */
    follow: 34,            /* how far it follows through */
    cameraTurn: -24,       /* seen from slightly to one side */
    cameraSwing: -4,       /* moves round towards the front while it swings */
    cameraTilt: 12,        /* and from slightly above */
    cameraDistance: 2.7,
    startAfter: 60         /* pixels of scroll before it swings */
  };

  var RAD = Math.PI / 180;
  var L = SETTINGS.length;
  var HEAD_Y = 0.040;                       /* the head hangs just clear of the ground */
  var BALL_Z = 0.170;                       /* the ball waits a little in front of the head */
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var pointer = window.matchMedia('(hover: hover) and (pointer: fine)');

  /* ---------- shapes: everything is a profile turned round an axis ---------- */

  function turned(profile, around, sides) {
    /* profile: list of [radius, position along the axis]. around: 'x' or 'y'. */
    var v = [], idx = [], i, j;
    for (i = 0; i < profile.length; i++) {
      var a = profile[Math.max(i - 1, 0)], b = profile[Math.min(i + 1, profile.length - 1)];
      var dr = b[0] - a[0], dp = b[1] - a[1], len = Math.sqrt(dr * dr + dp * dp) || 1;
      var nr = dp / len, np = -dr / len;
      for (j = 0; j <= sides; j++) {
        var t = j / sides * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        var r = profile[i][0], p = profile[i][1];
        if (around === 'y') { v.push(r * c, p, r * s, nr * c, np, nr * s); }
        else { v.push(p, r * c, r * s, np, nr * c, nr * s); }
      }
    }
    var row = sides + 1;
    for (i = 0; i < profile.length - 1; i++) {
      for (j = 0; j < sides; j++) {
        var k = i * row + j;
        /* the order of the corners tells the graphics card which side is the outside */
        if (around === 'y') { idx.push(k, k + row, k + 1, k + 1, k + row, k + row + 1); }
        else { idx.push(k, k + 1, k + row, k + 1, k + row + 1, k + row); }
      }
    }
    return { v: new Float32Array(v), i: new Uint16Array(idx) };
  }

  function headProfile() {
    /* a cigar: fullest in the middle, tapering to softly rounded ends */
    var out = [], half = SETTINGS.head / 2, n = 40, edge = 0.010;
    for (var i = 0; i <= n; i++) {
      var u = -Math.cos(i / n * Math.PI);              /* closer together near the ends */
      var x = u * half;
      var r = 0.0268 - 0.0075 * Math.pow(Math.abs(u), 2.2);
      var fromEnd = half - Math.abs(x);
      if (fromEnd < edge) { r -= edge - Math.sqrt(Math.max(0, edge * edge - Math.pow(edge - fromEnd, 2))); }
      out.push([Math.max(r, 0.0002), x]);
    }
    out.unshift([0.0001, -half]); out.push([0.0001, half]);
    return out;
  }

  function shaftProfile() {
    /* cane: thinner towards the head, with a slight swelling at each node */
    var out = [], top = L + 0.1, n = 150;
    for (var i = 0; i <= n; i++) {
      var y = i / n * top;
      var node = (y - 0.115) / 0.19, d = Math.abs(node - Math.round(node)) * 0.19;
      out.push([0.0066 + 0.0030 * (y / top) + 0.00035 * Math.exp(-d * d / 0.00004), y]);
    }
    return out;
  }

  function ballProfile() {
    var out = [];
    for (var i = 0; i <= 28; i++) {
      var a = i / 28 * Math.PI;
      out.push([Math.sin(a) * SETTINGS.ball + 0.00001, -Math.cos(a) * SETTINGS.ball]);
    }
    return out;
  }

  var collar = [[0.0070, 0.0225], [0.0100, 0.0232], [0.0103, 0.028], [0.0094, 0.036], [0.0068, 0.0372]];

  /* ---------- shaders ---------- */

  var VERT = [
    'attribute vec3 aP; attribute vec3 aN;',
    'uniform mat4 uProj; uniform mat4 uModel;',
    'varying vec3 vP; varying vec3 vN; varying vec3 vL;',
    'void main(){',
    '  vec4 w = uModel * vec4(aP, 1.0);',
    '  vP = w.xyz; vL = aP; vN = mat3(uModel) * aN;',
    '  gl_Position = uProj * w;',
    '}'
  ].join('\n');

  var FRAG = [
    'precision highp float;',
    'varying vec3 vP; varying vec3 vN; varying vec3 vL;',
    'uniform vec3 uEye; uniform int uMat; uniform float uFade; uniform float uHeight; uniform float uShow;',
    'uniform vec3 uHeadA; uniform vec3 uHeadB; uniform vec3 uShaftA; uniform vec3 uShaftB; uniform vec3 uBall; uniform float uBallR;',
    'const vec3 SUN = vec3(-0.46, 0.80, 0.385);',

    'float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }',

    /* soft shadow of a rounded bar, and of a ball, seen from point p towards the light */
    'float barShadow(vec3 p, vec3 a, vec3 b, float r, float k){',
    '  vec3 ba = b - a, oa = p - a; float oad = dot(oa, SUN), dba = dot(SUN, ba), baba = dot(ba, ba), oaba = dot(oa, ba);',
    '  vec2 th = vec2(-oad * baba + dba * oaba, oaba - oad * dba) / max(baba - dba * dba, 1e-5);',
    '  th.x = max(th.x, 0.0001); th.y = clamp(th.y, 0.0, 1.0);',
    '  float d = length(a + ba * th.y - (p + SUN * th.x)) - r;',
    '  float s = clamp(k * d / (th.x + 0.02) + 0.5, 0.0, 1.0); return s * s * (3.0 - 2.0 * s); }',
    'float ballShadow(vec3 p, float k){ vec3 o = p - uBall; float t = max(-dot(o, SUN), 0.0001);',
    '  float d = length(o + SUN * t) - uBallR; float s = clamp(k * d / (t + 0.02) + 0.5, 0.0, 1.0); return s * s * (3.0 - 2.0 * s); }',

    /* the room it is photographed in: pale walls, a cream floor, one large window and one small one */
    'vec3 room(vec3 r, float rough){',
    '  float h = r.y * 0.5 + 0.5;',
    '  vec3 c = mix(vec3(0.42, 0.38, 0.31), vec3(0.93, 0.92, 0.89), smoothstep(0.25, 0.9, h));',
    '  float w = mix(0.03, 0.30, rough);',
    '  c += vec3(2.6, 2.5, 2.35) * smoothstep(0.80 - w, 0.80 + w, dot(r, normalize(vec3(-0.75, 0.45, 0.55)))) * (1.0 - 0.55 * rough);',
    '  c += vec3(1.1, 1.05, 0.95) * smoothstep(0.90 - w, 0.90 + w, dot(r, normalize(vec3(0.85, 0.35, 0.30)))) * (1.0 - 0.55 * rough);',
    '  return c; }',

    'void main(){',
    '  float fade = uShow * (uFade > 0.0 ? smoothstep(0.0, uFade, uHeight - gl_FragCoord.y) : 1.0);',

    '  if (uMat == 4) {',                                                   /* ground: only the shadows are drawn */
    '    float s = barShadow(vP, uHeadA, uHeadB, 0.024, 5.0) * mix(1.0, barShadow(vP, uShaftA, uShaftB, 0.007, 5.0), 0.85 * smoothstep(0.50, 0.05, length(vP.xz - uShaftA.xz))) * ballShadow(vP, 5.0);',
    '    vec3 ab = uHeadB - uHeadA; float t = clamp(dot(vP - uHeadA, ab) / dot(ab, ab), 0.0, 1.0); vec3 q = uHeadA + ab * t;',
    '    float touch = exp(-dot((vP - q).xz, (vP - q).xz) * 900.0) * exp(-max(q.y - 0.03, 0.0) * 22.0);',
    '    float bt = exp(-dot((vP - uBall).xz, (vP - uBall).xz) * 1500.0) * exp(-max(uBall.y - uBallR, 0.0) * 22.0);',
    '    float a = 1.0 - (1.0 - 0.30 * (1.0 - s)) * (1.0 - 0.34 * touch) * (1.0 - 0.42 * bt);',
    '    a *= fade * smoothstep(1.9, 0.9, length(vP.xz));',
    '    gl_FragColor = vec4(vec3(0.125, 0.112, 0.092) * a, a); return;',
    '  }',

    '  vec3 n = normalize(vN), v = normalize(uEye - vP), alb; float rough = 0.35, f0 = 0.045, metal = 0.0;',

    '  if (uMat == 0) {',                                                   /* cane */
    '    float g = noise(vec3(vL.x * 700.0, vL.y * 9.0, vL.z * 700.0));',
    '    alb = mix(vec3(0.43, 0.245, 0.095), vec3(0.56, 0.345, 0.150), g);',
    '    float nd = (vL.y - 0.115) / 0.19; nd = abs(nd - floor(nd + 0.5)) * 0.19;',
    '    alb *= 1.0 - 0.30 * exp(-nd * nd / 0.0000030); alb *= 0.88 + 0.20 * noise(vec3(vL.y * 11.0)); rough = 0.55;',
    '  } else if (uMat == 1) {',                                            /* head: dark hardwood with two gold bands */
    '    vec3 q = vec3(vL.x * 5.0, vL.y * 60.0 + 9.0, vL.z * 60.0);',
    '    float ring = noise(q) * 0.65 + noise(q * vec3(2.6, 3.1, 3.1)) * 0.35;',
    '    float fine = noise(vec3(vL.x * 38.0, vL.y * 900.0, vL.z * 900.0));',
    '    alb = mix(vec3(0.115, 0.047, 0.024), vec3(0.275, 0.128, 0.064), smoothstep(0.25, 0.8, ring)); alb *= 0.80 + 0.36 * fine;',
    '    float e = abs(abs(vL.x) - 0.092);',
    '    float band = smoothstep(0.0036, 0.0030, e);',
    '    alb = mix(alb, vec3(0.62, 0.48, 0.28), band); rough = mix(0.26, 0.34, band); metal = band * 0.6;',
    '  } else if (uMat == 2) {', '    alb = vec3(0.60, 0.46, 0.26); rough = 0.28; metal = 0.75;',
    '  } else {',                                                           /* ball */
    '    alb = vec3(0.86, 0.845, 0.80); rough = 0.5;',
    '    alb *= 1.0 - 0.22 * smoothstep(0.0011, 0.0004, abs(vL.y)); alb *= 0.97 + 0.05 * noise(vL * 90.0);',
    '  }',

    '  float sh = 1.0;',
    '  vec3 off = vP + n * 0.002;',
    '  if (uMat != 3) { sh *= ballShadow(off, 7.0); }',
    '  if (uMat != 1) { sh *= barShadow(off, uHeadA, uHeadB, 0.024, 7.0); }',
    '  if (uMat == 1 || uMat == 3) { sh *= barShadow(off, uShaftA, uShaftB, 0.008, 9.0); }',

    '  float nl = max(dot(n, SUN), 0.0) * sh;',
    '  float low = clamp(vP.y / 0.09, 0.0, 1.0);',                          /* darker close to the ground */
    '  float ao = mix(mix(0.42, 1.0, low), 1.0, n.y * 0.5 + 0.5);',
    '  if (uMat == 1) { ao *= 1.0 - 0.45 * exp(-dot(vL.xz, vL.xz) * 2600.0) * step(0.0, vL.y); }',
    '  vec3 sky = mix(vec3(0.46, 0.42, 0.35), vec3(0.72, 0.73, 0.74), n.y * 0.5 + 0.5) * ao;',
    '  vec3 col = alb * (1.0 - metal) * (sky + vec3(1.18, 1.10, 0.98) * nl);',

    '  vec3 r = reflect(-v, n); float fr = pow(1.0 - max(dot(n, v), 0.0), 5.0);',
    '  vec3 spec = mix(vec3(f0), alb, metal); spec += (1.0 - spec) * fr * (1.0 - rough) * 0.6;',
    '  col += spec * room(r, rough) * ao * mix(0.55, 1.0, sh);',
    '  vec3 hv = normalize(SUN + v); float p = mix(420.0, 26.0, rough);',
    '  col += spec * pow(max(dot(n, hv), 0.0), p) * nl * (p + 8.0) * 0.045;',

    '  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));',
    '  gl_FragColor = vec4(col * fade, fade);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { throw new Error(gl.getShaderInfoLog(s) || 'shader'); }
    return s;
  }

  var program, U = {}, meshes = {};

  function build() {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.bindAttribLocation(program, 0, 'aP');
    gl.bindAttribLocation(program, 1, 'aN');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { throw new Error(gl.getProgramInfoLog(program) || 'link'); }
    gl.useProgram(program);
    ['uProj', 'uModel', 'uEye', 'uMat', 'uFade', 'uHeight', 'uShow', 'uHeadA', 'uHeadB', 'uShaftA', 'uShaftB', 'uBall', 'uBallR']
      .forEach(function (n) { U[n] = gl.getUniformLocation(program, n); });

    var g = 2.2;
    var shapes = {
      shaft: turned(shaftProfile(), 'y', 20),
      head: turned(headProfile(), 'x', 48),
      collar: turned(collar, 'y', 32),
      ball: turned(ballProfile(), 'y', 44),
      ground: {
        v: new Float32Array([-g, 0, -g, 0, 1, 0, g, 0, -g, 0, 1, 0, -g, 0, g, 0, 1, 0, g, 0, g, 0, 1, 0]),
        i: new Uint16Array([0, 2, 1, 1, 2, 3])
      }
    };
    Object.keys(shapes).forEach(function (k) {
      var vb = gl.createBuffer(), ib = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, shapes[k].v, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shapes[k].i, gl.STATIC_DRAW);
      meshes[k] = { v: vb, i: ib, n: shapes[k].i.length };
    });
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.enable(gl.CULL_FACE);                /* only the side you see, so nothing shows through while it fades */
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
  }

  /* ---------- where it stands on the page ---------- */

  var W = 0, H = 0, dpr = 1, stage = { x: 0, y: 0, scale: 700, fade: 0 };

  function layout() {
    var box = host.getBoundingClientRect();
    if (!box.width || !box.height) { return false; }
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = box.width; H = box.height;
    var w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    if (window.innerWidth > 820) {
      /* computers: in the free space to the right of the headline, base level with the links */
      var inner = document.querySelector('.opener .container').getBoundingClientRect();
      stage.x = inner.right - 24 - Math.max(130, Math.min(225, inner.width * 0.2)) - box.left;
      stage.y = H - 158;
      stage.scale = Math.max(560, Math.min(790, inner.width * 0.7));
      stage.fade = 0;
    } else {
      /* phones: smaller, below the links, the shaft fading out upwards */
      stage.x = W * 0.78;
      stage.y = H - 74;
      stage.scale = 560;
      stage.fade = 70;
    }
    return true;
  }

  /* ---------- small matrix helpers (column order, as WebGL wants) ---------- */

  function camera(turn, tilt) {
    var T = [0, 0.05, 0], D = SETTINGS.cameraDistance, f = stage.scale * D;
    var cy = Math.cos(turn), sy = Math.sin(turn), cx = Math.cos(tilt), sx = Math.sin(tilt);
    /* view = tilt * turn, then step back */
    var r = [[cy, 0, sy], [sx * sy, cx, -sx * cy], [-cx * sy, sx, cx * cy]];
    var t = r.map(function (q) { return -(q[0] * T[0] + q[1] * T[1] + q[2] * T[2]); });
    t[2] -= D;
    var near = 0.15, far = 12, A = (far + near) / (near - far), B = 2 * far * near / (near - far);
    var sxp = 2 * f / W, syp = 2 * f / H, ox = 2 * stage.x / W - 1, oy = 1 - 2 * stage.y / H;
    var m = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      var vx = c < 3 ? r[0][c] : t[0], vy = c < 3 ? r[1][c] : t[1], vz = c < 3 ? r[2][c] : t[2];
      m[c * 4] = sxp * vx - ox * vz;
      m[c * 4 + 1] = syp * vy - oy * vz;
      m[c * 4 + 2] = A * vz + (c === 3 ? B : 0);
      m[c * 4 + 3] = -vz;
    }
    /* eye = T - R^T * (0,0,-D) */
    var eye = [T[0] + r[2][0] * D, T[1] + r[2][1] * D, T[2] + r[2][2] * D];
    return { m: m, eye: eye };
  }

  function swingMatrix(a) {
    /* turn by a round the hand, which is L above the middle of the head */
    var c = Math.cos(a), s = Math.sin(a), py = HEAD_Y + L;
    /* local point (x, y, z) has the head at y = 0; the hand is at y = L */
    return new Float32Array([1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, py - c * L, s * L, 1]);
  }

  function apply(m, p) {
    return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  }

  var FLAT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  function mesh(name, mat, model) {
    var b = meshes[name];
    gl.bindBuffer(gl.ARRAY_BUFFER, b.v);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.i);
    gl.uniform1i(U.uMat, mat); gl.uniformMatrix4fv(U.uModel, false, model);
    gl.drawElements(gl.TRIANGLES, b.n, gl.UNSIGNED_SHORT, 0);
  }

  /* ---------- the movement ---------- */

  var state = 'arrive';          /* arrive, ready, swing, done, back */
  var since = 0;                 /* when the current state began */
  var show = 0;                  /* fades in once, on arrival */
  var turn = SETTINGS.cameraTurn, angle = 0, ball = { z: BALL_Z, y: SETTINGS.ball, roll: 0, on: true };
  var look = { x: 0, to: 0 };    /* follows the mouse a little, so you can see round it */

  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function setState(s, now) { state = s; since = now; }

  var BACK = 0.62, HOLD = 0.06, DOWN = 0.21, THROUGH = 0.28, REST = 1.9;
  var STRIKE = BACK + HOLD + DOWN;
  var CONTACT = STRIKE + 0.016;  /* the head meets the ball just after its lowest point */

  function swingAngle(t) {
    var b = SETTINGS.backswing, f = SETTINGS.follow;
    if (t < BACK) { return b * easeInOut(t / BACK); }
    t -= BACK; if (t < HOLD) { return b; }
    t -= HOLD; if (t < DOWN) { return b * (1 - Math.pow(t / DOWN, 2.1)); }
    t -= DOWN; if (t < THROUGH) { return f * (1 - Math.pow(1 - t / THROUGH, 2.6)); }
    t -= THROUGH; if (t < REST) { return f * Math.exp(-2.5 * t) * Math.cos(4.3 * t) * (1 - Math.pow(t / REST, 3)); }
    return 0;
  }

  function step(now) {
    var t = (now - since) / 1000, busy = true;
    if (state === 'arrive') {
      show = Math.min(1, t / 0.7);
      angle = -13 * Math.exp(-1.25 * t) * Math.cos(3.4 * t);
      if (t > 3.4) { angle = 0; setState('ready', now); }
    } else if (state === 'swing') {
      show = 1;
      angle = swingAngle(t);
      turn = SETTINGS.cameraTurn + (SETTINGS.cameraSwing - SETTINGS.cameraTurn) *
        (t < STRIKE + THROUGH ? easeInOut(Math.min(1, t / BACK)) : 1 - easeInOut(Math.min(1, (t - STRIKE - THROUGH) / REST)));
      var u = t - CONTACT;
      if (u > 0) {
        ball.z = BALL_Z + 3.3 * u;
        ball.y = SETTINGS.ball + Math.max(0, 0.75 * u - 4.9 * u * u);
        ball.roll = 3.3 * u / SETTINGS.ball * 0.45;
        ball.on = ball.z < 2.05;
      }
      if (t > STRIKE + THROUGH + REST) { angle = 0; turn = SETTINGS.cameraTurn; setState('done', now); }
    } else if (state === 'back') {
      /* the page is at the top again: the ball rolls back into place */
      var p = Math.min(1, t / 1.15), e = 1 - Math.pow(1 - p, 3);
      ball.on = true; ball.y = SETTINGS.ball;
      ball.z = 2.0 + (BALL_Z - 2.0) * e;
      ball.roll = (ball.z - BALL_Z) / SETTINGS.ball;
      if (p === 1) { setState('ready', now); }
    } else { busy = false; }
    look.x += (look.to - look.x) * 0.08;
    if (Math.abs(look.to - look.x) > 0.0005) { busy = true; }
    return busy;
  }

  function draw() {
    if (!W) { return; }
    var cam = camera((turn + look.x * 12) * RAD, SETTINGS.cameraTilt * RAD);
    var m = swingMatrix(angle * RAD), h = SETTINGS.head / 2 - 0.02;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(U.uProj, false, cam.m);
    gl.uniform3fv(U.uEye, cam.eye);
    gl.uniform3fv(U.uHeadA, apply(m, [-h, 0, 0]));
    gl.uniform3fv(U.uHeadB, apply(m, [h, 0, 0]));
    gl.uniform3fv(U.uShaftA, apply(m, [0, 0.03, 0]));
    gl.uniform3fv(U.uShaftB, apply(m, [0, L, 0]));
    gl.uniform3fv(U.uBall, ball.on ? [0, ball.y, ball.z] : [0, -9, 0]);
    gl.uniform1f(U.uBallR, SETTINGS.ball);
    gl.uniform1f(U.uFade, stage.fade * dpr);
    gl.uniform1f(U.uHeight, canvas.height);
    gl.uniform1f(U.uShow, show);
    gl.depthMask(false); mesh('ground', 4, FLAT); gl.depthMask(true);
    mesh('shaft', 0, m); mesh('head', 1, m); mesh('collar', 2, m);
    if (ball.on) {
      var c = Math.cos(ball.roll), s = Math.sin(ball.roll), k = 0.35, ck = Math.cos(k), sk = Math.sin(k);
      /* a slight lean, then the roll, so the fine line round the ball shows that it turns */
      mesh('ball', 3, new Float32Array([ck, sk * c, sk * s, 0, -sk, ck * c, ck * s, 0, 0, -s, c, 0, 0, ball.y, ball.z, 1]));
    }
  }

  /* ---------- running it only when needed ---------- */

  var frame = 0, visible = true;

  function tick(now) {
    frame = 0;
    var busy = step(now);
    draw();
    if (busy && visible) { frame = requestAnimationFrame(tick); }
  }
  function wake() { if (!frame && visible && !still.matches) { frame = requestAnimationFrame(tick); } }

  function rest() {
    /* one still picture: upright, ball in place */
    show = 1; angle = 0; turn = SETTINGS.cameraTurn; look.x = look.to = 0;
    ball = { z: BALL_Z, y: SETTINGS.ball, roll: 0, on: true };
    draw();
  }

  function onScroll() {
    if (still.matches || !W || !host.offsetHeight) { return; }
    var y = window.scrollY, foot = host.getBoundingClientRect().top + stage.y;
    if ((state === 'ready' || state === 'arrive') && y > SETTINGS.startAfter && foot < window.innerHeight * 0.88 && foot > 0) {
      setState('swing', performance.now()); wake();
    } else if (state === 'done' && y < 12) {
      setState('back', performance.now()); wake();
    }
  }

  try { build(); } catch (e) { host.classList.add('unavailable'); return; }

  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); visible = false; });
  canvas.addEventListener('webglcontextrestored', function () { visible = true; build(); if (layout()) { still.matches ? rest() : wake(); } });

  window.addEventListener('scroll', onScroll, { passive: true });
  if (pointer.matches) {
    window.addEventListener('pointermove', function (e) {
      if (!W || still.matches) { return; }
      look.to = Math.max(-1, Math.min(1, (e.clientX / window.innerWidth - 0.6) * 2));
      wake();
    }, { passive: true });
  }

  function refresh() {
    var first = !W;
    if (!layout()) { return; }
    if (first) { since = performance.now(); }
    if (still.matches) { rest(); } else { draw(); wake(); onScroll(); }
  }
  if ('ResizeObserver' in window) { new ResizeObserver(refresh).observe(host); } else { window.addEventListener('resize', refresh); }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) {
      visible = en[en.length - 1].isIntersecting;
      if (visible) { if (still.matches) { rest(); } else { wake(); } }
    }).observe(host);
  }
  if (still.addEventListener) { still.addEventListener('change', function () { if (still.matches) { rest(); } else { wake(); } }); }
  refresh();
})();
