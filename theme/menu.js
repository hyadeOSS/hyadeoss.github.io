/* Menu button for narrow screens: the header links fold into a dropdown, so every page
   can be reached from every page. The links are copied from the header when it opens,
   so they are already in the page's language. Works with .site-head (subpages) and header (home). */
(function () {
  var header = document.querySelector('header.site-head, body > header');
  var nav = header && header.querySelector('nav');
  if (!header || !nav) return;

  var css = document.createElement('style');
  css.textContent =
    '.menu-btn{display:none;align-items:center;justify-content:center;width:42px;height:42px;border-radius:10px;border:1.5px solid var(--ink);background:none;color:var(--ink);cursor:pointer;padding:0;margin-left:6px;flex:none}' +
    '.menu-btn svg{width:20px;height:20px}' +
    '.menu-panel{display:none;position:absolute;left:0;right:0;top:100%;background:var(--bg);border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:8px clamp(16px,4vw,56px) 14px;flex-direction:column}' +
    '.menu-panel a{color:var(--ink);text-decoration:none;font-weight:600;font-size:1.1rem;padding:13px 4px;border-bottom:1px solid var(--line)}' +
    '.menu-panel a:last-child{border-bottom:0}' +
    '.menu-panel a[aria-current="page"]{text-decoration:underline;text-underline-offset:6px}' +
    'header.menu-open .menu-panel{display:flex}' +
    '@media (max-width:900px){.menu-btn{display:inline-flex}}' +
    '@media (min-width:901px){header.menu-open .menu-panel{display:none}}';
  document.head.appendChild(css);

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'menu-btn';
  btn.setAttribute('aria-label', 'Menu');
  btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  nav.appendChild(btn);

  var panel = document.createElement('div');
  panel.className = 'menu-panel';
  panel.id = 'menu-panel';
  btn.setAttribute('aria-controls', 'menu-panel');
  header.appendChild(panel);

  function close() { header.classList.remove('menu-open'); btn.setAttribute('aria-expanded', 'false'); }
  btn.addEventListener('click', function () {
    if (header.classList.contains('menu-open')) return close();
    panel.textContent = '';
    nav.querySelectorAll('a:not(.dl)').forEach(function (a) {
      var c = document.createElement('a');
      c.href = a.getAttribute('href');
      if (a.getAttribute('rel')) c.rel = a.getAttribute('rel');
      if (a.getAttribute('aria-current')) c.setAttribute('aria-current', a.getAttribute('aria-current'));
      c.textContent = a.textContent;
      panel.appendChild(c);
    });
    header.classList.add('menu-open');
    btn.setAttribute('aria-expanded', 'true');
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  document.addEventListener('click', function (e) { if (!header.contains(e.target)) close(); });
})();
