# dsh-mermaid-studio

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/icons/icon-dark.svg">
    <img src="assets/icons/icon-light.svg" width="96" height="96" alt="dsh-mermaid-studio">
  </picture>
</p>

DeepSeek Harness 插件：对话里的 mermaid 围栏直接渲染成图。图能缩放、能全屏、能导出 SVG，渲染结果留在本地，同一张图切回来不用重画。

[English](README.en.md) | 中文

![浅色主题下的图表卡片](docs/screenshots/card-light.png)

## 功能

- **认围栏**：认 `mermaid` 和 `mmd`。宿主把围栏横幅标成通用的「代码块」，插件照样认得出；`python`、`ts` 这类带真实语言名的围栏不会被误判。
- **渲染**：mermaid 11.17.2 内联在插件里，不联网。渲染排队串行执行，单张 15 秒超时，连续两次超时就熔断，一张坏图不会拖住后面的图。
- **缓存**：内存加 IndexedDB 两级。命中直接注入，不闪；刷新、重启之后仍然命中。
- **交互**：卡片用 Ctrl/⌘ + 滚轮围绕指针缩放，全屏直接滚动即可缩放。拖拽平移，双击切换适应窗口与 1:1。画布聚焦时，+ 和 − 按 1.25 倍放大或缩小，0 在卡片适应宽度、在全屏适应全图。「更多」里可回到 100%。
- **布局**：卡片随图高展开，最高 70% 视口高度，更长的图在卡片内纵向滚动；工具栏位于图上方。简单的横向（LR）流程图过宽时自动纵排，也可用工具栏在纵排与横排之间切换，源码保持原样。卡片和全屏都能操作，两处共用同一份状态。
- **自动配色**：根据中英文节点名称、连接和分组选择深浅主题颜色。保留手写样式，点「自动配色」可关闭当前图的配色，再点恢复；卡片和全屏共用同一个开关。在「图表设置 → 外观 → 流程图配色」中，选择浅色或深色并导入独立的 Alacritty 风格 TOML 主题文件，预览后应用。可下载模板或恢复内置配色。
- **全屏**：CSS overlay，不占系统 F11。浮层铺满标题栏以下的整个窗口，没有外圈遮罩、边框或圆角；画布随窗口尺寸重新适应并居中。Esc 关闭，焦点回到原来的按钮，缩放百分比可以直接输入。悬浮工具栏同样能切换纵排/横排与自动配色，并保留缩放、导出和退出按钮，详见下方说明。
- **导出与复制**：卡片和全屏都能下载过滤后的 SVG，并复制对话中显示的 Mermaid 源码。剪贴板不可用时可以手动复制。
- **日志**：渲染、注入与 SVG 导出通过 Cordis 的 `ctx.logger('dsh-mermaid-studio')` 记录 `debug` / `warn` / `error`；成功渲染与导出记 debug，失败、超时与熔断记 warn/error。内存保留最近 200 条结构化记录，可用 `__mmsDebug.logs()` 查看，不记录图表源码或 SVG 正文。
- **大图阅读**：全屏按 Ctrl/⌘+F 搜索流程图节点，Enter 切换命中。点击节点可锁定一跳上下游，缩放后可用小地图定位。
- **目录与编辑**：在 DSH 右侧栏定位当前对话中的图表，编辑并预览本地副本。可定位的语法错误会显示行号，符合条件的单行标签可预览修复。

### 在右侧栏查看和编辑图表

1. 打开一个 DSH 对话，展开右侧栏，从「开始」页选择「本对话图表」。也可在任一图表的「更多」菜单中打开目录，或直接点击工具栏上的铅笔编辑副本。
2. 按标题、类型或错误状态筛选已挂载的图表。点击标题可跳到原消息，点击右侧铅笔可在同一侧栏编辑副本。
3. 在「编辑」与「预览」之间切换，复制修改稿、下载 `.mmd` 或导出当前预览。原消息保留原文，关闭侧栏标签页前可先保存副本。

宿主未提供右侧栏扩展入口时，可通过图表菜单打开独立的目录和编辑器。
- **偏好**：在插件详情中调整主题、卡片高度、字号、阅读交互和缓存。主题默认跟随 DSH。

### 导入 TOML 配色主题

