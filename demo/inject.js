// Added to the demo desktop by demo-sw.js. The demo has no real kernel, so two dock icons are hidden:
//   popup2  the web browser (its proxy engine runs in the kernel)
//   popup6  Messages (it opens a third-party chat service, and the demo sends nothing outside)
(function () {
  var hidden = ['popup2', 'popup6'];
  function run() {
    hidden.forEach(function (id) {
      [].forEach.call(document.querySelectorAll('.dock-icon[data-popup="' + id + '"]'), function (el) { el.style.display = 'none'; });
    });
  }
  run();
  new MutationObserver(run).observe(document.documentElement, { childList: true, subtree: true });
})();
