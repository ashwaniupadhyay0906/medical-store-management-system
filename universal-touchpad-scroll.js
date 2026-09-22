/*
 * Pragati Medical Store — Native scrolling controller
 *
 * IMPORTANT:
 * No global wheel/touchpad handler is used here.
 * Browser-native scrolling is the correct mechanism for Windows mouse wheels
 * and two-finger touchpad gestures. Intercepting wheel events with
 * preventDefault() makes scrolling unreliable and can make the page feel slow.
 */
(function () {
  'use strict';

  function refresh() {
    const app = document.getElementById('app');
    if (!app) return;

    const active = !app.classList.contains('hidden');
    document.body.classList.toggle('app-active', active);

    const workspace = app.querySelector('.workspace');
    if (workspace && active) {
      workspace.style.removeProperty('scroll-behavior');
    }
  }

  const app = document.getElementById('app');
  if (app) {
    new MutationObserver(refresh).observe(app, {
      attributes: true,
      attributeFilter: ['class']
    });
  }

  refresh();

  window.MSMSScroll = {
    refresh,
    nearestHorizontalContainer(target) {
      return target instanceof Element
        ? target.closest('.full-table,.bill-items,[data-horizontal-scroll],.history-table-wrap,.selectable-table-wrap')
        : null;
    },
    nearestVerticalContainer() {
      return document.querySelector('#app.app:not(.hidden) .workspace');
    }
  };
})();