打开图表设置中的「流程图配色 → 主题」，选择浅色或深色，下载对应 TOML 模板，点击「选择文件」或将单个 `.toml` 文件拖到导入区，然后预览并应用。主题使用 `[colors.primary]`（`background`、`foreground`）和 `[colors.normal]`（八种 ANSI 颜色），颜色为引号内的六位十六进制值。可读取独立色板文件，不读取终端配置的 import 指令；`[colors.bright]` 等额外颜色表不改变流程图。主题背景只参与节点颜色推导，不更改 DSH 界面背景。

### 全屏里的配色与方向切换

全屏工具栏与卡片共用转向和配色状态。悬停图标可查看操作名称。

- **纵排 / 横排**：两个相连的节点表示切换后的排列方向。简单的横排流程图可以切成纵排，再点一次恢复横排。
- **自动配色**：调色盘高亮时表示配色已开启。点击可恢复 Mermaid 原有配色，再点重新开启。切换配色时保留缩放比例。

全屏里的切换也会作用到卡片。退出全屏后，卡片保持相同的方向和配色；再次打开全屏看到的状态也相同。不能旋转的图不显示方向按钮。

## 效果预览

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/card-light.png" alt="浅色主题下的图表卡片"><br><sub>浅色：工具栏在画布上方，节点按含义配色</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/card-dark.png" alt="暗色主题下的图表卡片"><br><sub>暗色：跟随 DSH，亮暗两套各自缓存</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/source-view.png" alt="源码视图"><br><sub>点 <code>&lt;/&gt;</code> 回到源码，控件行停在代码块上方</sub></td>
    <td align="center"><img src="docs/screenshots/fullscreen.png" alt="全屏横排，自动配色开启"><br><sub>全屏（横排）：浮层从标题栏下沿铺满窗口，左侧可切换纵排与自动配色，右侧可缩放、导出和退出</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/fullscreen-vertical.png" alt="全屏纵排，自动配色开启"><br><sub>全屏点「切换纵排」：重排为纵排并重新适应画布，按钮变为「恢复横排」</sub></td>
    <td align="center"><img src="docs/screenshots/fullscreen-colors-off.png" alt="全屏横排，自动配色关闭"><br><sub>全屏点「自动配色」：恢复 mermaid 原图颜色，再点重新开启，当前缩放不变</sub></td>
  </tr>
</table>

## 工作原理

插件是 Host + Client 两半的 bundle：Host 那半边只承载配置，界面和渲染都在浏览器侧。一份围栏走六步：

1. **认围栏**：扫描宿主渲染出的 `div.md-code-block`，语言判定看三条线索——横幅文字、`language-*` 类、严格的首行关键字。宿主的横幅对 mermaid 显示的是本地化通用标签，所以首行规则用来兜底。命中后把卡片插在代码块前面，代码块本身不动。
2. **剥离治理键**：`%%{init: …}%%` 和 frontmatter 里的 `securityLevel`、`htmlLabels`、`fontFamily`、`themeVariables` 会被拆掉，免得一张图改掉全局渲染配置；剥离时控件行会标出来。
3. **查缓存**：缓存键由源码、主题、字体、引擎版本和过滤规则版本算出。先查内存，再查 IndexedDB。
4. **渲染**：两级缓存都没命中才进队列。mermaid 需要 DOM，只能在主线程跑；队列串行是因为引擎的 `initialize()` 是全局配置，并发渲染会串色。
5. **过滤后注入**：渲出的 SVG 先解析成游离文档，按元素、属性白名单过滤，`<style>` 用 CSSOM 重建并加上 `#<renderId>` 前缀，最后 `importNode` 插入。缓存命中也走同一条出口，库里的字符串按不可信输入处理。
6. **卸载即清**：移除卡片和 `<style>`，断开两个 observer，删掉 IndexedDB 库，清掉本地键。

## 部署

插件可用于 DSH 桌面版和 Web 版。Mermaid Studio 0.4.4 声明兼容 DSH `0.2.1-rc.2` 至 `0.4.0-rc.1`（含预发布版本）。0.4.0-alpha.1 已在官方 Web 宿主验收；0.4.0-rc.1 已完成官方源码接口核对，真实宿主运行验收待补。

### 在 DSH 里输入包名安装

1. 打开 DSH 的「插件」页，点「添加插件」，选「安装第三方插件」。
2. 在「包名或地址」里填 `@hankai233/dsh-mermaid-studio`，点「安装」。
3. 按页面提示重启 DSH。

