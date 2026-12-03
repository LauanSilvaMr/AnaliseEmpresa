/* Reversible ADTIS V3 bridge for Acompanhamento Empresarial 360° inside the main shell.
 * Keeps `/pages/acompanhamento-360.html` as default fallback; activates `/v3/v3-acompanhamento-360.html`
 * when explicitly enabled via `?v3_portfolio=1`, session/local storage flag, or `window.ADTIS_V3_PORTFOLIO_ENABLED`.
 */
(function () {
  var STORAGE_KEY = 'adtis-v3-portfolio-mode';
  var LEGACY_SRC = '/pages/acompanhamento-360.html';
  var V3_SRC = '/v3/v3-acompanhamento-360.html';

  function readQueryOverride() {
    try {
      var params = new URLSearchParams(window.location.search || '');
      var flag = params.get('v3_portfolio');
      if (flag === '1' || flag === 'true' || flag === 'v3') {
        try {
          window.sessionStorage.setItem(STORAGE_KEY, 'v3');
        } catch (_err) {
          /* Ignore storage restriction */
        }
        return 'v3';
      }
      if (flag === '0' || flag === 'false' || flag === 'legacy') {
        try {
          window.sessionStorage.setItem(STORAGE_KEY, 'legacy');
          window.localStorage.removeItem(STORAGE_KEY);
        } catch (_err) {
          /* Ignore storage restriction */
        }
        return 'legacy';
      }
    } catch (_err) {
      /* Ignore URL parsing failure */
    }
    return null;
  }

  function resolveMode() {
    var queryOverride = readQueryOverride();
    if (queryOverride) return queryOverride;

    try {
      var storedSession = window.sessionStorage.getItem(STORAGE_KEY);
      if (storedSession === 'v3' || storedSession === 'legacy') return storedSession;
    } catch (_err) {
      /* Ignore storage restriction */
    }

    if (window.ADTIS_V3_PORTFOLIO_ENABLED === true) return 'v3';

    try {
      var storedLocal = window.localStorage.getItem(STORAGE_KEY);
      if (storedLocal === 'v3') return 'v3';
    } catch (_err) {
      /* Ignore storage restriction */
    }

    return 'legacy';
  }

  function applyTarget(mode) {
    var frame = document.getElementById('adtis-acompanhamento-frame');
    if (!frame) return LEGACY_SRC;
    var target = mode === 'v3' ? V3_SRC : LEGACY_SRC;
    var currentAttr = frame.getAttribute('src') || '';
    if (!currentAttr.startsWith(target)) {
      frame.setAttribute('src', target);
    }
    if (frame.getAttribute('data-adtis-portfolio-engine') !== mode) {
      frame.setAttribute('data-adtis-portfolio-engine', mode);
    }
    return target;
  }

  function syncIfNeeded() {
    var mode = resolveMode();
    applyTarget(mode);
  }

  syncIfNeeded();
  window.addEventListener('adtis:shell-mounted', syncIfNeeded);
  window.addEventListener('adtis:panel-changed', syncIfNeeded);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncIfNeeded);
  }

  if (typeof MutationObserver === 'function' && document.body) {
    var scheduled = false;
    var observer = new MutationObserver(function () {
      if (resolveMode() !== 'v3' || scheduled) return;
      var frame = document.getElementById('adtis-acompanhamento-frame');
      if (frame && !(frame.getAttribute('src') || '').startsWith(V3_SRC)) {
        scheduled = true;
        Promise.resolve().then(function () {
          scheduled = false;
          syncIfNeeded();
        });
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src'],
    });
  }

  window.adtisPortfolioV3 = Object.freeze({
    isEnabled: function () {
      return resolveMode() === 'v3';
    },
    targetUrl: function () {
      return resolveMode() === 'v3' ? V3_SRC : LEGACY_SRC;
    },
    enable: function () {
      try {
        window.sessionStorage.setItem(STORAGE_KEY, 'v3');
      } catch (_err) {
        /* Ignore storage restriction */
      }
      return applyTarget('v3');
    },
    disable: function () {
      try {
        window.sessionStorage.setItem(STORAGE_KEY, 'legacy');
      } catch (_err) {
        /* Ignore storage restriction */
      }
      return applyTarget('legacy');
    },
  });
})();
