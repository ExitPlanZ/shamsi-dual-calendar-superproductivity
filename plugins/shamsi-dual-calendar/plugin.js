/* global PluginAPI */
(function shamsiDualCalendarPlugin() {
  'use strict';

  /* __SHAMSI_LIB__ */

  const HEADER_BTN_ID = 'shamsi-dual-calendar-header';
  const DEFAULT_ENABLE_PLANNER_DOM_OVERLAY = false;
  const OVERLAY_DEBOUNCE_MS = 150;
  const BADGE_ATTR = 'data-shamsi-badge';

  let currentTodayStr = '';
  let headerButtonRegistered = false;
  let unregisterHeaderBtn = null;
  let plannerOverlayEnabled = DEFAULT_ENABLE_PLANNER_DOM_OVERLAY;
  let domObserver = null;
  let domDebounceTimer = null;

  /**
   * Read Super Productivity's active logical day (respecting custom
   * "start of next day" setting and device local timezone such as Asia/Tehran).
   */
  async function getLogicalDayInfo() {
    try {
      if (typeof PluginAPI !== 'undefined' && typeof PluginAPI.getDayContext === 'function') {
        const ctx = await PluginAPI.getDayContext();
        if (ctx && typeof ctx.todayStr === 'string' && parseIsoDate(ctx.todayStr)) {
          return {
            todayStr: ctx.todayStr,
            startOfNextDayDiffMs: Number(ctx.startOfNextDayDiffMs) || 0,
          };
        }
        if (ctx && Number.isFinite(Number(ctx.startOfNextDayDiffMs))) {
          return {
            todayStr: toLocalIsoDate(new Date(), ctx.startOfNextDayDiffMs),
            startOfNextDayDiffMs: Number(ctx.startOfNextDayDiffMs),
          };
        }
      }
    } catch (_) {
      // Fall back safely to device local date below.
    }
    return {
      todayStr: toLocalIsoDate(new Date(), 0),
      startOfNextDayDiffMs: 0,
    };
  }

  /**
   * Open the dual-calendar iframe panel, with a safe openDialog fallback.
   */
  async function openCalendarPanel() {
    try {
      if (typeof PluginAPI.showIndexHtmlAsView === 'function') {
        await PluginAPI.showIndexHtmlAsView();
        return;
      }
    } catch (_) {
      // Fall through to dialog fallback.
    }

    try {
      if (typeof PluginAPI.openDialog === 'function') {
        const { todayStr } = await getLogicalDayInfo();
        const s = gregorianToShamsi(todayStr);
        const leapNote = s.isLeapYear
          ? ' <span dir="rtl" lang="fa" style="unicode-bidi:isolate;">(سال کبیسه)</span>'
          : '';
        await PluginAPI.openDialog({
          title: 'Shamsi Dual Calendar',
          htmlContent:
            `<div style="line-height:1.6;">` +
            `<div><strong>Gregorian:</strong> <span dir="ltr" style="unicode-bidi:isolate;">${s.iso}</span></div>` +
            `<div><strong>Shamsi:</strong> <span dir="rtl" lang="fa" style="unicode-bidi:isolate;">${s.fullFormatted}</span>${leapNote}</div>` +
            `</div>`,
          buttons: [{ label: 'Close', color: 'primary' }],
        });
      }
    } catch (_) {
      // Fail silently.
    }
  }

  /**
   * Register or refresh the top-bar header button with BiDi-isolated dual date.
   */
  function updateHeaderButton(todayStr) {
    if (typeof PluginAPI === 'undefined' || typeof PluginAPI.registerHeaderButton !== 'function') {
      return;
    }
    if (headerButtonRegistered) {
      currentTodayStr = todayStr;
      return;
    }
    try {
      const label = formatDualHeaderLabel(todayStr);
      const handle = PluginAPI.registerHeaderButton({
        id: HEADER_BTN_ID,
        label,
        icon: 'calendar_month',
        onClick: openCalendarPanel,
      });
      if (typeof handle === 'function') {
        unregisterHeaderBtn = handle;
      }
      headerButtonRegistered = true;
      currentTodayStr = todayStr;
    } catch (_) {
      // Never crash host UI.
    }
  }

  /**
   * Load persisted plugin configuration (planner DOM overlay opt-in flag).
   */
  async function loadConfig() {
    try {
      if (typeof PluginAPI.loadSyncedData === 'function') {
        const raw = await PluginAPI.loadSyncedData();
        if (raw) {
          const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (parsed && typeof parsed.plannerOverlayEnabled === 'boolean') {
            plannerOverlayEnabled = parsed.plannerOverlayEnabled;
          }
        }
      }
    } catch (_) {
      plannerOverlayEnabled = DEFAULT_ENABLE_PLANNER_DOM_OVERLAY;
    }
  }

  // =========================================================================
  // Optional Planner DOM Overlay (Feature-Flagged, Default OFF)
  // =========================================================================

  function annotatePlannerHeaders() {
    if (!plannerOverlayEnabled) return;
    if (typeof document === 'undefined' || !document.body) return;

    try {
      const candidates = document.querySelectorAll(
        'planner-day [class*="header"], planner-day h2, planner-day h3, ' +
        '[class*="planner"] [data-date], [class*="schedule"] [data-date], ' +
        '[class*="planner-day"] .day-title, [class*="schedule-day"] .day-title'
      );

      for (const el of candidates) {
        if (!el || el.querySelector(`[${BADGE_ATTR}]`)) continue;

        let iso = null;
        const dataDate = el.getAttribute && el.getAttribute('data-date');
        if (dataDate && parseIsoDate(dataDate)) {
          iso = dataDate;
        } else {
          const text = (el.textContent || '').trim();
          const match = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
          if (match && parseIsoDate(match[1])) {
            iso = match[1];
          }
        }
        if (!iso) continue;

        const shamsi = gregorianToShamsi(iso);
        const badge = document.createElement('span');
        badge.className = 'sp-shamsi-badge';
        badge.setAttribute(BADGE_ATTR, '1');
        badge.setAttribute('dir', 'rtl');
        badge.setAttribute('lang', 'fa');
        badge.style.unicodeBidi = 'isolate';
        badge.style.marginInlineStart = '6px';
        badge.style.fontSize = '0.8em';
        badge.style.opacity = '0.78';
        badge.style.fontWeight = '500';
        badge.textContent = shamsi.formatted;
        el.appendChild(badge);
      }
    } catch (_) {
      // Fail silently if host DOM selectors change in future Super Productivity versions.
    }
  }

  function scheduleAnnotatePlannerHeaders() {
    if (domDebounceTimer) clearTimeout(domDebounceTimer);
    domDebounceTimer = setTimeout(() => {
      domDebounceTimer = null;
      annotatePlannerHeaders();
    }, OVERLAY_DEBOUNCE_MS);
  }

  function startPlannerDomOverlay() {
    if (!plannerOverlayEnabled) return;
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || !document.body) {
      return;
    }
    try {
      stopPlannerDomOverlay();
      annotatePlannerHeaders();
      domObserver = new MutationObserver(() => {
        scheduleAnnotatePlannerHeaders();
      });
      domObserver.observe(document.body, {
        childList: true,
        subtree: true,
      });
    } catch (_) {
      // Fail silently.
    }
  }

  function stopPlannerDomOverlay() {
    try {
      if (domDebounceTimer) {
        clearTimeout(domDebounceTimer);
        domDebounceTimer = null;
      }
      if (domObserver) {
        domObserver.disconnect();
        domObserver = null;
      }
      if (typeof document !== 'undefined' && document.querySelectorAll) {
        const badges = document.querySelectorAll(`[${BADGE_ATTR}]`);
        for (const badge of badges) {
          badge.remove();
        }
      }
    } catch (_) {
      // Fail silently.
    }
  }

  // =========================================================================
  // Initialization & DAY_CHANGE Hook
  // =========================================================================

  async function refreshDay() {
    const { todayStr } = await getLogicalDayInfo();
    if (todayStr && todayStr !== currentTodayStr) {
      updateHeaderButton(todayStr);
    }
    if (plannerOverlayEnabled) {
      scheduleAnnotatePlannerHeaders();
    }
  }

  async function init() {
    if (typeof PluginAPI === 'undefined') return;

    await loadConfig();
    const { todayStr } = await getLogicalDayInfo();
    updateHeaderButton(todayStr);

    // Subscribe to DAY_CHANGE hook for automatic header updates at day rollover
    try {
      if (typeof PluginAPI.registerHook === 'function') {
        const dayChangeHook =
          (PluginAPI.Hooks && PluginAPI.Hooks.DAY_CHANGE) || 'dayChange';
        PluginAPI.registerHook(dayChangeHook, async () => {
          await refreshDay();
        });
      }
    } catch (_) {
      // Fail silently.
    }

    if (plannerOverlayEnabled) {
      startPlannerDomOverlay();
    }
  }

  init();
})();
