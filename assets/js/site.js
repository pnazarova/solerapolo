/* Solera Polo · small behaviours. No frameworks, no tracking. */
(function () {
  'use strict';

  var header = document.getElementById('site-header');
  var body = document.body;

  /* Header: cream backdrop once the page has scrolled past the hero's top edge. */
  function onScroll() {
    if (window.scrollY > 24) { header.classList.add('scrolled'); }
    else { header.classList.remove('scrolled'); }
  }
  if (header) {
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* Back: to the page the visitor came from on this site. Someone who arrived from outside,
     from a search for example, goes to the home page instead (that is the link itself). */
  var back = document.querySelector('.back');
  if (back) {
    back.addEventListener('click', function (e) {
      var here = window.location.origin + '/';
      if (e.metaKey || e.ctrlKey || window.history.length < 2 || document.referrer.indexOf(here) !== 0) { return; }
      e.preventDefault();
      window.history.back();
    });
  }

  /* Phone menu. */
  var button = document.getElementById('menu-button');
  var menu = document.getElementById('menu');
  if (button && menu) {
    button.addEventListener('click', function () {
      var open = button.getAttribute('aria-expanded') === 'true';
      button.setAttribute('aria-expanded', open ? 'false' : 'true');
      menu.hidden = open;
      body.classList.toggle('menu-open', !open);
      button.querySelector('.menu-label').textContent = open ? 'Menu' : 'Close';
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menu.hidden) { button.click(); }
    });
  }

  /* Photos: colour on hover on desktops; on touch screens, colour as they scroll into view.
     A fallback timer reveals everything if IntersectionObserver never fires. */
  var photos = Array.prototype.filter.call(document.querySelectorAll('.photo'), function (p) {
    return !p.closest('.slide');   /* the carousel has its own way, in motion.js */
  });
  var noHover = window.matchMedia('(hover: none)').matches;
  if (noHover && photos.length) {
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add('in-view'); io.unobserve(en.target); }
        });
      }, { threshold: 0.45 });
      photos.forEach(function (p) { io.observe(p); });
      setTimeout(function () { photos.forEach(function (p) { p.classList.add('in-view'); }); }, 2500);
    } else {
      photos.forEach(function (p) { p.classList.add('in-view'); });
    }
  }

  /* Carousel of pictures: the arrows scroll the track by one picture. Touch and trackpad just swipe. */
  document.querySelectorAll('.carousel').forEach(function (c) {
    var track = c.querySelector('.carousel-track');
    var step = function () { var first = track.querySelector('.slide'); return first ? first.getBoundingClientRect().width + 14 : 400; };
    var prev = c.querySelector('.carousel-prev'), next = c.querySelector('.carousel-next');
    if (prev) { prev.addEventListener('click', function () { track.scrollBy({ left: -step(), behavior: 'smooth' }); }); }
    if (next) { next.addEventListener('click', function () { track.scrollBy({ left: step(), behavior: 'smooth' }); }); }
  });

  /* Contact form: pre select the topic from the address, e.g. /contact/?topic=rental,
     and put it in the email subject so the inbox shows what the person wants. */
  var topic = document.getElementById('f-topic');
  var subject = document.getElementById('form-subject');
  if (topic) {
    var params = new URLSearchParams(window.location.search);
    var wanted = params.get('topic');
    if (wanted) {
      for (var i = 0; i < topic.options.length; i++) {
        if (topic.options[i].value === wanted) { topic.selectedIndex = i; break; }
      }
    }
    var extra = '';
    function setSubject() {
      var label = topic.options[topic.selectedIndex] ? topic.options[topic.selectedIndex].text : '';
      if (subject) { subject.value = (topic.value ? 'Solera Polo enquiry · ' + label : 'Solera Polo enquiry') + extra; }
    }
    topic.addEventListener('change', setSubject);
    setSubject();

    /* A link can also say who or where, e.g. ?topic=pro-hire&player=luis or ?topic=experiences&place=cadiz.
       It goes into the subject, and the message starts with the questions we would ask anyway. */
    var names = { luis: 'Luis', polina: 'Polina', both: 'Luis and Polina', sotogrande: 'Sotogrande', cadiz: 'Cádiz', pilar: 'Pilar', 'rio-cuarto': 'Río Cuarto' };
    var player = names[params.get('player')], place = names[params.get('place')];
    var message = document.getElementById('f-message');
    /* from the calendar: "Copa de Oro, 16 to 28 August 2027, Ayala Polo Club" */
    var cup = (params.get('tournament') || '').replace(/[<>{}\\\r\n]/g, '').slice(0, 140);
    if (subject && (player || place || cup)) { extra = ' · ' + (player || place || cup.split(',')[0]); setSubject(); }
    if (message && !message.value) {
      if (cup) { message.value = 'I am interested in the ' + cup + '.\n\nWhat I need (a player, horses, a whole team):\nPolo level: '; }
      else if (player) { message.value = 'I would like to hire ' + player + ' for a tournament.\n\nDates:\nPlace:\nGoal level:\nWith your horses or ours: '; }
      else if (place) { message.value = 'I would like to come to ' + place + '.\n\nDates:\nHow many of us:\nPolo level: '; }
    }
  }
})();
