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
    '.mms-float .mms-btn:is([aria-pressed="true"],[aria-expanded="true"]){color:var(--mms-accent);background:color-mix(in srgb,var(--mms-accent) 15%,transparent)}',
    '.mms-card:is([data-view="code"],[data-mms-state="error"]) :is(.mms-layout,.mms-colors){display:none}',
    '.mms-float [hidden]{display:none!important}',
    '.mms-btn-icon svg{display:block;width:16px;height:16px}',
    '.mms-search .mms-btn-icon,.mms-minimap .mms-btn-icon{width:28px;height:28px;align-items:center}',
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
    ':is(.mms-share-panel,.mms-share-leaving){box-sizing:border-box;z-index:8;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow:auto;padding:8px;border:1px solid var(--mms-border);border-radius:9px;background:var(--dsw-alias-bg-layer-2,var(--mms-bg,#fff));color:var(--mms-label);box-shadow:var(--dsw-shadow-lv2,0 6px 18px rgba(0,0,0,.18));font:13px/1.5 system-ui,sans-serif}',
    ':is(.mms-share-panel,.mms-share-leaving)[popover]{position:fixed;inset:auto;margin:0}',
    ':is(.mms-share-panel,.mms-share-leaving) .mms-btn{color:inherit;padding:5px 8px;font:inherit}',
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
    '[data-mms-leaving] .mms-shell,[data-mms-overlay] .mms-shell{position:relative;display:flex;flex-direction:column;flex:1 1 auto;width:100%;height:100%;min-width:0;min-height:0;border:0;border-radius:0;background:var(--mms-bg);overflow:hidden}',
    '[data-mms-leaving] .mms-vp,[data-mms-overlay] .mms-vp{flex:1 1 auto;height:auto;min-height:0;background:var(--mms-bg);cursor:grab}',
    '[data-mms-leaving] .mms-float,[data-mms-overlay] .mms-float{right:16px;top:16px;box-sizing:border-box;max-width:calc(100% - 32px);flex-wrap:wrap;justify-content:flex-end}',
    '[data-mms-overlay][data-row="on"] .mms-float,[data-mms-overlay] .mms-float:focus-within{opacity:1;transform:none;pointer-events:auto}',
    '@media (max-width:480px){[data-mms-leaving] .mms-float,[data-mms-overlay] .mms-float{position:static;align-self:flex-end;flex:none;max-width:calc(100% - 16px);margin:8px;opacity:1;transform:none;pointer-events:auto}}',
    '.mms-float-scale{box-sizing:border-box;width:52px;height:24px;padding:0 4px;border:1px solid transparent;border-radius:6px;background:transparent;font:var(--dsw-font-xxxs-11,11px/1.4 ui-monospace,monospace);color:var(--mms-label-2);text-align:center;font-variant-numeric:tabular-nums;appearance:none}',
    '.mms-float-scale:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16))}',
    '.mms-float-scale:focus{outline:none;border-color:var(--mms-accent);color:var(--mms-label);background:transparent}',

    /* hide the host code block only, never restyle it */
    '.mms-card[data-view="diagram"] + .md-code-block{display:none}',
    '.mms-card[data-view="code"] + .md-code-block{display:block}',
    '.mms-card[data-view="code"]{border-color:transparent;background:transparent}',
    '.mms-card[data-view="code"] .mms-float{position:static;margin:0 0 2px;opacity:1;transform:none;pointer-events:auto;justify-content:flex-end;border:0;background:transparent;box-shadow:none;padding:0 2px}',

    '[data-diagram-theme="dark"]{--mms-diagram-bg:#181a20}',
    '[data-diagram-theme="light"]{--mms-diagram-bg:#fff}',
    '.mms-card .mms-vp,[data-mms-leaving] .mms-shell > .mms-vp,[data-mms-overlay] .mms-shell > .mms-vp,.mms-editor .mms-editor-preview{background:var(--mms-diagram-bg,var(--mms-bg))}',
    '.mms-stage g.mms-node-selected,.mms-stage g.mms-node-keyboard{outline:2px solid var(--mms-accent,#4d93f8);outline-offset:3px}',
    '.mms-stage g.mms-node-match:not(.mms-node-selected){outline:1px solid #d99800;outline-offset:2px}',
    '.mms-stage .mms-node-up{filter:drop-shadow(0 0 2px #407fd9)}',
    '.mms-stage g.mms-node-down{outline:1.5px dashed #20a66a;outline-offset:2px}',
    '.mms-stage path.mms-node-down{filter:drop-shadow(0 0 2px #20a66a);stroke-dasharray:6 3}',
    '.mms-stage g.mms-node-up{outline:1.5px solid #407fd9;outline-offset:2px}',
    '.mms-stage g.mms-node-up.mms-node-down{outline:3px double #6970c8}',
    '.mms-stage path.mms-node-up.mms-node-down{filter:drop-shadow(0 0 2px #6970c8)}',
    '.mms-stage .mms-node-related{filter:drop-shadow(0 0 2px #8271ad)}',
    '.mms-stage .mms-node-selected.mms-node-selected{outline:2px solid var(--mms-accent,#4d93f8)}',
    '.mms-relations g.node:not(.mms-node-selected,.mms-node-up,.mms-node-down,.mms-node-related,.mms-node-match,.mms-node-keyboard),.mms-relations path.flowchart-link:not(.mms-node-up,.mms-node-down,.mms-node-related){opacity:.2}',
    '@media (forced-colors:active),(prefers-contrast:more){.mms-relations g.node,.mms-relations path.flowchart-link{opacity:1!important}}',
    '.mms-relation-status{position:absolute;z-index:2;bottom:10px;left:12px;max-width:calc(100% - 24px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none;padding:3px 7px;border-radius:5px;background:var(--dsw-alias-bg-layer-2,var(--mms-bg,#fff));color:var(--mms-label);font:12px/1.4 system-ui,sans-serif}',
    '.mms-relation-status:empty{display:none}',
    '.mms-card[data-view="code"] .mms-relation-status{display:none}',
    '.mms-search,.mms-minimap,.mms-directory,.mms-editor-confirm{position:absolute;z-index:6;box-sizing:border-box;border:1px solid var(--mms-border,rgba(127,127,127,.4));border-radius:8px;background:var(--dsw-alias-bg-layer-2,var(--mms-bg,#fff));color:var(--mms-label,inherit);box-shadow:0 4px 16px rgba(0,0,0,.18);font:13px/1.45 system-ui,sans-serif}',
    '.mms-search{top:64px;right:16px;max-width:calc(100% - 32px);display:flex;flex-wrap:wrap;align-items:center;gap:5px;padding:6px}',
    '.mms-search input,.mms-directory input[type="search"],.mms-directory select{min-width:0;font:inherit;color:inherit;background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--mms-border,rgba(127,127,127,.4));border-radius:4px;padding:4px 6px}',
    '.mms-search input{width:clamp(96px,30vw,190px)}',
    '.mms-minimap{right:16px;bottom:16px;overflow:hidden}',
    '.mms-minimap-surface{width:180px;height:120px;position:relative;touch-action:none;cursor:crosshair}',
    '.mms-minimap canvas{display:block;width:180px;height:120px;pointer-events:none}',
    '.mms-minimap-frame{position:absolute;box-sizing:border-box;cursor:grab;border:1px solid var(--mms-accent,#4d93f8);background:rgba(77,147,248,.18)}',
    '.mms-minimap > button{display:none}',
    '.mms-search[hidden],.mms-minimap[hidden],.mms-directory [hidden]{display:none!important}',
    '.mms-minimap[data-compact="true"] > button{display:flex}',
    '.mms-minimap[data-compact="true"]:not([data-expanded="true"]) .mms-minimap-surface{display:none}',
    '.mms-repair{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}',
    '.mms-repair :is(p,pre,details,.mms-repair-preview){flex-basis:100%;min-width:0;margin:0}',
    '.mms-repair pre{overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}',
    '.mms-repair-context span{display:block}',
    '.mms-repair-line{background:color-mix(in srgb,#ffb84a 28%,transparent)}',
    '.mms-repair-preview{max-height:45vh;overflow:auto;background:var(--mms-diagram-bg,var(--mms-bg))}',
    '.mms-directory{position:fixed;z-index:2147482990;top:clamp(48px,8vh,80px);right:12px;bottom:12px;width:min(390px,calc(100vw - 24px));padding:12px;display:flex;flex-direction:column;align-items:stretch;gap:8px}',
    '.mms-directory header,.mms-directory footer{display:flex;align-items:center;justify-content:space-between;gap:6px}',
    '.mms-directory ol{list-style:none;min-height:0;overflow:auto;flex:1;display:flex;flex-direction:column;gap:3px;margin:0;padding:0}',
    '.mms-directory ol button{width:100%;white-space:normal;justify-content:flex-start;text-align:left;overflow-wrap:anywhere;color:inherit}',
    '.mms-directory ol button[aria-current="true"]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}',
    '.mms-directory p{margin:0}',
    '.mms-sidebar-tools,.mms-sidebar-page{height:100%;min-width:0;min-height:0}',
    '.mms-sidebar-page[hidden]{display:none!important}',
    '.mms-sidebar-page > p{padding:12px;color:var(--dsw-alias-label-secondary,inherit);font-size:13px}',
    '.mms-directory.mms-directory-docked{position:static;box-shadow:none;border:0;border-radius:0;width:100%;height:100%;background:transparent}',
    '.mms-directory-docked ol li{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px}',
    '.mms-directory-docked ol .mms-directory-edit{width:28px;height:28px;justify-content:center}',
    '.mms-directory-docked .mms-btn:focus-visible{outline-color:var(--dsw-alias-state-business-primary,#4d93f8)}',
    '.mms-card{scroll-margin-top:56px}',
    '.mms-card.mms-directory-target{outline:2px solid var(--mms-accent);outline-offset:2px}',
    '.mms-editor{color:var(--mms-label);font:13px/1.5 system-ui,sans-serif}',
    '.mms-editor-shell{position:relative;display:flex;flex-direction:column;flex:1;min-width:0;min-height:0;padding:12px;gap:8px}',
    '.mms-editor-header,.mms-editor-tools,.mms-editor-tabs{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}',
    '.mms-editor [hidden]{display:none!important}',
    '.mms-editor-zoom{display:inline-flex;align-items:center;gap:4px}',
    '.mms-editor-scale{min-width:44px;text-align:center;font-variant-numeric:tabular-nums}',
    '.mms-editor-header button{margin-inline-start:auto}',
    '.mms-editor-body{flex:1;min-height:0;min-width:0;display:grid;grid-template-columns:minmax(0,var(--mms-editor-split,45%)) 8px minmax(0,1fr)}',
    '.mms-editor-code,.mms-editor .mms-editor-preview{box-sizing:border-box;width:100%;height:100%;min-width:0;min-height:0;border:1px solid var(--mms-border);border-radius:6px}',
    '.mms-editor-code{display:flex;overflow:hidden;background:var(--mms-bg);font:13px/1.5 var(--ds-font-family-code,ui-monospace,monospace);font-variant-ligatures:none;letter-spacing:normal;tab-size:2;--mms-syntax-comment:#657383;--mms-syntax-keyword:#7042aa;--mms-syntax-string:#267348;--mms-syntax-operator:#176ca9;--mms-syntax-number:#a65d17}',
    'body[data-ds-dark-theme] .mms-editor-code{--mms-syntax-comment:#9ba9b8;--mms-syntax-keyword:#cda3ff;--mms-syntax-string:#8ed2a0;--mms-syntax-operator:#83c7ff;--mms-syntax-number:#f5bd79}',
    '.mms-editor-gutter{flex:none;min-width:3ch;overflow:hidden;border-right:1px solid var(--mms-border);background:var(--mms-bg-2);color:var(--mms-label-2);text-align:right;user-select:none;pointer-events:none}',
    '.mms-editor-codepane{position:relative;flex:1;min-width:0;min-height:0;overflow:hidden}',
    '.mms-editor-code :is(.mms-editor-numbers,.mms-editor-mirror,.mms-editor-input){box-sizing:border-box;margin:0;border:0;font:inherit;font-variant-ligatures:inherit;letter-spacing:inherit;tab-size:inherit;white-space:pre;word-break:normal;overflow-wrap:normal}',
    '.mms-editor-numbers{padding:12px 8px;text-align:right;font-variant-numeric:tabular-nums}',
    '.mms-editor-error-number{color:var(--dsw-alias-state-error-primary,#d23b43);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d23b43) 16%,transparent);border-radius:2px}',
    '.mms-editor-highlight{position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none}',
    '.mms-editor-mirror{position:absolute;top:0;left:0;width:max-content;padding:12px;color:var(--mms-label);text-align:start}',
    '.mms-editor-input{position:relative;display:block;width:100%;height:100%;min-width:0;min-height:0;padding:12px;color:inherit;background:var(--mms-bg);resize:none;overflow:auto;caret-color:var(--dsw-alias-label-primary,#202124)}',
    '.mms-editor-code[data-highlight="true"]:not([data-composing]) .mms-editor-input{color:transparent;background:transparent}',
    '.mms-editor-code[data-highlight="true"]:not([data-composing]) .mms-editor-input::selection{color:transparent;background:color-mix(in srgb,var(--mms-accent) 28%,transparent)}',
    '.mms-syntax-comment{color:var(--mms-syntax-comment)}.mms-syntax-keyword{color:var(--mms-syntax-keyword)}.mms-syntax-string{color:var(--mms-syntax-string)}.mms-syntax-operator{color:var(--mms-syntax-operator)}.mms-syntax-number{color:var(--mms-syntax-number)}',
    '.mms-editor-completions{position:absolute;z-index:3;box-sizing:border-box;max-width:100%;max-height:min(224px,100%);overflow:auto;padding:4px;border:1px solid var(--mms-border);border-radius:6px;background:var(--dsw-alias-bg-layer-2,var(--mms-bg));box-shadow:0 4px 12px rgba(0,0,0,.18);color:var(--mms-label)}',
    '.mms-editor-completion{padding:4px 10px;white-space:nowrap;cursor:pointer}.mms-editor-completion:is(:hover,[aria-selected="true"]){background:var(--dsw-alias-interactive-bg-hover,var(--mms-bg-2));color:var(--mms-accent)}',
    '.mms-editor-code:focus-within{outline:2px solid var(--mms-accent);outline-offset:1px}',
    '@media (forced-colors:active){.mms-editor-highlight{display:none}.mms-editor-code[data-highlight="true"] .mms-editor-input{color:CanvasText!important;background:Canvas!important;caret-color:CanvasText}.mms-editor-code .mms-editor-input::selection{color:HighlightText;background:Highlight}}',
    '.mms-editor-separator{cursor:col-resize;touch-action:none}',
    '.mms-editor-separator:hover,.mms-editor-separator:focus{background:var(--mms-bg-2)}',
    '.mms-editor-tabs{display:none}',
    '.mms-editor-origin,.mms-editor-status{margin:0}',
    '.mms-editor-origin:empty{display:none}',
    '.mms-editor-confirm{top:50%;left:50%;translate:-50% -50%;width:min(360px,calc(100% - 32px));padding:16px}',
    '.mms-editor-confirm .mms-btn,.mms-editor-tools .mms-btn{border:1px solid var(--mms-border)}',
    '@media (max-width:899px){.mms-editor-tabs{display:flex}.mms-editor-tabs [aria-pressed="true"]{background:var(--mms-bg-2)}.mms-editor-body{display:flex;flex-direction:column}.mms-editor-body > :is(.mms-editor-code,.mms-editor-preview){flex:1;height:auto}.mms-editor-separator,.mms-editor-body[data-tab="edit"] .mms-editor-preview,.mms-editor-body[data-tab="preview"] .mms-editor-code{display:none}}',
    '.mms-editor.mms-editor-docked[data-mms-overlay]{position:relative;inset:auto;z-index:auto;height:100%;min-height:0;overflow:auto}',
    'html:is([data-windows-titlebar],[data-platform=darwin]) [data-mms-overlay].mms-editor-docked{top:auto}',
    '.mms-editor-docked .mms-editor-shell{min-height:min-content}',
    '.mms-editor-docked .mms-editor-tabs{display:flex}',
    '.mms-editor-docked .mms-editor-tabs [aria-pressed="true"]{background:var(--mms-bg-2)}',
    '.mms-editor-docked .mms-editor-body{display:flex;flex-direction:column;min-height:230px}',
    '.mms-editor-docked .mms-editor-body > :is(.mms-editor-code,.mms-editor-preview){flex:1;height:auto}',
    '.mms-editor-docked .mms-editor-separator,.mms-editor-docked .mms-editor-body[data-tab="edit"] .mms-editor-preview,.mms-editor-docked .mms-editor-body[data-tab="preview"] .mms-editor-code{display:none}',
    '.mms-preferences{--mms-pref-line:var(--dsw-alias-border-l1,rgba(127,127,127,.25));--mms-pref-muted:var(--dsw-alias-label-secondary,#687184);--mms-pref-surface:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.05));--mms-pref-accent:var(--dsw-alias-state-business-primary,#356bc7);container-type:inline-size;display:grid;gap:12px;max-width:900px;min-width:0;font:inherit}',
    '.mms-preferences .mms-pref-heading{margin:0 0 2px;font-size:18px;line-height:1.4;font-weight:650}',
    '.mms-pref-grid{display:grid;gap:12px;grid-template-columns:minmax(0,1fr);align-items:stretch}',
    '@container (min-width:660px){.mms-pref-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}',
    '.mms-pref-group{min-width:0;margin:0;padding:4px 14px;background:var(--mms-pref-surface);border:1px solid var(--mms-pref-line);border-radius:10px}',
    '.mms-preferences .mms-pref-group h3,.mms-pref-advanced summary,.mms-preferences .mms-pref-footer h3{margin:0;padding:9px 0;font-size:14px;line-height:1.45;font-weight:650}',
    '.mms-pref-row{display:grid;grid-template-columns:minmax(0,1fr) fit-content(52%);align-items:center;gap:8px 12px;margin:0;padding:6px 0;min-height:42px;box-sizing:border-box;border-top:1px solid var(--mms-pref-line);font-size:13px}',
    '.mms-pref-label{min-width:0;overflow-wrap:anywhere}',
    '.mms-pref-label small{display:block;color:var(--mms-pref-muted);font-size:11px}',
    '.mms-pref-control{display:flex;justify-content:flex-end;min-width:0}',
    '.mms-pref-control select{box-sizing:border-box;width:136px;max-width:100%;min-width:0;min-height:30px;padding:3px 6px;border:1px solid var(--mms-pref-line);border-radius:6px;background:var(--dsw-alias-bg-base,#fff);color:inherit;font:inherit}',
    'body[data-ds-dark-theme] .mms-pref-control select{color-scheme:dark;background:var(--dsw-alias-bg-base,#25272c)}',
    '.mms-pref-control :is(select,button):focus-visible,.mms-pref-advanced summary:focus-visible,.mms-preferences .mms-btn:focus-visible{outline:2px solid var(--mms-pref-accent);outline-offset:2px}',
    '.mms-pref-switch{display:flex;align-items:center;justify-content:flex-start;box-sizing:border-box;width:36px;height:22px;padding:2px;border:1px solid var(--mms-pref-line);border-radius:999px;background:var(--dsw-alias-interactive-bg-hover,#858b98);cursor:pointer}',
    '.mms-pref-switch span{width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.22)}',
    '.mms-pref-switch[aria-checked="true"]{justify-content:flex-end;background:var(--mms-pref-accent)}',
    '.mms-pref-control :disabled{opacity:.55;cursor:default}',
    '.mms-pref-advanced summary{cursor:pointer}',
    '.mms-pref-grid-rows{gap:0 14px}',
    '.mms-pref-actions{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px}',
    '.mms-pref-advanced > .mms-pref-actions{padding:8px 0}',
    '.mms-preferences .mms-pref-action{min-height:30px;padding:4px 8px;border:1px solid var(--mms-pref-line);color:inherit;font:inherit;font-size:12px}',
    '.mms-preferences .mms-pref-primary{background:var(--mms-pref-accent);color:#fff}',
    '.mms-pref-confirm{margin:0 0 8px;padding:10px 12px;border:1px solid var(--mms-pref-line);border-inline-start:3px solid var(--mms-pref-accent);border-radius:6px}',
    '.mms-pref-confirm p{margin:0 0 6px;font-size:12px}',
    '.mms-pref-footer{display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:8px;padding:0 2px;border-top:1px solid var(--mms-pref-line)}',
    '.mms-pref-usage,.mms-pref-feedback{font-size:12px;color:var(--mms-pref-muted)}',
    '.mms-pref-feedback:empty{display:none}',
    '.mms-palette-entry{display:flex;align-items:center;gap:3px;flex-wrap:wrap;justify-content:flex-end;min-width:0}',
    '.mms-palette-dot{width:10px;height:10px;border:1px solid;border-radius:3px;box-sizing:border-box}',
    '.mms-palette-panel{padding:10px 14px;display:grid;gap:10px}',
    '.mms-palette-heading{display:flex;align-items:center;justify-content:space-between;gap:8px}',
    '.mms-palette-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}',
    '.mms-palette-preview{grid-row:1;display:grid;justify-items:center;align-content:start;gap:5px;min-width:0}',
    '.mms-palette-preview svg{width:100%;max-width:280px;height:auto;display:block}',
    '.mms-palette-import{min-width:0;display:grid;gap:8px;align-content:start}',
    '.mms-palette-file{display:grid;justify-items:center;align-content:center;gap:8px;min-width:0;padding:16px 10px;text-align:center;border:1px dashed var(--mms-pref-line);border-radius:8px;background:var(--mms-pref-surface);transition:border-color 120ms,background-color 120ms}',
    '.mms-palette-drop-title{font-size:12px;overflow-wrap:anywhere;color:inherit}',
    '.mms-palette-file-input{display:none!important}',
    '.mms-palette-file[data-dragging="true"]{border-color:var(--mms-pref-accent);background:color-mix(in srgb,var(--mms-pref-accent) 9%,var(--mms-pref-surface))}',
    '.mms-palette-file[data-dragging="true"] .mms-palette-drop-title{color:var(--mms-pref-accent)}',
    '.mms-palette-filename{font-size:12px;overflow-wrap:anywhere}',
    '.mms-palette-panel button[aria-pressed="true"]{border-color:var(--mms-pref-accent);color:var(--mms-pref-accent);font-weight:650}',
    '.mms-palette-error{color:var(--dsw-alias-state-error,#bc4050);font-size:12px;overflow-wrap:anywhere}',
    '.mms-palette-panel :is(input,button):focus-visible{outline:2px solid var(--mms-pref-accent);outline-offset:2px}',
    '@container (min-width:660px){.mms-palette-layout{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.mms-palette-preview{grid-row:auto}}',

    '[data-mms-leaving][data-row="on"] .mms-float{opacity:1;transform:none}',
    '[data-mms-leaving]{position:fixed;inset:0;display:flex;z-index:2147483000;pointer-events:none;background:var(--mms-bg)}',
    'html[data-windows-titlebar]:not([data-fullscreen]) [data-mms-leaving]{top:var(--dsh-windows-titlebar-height,40px)}',
    'html[data-platform=darwin]:not([data-fullscreen]) [data-mms-leaving]{top:var(--dsh-frame-top-clearance,48px)}',
    '.mms-editor-header button{margin-inline-start:0}',
    '.mms-editor-header strong{overflow-wrap:anywhere}',
    '.mms-editor-modified{color:var(--mms-accent)}',
    '.mms-editor-tools .mms-btn-icon{width:32px;height:32px}',
    '.mms-editor-docked .mms-editor-tools[data-tab="edit"] .mms-editor-fit,.mms-editor-docked .mms-editor-tools[data-tab="preview"] label,.mms-editor-docked .mms-editor-tools[data-tab="preview"]:not([data-manual="true"]) .mms-editor-update{display:none}',
    '@media (max-width:899px){.mms-editor-tools[data-tab="edit"] .mms-editor-fit,.mms-editor-tools[data-tab="preview"] label,.mms-editor-tools[data-tab="preview"]:not([data-manual="true"]) .mms-editor-update{display:none}}',
    '.mms-btn{min-height:32px;min-width:32px;justify-content:center;transition:background-color 80ms,outline-color 80ms}',
    '.mms-float .mms-btn,.mms-search .mms-btn-icon,.mms-minimap .mms-btn-icon{width:32px;height:32px}',
    '.mms-float .mms-source-copy{width:auto;padding:0 6px}',
    '.mms-float .mms-folded,.mms-card[data-view="code"] .mms-float :is(.mms-zoom,.mms-share-image){display:none}',
    '.mms-float,.mms-card>.mms-float{gap:4px}',
    '.mms-card>.mms-float{justify-content:flex-start}',
    '.mms-card>.mms-float [aria-label="编辑副本"]{margin-inline-start:auto}',
    '.mms-float .mms-zoom:not(.mms-zoom ~ .mms-zoom),.mms-float .mms-zoom + [aria-label="编辑副本"]{margin-inline-start:4px}',
    '.mms-float-scale{height:32px;width:60px}',
    '.mms-float-scale:focus-visible,.mms-search input:focus-visible,.mms-editor :is(textarea,input):focus-visible{outline:2px solid var(--mms-accent);outline-offset:1px}',
    '.mms-btn[aria-pressed="true"]{background:color-mix(in srgb,var(--mms-accent) 15%,transparent)}',
    '.mms-stage g.mms-node-pressed{outline:1px solid var(--mms-accent);outline-offset:2px}',
    '.mms-shell:has(.mms-share-panel,.mms-search:not([hidden])) .mms-float{opacity:1;transform:none;pointer-events:auto}',
    '@media (max-width:480px){.mms-shell .mms-search{position:static;align-self:flex-end;flex:none;margin:0 8px 8px;max-width:calc(100% - 16px)}.mms-shell .mms-search input{flex:1 1 96px;width:96px}}',
    '@media (pointer:coarse){.mms-btn,.mms-float .mms-btn,.mms-search .mms-btn-icon,.mms-minimap .mms-btn-icon{min-width:44px;min-height:44px}.mms-float-scale{height:44px}}',
    '@media (forced-colors:active){.mms-btn[aria-pressed="true"],.mms-stage g.mms-node-selected,.mms-error,.mms-editor-status{outline:2px solid Highlight}.mms-stage g.mms-node-match:not(.mms-node-selected){outline:2px dashed CanvasText}}',
    '@keyframes mms-appear{from{opacity:0}to{opacity:1}}',
    '@keyframes mms-panel-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}',
    '@media (prefers-reduced-motion:no-preference){[data-mms-overlay]:not([data-mms-docked]){animation:mms-appear 160ms cubic-bezier(.2,0,0,1)}.mms-share-panel,.mms-search:not([hidden]){animation:mms-panel-in 120ms cubic-bezier(.2,0,0,1)}.mms-editor-preview svg,.mms-card[data-view="diagram"] .mms-stage svg{animation:mms-appear 100ms cubic-bezier(.2,0,0,1)}.mms-sidebar-page:not([hidden]){animation:mms-appear 120ms cubic-bezier(.2,0,0,1)}}',
    '@media (min-width:481px) and (prefers-reduced-motion:no-preference){.mms-search{transition:opacity 80ms cubic-bezier(.4,0,1,1),display 80ms allow-discrete}.mms-search[hidden]{opacity:0;pointer-events:none}}',
    '.mms-skeleton[data-rendering="1"] .mms-render-logo{animation-delay:180ms}',
    '.mms-status{transition-duration:120ms}',
    '@media (prefers-reduced-motion:reduce){.mms-btn,.mms-status,.mms-float{transition:none}}',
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
