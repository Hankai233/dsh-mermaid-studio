/**
 * Fullscreen is an edge-to-edge workspace below the host's window chrome, not
 * a floating 92vw × 88vh modal. These tests read the shipped stylesheet and pin
 * the CSS contract that keeps the host titlebar uncovered and the canvas
 * filling every remaining pixel.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

async function loadCss() {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  const source = await readFile(new URL('../src/client/styles.js', import.meta.url), 'utf8');
  vm.runInContext(source, context, { filename: 'styles.js' });
  return sandbox.__MMS__.styles.CSS;
}

function declarations(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(escaped + '\\s*\\{([^{}]*)\\}').exec(css);
  assert.ok(match, 'missing CSS rule: ' + selector);
  const out = new Map();
  for (const part of match[1].split(';')) {
    const text = part.trim();
    if (!text) continue;
    const colon = text.indexOf(':');
    out.set(text.slice(0, colon).trim(), text.slice(colon + 1).trim());
  }
  return out;
}

test('fullscreen fills the window below the titlebar with no modal frame', async () => {
  const css = await loadCss();
  const overlay = declarations(css, '[data-mms-overlay]');

  assert.equal(overlay.get('position'), 'fixed');
  assert.equal(overlay.get('inset'), '0');
  assert.equal(overlay.get('display'), 'flex');
  assert.equal(overlay.get('background'), 'var(--mms-bg)');
  assert.equal(overlay.get('backdrop-filter'), undefined, 'no blurred modal backdrop');
  assert.doesNotMatch(css, /92vw|88vh|bg-mask-1/, 'old centred modal sizing/backdrop is gone');

  // DSH sets --dsh-windows-titlebar-height on <html> and marks native window
  // fullscreen with data-fullscreen. The selector only adds the inset while the
  // caption row is actually visible, so fullscreen mode still reaches the top.
  const windows = declarations(
    css,
    'html[data-windows-titlebar]:not([data-fullscreen]) [data-mms-overlay]'
  );
  assert.equal(windows.get('top'), 'var(--dsh-windows-titlebar-height,40px)');

  // macOS desktop uses hidden-inset traffic lights in the same top strip.
  const macOS = declarations(
    css,
    'html[data-platform=darwin]:not([data-fullscreen]) [data-mms-overlay]'
  );
  assert.equal(macOS.get('top'), 'var(--dsh-frame-top-clearance,48px)');

  const shell = declarations(css, '[data-mms-overlay] .mms-shell');
  assert.equal(shell.get('width'), '100%');
  assert.equal(shell.get('height'), '100%');
  assert.equal(shell.get('flex'), '1 1 auto');
  assert.equal(shell.get('min-width'), '0');
  assert.equal(shell.get('min-height'), '0');
  assert.equal(shell.get('border'), '0');
  assert.equal(shell.get('border-radius'), '0');
  assert.equal(shell.get('box-shadow'), undefined);

  const viewport = declarations(css, '[data-mms-overlay] .mms-vp');
  assert.equal(viewport.get('flex'), '1 1 auto');
  assert.equal(viewport.get('height'), 'auto');
  assert.equal(viewport.get('min-height'), '0');
  assert.equal(viewport.get('background'), 'var(--mms-bg)');
  assert.equal(viewport.get('cursor'), 'grab');
});

test('fullscreen keeps the floating zoom and exit controls over the canvas', async () => {
  const css = await loadCss();
  const bar = declarations(css, '[data-mms-overlay] .mms-float');
  assert.equal(bar.get('right'), '16px');
  assert.equal(bar.get('top'), '16px');

  const revealed = declarations(
    css,
    '[data-mms-overlay][data-row="on"] .mms-float,[data-mms-overlay] .mms-float:focus-within'
  );
  assert.equal(revealed.get('opacity'), '1');
  assert.equal(revealed.get('transform'), 'none');
  assert.equal(revealed.get('pointer-events'), 'auto');
});

test('fullscreen controls wrap within the shell and reserve space in a narrow window', async () => {
  const css = await loadCss();
  const bar = declarations(css, '[data-mms-overlay] .mms-float');
  assert.equal(bar.get('box-sizing'), 'border-box');
  assert.equal(bar.get('max-width'), 'calc(100% - 32px)');
  assert.equal(bar.get('flex-wrap'), 'wrap');

  const compactStart = css.indexOf('@media (max-width:480px)');
  assert.ok(compactStart >= 0);
  const compact = declarations(css.slice(compactStart), '[data-mms-overlay] .mms-float');
  assert.equal(compact.get('position'), 'static');
  assert.equal(compact.get('flex'), 'none');
  assert.equal(compact.get('opacity'), '1');
  assert.equal(compact.get('pointer-events'), 'auto');
});

test('inline clipped diagrams let ordinary scroll chain into the conversation', async () => {
  const clipped = declarations(await loadCss(), '.mms-vp[data-clipped="1"]');
  assert.equal(clipped.get('overflow-y'), 'auto');
  assert.equal(clipped.get('overscroll-behavior'), undefined);
  assert.equal(clipped.get('overscroll-behavior-y'), undefined);
});
