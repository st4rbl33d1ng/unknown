(function () {
  'use strict';

  var GALLERY_URL = '/ascii/';

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;

    var target = event.target;
    if (target && target.nodeType === 1) {
      var tag = target.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      ) {
        return;
      }
    }

    event.preventDefault();
    window.location.assign(GALLERY_URL);
  });
})();
