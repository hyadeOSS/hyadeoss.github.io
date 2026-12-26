/* Language of the site, English or Italian. The English text is written in the HTML, so every page
   can be read without JavaScript; the Italian one sits next to it in data-it (text), data-it-label
   (aria-label), data-it-alt, data-it-content (meta) and data-it-href (links with an Italian version).
   The choice is kept in localStorage "hyadeosSiteLang". Scripts that write text of their own use
   hyadeLang.t(en, it) and listen for the "hyadelang" event. */
(function () {
  var KEY = 'hyadeosSiteLang';
  var ATTRS = { 'data-it-label': 'aria-label', 'data-it-alt': 'alt', 'data-it-content': 'content', 'data-it-href': 'href' };
  var english = new WeakMap();
  var lang = 'en';
  try { lang = localStorage.getItem(KEY) || (/^it/i.test(navigator.language) ? 'it' : 'en'); } catch (e) {}
  if (lang !== 'it') lang = 'en';

  function swap(el, key, italian, read, write) {
    var saved = english.get(el);
    if (!saved) english.set(el, saved = {});
    if (lang === 'it') { if (!(key in saved)) saved[key] = read(); write(italian); }
    else if (key in saved) write(saved[key]);
  }
  function apply() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-it]').forEach(function (el) {
      swap(el, 'html', el.getAttribute('data-it'), function () { return el.innerHTML; }, function (v) { el.innerHTML = v; });
    });
    Object.keys(ATTRS).forEach(function (from) {
      var to = ATTRS[from];
      document.querySelectorAll('[' + from + ']').forEach(function (el) {
        swap(el, to, el.getAttribute(from), function () { return el.getAttribute(to) || ''; }, function (v) { el.setAttribute(to, v); });
      });
    });
    if (button) button.textContent = lang === 'en' ? 'IT' : 'EN';
  }

  // the button: the one the page has, or a new one in the header
  var button = document.getElementById('lang');
  var nav = document.querySelector('header.site-head nav');
  if (!button && nav) {
    button = document.createElement('button');
    button.type = 'button'; button.id = 'lang'; button.className = 'lang';
    button.setAttribute('aria-label', 'Language'); button.setAttribute('data-it-label', 'Lingua');
    nav.appendChild(button);
  }
  if (button) button.addEventListener('click', function () {
    lang = lang === 'en' ? 'it' : 'en';
    try { localStorage.setItem(KEY, lang); } catch (e) {}
    apply();
    document.dispatchEvent(new Event('hyadelang'));
  });

  window.hyadeLang = { get: function () { return lang; }, t: function (en, it) { return lang === 'it' ? it : en; }, apply: apply };
  apply();
})();
