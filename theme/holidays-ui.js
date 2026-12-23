/* Holiday surprises on the website. On a holiday flat shapes fall over every page all day long, from
   midnight to midnight on the visitor's own clock: a page left open starts and stops by itself.
   A small label in the corner says the greeting and has a button that stops the animation for the rest
   of the day. With reduced motion only the label shows.
   Hidden: click "HyadeOS is free and open source." in the footer five times for a short shower on any
   day. ?holiday=christmas shows a given holiday as on its day (ids are in theme/holidays.js). */
(function () {
  var H = window.hyadeOSHolidays;
  if (!H) return;
  var OFF = 'hyadeosHolidayOff';
  var motion = matchMedia('(prefers-reduced-motion: reduce)');
  var TEXT = {
    en: { stop: 'Stop the animation', start: 'Start the animation' },
    it: { stop: 'Ferma l’animazione', start: 'Avvia l’animazione' }
  };
  var ICON = {
    stop: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M3 2h4v12H3zM9 2h4v12H9z"/></svg>',
    start: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M4 2l10 6-10 6z"/></svg>'
  };
  function lang() {
    var s = null;
    try { s = localStorage.getItem('hyadeosSiteLang'); } catch (e) {}
    return (s || document.documentElement.lang || 'en').slice(0, 2) === 'it' ? 'it' : 'en';
  }
  var style = document.createElement('style');
  style.textContent = '.holiday-pill{position:fixed;right:16px;bottom:16px;z-index:2147483001;display:flex;align-items:center;gap:10px;max-width:calc(100vw - 32px);box-sizing:border-box;padding:6px 6px 6px 14px;border-radius:12px;background:var(--panel,#0e0a1c);border:1px solid var(--line,#3a3159);color:var(--ink,#f4f1fb);font:600 .95rem/1.3 "Bricolage Grotesque",system-ui,sans-serif}' +
    '.holiday-pill.plain{padding:10px 14px}' +
    '.holiday-pill button{flex:none;display:grid;place-items:center;width:36px;height:36px;padding:0;border:0;border-radius:8px;background:var(--line,#3a3159);color:inherit;cursor:pointer}' +
    '.holiday-pill button:focus-visible{outline:2px solid var(--cyan,#00d4ff);outline-offset:2px}' +
    'html.holiday-day footer{padding-bottom:90px}' + // room to scroll the links out from under the label
    '@media print{.holiday-pill,canvas[data-holiday]{display:none}}';
  document.head.appendChild(style);

  var day = null;          // the holiday being celebrated now, or null
  var stopped = false;     // the visitor pressed stop today
  var stopDay = null;      // stops the all-day animation
  var pill = null, words = null, button = null;
  var extra = null;        // a short shower from the footer: { holiday, stop, timer }

  // a preview never touches what the visitor chose for the real day
  var asked = new URLSearchParams(location.search).get('holiday');
  var preview = asked && H.byId(asked);

  function mark(h) { return h.id + ':' + new Date().getFullYear(); }
  function wasStopped(h) { if (preview) return false; try { return localStorage.getItem(OFF) === mark(h); } catch (e) { return false; } }
  function remember(h, off) { if (preview) return; try { if (off) localStorage.setItem(OFF, mark(h)); else localStorage.removeItem(OFF); } catch (e) {} }

  function draw() {
    var shown = day || (extra && extra.holiday);
    var run = !!day && !stopped && !motion.matches;
    if (run && !stopDay) stopDay = H.play(day, { allDay: true });
    if (!run && stopDay) { stopDay(); stopDay = null; }
    document.documentElement.classList.toggle('holiday-day', !!shown);
    if (!shown) { if (pill) { pill.remove(); pill = null; } return; }
    if (!pill) {
      pill = document.createElement('div'); pill.className = 'holiday-pill';
      words = document.createElement('span'); words.setAttribute('role', 'status');
      button = document.createElement('button'); button.type = 'button';
      button.addEventListener('click', function () { stopped = !stopped || !!extra; endShort(); remember(day, stopped); draw(); });
      pill.append(words, button);
      document.body.appendChild(pill);
    }
    var hi = H.textFor(shown, lang()).hi, control = !!day && !motion.matches, act = stopped && !extra ? 'start' : 'stop';
    if (words.textContent !== hi) words.textContent = hi;
    button.hidden = !control; button.style.display = control ? '' : 'none';
    pill.classList.toggle('plain', !control);
    if (button.dataset.act !== act) { button.dataset.act = act; button.innerHTML = ICON[act]; }
    button.setAttribute('aria-label', TEXT[lang()][act]); button.title = TEXT[lang()][act];
  }
  function celebrate(h) {
    if (stopDay) { stopDay(); stopDay = null; }
    day = h; stopped = !!h && wasStopped(h);
    draw();
  }
  function endShort() { if (extra) { clearTimeout(extra.timer); extra.stop(); extra = null; } }
  function short(h) {
    endShort();
    extra = { holiday: h, stop: H.play(h, { reduced: motion.matches }), timer: setTimeout(function () { extra = null; draw(); }, 7000) };
    draw();
  }

  if (preview) celebrate(preview);
  else H.watch(celebrate);
  motion.addEventListener('change', draw);
  // the language button on the home page changes <html lang>
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  // stopped or started in another tab
  addEventListener('storage', function (e) { if (!preview && day && (e.key === OFF || e.key === null)) { stopped = wasStopped(day); draw(); } });

  var clicks = [], next = 0, spot = document.querySelector('footer > span, footer span');
  if (spot) spot.addEventListener('click', function () {
    var now = Date.now();
    clicks = clicks.filter(function (t) { return now - t < 2500; }); clicks.push(now);
    if (clicks.length < 5) return;
    clicks = [];
    short(day || H.HOLIDAYS[next++ % H.HOLIDAYS.length]);
  });
})();