### 从源代码构建

仓库里带了构建产物 `lib/`，不改 `src/` 的话可以直接装；改过 `src/` 才需要重新构建。

```powershell
git clone https://github.com/Hankai233/dsh-mermaid-studio.git
cd dsh-mermaid-studio

# 可选：重新构建。npm install 会装上构建用的 mermaid@11.17.2
npm install
$env:DSH_PROFILE_DIR = "$env:USERPROFILE\.dsh\profiles\desktop"
npm run build
```

构建完在「插件」页点「添加插件」，填这个目录的绝对路径；用命令行则是 `dsh plugin add <目录绝对路径>`。

### 让 Agent 帮忙构建安装

把下面这段整段发给 DSH 里的 Agent：

```text
帮我在这台机器上安装 DSH 插件 @hankai233/dsh-mermaid-studio。

仓库：https://github.com/Hankai233/dsh-mermaid-studio

请按这个顺序做，每步结束确认结果再做下一步：
1. 选一个合适目录克隆仓库（不要放进 DSH 自己的安装目录）。
2. 检查 clone 下来的 lib/index.js 与 lib/client.js 是否存在且非空。
   缺失时设置 DSH_PROFILE_DIR 后运行 npm install && npm run build
   （需要 mermaid@11.17.2，版本不符会直接报错，别改成别的版本）。
3. 用插件页的「添加插件」填克隆目录的绝对路径安装，或者调用
   plugin_manager install_bundle，target 指到这个目录。
4. 如果 dsh-mermaid-smooth 还启用着，先停用它。
5. 按提示重启 DSH，在对话里发一条 mermaid 围栏，确认出现图表卡片、
   确认图上方的工具栏可以缩放、适应宽度、切换源码、编辑副本、导出和全屏。
6. 汇报：改了哪些文件的绝对路径、构建产物的 sha256、第 5 步实际看到的结果。

不要改插件源码；不要为了通过验证去关掉 DSH 的安全设置。
```

## 测试

修改 `src/` 后先重新构建，再用 Node 自带的测试运行器跑完整套件。测试不需要浏览器或额外的测试依赖。

```powershell
npm install
npm run build
npm test
```

`npm test` 覆盖围栏识别与治理键剥离、缓存与 key（含管线版本、实际配置与生效字体、字体就绪延迟写入、L2 过期清理与访问元数据）、SVG 安全过滤与消毒模板复用、渲染队列与熔断/卸载清理、自适应高度与布局方向记忆、流式 DOM 变化回溯、语义配色对比度、视口拖拽、日志组件（Cordis 转发、console 回退、有界日志环、错误与导出日志、源码/SVG 脱敏、Host 注入日志），以及全屏控件、暂停恢复与错误收尾和布局。全屏回归在 [`test/fullscreen-controls.test.mjs`](test/fullscreen-controls.test.mjs) 和 [`test/fullscreen-layout.test.mjs`](test/fullscreen-layout.test.mjs)：

- 全屏工具栏包含与卡片同款的纵排 / 配色按钮，点击时调用卡片同一套动作，并按卡片状态更新文字、禁用和隐藏。
- 方向切换重排后，全屏替换为最新 SVG 并重新适应页面；配色切换更新当前显示的 SVG，但不触发重新适应。
- 卡片处于 pending / error 时，配色按钮与画面仍保持同步；销毁卡片会清理订阅并关闭全屏。
- Tab 焦点循环跳过隐藏或禁用的按钮。
- 全屏浮层固定铺满视口；Windows 非原生全屏时从 `--dsh-windows-titlebar-height` 下沿开始，macOS 非全屏保留 `--dsh-frame-top-clearance` 的顶部安全区，原生全屏不再留空。
- 外壳与画布宽高均为 100%，零边框、零圆角；旧的 92vw/88vh 居中模态与模糊遮罩不再存在，悬浮工具栏仍位于画布右上方且可接收指针与焦点。

这些用例不启动浏览器。实际点击、布局重排与明暗主题截图由开发机的本地 Chromium 探针验证，截图见上方效果预览。

## 更新记录

每次改动都记在 [docs/CHANGELOG.md](docs/CHANGELOG.md)。

## 开源协议

本项目基于 GPL-3.0 发布，见 [LICENSE](LICENSE)。
