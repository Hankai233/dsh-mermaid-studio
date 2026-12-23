/* ── styles.js — one <style> element, removed on unload ─────────────────────
 *
 * The host offers no stylesheet insertion API we can rely on (`styles.insert` is
 * not in the static client contract), so the plugin owns a single <style
 * id="mms-styles"> and deletes it when it goes away.
 *
 * Everything is namespaced under `.mms-`; the only rules that touch host nodes
 * are the sibling rules that hide the code block, and they use `+` (the block we
 * inserted next to) rather than `~` (which would also hide every later code
 * block in the same message).
 */
(function (g) {
  'use strict';
  var MMS = g.__MMS__ || (g.__MMS__ = {});

  var CSS = [
    '.mms-card{--mms-border:var(--dsw-alias-border-l1,rgba(127,127,127,.28));--mms-bg:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.06));--mms-bg-2:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12));--mms-label:var(--dsw-alias-label-primary,inherit);--mms-label-2:var(--dsw-alias-label-secondary,#8a8f98);--mms-accent:var(--dsw-alias-state-business-primary,#4d93f8);box-sizing:border-box;position:relative;margin:10px 0;border:1px solid var(--mms-border);border-radius:10px;background:var(--mms-bg);color:var(--mms-label);font-family:var(--ds-font-family-text,inherit);overflow:hidden}',
    '.mms-card[data-mms-state="error"]{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 45%,transparent)}',

    /* bar */
    '.mms-btn{appearance:none;border:0;background:transparent;color:var(--mms-label-2);font:var(--dsw-font-xxxs-11,11px/1.4 inherit);border-radius:6px;padding:3px 7px;cursor:pointer;line-height:1.5;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}',
    '.mms-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--mms-label)}',
    '.mms-btn:focus-visible{outline:2px solid var(--mms-accent);outline-offset:1px}',
    '.mms-btn[aria-pressed="true"]{color:var(--mms-accent)}',
    '.mms-btn[disabled]{opacity:.45;cursor:default}',
    '.mms-btn-icon{width:24px;height:22px;justify-content:center;padding:0}',


    /* viewport */
    '.mms-canvas{position:relative}',
    '.mms-vp{position:relative;user-select:none;-webkit-user-select:none;height:150px;overflow:hidden;cursor:grab;touch-action:pan-y;background:var(--mms-bg);contain:paint}',
    '.mms-vp:focus-visible{outline:2px solid var(--mms-accent);outline-offset:-2px}',
    /* Past the height ceiling the card keeps its scale and scrolls instead of growing. */
    '.mms-vp[data-clipped="1"]{overflow-y:auto;overflow-x:hidden}',
    '.mms-vp-scroll{width:1px;height:0;pointer-events:none}',
    /* Base row: absolutely positioned and hidden. The fullscreen overlay reuses
       this class for its own floating bar and reveals it through [data-mms-overlay]
       rules below; a card's toolbar is the static `.mms-card >` variant, so nothing
       here needs a :hover path. */
    '.mms-float{position:absolute;right:10px;top:10px;z-index:6;display:flex;align-items:center;gap:2px;padding:3px;border-radius:10px;border:1px solid var(--mms-border);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#fff));backdrop-filter:blur(6px);box-shadow:var(--dsw-shadow-lv2,0 6px 18px rgba(0,0,0,.18));opacity:0;transform:translateY(-4px);pointer-events:none;transition:opacity .12s ease,transform .12s ease}',
    '.mms-card > .mms-float{position:static;opacity:1;pointer-events:auto;transform:none;justify-content:flex-end;flex-wrap:wrap;padding:4px 8px;border:0;border-bottom:1px solid var(--mms-border);border-radius:0;box-shadow:none;background:transparent}',
    '.mms-float .mms-btn{width:28px;height:28px;padding:0;min-width:0;display:inline-flex;align-items:center;justify-content:center}',
    '.mms-float .mms-layout{width:auto;padding:0 8px;font-size:12px;color:var(--mms-accent);margin-right:auto}',
    '.mms-float .mms-colors{width:auto;padding:0 8px;font-size:12px;color:var(--mms-label)}',
    '.mms-float .mms-colors[aria-pressed="true"]{background:var(--mms-bg-2);color:var(--mms-label)}',
    '.mms-card:is([data-view="code"],[data-mms-state="error"]) :is(.mms-layout,.mms-colors){display:none}',
    '.mms-float [hidden]{display:none!important}',
    '.mms-float .mms-btn svg{display:block;width:16px;height:16px}',
    '.mms-float-note{margin:0 8px 0 6px;font:11px/1.4 inherit;color:var(--dsw-alias-state-warn-label,#b27a00);white-space:nowrap}',
    '@media (prefers-reduced-motion:reduce){.mms-float{transition:none}}',
    '.mms-vp[data-dragging="1"]{cursor:grabbing;touch-action:none}',
    // Layer promotion is opt-in: a permanent will-change on a freshly injected
    // 3.7k-px SVG made the first paint pay for a layer it did not need yet.
    '.mms-vp[data-dragging="1"] .mms-stage,.mms-vp[data-zoomed="1"] .mms-stage{will-change:transform}',
    '.mms-stage{position:absolute;top:0;left:0;transform-origin:0 0;display:inline-block;contain:layout style paint;backface-visibility:hidden}',
    '.mms-stage > svg{display:block;max-width:none!important;height:auto}',
    '.mms-card[data-view="code"] .mms-canvas{display:none}',

    '.mms-skeleton{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:4px;background:var(--dsw-alias-bg-base,#fff)}',
    '.mms-card[data-mms-state="pending"] .mms-skeleton{display:flex}',
    '.mms-render-label{font:var(--dsw-font-xxxs-11,11px/1.4 inherit);color:var(--mms-label-2)}',
    '.mms-render-logo{width:44px;height:44px;color:var(--mms-accent);opacity:.65}',
    '.mms-skeleton[data-rendering="1"] .mms-render-logo{animation:mms-logo-pulse 1.4s ease-in-out infinite}',
    '@keyframes mms-logo-pulse{0%,100%{opacity:.55;transform:scale(.94)}50%{opacity:1;transform:scale(1.06)}}',

    /* error */
    '.mms-card[data-mms-state="error"] .mms-vp{height:200px!important;visibility:hidden}',
    '.mms-error{position:absolute;inset:0;display:none;flex-direction:column;gap:6px;padding:12px 14px 24px;overflow:auto;background:var(--mms-bg)}',
    '.mms-card[data-mms-state="error"] .mms-error{display:flex}',
    '.mms-error-head{font:var(--dsw-font-xxs-strong-12,600 12px/1.4 inherit);color:var(--dsw-alias-state-error-primary,#e5484d)}',
    '.mms-error-detail{min-height:0;margin:0;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;line-height:1.55;white-space:pre-wrap;word-break:break-word;color:var(--mms-label-2);overflow:auto}',
    '.mms-error-actions{display:flex;flex-wrap:wrap;gap:6px}',
    '.mms-error-actions [hidden]{display:none}',
    '.mms-error-actions > :first-child{border:1px solid var(--mms-accent);color:var(--mms-label)}',
    '.mms-log-export{border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.28));background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary,inherit);font-size:12px;padding:4px 10px}',
    '.mms-log-settings{--mms-accent:var(--dsw-alias-state-business-primary,#4d93f8);color:var(--dsw-alias-label-primary,inherit);padding:12px 0}',
    '.mms-log-settings p,.mms-log-settings [role="status"]{margin:6px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary,inherit)}',

    /* status line */
    '.mms-status{position:absolute;left:8px;bottom:6px;font:var(--dsw-font-xxxs-11,11px/1.4 inherit);color:var(--mms-label-2);pointer-events:none;opacity:0;transition:opacity .15s}',
    '.mms-status[data-on="1"]{opacity:1}',
    '.mms-share-status[data-on="1"]{z-index:4;max-width:calc(100% - 32px);padding:3px 8px;border-radius:6px;background:var(--dsw-alias-bg-layer-2,#fff);color:var(--mms-label)}',
    '.mms-card{container-type:inline-size}',
    '@container (max-width:480px){.mms-float .mms-share-image{display:none}}',
    '.mms-share-panel{box-sizing:border-box;z-index:8;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow:auto;padding:8px;border:1px solid var(--mms-border);border-radius:9px;background:var(--dsw-alias-bg-layer-2,var(--mms-bg,#fff));color:var(--mms-label);box-shadow:var(--dsw-shadow-lv2,0 6px 18px rgba(0,0,0,.18));font:13px/1.5 system-ui,sans-serif}',
    '.mms-share-panel[popover]{position:fixed;inset:auto;margin:0}',
    '.mms-share-panel .mms-btn{color:inherit;padding:5px 8px;font:inherit}',
    '.mms-share-panel[role="menu"] .mms-btn{display:flex;width:100%;text-align:left;min-height:30px}',
    '.mms-share-panel .mms-share-note{padding:0 8px;color:var(--mms-label-2);font-size:11px;max-width:185px}',
    '.mms-share-panel[role="dialog"]{width:290px}',
    '.mms-share-panel p{margin:4px 0 8px;overflow-wrap:anywhere}',
    '.mms-share-panel label{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:6px 0}',
    '.mms-share-panel select,.mms-share-panel textarea{color:inherit;background:var(--dsw-alias-bg-base,var(--mms-bg,#fff));border:1px solid var(--mms-border);font:inherit}',
    '.mms-share-panel textarea{display:block;box-sizing:border-box;width:100%;min-height:96px;resize:vertical}',

    /* fullscreen overlay — edge-to-edge below the host's window chrome, never a
       floating modal. DSH exposes the Windows caption height so the overlay can
       start beneath it; native fullscreen hides that chrome and drops to the
       top edge. macOS keeps its hidden-inset traffic-light strip clear. */
    '[data-mms-overlay]{--mms-border:var(--dsw-alias-border-l1,rgba(127,127,127,.28));--mms-bg:var(--dsw-alias-bg-base,#fff);--mms-bg-2:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12));--mms-label:var(--dsw-alias-label-primary,inherit);--mms-label-2:var(--dsw-alias-label-secondary,#8a8f98);--mms-accent:var(--dsw-alias-state-business-primary,#4d93f8);position:fixed;inset:0;z-index:2147483000;background:var(--mms-bg);display:flex}',
    'html[data-windows-titlebar]:not([data-fullscreen]) [data-mms-overlay]{top:var(--dsh-windows-titlebar-height,40px)}',
    'html[data-platform=darwin]:not([data-fullscreen]) [data-mms-overlay]{top:var(--dsh-frame-top-clearance,48px)}',
    '[data-mms-overlay] .mms-shell{position:relative;display:flex;flex-direction:column;flex:1 1 auto;width:100%;height:100%;min-width:0;min-height:0;border:0;border-radius:0;background:var(--mms-bg);overflow:hidden}',
    '[data-mms-overlay] .mms-vp{flex:1 1 auto;height:auto;min-height:0;background:var(--mms-bg);cursor:grab}',
    '[data-mms-overlay] .mms-float{right:16px;top:16px;box-sizing:border-box;max-width:calc(100% - 32px);flex-wrap:wrap;justify-content:flex-end}',
    '[data-mms-overlay][data-row="on"] .mms-float,[data-mms-overlay] .mms-float:focus-within{opacity:1;transform:none;pointer-events:auto}',
    '@media (max-width:480px){[data-mms-overlay] .mms-float{position:static;align-self:flex-end;flex:none;max-width:calc(100% - 16px);margin:8px;opacity:1;transform:none;pointer-events:auto}.mms-float .mms-share-image{display:none}}',
    '.mms-float-scale{box-sizing:border-box;width:52px;height:24px;padding:0 4px;border:1px solid transparent;border-radius:6px;background:transparent;font:var(--dsw-font-xxxs-11,11px/1.4 ui-monospace,monospace);color:var(--mms-label-2);text-align:center;font-variant-numeric:tabular-nums;appearance:none}',
    '.mms-float-scale:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
    '.mms-float-scale:focus{outline:none;border-color:var(--mms-accent);color:var(--mms-label);background:transparent}',

    /* hide the host code block only, never restyle it */
    '.mms-card[data-view="diagram"] + .md-code-block{display:none}',
    '.mms-card[data-view="code"] + .md-code-block{display:block}',
    '.mms-card[data-view="code"]{border-color:transparent;background:transparent}',
    '.mms-card[data-view="code"] .mms-float{position:static;margin:0 0 2px;opacity:1;transform:none;pointer-events:auto;justify-content:flex-end;border:0;background:transparent;box-shadow:none;padding:0 2px}',

    '@media (prefers-reduced-motion:reduce){.mms-skeleton[data-rendering="1"] .mms-render-logo{animation:none}[data-mms-overlay]{backdrop-filter:none}}'
  ].join('\n');

  function mountStyles() {
    var doc = g.document;
    if (!doc) return function () {};
    var existing = doc.getElementById(MMS.CONFIG.STYLE_ID);
    if (existing) return function () {};
    var style = doc.createElement('style');
    style.id = MMS.CONFIG.STYLE_ID;
    style.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(style);
    return function unmount() {
      if (style.parentNode) style.parentNode.removeChild(style);
    };
  }

  MMS.styles = { CSS: CSS, mount: mountStyles };
})(typeof globalThis !== 'undefined' ? globalThis : this);
