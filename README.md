<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/icons/icon-dark.svg">
    <img src="assets/icons/icon-light.svg" width="104" height="104" alt="Mermaid Studio logo">
  </picture>
</p>

<h1 align="center">Mermaid Studio for DSH</h1>

<p align="center"><strong>让 DeepSeek Harness 对话中的 Mermaid 代码直接变成可交互图表。</strong></p>

<p align="center">
  <a href="https://www.npmjs.com/package/@hankai233/dsh-mermaid-studio"><img src="https://img.shields.io/npm/v/@hankai233/dsh-mermaid-studio?style=flat&amp;logo=npm&amp;label=version" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue?style=flat" alt="GPL-3.0-or-later license"></a>
  <a href="src/"><img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&amp;logo=javascript&amp;logoColor=black" alt="JavaScript"></a>
  <a href="https://github.com/Hankai233/dsh-mermaid-studio/actions/workflows/npm-publish.yml"><img src="https://github.com/Hankai233/dsh-mermaid-studio/actions/workflows/npm-publish.yml/badge.svg" alt="Publish workflow status"></a>
  <a href="https://laobi.icu/"><img src="https://visitor-badge.laobi.icu/badge?page_id=Hankai233.dsh-mermaid-studio&amp;left_text=views&amp;right_color=1283c3" alt="README views (third-party counter)"></a>
</p>

<p align="center">
  简体中文 · <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#核心功能">核心功能</a> ·
  <a href="#效果预览">效果预览</a> ·
  <a href="#开发与测试">开发与测试</a> ·
  <a href="docs/CHANGELOG.md">更新记录</a>
</p>

Mermaid Studio 是为 DeepSeek Harness（DSH）打造的开源图表插件。在聊天中自动识别 Mermaid 代码块，无需离开对话，即可阅读、缩放、编辑和导出图表。渲染在本地完成，无需调用外部图表服务。

![DSH 对话中的 Mermaid 图表卡片](docs/screenshots/card-light.png)

## 快速开始

**兼容性：** 自 0.4.6 起，DSH 最低版本要求为 `>=0.2.1-rc.2`（含预发布版本），不再限制版本上限，适用于桌面端与 Web 端。官方 Web 宿主已在 0.4.0-alpha.1 验证；0.4.0-rc.1 已完成官方源码接口核对，实机验收仍待完成。取消版本上限不代表所有后续版本均已验证兼容。

### 从 DSH 安装（推荐）

1. 打开 DSH 的「插件」页面 →「添加插件」→「安装第三方插件」。
2. 在包名或地址中输入以下内容并安装：

   ```text
   @hankai233/dsh-mermaid-studio
   ```
3. 按提示重启 DSH。如果已启用 `dsh-mermaid-smooth`，请先停用，避免重复渲染。

安装后，在对话中发送下列代码块，即可看到图表：

````markdown
```mermaid
flowchart LR
    A[输入需求] --> B[生成图表]
    B --> C{需要修改?}
    C -->|是| D[编辑副本]
    C -->|否| E[导出 SVG]
```
````

## 核心功能

| 功能 | 说明 |
| --- | --- |
| 自动渲染 | 自动识别 `mermaid` / `mmd` 围栏，支持流程图、时序图等 Mermaid 图表，不改动原消息。 |
| 交互阅读 | 指针位置缩放、拖动平移、双击适配、全屏阅读；大型流程图支持节点搜索、邻居高亮和小地图。 |
| 智能布局与配色 | 简单的宽幅 LR 流程图可自动纵排，支持横竖切换与语义配色，跟随 DSH 深浅主题，保留手写样式。 |
| 图表目录与副本编辑 | 从侧栏筛选当前对话的图表、跳转原消息、在编辑与预览之间切换，不修改原始消息；支持符合条件的语法修复建议。 |
| 导出与复制 | 导出经过安全过滤的 SVG、复制 Mermaid 源码，或从编辑器下载 `.mmd` 草稿。 |
| 本地渲染与缓存 | 内置 Mermaid 11.17.2，内存与 IndexedDB 两级缓存，重复打开图表可复用渲染结果。 |

### 图表阅读

- 卡片中按 **Ctrl/⌘ + 滚轮** 缩放，全屏中直接滚动；拖动平移，双击在适配与原始比例之间切换。
- 画布获得焦点时，按 `+` / `-` 缩放，按 `0` 适配（卡片为宽度，全屏为整图）。
- 全屏中按 **Ctrl/⌘ + F** 搜索流程图节点，Enter 切换匹配项；Esc 退出全屏。
- 卡片与全屏共享布局和配色状态，切换不会修改 Mermaid 源码。

### 图表目录与编辑

打开 DSH 右侧栏，选择「本对话图表」，或从图表的「更多」菜单进入目录。点击图表标题跳转消息，点击工具栏铅笔打开「编辑副本」。

编辑完成后可预览、复制草稿、下载 `.mmd` 或导出当前 SVG。关闭侧栏标签前请保存草稿。不支持侧栏扩展的宿主可使用独立目录和编辑器。

