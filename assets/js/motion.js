/* Solera Polo · the quiet movements: the gold mallet that draws itself, the picture that turns
   to colour in the carousel. Everything works without this file:
   the page is then simply still. Nothing moves when the visitor has asked for less motion. */
(function () {
  'use strict';

  var root = document.documentElement;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var watch = 'IntersectionObserver' in window;
  if (watch) { root.classList.add('motion'); }

  /* ---------- the gold mallet in the closing band ---------- */

  if (watch) {
    var bands = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('drawn'); bands.unobserve(en.target); }
      });
    }, { threshold: 0.6 });
    document.querySelectorAll('.band-mallet').forEach(function (m) { bands.observe(m); });
  }

  /* ---------- carousel: one picture in colour at a time, drifting slowly ---------- */

  document.querySelectorAll('.carousel').forEach(function (c) {
    var track = c.querySelector('.carousel-track');
    var slides = Array.prototype.slice.call(c.querySelectorAll('.slide'));
    var seen = false, waiting = 0;

    function choose() {
      waiting = 0;
      var room = track.scrollWidth - track.clientWidth;
      if (!track.clientWidth) { return; }
      /* the point that decides moves from the left edge to the right edge as you scroll along,
         so that the first and the last picture get their turn as well */
      var along = room > 0 ? track.scrollLeft / room : 0;
      var x = track.getBoundingClientRect().left + track.clientWidth * (0.12 + 0.76 * along);
      var best = null, far = Infinity;
      slides.forEach(function (s) {
        var r = s.getBoundingClientRect();
        var d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
        if (d < far) { far = d; best = s; }
      });
      slides.forEach(function (s) { s.classList.toggle('lit', seen && s === best); });
    }
    function later() { if (!waiting) { waiting = requestAnimationFrame(choose); } }

    track.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    if (watch) {
      new IntersectionObserver(function (en) {
        seen = en[en.length - 1].intersectionRatio >= 0.55;
        later();
      }, { threshold: [0, 0.55] }).observe(track);
    }
  });
})();
