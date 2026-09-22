/* MSMS responsive header fix.
   Keeps desktop/laptop layout unchanged and guarantees the mobile/tablet
   header controls + store welcome block remain visible without overlap. */
(function () {
  'use strict';

  function isDashboard() {
    const content = document.getElementById('content');
    return !!content && (!content.dataset.page || content.dataset.page === 'dashboard');
  }

  function ensureNotification() {
    const actions = document.querySelector('.workspace > header .header-actions');
    if (!actions) return;
    const notification = actions.querySelector('.notification');
    if (!notification) return;
    notification.style.setProperty('display', 'grid', 'important');
    notification.style.setProperty('visibility', 'visible', 'important');
    notification.style.setProperty('opacity', '1', 'important');
    notification.style.setProperty('flex', '0 0 30px', 'important');
    notification.style.setProperty('width', '30px', 'important');
    notification.style.setProperty('min-width', '30px', 'important');
    notification.style.setProperty('height', '30px', 'important');
    notification.style.setProperty('min-height', '30px', 'important');
    notification.style.setProperty('position', 'relative', 'important');
    notification.style.setProperty('place-items', 'center', 'important');
    notification.style.setProperty('margin', '0', 'important');
    notification.style.setProperty('padding', '0', 'important');
    notification.setAttribute('aria-label', 'Notifications');
    notification.title = 'View notifications';
  }

  function ensureWelcome() {
    if (!isDashboard() || window.innerWidth > 600) return;
    const page = document.querySelector('.dashboard-page');
    if (!page) return;

    let welcome = page.querySelector(':scope > .dashboard-welcome');
    if (!welcome) {
      welcome = document.createElement('div');
      welcome.className = 'dashboard-welcome';
      const shop = (window.currentUser && window.currentUser.shop) || 'Pragati Medical Store';
      welcome.innerHTML = '<div><strong>Welcome to ' + String(shop).replace(/[&<>"']/g, '') + '</strong>' +
        '<small>Live sales, returns and stock records from your medical store.</small></div>' +
        '<button type="button" aria-label="Open shop profile">▣</button>';
      const overview = page.querySelector(':scope > .overview-head');
      if (overview) page.insertBefore(welcome, overview);
      else page.prepend(welcome);
      const button = welcome.querySelector('button');
      if (button) button.addEventListener('click', function () {
        if (typeof window.completeProfile === 'function') window.completeProfile();
      });
    }
    welcome.style.setProperty('display', 'flex', 'important');
    welcome.style.setProperty('visibility', 'visible', 'important');
    welcome.style.setProperty('opacity', '1', 'important');
    welcome.style.setProperty('position', 'relative', 'important');
    welcome.style.setProperty('width', '100%', 'important');
    welcome.style.setProperty('box-sizing', 'border-box', 'important');
    welcome.style.setProperty('margin', '0 0 9px', 'important');
    welcome.style.setProperty('transform', 'none', 'important');
  }

  function apply() {
    ensureNotification();
    ensureWelcome();
  }

  document.addEventListener('DOMContentLoaded', function () {
    apply();
    setTimeout(apply, 150);
    setTimeout(apply, 500);
    setTimeout(apply, 1200);
    window.addEventListener('resize', apply);
    /* Initial/timed application is enough; do not observe the whole app DOM. */
  });
})();
