# dsh-mermaid-studio

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/icons/icon-dark.svg">
    <img src="assets/icons/icon-light.svg" width="96" height="96" alt="dsh-mermaid-studio">
  </picture>
</p>

A DeepSeek Harness plugin that renders mermaid fences in the conversation as diagrams. Zoom, go fullscreen, export SVG. Renders stay on your machine, so returning to the same diagram does not redraw it.

English | [中文](README.md)

![Diagram card in the light theme](docs/screenshots/card-light.png)

## What it does

- **Fence detection**: claims `mermaid` and `mmd`. The host labels those fences with its generic "code block" text and the plugin still recognises them; fences with a real language name (`python`, `ts`) are never claimed.
- **Rendering**: mermaid 11.17.2 is bundled, no network. Renders run one at a time with a 15 s timeout and a breaker after two consecutive timeouts, so one bad diagram cannot hold up the rest.
- **Cache**: memory plus IndexedDB. A hit is injected directly with no flash, and survives reloads and restarts.
- **Gestures**: Use Ctrl/⌘ + wheel on a card or scroll in fullscreen to zoom around the pointer. Drag to pan and double-click to toggle between fit and 1:1. With the canvas focused, + and − zoom by a factor of 1.25. Press 0 to fit the width on a card or the whole diagram in fullscreen. Choose **更多** to return to 100%.
- **Layout**: Cards fit the diagram height, capped at 70% of the viewport with vertical scrolling past that, and keep controls above the canvas. Wide, simple LR flowcharts switch to vertical automatically. Use the toolbar button to switch between vertical (`切换纵排`) and horizontal (`恢复横排`); the source stays intact. Both the card and the fullscreen view have the switch, and they share one state.
- **Automatic colors**: Flowcharts use English and Chinese labels, connections and groups to select light or dark theme colors. Authored styles take priority. The `自动配色` button toggles colors for the current diagram, and the same switch appears in fullscreen. In diagram settings → appearance → flowchart palette, select light or dark, import a standalone Alacritty-style TOML color scheme, preview and apply. Download a template or restore the built-in colors.
- **Fullscreen**: a CSS overlay, not the system F11. It fills the entire window below the host title bar, with no outer backdrop, border or rounded corners, and the canvas refits and re-centres as the window resizes. Esc closes it and focus returns to the trigger; the zoom percentage is editable. The floating toolbar also switches layout and automatic colors and keeps zoom, export and exit controls. See below for the controls and their states.
- **Export and copy**: download the filtered SVG or copy the current Mermaid source from either view. You can select and copy the source manually if clipboard access fails.
- **Logging**: rendering, injection and SVG export report `debug` / `warn` / `error` through Cordis's `ctx.logger('dsh-mermaid-studio')`; successful renders and exports are debug, while failures, timeouts and breaker events are warn/error. The last 200 structured records stay in memory and are available from `__mmsDebug.logs()`; diagram source and SVG text are never logged.
- **Reading large flowcharts**: search for nodes with Ctrl/⌘+F in fullscreen and press Enter to cycle through matches. Select a node to highlight its immediate neighbors, or pan with the minimap.
- **Directory and editor**: find diagrams in the current chat and edit and preview a local copy in the DSH right sidebar. Syntax errors can show a line number, with a previewable suggestion for eligible labels.

### Find and edit diagrams in the right sidebar

1. Open a DSH conversation, expand the right sidebar, and select **本对话图表** on the start page. You can also open the directory from a diagram’s **更多** menu or select the pencil in the toolbar to edit a copy.
2. Filter mounted diagrams by title, type, or error status. Select a title to jump to its message or the pencil icon to edit a copy in the same sidebar.
3. Switch between editing and preview, then copy the draft, download it as `.mmd`, or export the current preview. The original message stays intact. Save the draft before closing the sidebar tab.

On hosts without the sidebar extension, use the diagram menu to open the standalone directory and editor.
- **Preferences**: use the plugin details to change the theme, card height, font size, reading controls and cache. The theme follows DSH by default.

### Import a TOML color scheme

