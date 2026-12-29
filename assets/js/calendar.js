/* Solera Polo · the tournament calendar: filter by place, mark the next tournament, fade the ones
   that are over, or show only the next few. The tournaments are in _data/calendar.yml.
   Without this file the full list shows. */
(function () {
  'use strict';
  var d = new Date(), two = function (n) { return (n < 10 ? '0' : '') + n; };
  var today = d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());

  document.querySelectorAll('[data-calendar]').forEach(function (root) {
    var cups = Array.prototype.slice.call(root.querySelectorAll('.cup[data-end]'));
    var months = Array.prototype.slice.call(root.querySelectorAll('.cal-month'));
    var bar = root.querySelector('.cal-filter'), limit = +root.dataset.limit || 0;
    var buttons = bar ? Array.prototype.slice.call(bar.querySelectorAll('button')) : [];

    function show(place) {
      var next = null, coming = cups.filter(function (c) { return c.dataset.end >= today; });
      buttons.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.show === place ? 'true' : 'false'); });
      cups.forEach(function (c) {
        var tag = c.querySelector('.cup-tag'), over = c.dataset.end < today;
        c.hidden = limit ? coming.indexOf(c) < 0 || coming.indexOf(c) >= limit : !!place && c.dataset.place !== place;
        c.classList.toggle('over', over);
        tag.hidden = true;
        if (c.hidden || over) { return; }
        if (c.dataset.start <= today) { tag.textContent = 'Now'; tag.hidden = false; }
        else if (!next || c.dataset.start < next.dataset.start) { next = c; }
      });
      if (next) { var t = next.querySelector('.cup-tag'); t.textContent = 'Next'; t.hidden = false; }
      months.forEach(function (m) {
        var first = m.querySelector('.cup:not([hidden])');
        m.hidden = !first;
        m.querySelectorAll('.cup').forEach(function (c) { c.classList.toggle('first', c === first); });
      });
    }

    /* a link can open the calendar at one place: /calendar/?place=cadiz */
    function fromAddress() {
      var q = location.search || '?' + (location.hash.split('?')[1] || '');
      var p = new URLSearchParams(q).get('place');
      show(buttons.some(function (b) { return b.dataset.show === p; }) ? p : '');
    }
    buttons.forEach(function (b) { b.addEventListener('click', function () { show(b.dataset.show); }); });
    if (bar) { bar.hidden = false; }
    window.addEventListener('hashchange', fromAddress);
    fromAddress();
  });
})();
