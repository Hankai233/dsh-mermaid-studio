<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/icons/icon-dark.svg">
    <img src="assets/icons/icon-light.svg" width="104" height="104" alt="Mermaid Studio logo">
  </picture>
</p>

<h1 align="center">Mermaid Studio for DSH</h1>

<p align="center"><strong>Turn Mermaid code in DeepSeek Harness conversations into interactive diagrams.</strong></p>

<p align="center">
  <a href="https://www.npmjs.com/package/@hankai233/dsh-mermaid-studio"><img src="https://img.shields.io/npm/v/@hankai233/dsh-mermaid-studio?style=flat&amp;logo=npm&amp;label=version" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue?style=flat" alt="GPL-3.0-or-later license"></a>
  <a href="src/"><img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&amp;logo=javascript&amp;logoColor=black" alt="JavaScript"></a>
  <a href="https://github.com/Hankai233/dsh-mermaid-studio/actions/workflows/npm-publish.yml"><img src="https://github.com/Hankai233/dsh-mermaid-studio/actions/workflows/npm-publish.yml/badge.svg" alt="Publish workflow status"></a>
  <a href="https://laobi.icu/"><img src="https://visitor-badge.laobi.icu/badge?page_id=Hankai233.dsh-mermaid-studio&amp;left_text=views&amp;right_color=1283c3" alt="README views (third-party counter)"></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · English
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#development-and-testing">Development</a> ·
  <a href="docs/CHANGELOG.md">Changelog</a>
</p>

Mermaid Studio is an open-source diagram plugin for DeepSeek Harness (DSH). It recognizes Mermaid code blocks in chats and lets you read, zoom, edit and export diagrams without leaving the conversation. Rendering happens locally, with no external diagram service.

![Mermaid diagram card inside DSH](docs/screenshots/card-light.png)

## Quick start

**Compatibility:** Starting with version 0.4.6, the DSH requirement is `>=0.2.1-rc.2`, including prereleases, with no upper version limit, on desktop and web. The official web host was verified on 0.4.0-alpha.1; 0.4.0-rc.1 was checked against upstream source, with live-host acceptance still pending. Removing the upper limit does not mean every future version has been verified.

### Install in DSH (recommended)

1. Open **Plugins → Add plugin → Install a third-party plugin**.
2. Enter the package name and install:

   ```text
   @hankai233/dsh-mermaid-studio
   ```
3. Restart DSH as prompted. If `dsh-mermaid-smooth` is enabled, disable it first to avoid duplicate rendering.

Send the following code block in a conversation to try it:

````markdown
```mermaid
flowchart LR
    A[Describe a task] --> B[Generate diagram]
    B --> C{Needs changes?}
    C -->|Yes| D[Edit a copy]
    C -->|No| E[Export SVG]
```
````

## Features

| Feature | What you can do |
| --- | --- |
| Automatic rendering | Recognize `mermaid` / `mmd` fences and render flowcharts, sequence diagrams and other Mermaid diagrams without changing the original message. |
| Interactive reading | Pointer-centered zoom, drag to pan, double-click to fit, fullscreen, and node search, neighbor highlighting and a minimap for large flowcharts. |
| Smart layout and colors | Automatically rotate simple wide LR flowcharts, switch direction, apply semantic colors and follow DSH themes while preserving authored styles. |
| Diagram directory and editor | Filter diagrams in the current chat, jump to messages, edit and preview local copies, and get repair suggestions for eligible syntax errors. |
| Export and copy | Download sanitized SVGs, copy Mermaid source, or save an editor draft as `.mmd`. |
| Local rendering and caching | Bundled Mermaid 11.17.2 with memory and IndexedDB caches for reuse across reloads. |

### Reading diagrams

- Use **Ctrl/⌘ + wheel** on a card or scroll in fullscreen to zoom; drag to pan and double-click to toggle fit and 1:1.
- With the canvas focused, use `+` / `-` to zoom and `0` to fit (width on cards, whole diagram in fullscreen).
- In fullscreen, press **Ctrl/⌘ + F** to find flowchart nodes, Enter to cycle through matches, and Esc to exit.
- Cards and fullscreen share layout and color settings. Changes do not modify Mermaid source.

### Finding and editing diagrams

Open the DSH right sidebar and select the current-chat diagram directory (**本对话图表**), or open it from a diagram's **More** menu. Choose a title to jump to the message, or select the pencil icon to edit a copy.

