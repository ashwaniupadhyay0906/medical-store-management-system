(function(){
  'use strict';

  const originalDashboard = window.dashboard;
  if (typeof originalDashboard !== 'function') return;

  function formatDateTime(now){
    const date = new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    }).format(now);
    const time = new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).format(now);
    return {date, time};
  }

  function clockMarkup(){
    const now = new Date();
    const value = formatDateTime(now);
    return `<div class="dashboard-live-datetime" aria-label="Current date and time">
      <div class="dashboard-live-date"><span class="dashboard-live-icon" aria-hidden="true">▣</span><span><small>Today</small><strong data-dashboard-live-date>${value.date}</strong></span></div>
      <div class="dashboard-live-divider" aria-hidden="true"></div>
      <div class="dashboard-live-time"><span class="dashboard-live-icon" aria-hidden="true">◷</span><span><small>Current time</small><strong data-dashboard-live-time>${value.time}</strong></span></div>
    </div>`;
  }

  window.dashboard = function(){
    let html = originalDashboard();
    const widget = clockMarkup();
    const marker = '</div><div class="cards">';
    if (html.indexOf(marker) !== -1) {
      html = html.replace(marker, `</div>${widget}<div class="cards">`);
    } else {
      html = `${widget}${html}`;
    }
    return html;
  };

  let timer = null;

  function updateClock(){
    const dateEl = document.querySelector('[data-dashboard-live-date]');
    const timeEl = document.querySelector('[data-dashboard-live-time]');
    if (!dateEl || !timeEl) {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      return;
    }
    const value = formatDateTime(new Date());
    dateEl.textContent = value.date;
    timeEl.textContent = value.time;
    if (!timer) timer = setInterval(updateClock, 1000);
  }

  // The dashboard clock updates its own text nodes every second.
  // Do not react to those clock mutations, otherwise the body observer
  // continuously calls updateClock and freezes the browser after login.
  const observer = { observe(){}, disconnect(){} };

  function start(){
    if (!document.body) return;
    /* Broad body observer intentionally disabled: the timer is sufficient. */
    updateClock();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true});
  else start();
})();