### 0.4.5 新功能

- **自定义主题：** 在「图表设置 → 外观 → 流程图配色」导入 Alacritty 风格 TOML，浅色和深色方案分别保存。支持模板下载、点击或拖放导入、预览、应用和恢复默认配色。
- **增强编辑器：** 行号、错误行标记、同步 DSH 代码字体、Mermaid 语法高亮、上下文关键词补全（Ctrl/⌘ + Space），以及更清晰、可缩放的预览。

TOML 使用 `[colors.primary]`（`background`、`foreground`）和 `[colors.normal]`（8 个 ANSI 颜色），值为带引号的六位十六进制颜色。不读取外部 import 配置；主题背景仅用于推导图表颜色，不会改变 DSH 界面背景。

## 效果预览

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/card-light.png" alt="浅色图表卡片"><br><sub>浅色图表与自动配色</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/card-dark.png" alt="深色图表卡片"><br><sub>适配 DSH 深色主题</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/fullscreen.png" alt="全屏横排图表"><br><sub>全屏阅读与缩放</sub></td>
    <td align="center"><img src="docs/screenshots/fullscreen-vertical.png" alt="全屏纵排图表"><br><sub>切换纵向布局</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/source-view.png" alt="Mermaid 源码视图"><br><sub>随时切回源码</sub></td>
    <td align="center"><img src="docs/screenshots/fullscreen-colors-off.png" alt="关闭自动配色后的图表"><br><sub>恢复 Mermaid 原始配色</sub></td>
  </tr>
</table>

## 工作原理

插件采用 Host + Client bundle 架构：Host 提供配置与注入入口，Client 在 DSH 页面完成识别、渲染和交互。Mermaid 代码的处理流程为：

1. **识别与配置治理**：检测代码围栏，过滤可能覆盖全局渲染配置的指令，保留消息原文。
2. **缓存查询与渲染**：按源码、主题、字体及渲染版本查询内存和 IndexedDB；未命中时串行渲染，采用 15 秒超时及连续超时熔断机制。
3. **安全挂载**：SVG 通过元素和属性白名单过滤，CSS 限定在图表作用域；缓存结果与导出同样经过安全处理。
4. **交互和清理**：挂载图表卡片并绑定交互，卸载插件后清理注册的观察器、缓存与样式。

通过 Cordis 日志或 `__mmsDebug.logs()` 可检查最近的渲染和导出记录，日志不包含图表源码或 SVG 正文。

## 其他安装方式

### 从源码构建

仓库包含已构建的 `lib/`，未修改源码时可直接安装。需要自行构建时，请使用 Node.js 22.19.0 或更高版本：

```powershell
git clone https://github.com/Hankai233/dsh-mermaid-studio.git
cd dsh-mermaid-studio
npm ci
$env:DSH_PROFILE_DIR = "$env:USERPROFILE\.dsh\profiles\desktop"
npm run build
```

然后在 DSH 插件页面添加仓库目录的绝对路径，或运行 `dsh plugin add <目录绝对路径>`。

### 交给 Agent 自动安装

复制以下指令到 DSH 或支持本地操作的 Agent：

```text
请安装 DSH 插件 @hankai233/dsh-mermaid-studio。
仓库：https://github.com/Hankai233/dsh-mermaid-studio

1. 克隆仓库至 DSH 安装目录以外的位置。
2. 检查 lib/index.js 和 lib/client.js 非空；如缺失，设置
   DSH_PROFILE_DIR 后执行 npm ci 和 npm run build。
   使用项目锁定的 Mermaid 11.17.2，不替换版本。
3. 通过 DSH 添加插件安装该目录，或使用 plugin_manager install_bundle。
4. 若启用了 dsh-mermaid-smooth，先停用，然后重启 DSH。
5. 发送 Mermaid 代码块，验证卡片、缩放、源码、编辑、导出和全屏。
6. 汇报修改路径、构建产物 SHA-256 和实际验证结果。

不要修改插件源码或关闭 DSH 的安全配置。
```

## 开发与测试

```powershell
npm ci
npm run build
npm test
```

测试使用 Node.js 内置运行器，覆盖围栏识别、配置解析、缓存、SVG 安全过滤、渲染队列、主题配色、视口交互、编辑器、导出与日志等。真实浏览器的点按、重排和视觉效果另由本地 Chromium 验证；单元测试不等于实机验收。

贡献前请阅读 [AGENTS.md](AGENTS.md)。改动先在 `dev` 分支实现并测试，经维护者确认后再合并 `main`；修改 Client 源码时须同步构建 `lib/`，并更新 CHANGELOG。

## 更新记录

查看完整 [CHANGELOG](docs/CHANGELOG.md)，了解已发布版本、未发布功能及历史修复。发现问题或有功能建议，欢迎提交 [Issue](https://github.com/Hankai233/dsh-mermaid-studio/issues)。

## 开源协议

本项目采用 GPL-3.0-or-later 开源协议，详见 [LICENSE](LICENSE)。