Preview, copy or download drafts as `.mmd`, or export the current SVG. Save drafts before closing the sidebar tab. Hosts without the sidebar extension can use the standalone directory and editor.

### New in 0.4.5

- **Custom themes:** Import Alacritty-style TOML palettes for separate light and dark themes, with template download, file selection or drag-and-drop, preview, apply and reset.
- **Enhanced editor:** Line numbers, error-line markers, DSH code font synchronization, Mermaid syntax highlighting, context-aware keyword completion (Ctrl/⌘ + Space), and a clearer, zoomable preview.

TOML requires `[colors.primary]` (`background`, `foreground`) and `[colors.normal]` (eight ANSI colors), with quoted six-digit hex values. External imports are not followed; the theme background derives diagram colors without altering the DSH interface.

## Screenshots

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/card-light.png" alt="Light diagram card"><br><sub>Light theme with automatic colors</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/card-dark.png" alt="Dark diagram card"><br><sub>DSH dark theme</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/fullscreen.png" alt="Fullscreen horizontal diagram"><br><sub>Fullscreen reading and zoom</sub></td>
    <td align="center"><img src="docs/screenshots/fullscreen-vertical.png" alt="Fullscreen vertical diagram"><br><sub>Vertical layout</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/source-view.png" alt="Mermaid source view"><br><sub>Switch back to source</sub></td>
    <td align="center"><img src="docs/screenshots/fullscreen-colors-off.png" alt="Diagram with automatic colors disabled"><br><sub>Original Mermaid colors</sub></td>
  </tr>
</table>

## How it works

The Host + Client bundle separates configuration and injection from rendering and interaction in the DSH page. Each Mermaid block follows this pipeline:

1. **Detect and govern:** Recognize the fence, strip directives that could override global rendering configuration, and preserve the original message.
2. **Cache and render:** Query memory and IndexedDB by source, theme, font and render version. Cache misses render serially, with a 15-second timeout and a circuit breaker after consecutive timeouts.
3. **Sanitize and mount:** Filter SVG elements and attributes with allowlists, scope CSS to each diagram, and apply security filtering to cached output and exports.
4. **Interact and clean up:** Mount the interactive card; when uninstalled, clean up observers, caches and styles.

Cordis logs and `__mmsDebug.logs()` expose recent rendering and export diagnostics without recording diagram source or SVG content.

## Alternative installation methods

### Build from source

The repository includes the built `lib/` directory, so an unchanged checkout can be installed directly. To rebuild, use Node.js 22.19.0 or later:

```powershell
git clone https://github.com/Hankai233/dsh-mermaid-studio.git
cd dsh-mermaid-studio
npm ci
$env:DSH_PROFILE_DIR = "$env:USERPROFILE\.dsh\profiles\desktop"
npm run build
```

Then add the repository's absolute path from the DSH Plugins page, or run `dsh plugin add <absolute path>`.

### Ask an agent to install it

Paste the following into DSH or an agent with local access:

```text
Install the DSH plugin @hankai233/dsh-mermaid-studio.
Repository: https://github.com/Hankai233/dsh-mermaid-studio

1. Clone outside DSH's installation directory.
2. Check that lib/index.js and lib/client.js are non-empty. If missing,
   set DSH_PROFILE_DIR and run npm ci and npm run build.
   Use the locked Mermaid 11.17.2 version; do not substitute another version.
3. Add the clone's absolute path in DSH Plugins, or use
   plugin_manager install_bundle with that directory as target.
4. Disable dsh-mermaid-smooth if enabled, then restart DSH.
5. Send a Mermaid fence and check the card, zoom, source, edit, export and fullscreen.
6. Report changed paths, build output SHA-256 and actual verification results.

Do not modify plugin source or disable DSH security settings.
```

## Development and testing

```powershell
npm ci
npm run build
npm test
```

Node's built-in test runner covers fence detection, configuration, caching, SVG sanitization, rendering queues, themes, viewport interactions, editing, export and logging. Real browser clicks, layout and visual behavior are checked separately in local Chromium; unit tests do not replace live-host acceptance.

Read [AGENTS.md](AGENTS.md) before contributing. Changes must be implemented and tested on `dev`, then approved by the maintainer before merging into `main`. Client source changes require rebuilding `lib/` and updating the changelog.

## Changelog

See the [CHANGELOG](docs/CHANGELOG.md) for releases, unreleased changes and fixes. Report bugs or propose features in [GitHub Issues](https://github.com/Hankai233/dsh-mermaid-studio/issues).

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
