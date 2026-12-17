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
    '.mms-vp{position:relative;user-select:none;-webkit-user-select:none;height:150px;overflow:hidden;cursor:grab;touch-action:pan-y;background:var(--mms-bg);contain:paint}',
    '.mms-card[data-mms-state="error"] .mms-vp{height:200px!important;overflow:auto}',
    '.mms-vp:focus-visible{outline:2px solid var(--mms-accent);outline-offset:-2px}',
    /* Past the height ceiling the card keeps its scale and scrolls instead of growing. */
    '.mms-vp[data-clipped="1"]{overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain}',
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
    '.mms-card[data-view="code"] .mms-colors{display:none}',
    '.mms-float [hidden],.mms-card[data-view="code"] .mms-layout{display:none!important}',
    '.mms-float .mms-btn svg{display:block;width:16px;height:16px}',
    '.mms-float-note{margin:0 8px 0 6px;font:11px/1.4 inherit;color:var(--dsw-alias-state-warn-label,#b27a00);white-space:nowrap}',
    '@media (prefers-reduced-motion:reduce){.mms-float{transition:none}}',
    '.mms-vp[data-dragging="1"]{cursor:grabbing;touch-action:none}',
    // Layer promotion is opt-in: a permanent will-change on a freshly injected
    // 3.7k-px SVG made the first paint pay for a layer it did not need yet.
    '.mms-vp[data-dragging="1"] .mms-stage,.mms-vp[data-zoomed="1"] .mms-stage{will-change:transform}',
    '.mms-stage{position:absolute;top:0;left:0;transform-origin:0 0;display:inline-block;contain:layout style paint;backface-visibility:hidden}',
    '.mms-stage > svg{display:block;max-width:none!important;height:auto}',
    '.mms-card[data-view="code"] .mms-vp{display:none}',

    '.mms-card[data-mms-state="suspended"] .mms-skeleton{display:none}',
    /* skeleton / pending: one mask for the whole card, with a status word in it */
    '.mms-skeleton{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:16px;background:var(--mms-bg)}',
    '.mms-skeleton::after{content:attr(data-label);font:var(--dsw-font-xxxs-11,11px/1.4 inherit);color:var(--mms-label-2)}',
    '.mms-card[data-mms-state="ready"] .mms-skeleton,.mms-card[data-mms-state="error"] .mms-skeleton{display:none}',
    '.mms-skeleton span{display:block;height:9px;border-radius:5px;background:var(--mms-bg-2);animation:mms-pulse 1.4s ease-in-out infinite}',
    '.mms-skeleton span:nth-child(1){width:min(320px,70%)}',
    '.mms-skeleton span:nth-child(2){width:min(240px,55%);animation-delay:.15s}',
    '.mms-skeleton span:nth-child(3){width:min(160px,40%);animation-delay:.3s}',
    '@keyframes mms-pulse{0%,100%{opacity:.45}50%{opacity:1}}',
    '.mms-skeleton[data-sized="1"]{padding:0;overflow:hidden}',
    '.mms-skeleton[data-sized="1"] span{display:none}',
    /* A remembered box hides the three bars, so it gets its own activity: a slow
       sweep across the reserved area. Without it a card waiting its turn is an
       empty rectangle and reads as broken, not as busy. */
    // The sweep is a compositor-only transform on a pseudo-element. Animating
    // background-position repainted the whole reserved box on every frame for
    // every queued card; translateX stays on the compositor and can be
    // throttled/skipped for off-screen cards.
    '.mms-skeleton[data-sized="1"]::before{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(90deg,transparent 0%,var(--mms-bg-2) 50%,transparent 100%);transform:translateX(-100%);animation:mms-sweep 1.6s linear infinite;will-change:transform}',
    '.mms-skeleton[data-sized="1"]::after{position:relative;z-index:1}',
    '@keyframes mms-sweep{0%{transform:translateX(-100%)}100%{transform:translateX(100%)}}',

    /* error */
    '.mms-error{position:absolute;inset:0;display:none;flex-direction:column;gap:8px;padding:12px;overflow:auto;background:var(--mms-bg)}',
    '.mms-card[data-mms-state="error"] .mms-error{display:flex}',
    '.mms-error-head{font:var(--dsw-font-xxs-strong-12,600 12px/1.4 inherit);color:var(--dsw-alias-state-error-primary,#e5484d)}',
    '.mms-error-detail{margin:0;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;line-height:1.55;white-space:pre-wrap;word-break:break-word;color:var(--mms-label-2);max-height:40%;overflow:auto}',
    '.mms-error-actions{display:flex;gap:6px}',

    /* status line */
    '.mms-status{position:absolute;left:8px;bottom:6px;font:var(--dsw-font-xxxs-11,11px/1.4 inherit);color:var(--mms-label-2);pointer-events:none;opacity:0;transition:opacity .15s}',
    '.mms-status[data-on="1"]{opacity:1}',

    /* fullscreen overlay — edge-to-edge below the host's window chrome, never a
       floating modal. DSH exposes the Windows caption height so the overlay can
       start beneath it; native fullscreen hides that chrome and drops to the
       top edge. macOS keeps its hidden-inset traffic-light strip clear. */
    '[data-mms-overlay]{--mms-border:var(--dsw-alias-border-l1,rgba(127,127,127,.28));--mms-bg:var(--dsw-alias-bg-base,#fff);--mms-bg-2:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12));--mms-label:var(--dsw-alias-label-primary,inherit);--mms-label-2:var(--dsw-alias-label-secondary,#8a8f98);--mms-accent:var(--dsw-alias-state-business-primary,#4d93f8);position:fixed;inset:0;z-index:2147483000;background:var(--mms-bg);display:flex}',
    'html[data-windows-titlebar]:not([data-fullscreen]) [data-mms-overlay]{top:var(--dsh-windows-titlebar-height,40px)}',
    'html[data-platform=darwin]:not([data-fullscreen]) [data-mms-overlay]{top:var(--dsh-frame-top-clearance,48px)}',
    '[data-mms-overlay] .mms-shell{position:relative;display:flex;flex-direction:column;flex:1 1 auto;width:100%;height:100%;min-width:0;min-height:0;border:0;border-radius:0;background:var(--mms-bg);overflow:hidden}',
    '[data-mms-overlay] .mms-vp{flex:1 1 auto;height:auto;min-height:0;background:var(--mms-bg);cursor:grab}',
    '[data-mms-overlay] .mms-float{right:16px;top:16px}',
    '[data-mms-overlay][data-row="on"] .mms-float,[data-mms-overlay] .mms-float:focus-within{opacity:1;transform:none;pointer-events:auto}',
    '.mms-float-scale{box-sizing:border-box;width:52px;height:24px;padding:0 4px;border:1px solid transparent;border-radius:6px;background:transparent;font:var(--dsw-font-xxxs-11,11px/1.4 ui-monospace,monospace);color:var(--mms-label-2);text-align:center;font-variant-numeric:tabular-nums;appearance:none}',
    '.mms-float-scale:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
    '.mms-float-scale:focus{outline:none;border-color:var(--mms-accent);color:var(--mms-label);background:transparent}',

    /* hide the host code block only, never restyle it */
    '.mms-card[data-view="diagram"] + .md-code-block{display:none}',
    '.mms-card[data-view="code"] + .md-code-block{display:block}',
    '.mms-card[data-view="code"]{border-color:transparent;background:transparent}',
    '.mms-card[data-view="code"] .mms-float{position:static;margin:0 0 2px;opacity:1;transform:none;pointer-events:auto;justify-content:flex-end;border:0;background:transparent;box-shadow:none;padding:0 2px}',
    '.mms-card[data-view="code"] .mms-error{display:none}',

    '@media (prefers-reduced-motion:reduce){.mms-skeleton span{animation:none}.mms-skeleton[data-sized="1"]{animation:none}.mms-skeleton[data-sized="1"]::before{animation:none}[data-mms-overlay]{backdrop-filter:none}}'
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
