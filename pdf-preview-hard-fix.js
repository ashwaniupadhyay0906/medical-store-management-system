/* HARD FIX: Export PDF Preview Back + Print
   Loaded last so no earlier export handler can override these controls.
*/
(function () {
  'use strict';

  function getPreview() {
    return document.getElementById('msms-export-pdf-preview');
  }

  function restorePage() {
    const preview = getPreview();
    if (preview) preview.remove();
    document.body.classList.remove('msms-export-open');
    document.documentElement.classList.remove('msms-export-open');
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
  }

  function printPreview(preview) {
    const frame = preview && preview.querySelector('#msms-export-frame');
    const orientation = preview?.querySelector('#msms-export-orientation')?.value === 'landscape'
      ? 'landscape' : 'portrait';
    if (!frame) return;

    // Print directly from the existing preview iframe. Do NOT use window.open,
    // so the browser print dialog stays in the same tab/window.
    const doPrint = function () {
      try {
        const doc = frame.contentDocument;
        if (doc?.head) {
          let style = doc.getElementById('msms-hard-print-css');
          if (!style) {
            style = doc.createElement('style');
            style.id = 'msms-hard-print-css';
            doc.head.appendChild(style);
          }
          style.textContent =
            '@page{size:A4 ' + orientation + ';margin:10mm}' +
            '@media print{html,body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}';
        }
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch (_) {
        try { window.print(); } catch (__) {}
      }
    };

    if (frame.contentDocument?.readyState === 'complete') {
      setTimeout(doPrint, 50);
    } else {
      frame.addEventListener('load', () => setTimeout(doPrint, 50), { once: true });
    }
  }

  // Capture on WINDOW, before document-level capture handlers installed by older files.
  window.addEventListener('click', function (event) {
    const target = event.target;
    const button = target && target.closest ? target.closest('button') : null;
    if (!button) return;

    const preview = button.closest('#msms-export-pdf-preview');
    if (!preview) return;

    if (button.id === 'msms-export-back') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      restorePage();
      return;
    }

    if (button.id === 'msms-export-print') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      printPreview(preview);
    }
  }, true);

  window.addEventListener('pointerdown', function (event) {
    const button = event.target?.closest?.('#msms-export-back,#msms-export-print');
    if (!button) return;
    event.stopPropagation();
  }, true);

  // Keep the controls above every preview layer.
  const observer = new MutationObserver(function () {
    const preview = getPreview();
    if (!preview) return;
    preview.style.zIndex = '2147483647';
    preview.style.pointerEvents = 'auto';
    ['msms-export-back', 'msms-export-print'].forEach(function (id) {
      const button = document.getElementById(id);
      if (!button) return;
      button.style.pointerEvents = 'auto';
      button.style.position = 'relative';
      button.style.zIndex = '2147483647';
      button.style.cursor = 'pointer';
    });
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