Open flowchart palette → theme in diagram settings. Select light or dark, download its TOML template, choose a file or drop a single `.toml` file in the import area, preview, then apply. The required tables are `[colors.primary]` (`background`, `foreground`) and `[colors.normal]` (eight ANSI colors), using quoted six-digit hex colors. Terminal configuration imports are not followed; additional color tables such as `[colors.bright]` do not affect flowcharts. The theme background is used to derive node colors, not to change the DSH interface background.

### Color and layout controls in fullscreen

The fullscreen toolbar shares layout and color state with the card. Hover over an icon for its action name.

- **Vertical / horizontal layout**: The linked nodes show the target direction. For simple LR flowcharts, select the icon to switch to a vertical layout, then select it again to restore the horizontal layout.
- **Automatic colors**: The palette is highlighted while automatic colors are enabled. Select it to restore Mermaid's original colors, or select it again to turn automatic colors back on. The zoom level is preserved.

Changes made in fullscreen also apply to the card. After you exit fullscreen, the card keeps the same direction and color setting, and reopening fullscreen shows that same state. Diagrams that cannot rotate do not show the layout button.

## Screenshots

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/card-light.png" alt="Diagram card in the light theme"><br><sub>Light: controls above the canvas, nodes colored by role</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/card-dark.png" alt="Diagram card in the dark theme"><br><sub>Dark: follows the host, both themes cached separately</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/source-view.png" alt="Source view"><br><sub><code>&lt;/&gt;</code> shows the source; the control row stays above the code block</sub></td>
    <td align="center"><img src="docs/screenshots/fullscreen.png" alt="Fullscreen horizontal layout with automatic colors on"><br><sub>Fullscreen, horizontal layout: the overlay fills the window below the title bar; use the left buttons to switch to vertical or toggle automatic colors; zoom, export and exit stay on the right</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/fullscreen-vertical.png" alt="Fullscreen vertical layout with automatic colors on"><br><sub>Click <code>切换纵排</code> in fullscreen: the diagram is laid out vertically and refitted, and the button becomes <code>恢复横排</code></sub></td>
    <td align="center"><img src="docs/screenshots/fullscreen-colors-off.png" alt="Fullscreen horizontal layout with automatic colors off"><br><sub>Click <code>自动配色</code> in fullscreen: mermaid's original colors return; click again to re-enable them without resetting zoom</sub></td>
  </tr>
</table>

## How it works

The plugin ships as a two-half bundle: the host half only carries configuration, and all UI and rendering live in the browser half. One fence goes through six steps:

1. **Find the fence**: scan the host's `div.md-code-block` elements and decide the language from three signals: banner text, a `language-*` class, and a strict first-line keyword. The banner shows a localised generic label for mermaid, so the first-line rule is the fallback. A hit inserts a card before the code block, and the block itself is never touched.
2. **Strip governance keys**: `%%{init: …}%%` and frontmatter keys such as `securityLevel`, `htmlLabels`, `fontFamily` and `themeVariables` are removed, so one diagram cannot change global render settings. When that happens, the control row says so.
3. **Look up the cache**: the key is derived from the source, theme, font, engine version and sanitizer version. Memory first, then IndexedDB.
4. **Render**: only on a double miss, and only in the queue. mermaid needs a DOM, so it runs on the main thread; the queue is serial because the engine's `initialize()` is global state and concurrent renders bleed themes.
5. **Filter, then inject**: the SVG is parsed into a detached document, filtered through element and attribute whitelists, its `<style>` rebuilt through CSSOM with a `#<renderId>` prefix, and only then `importNode`d in. Cache hits take the same exit, and stored strings are treated as untrusted input.
6. **Uninstall cleanly**: remove the cards and `<style>`, disconnect both observers, delete the IndexedDB database and clear local keys.

## Deployment

The plugin runs in the DSH desktop app and web UI. Mermaid Studio 0.4.4 declares support for DSH `0.2.1-rc.2` through `0.4.0-rc.1` (including prereleases). The official web host was verified on 0.4.0-alpha.1; 0.4.0-rc.1 has been checked against upstream source, with live-host acceptance still pending.

### Install by package name in DSH

