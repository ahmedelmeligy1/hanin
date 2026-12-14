/* Dr. Hanin Mohamed - landing page
   1. Bring sections in as they scroll (nothing is hidden unless this file runs)
   2. Open any clinical case photo in a larger view (keyboard + touch friendly)
   Nothing here needs editing to change the photos. */

(function () {
  'use strict';

  var root = document.documentElement;
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var targets = Array.prototype.slice.call(
    document.querySelectorAll('.reveal, [data-reveal]')
  );
  var shown = false;

  /* stagger: every [data-st] piece gets a position (--i) among its siblings,
     so things inside a section come in one after another */
  Array.prototype.forEach.call(document.querySelectorAll('[data-st]'), function (el) {
    var sibs = Array.prototype.filter.call(el.parentNode.children, function (c) {
      return c.hasAttribute('data-st');
    });
    var i = sibs.indexOf(el);
    if (el.closest('.edu-card') && !el.classList.contains('edu-card')) i += 3;
    el.style.setProperty('--i', Math.min(i, 7));
  });

  /* thin progress bar along the top while scrolling */
  var bar = document.createElement('div');
  bar.className = 'progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  var ticking = false;
  function updateBar() {
    var max = root.scrollHeight - window.innerHeight;
    var p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    bar.style.transform = 'scaleX(' + p + ')';
    ticking = false;
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; window.requestAnimationFrame(updateBar); }
  }, { passive: true });
  window.addEventListener('resize', updateBar);
  updateBar();

  /* the escape hatch: put everything back on screen, no animation */
  function showAll() {
    if (shown) return;
    shown = true;
    targets.forEach(function (el) { el.classList.add('in'); });
    root.classList.remove('anim');
  }

  if (!targets.length || !('IntersectionObserver' in window) || (mqReduce && mqReduce.matches)) {
    showAll();
  } else {
    try {
      var fired = false;
      var io = new IntersectionObserver(function (entries) {
        fired = true;
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.02, rootMargin: '0px 0px -48px 0px' });

      root.classList.add('anim');
      targets.forEach(function (el) { io.observe(el); });

      /* safety net: if the observer never reports, show the page instead of
         leaving it blank */
      window.setTimeout(function () { if (!fired) showAll(); }, 1500);
      window.addEventListener('beforeprint', showAll);
      if (mqReduce && mqReduce.addEventListener) {
        mqReduce.addEventListener('change', function (e) { if (e.matches) showAll(); });
      }
    } catch (err) {
      showAll();
    }
  }

  /* ---------- navigation: highlight the section on screen ---------- */
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('[data-nav]'));
  var ids = navLinks.map(function (a) { return a.getAttribute('data-nav'); });
  function setActive() {
    var probe = window.innerHeight * 0.4, current = ids[0];
    ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.getBoundingClientRect().top <= probe) current = id;
    });
    if (window.innerHeight + window.scrollY >= root.scrollHeight - 4) current = ids[ids.length - 1];
    navLinks.forEach(function (a) {
      var on = a.getAttribute('data-nav') === current;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', setActive, { passive: true });
  window.addEventListener('resize', setActive);
  setActive();

  /* ---------- clinical cases lightbox ---------- */
  var cards = Array.prototype.slice.call(document.querySelectorAll('.case'));
  var lb = document.getElementById('lightbox');
  if (!cards.length || !lb) return;

  var box = lb.querySelector('.lb-box');
  var lbImg = document.getElementById('lb-img');
  var current = 0;
  var lastFocus = null;

  function show(index) {
    current = (index + cards.length) % cards.length;
    var card = cards[current];
    var img = card.querySelector('img');
    lbImg.src = img.getAttribute('src');
    lbImg.alt = img.getAttribute('alt') || '';
  }

  function open(index) {
    lastFocus = document.activeElement;
    show(index);
    lb.hidden = false;
    document.body.classList.add('lb-open');
    requestAnimationFrame(function () { lb.classList.add('open'); });
    lb.querySelector('.lb-close').focus();
  }

  function close() {
    lb.classList.remove('open');
    document.body.classList.remove('lb-open');
    window.setTimeout(function () { lb.hidden = true; }, 180);
    if (lastFocus) lastFocus.focus();
  }

  cards.forEach(function (card, i) {
    card.addEventListener('click', function () { open(i); });
  });

  lb.querySelector('.lb-close').addEventListener('click', close);
  lb.querySelector('.lb-prev').addEventListener('click', function () { show(current - 1); });
  lb.querySelector('.lb-next').addEventListener('click', function () { show(current + 1); });

  lb.addEventListener('click', function (e) {
    if (!box.contains(e.target)) close();
  });

  document.addEventListener('keydown', function (e) {
    if (lb.hidden) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') show(current - 1);
    if (e.key === 'ArrowRight') show(current + 1);
  });

  /* swipe between cases on touch screens */
  var startX = null;
  lb.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', function (e) {
    if (startX === null) return;
    var dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 50) show(dx > 0 ? current - 1 : current + 1);
    startX = null;
  }, { passive: true });
})();
