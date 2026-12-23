/* Holiday surprises on the website: on a holiday a short shower of flat shapes and a greeting, once per
   holiday and year. Hidden: click "HyadeOS is free and open source." in the footer five times to see one
   on any day. ?holiday=christmas shows a given one (ids are in theme/holidays.js). With reduced motion
   only the greeting shows. */
(function () {
  var H = window.hyadeOSHolidays;
  if (!H) return;
  var KEY = 'hyadeosHolidaySeen';
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function lang() {
    try { var s = localStorage.getItem('hyadeosSiteLang'); if (s) return s; } catch (e) {}
    return document.documentElement.lang || 'en';
  }
  var style = document.createElement('style');
  style.textContent = '.holiday-pill{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483001;max-width:calc(100vw - 32px);padding:12px 18px;border-radius:12px;background:var(--panel,#0e0a1c);border:1px solid var(--line,#3a3159);color:var(--ink,#f4f1fb);font:600 1rem "Bricolage Grotesque",system-ui,sans-serif;cursor:pointer}' +
    '.holiday-pill small{display:block;margin-top:2px;font-weight:500;color:var(--soft,#c9c3dc)}';
  document.head.appendChild(style);
  var pill = null, stop = function () {}, timer = 0;
  function dismiss() { clearTimeout(timer); if (pill) { pill.remove(); pill = null; } }
  function show(h) {
    var t = H.textFor(h, lang());
    dismiss(); stop();
    pill = document.createElement('div');
    pill.className = 'holiday-pill'; pill.setAttribute('role', 'status');
    var a = document.createElement('div'); a.textContent = t.hi;
    var b = document.createElement('small'); b.textContent = t.name;
    pill.append(a, b);
    pill.addEventListener('click', dismiss);
    document.body.appendChild(pill);
    timer = setTimeout(dismiss, 7000);
    stop = H.play(h, { reduced: reduced });
  }
  var asked = new URLSearchParams(location.search).get('holiday');
  var preview = asked && H.byId(asked);
  var today = H.holidayFor(new Date());
  if (preview) setTimeout(function () { show(preview); }, 600);
  else if (today) {
    var mark = today.id + ':' + new Date().getFullYear(), seen = null;
    try { seen = localStorage.getItem(KEY); } catch (e) {}
    if (seen !== mark) {
      try { localStorage.setItem(KEY, mark); } catch (e) {}
      setTimeout(function () { show(today); }, 1200);
    }
  }
  var clicks = [], next = 0, spot = document.querySelector('footer > span, footer span');
  if (spot) spot.addEventListener('click', function () {
    var now = Date.now();
    clicks = clicks.filter(function (t) { return now - t < 2500; }); clicks.push(now);
    if (clicks.length < 5) return;
    clicks = [];
    show(today || H.HOLIDAYS[next++ % H.HOLIDAYS.length]);
  });
})();