1. Open the **Plugins** page, click **Add plugin**, then **Install a third-party plugin**.
2. Enter `@hankai233/dsh-mermaid-studio` under **Package name or address** and click **Install**.
3. Restart DSH as the page prompts.

### Build from source

The repo already contains the build output in `lib/`, so an unchanged checkout can be installed as is. Rebuild only after changing `src/`:

```powershell
git clone https://github.com/Hankai233/dsh-mermaid-studio.git
cd dsh-mermaid-studio

# optional: rebuild. npm install brings in mermaid@11.17.2 for the build
npm install
$env:DSH_PROFILE_DIR = "$env:USERPROFILE\.dsh\profiles\desktop"
npm run build
```

Then use **Add plugin** on the Plugins page and enter the absolute path of this directory, or run `dsh plugin add <absolute path>`.

### Let an agent build and install it

Paste this into an agent inside DSH:

```text
Install the DSH plugin @hankai233/dsh-mermaid-studio on this machine.

Repo: https://github.com/Hankai233/dsh-mermaid-studio

Work in this order and confirm each step before moving on:
1. Clone the repo somewhere sensible (not inside DSH's own install directory).
2. Check that lib/index.js and lib/client.js exist and are non-empty.
   If they are missing, set DSH_PROFILE_DIR and run npm install && npm run build
   (needs mermaid@11.17.2; a version mismatch fails loudly, do not substitute another version).
3. Install from the clone's absolute path with Add plugin on the Plugins page, or
   call plugin_manager install_bundle with target set to that directory.
4. If dsh-mermaid-smooth is still enabled, disable it first.
5. Restart DSH as prompted, then send a mermaid fence and confirm a diagram card
   appears with zoom, fit width, source, edit, export and fullscreen controls above it.
6. Report: the absolute paths you changed, the sha256 of the build output, and
   what you actually saw in step 5.

Do not modify plugin source, and do not disable DSH security settings to make a check pass.
```

## Tests

After changing `src/`, rebuild first, then run the full suite with Node's built-in test runner. The tests need no browser or extra test dependencies.

```powershell
npm install
npm run build
npm test
```

`npm test` covers fence detection and directive stripping, caching and keys (pipeline version, effective config/font, deferred write after fonts load, expired-entry cleanup and L2 access metadata), SVG sanitising and template reuse, the render queue/breaker and uninstall cleanup, adaptive height and remembered layout direction, streaming child-node fallback, semantic palette contrast, viewport dragging, the logger component (Cordis forwarding, console fallback, bounded log ring, render/export records, source/SVG redaction and Host injection logs), and the fullscreen controls, pause/resume, error teardown and layout. Fullscreen regressions live in [`test/fullscreen-controls.test.mjs`](test/fullscreen-controls.test.mjs) and [`test/fullscreen-layout.test.mjs`](test/fullscreen-layout.test.mjs):

- The fullscreen toolbar has the same layout and color buttons as the card. Clicking them invokes the card's actions, and their text, disabled state and visibility follow the card.
- After a layout change re-renders, fullscreen replaces the SVG and fits the page again. A color toggle refreshes the displayed SVG without refitting.
- While the card is pending or in error, the color button stays in sync with the displayed SVG. Disposing the card clears the subscription and closes fullscreen.
- The Tab focus loop skips hidden or disabled buttons.
- The fullscreen overlay is fixed to the viewport; on Windows outside native fullscreen it starts below `--dsh-windows-titlebar-height`, macOS keeps `--dsh-frame-top-clearance` clear unless in native fullscreen, and native fullscreen has no top gap.
- The shell and canvas are 100% wide and tall with zero border and radius. The old 92vw/88vh centred modal and blurred backdrop are gone, while the floating toolbar stays at the top-right of the canvas with pointer and focus access.

These tests do not launch a browser. Real clicks, layout reflow and light/dark screenshots are checked with a local Chromium probe on the development machine; the screenshots are shown above.

## Changelog

Every change is recorded in [docs/CHANGELOG.md](docs/CHANGELOG.md).

## License

Released under GPL-3.0; see [LICENSE](LICENSE).
