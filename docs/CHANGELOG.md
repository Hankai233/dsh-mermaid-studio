# 变更记录

> 本文件记录**每一次改动**，随仓库走。规则见 [`../AGENTS.md`](../AGENTS.md)。
>
> 写法约定（借鉴 Keep a Changelog，但不追求逐条对应 git tag）：
>
> - 每次提交都要在这里留一条，**在提交前写**，和代码一起提交；
> - **每条记录以日期开头**（`YYYY-MM-DD`，取改动实际落地那天）；提交号能填就写在条目末尾，没填不代表没提交；
> - 分类只用六种：`新增` / `修复` / `变更` / `性能` / `文档` / `测试`；
> - 每条一行说清「改了什么 + 为什么」，能指到文件就指到文件；
> - 已经有条目就**追加**，不要重写历史；发版时把 `[未发布]` 收成版本号并写日期；
> - **同一次改动还要在下面的「时间线」补一行**（按日期正序）；时间线只放先后顺序，细节留在分类里；
> - 用户可见的行为变化必须写；纯内部重构写一行即可，不必解释过程。
>
> 设计阶段的「结论变化」（v1→v6 的决策取舍）不在本文件，见
> `E:\dsh-config\docs\superpowers\specs\2026-11-09-dsh-mermaid-studio-changelog.md`。

## 时间线

时间线只回答「什么时候、按什么顺序」。细节看下面各版本的分类，不要在这里复述。

日期取提交时间（+08:00）。本文件 2026-11-12 才建立，之前的行只有主线，不逐条对应改动。

| 日期 | 阶段 | 发生了什么 | 提交 |
| --- | --- | --- | --- |
| 2026-11-09 15:55 | 起步 | 初始化仓库 | `3e97e0c` |
| 2026-11-09 23:11 | 可用版本 | 第一个能用的版本：DSH 对话里的 mermaid 围栏实时渲染成图 | `6add68e` |
| 2026-11-09 23:22 | 文档 | README 重写成中文默认 + 英文，补安装与协议说明 | `f328557`、`da7e045` |
| 2026-11-10 09:58 | 性能 | 删掉引擎空闲预热，加载期长任务 2×180 ms → 0 | `fc224d9` |
| 2026-11-10 10:21–10:26 | 交互 | 常驻工具栏换成悬浮按钮行，再挪到图表右上角 | `39f341e`、`840b0f0` |
| 2026-11-10 10:39 → 10:48 | 试错 | 视觉重做（画布跟随图走）提交 9 分钟后回退 | `ef81337` → `562bd55` |
| 2026-11-10 17:30–18:02 | 交互 | 统一图标集、全屏 overlay 换同套悬浮按钮、缩放改为可输入百分比 | `f0fac15`、`39b4dab`、`f07adeb` |
| 2026-11-10 20:08–20:38 | 发布准备 | `qa/` 退出跟踪、npm 元数据补齐、开发部署改 npm 命令 + lockfile、CI 按 tag 发布、包名改 scoped | `0163afe`…`41e5611` |
| 2026-11-11 21:21 | 修复 | 注册 ID 改成完整包名，修掉 DSH 启动时重复注册、插件不激活 | `fb90bc5` |
| 2026-11-12 15:38 | 性能 P0 | 耗时台账、字体守卫、骨架预留、受控预渲染 | `3802789` |
| 2026-11-12 15:40 | 文档 | 建立本文件与 `AGENTS.md`，定下「每次改动留一条」 | `3768836` |
| 2026-11-12 当前 | 修复 / 性能 / 文档 | 缓存键哨兵改整值判据、≥21 个围栏分批消费、缓存容量增量记账（工作区，未提交）；本文件加时间线 | — |
| 2026-11-12 20:30 | 修复 / 性能 / 变更 / 测试 | 第二轮：指令剥离爆栈、断路器出口、L1 字节预算、localStorage 全键扫描、sanitize 定位属性收紧、两处无界 Map、松手仍平移、切主题叠影；测试 39 → 86 条（`6011743`） | `6011743` |
| 2026-11-13 13:30 | 测试 / 修复 | 真实浏览器通道打通（playwright-core + 全量 harness 32/32）；浏览器用例揪出既有缺陷「中文 subgraph 标题被 id 白名单误杀」，并发现 #4/#21 两条旧用例把 bug 行为写成了契约 | `6011743` |
| 2026-11-13 14:20 | 文档 | README 中英按 `AGENTS.md` 第 5 节收窄（去掉性能、开发与 Limits，部署合成三条路） | `ccc05c6` |
| 2026-11-13 20:12 | 图标 | 换成时序线图标（64 网格），并补上 `package.json` 的 `icon` 字段 —— 此前插件页读不到本包图标；1024 深浅双版存进 `assets/icons/` | `4b7f815` |
| 2026-11-13 20:55 | 发布 | 0.2.0 发布到 npm（GitHub Actions，推送 tag `v0.2.0` 触发）；包内含新图标与 `assets/icons/` | `4b7f815` |
| 2026-11-13 21:06 | CI | publish 工作流的 checkout / setup-node 升到 v5（v4 仍以 Node 20 为目标，GitHub 已强制 Node 24）；0.2.1 发到 npm（tag `v0.2.1`） | `ad8f139` |
| 2026-11-13 21:15 | 文档 | README 顶部加插件图标，`<picture>` 按深浅主题切 light/dark 两套 SVG | — |
| 2026-11-14 12:00 | 性能 / 变更 | 多图串行渲染之间让出任务并按耗时冷却（8 张重图最长无帧间隔 517→333ms，帧 26→75）；待渲染卡片加遮罩与「排队中 / 渲染中」文案 | `becaf82` |
| 2026-11-14 12:30 | 文档 | README 图标从标题上方挪到标题下方居中 | `02353ff` |
| 2026-11-14 12:40 | 文档 | 提交身份改成 `KaiHan <hankai233@outlook.com>`，重写本轮 4 个已推送提交并强推；规则进 AGENTS.md 第 6 节 | `9233f01` |
| 2026-11-14 12:50 | 发布 | 0.2.2 发到 npm（推送 tag `v0.2.2` 触发 GitHub Actions） | `becaf82` |
| 2026-11-14 17:05 | 修复 | 清掉身份事故的残留：文档不再写错误身份的字面值、不再引用强推后作废的旧提交号，本机 reflog 与不可达对象一并清掉 | `a9edbfa` |
| 2026-12-13 | 交互 | 卡片按图高展开，流程图支持自动纵排与可切换配色 | `141a424` |
| 2026-12-14 | 修复 / 变更 | 子图配色不再一律灰；卡片高度封顶 70vh、超出改为卡片内纵向滚动；§6 补外部 PR 保留原作者的例外 | `141a424` |
| 2026-12-14 | 修复 | P3 收尾：frontmatter 纵排、纵排失败后按钮复位、配色失败不再反复重试、删死代码 | `7fbf737` |
| 2026-12-14 | 修复 | 配色阶段加的字重把长标签末字挤出框；重截 README 的浅色 / 暗色截图 | — |
| 2026-12-14 | 发布 | 0.3.0 发到 npm（`workflow_dispatch` @ main `e42717d`，Trusted Publishing + provenance；tag `v0.3.0` 仍指 8834455） | `e42717d` |
| 2026-12-14 | 发布 | 发布改为 npm Trusted Publishing（OIDC），不再依赖长期 `NPM_TOKEN` | `d5364e6` |
| 2026-12-15 | 交互 | 全屏工具栏补齐自动配色与纵排/横排切换，和卡片共用状态与动作 | `c64d470` |
| 2026-12-15 | 文档 | README 双语补全全屏开关、状态截图与测试指南 | `2756b42` |
| 2026-12-15 | 发布 | 0.3.1 发到 npm（推送 tag `v0.3.1` 触发 GitHub Actions，run `49459677914`；Trusted Publishing + provenance） | `2756b42` |
| 2026-12-15 | 交互 | 全屏预览改为铺满标题栏以下的窗口，去掉模态边框与留白，画布随窗口自适应 | `488ce40` |
| 2026-12-15 | 文档 / 发布 | README 双语补充全屏布局说明并更新测试记录；0.3.2 发到 npm（推送 tag `v0.3.2` 触发 GitHub Actions，run `49566010734`；Trusted Publishing + provenance） | `b9e4639` |
| 2026-12-16 | 修复 / 性能 | 修复渲染调度、治理键剥离与消毒作用域隐患，优化流式输出、主题切换、预渲染与缓存路径占用 | `3b07da6` |
| 2026-12-16 | 性能（第二批） | 布局方向记忆、L1 消毒模板缓存、视口/全屏/骨架动画优化、L2 访问元数据拆分 | `fb77957` |
| 2026-12-16 | 修复 / 测试（第三批） | 缓存键版本化与实际配置、字体就绪补写、流式 DOM 兜底、卸载与全屏错误态清理；harness 对齐当前契约后 32/32 零失败 | `d77417b` |
| 2026-12-16 | 新增 | 接入 Cordis 日志组件：记录渲染、注入与 SVG 导出的 debug / warn / error，保留有界日志环并通过 `__mmsDebug.logs()` 查看；Host 同步改用 `ctx.logger` | `e552d9a` |
| 2026-12-16 | 发布 | 0.3.3 发到 npm（推送 tag `v0.3.3` 触发 GitHub Actions，run `49764854435`；Trusted Publishing + provenance） | `ae8d4d5` |
| 2026-12-17 | 修复 / 性能 / 测试 | 多图渲染去重、离屏回收和流式缓存一致性回归 | `35e7839` |
| 2026-12-17 | 发布 | 准备 0.3.4，更新版本号并通过 `v0.3.4` 标签触发 npm 发布 | `v0.3.4` |
| 2026-12-17 | 新增 | 插件设置与渲染错误遮罩支持导出日志，渲染遮罩显示闪动 Logo | `50c87d7` |
| 2026-12-17 | 修复 | 桌面宿主正确注册插件详情中的日志导出入口 | `a85ca0b` |
| 2026-12-17 | 发布 | 准备 0.3.5，更新版本号并通过 `v0.3.5` 标签触发 npm 发布 | `v0.3.5` |
| 2026-12-19 | 修复 | 全屏工具栏适配窄窗口，长图滚动衔接对话，渲染错误提供恢复入口 | `bd6f6e0` |
| 2026-12-19 | 发布 | 准备 0.3.6，更新版本号并通过版本标签触发 npm 发布 | `v0.3.6` |
| 2026-12-23 | 文档 | 整理插件优化设计与分阶段验收方案 | — |
| 2026-12-23 | 变更 | 将设计文档目录加入 Git 忽略规则 | — |
| 2026-12-23 | 分享 | 统一导出菜单与源码复制，加入位图实验和基线采样 | — |
| 2026-12-23 | 性能 | 实现 0.3.8 可见性调度、复杂度观察与性能复测 | — |
| 2026-12-23 | 新增 | 集成大图阅读、插件偏好、错误修复、图表目录与本地编辑，准备 0.5.0 本地构建 | — |
| 2026-12-23 | 修复 | 统一卡片和全屏工具栏的图标与状态提示 | — |
| 2026-12-23 | 变更 | 重新排版插件详情中的图表设置 | — |
| 2026-12-23 | 发布 | 将本轮功能以 0.4.0 发布 | `v0.4.0` |
| 2026-12-23 | 变更 | 将本对话图表和编辑副本接入 DSH 右侧栏 | — |
| 2026-12-23 | 发布 | 更新中英文侧栏使用说明并准备 0.4.1 | `v0.4.1` |
| 2026-12-24 | 修复 | 适配 DSH 0.4.0-alpha.1 | — |
| 2026-12-24 | 发布 | 准备 0.4.2，交付 DSH 0.4 Alpha 兼容性 | `v0.4.2` |
| 2026-12-24 | 文档 | 评估 0.4.2 的图表阅读、编辑与过渡动画，整理本地交互设计 | — |
| 2026-12-24 | 文档 | 补充交互复现数据、验收用例与离线动效样例 | — |
| 2026-12-24 | 修复 / 变更 / 测试 | 按提案 14 更新图表阅读、草稿编辑和导出交互 | — |
| 2026-12-24 | 发布 | 准备 0.4.3，交付全屏阅读与草稿编辑交互更新 | `v0.4.3` |
| 2026-12-27 | 修复 / 测试 | 扩展 DSH 兼容版本至 0.4.0-rc.1，核对官方宿主接口并补充版本门禁回归 | — |
| 2026-12-27 | 发布 | 准备 0.4.4，交付 DSH 0.4.0-rc.1 兼容性 | `v0.4.4` |
| 2026-12-27 | 文档 | 补充流程图自定义配色设计与验收清单 | — |
| 2026-12-27 | 新增 / 测试 | dev 分支实现深浅色自定义流程图配色，并确立测试后经用户确认才合并 main 的流程 | — |
| 2026-12-27 | 变更 / 测试 | 配色设置简化为 TOML 主题导入、模板下载和整体预览 | — |
| 2026-12-27 | 变更 / 测试 | TOML 配色文件使用统一按钮样式，支持拖放导入 | — |
| 2026-12-27 | 修复 / 测试 | 修复编辑副本的预览尺寸及缩放，补充预览控制和回归测试 | — |
| 2026-12-27 | 新增 / 测试 | 编辑器增加行号、宿主代码字体、语法高亮与关键字补全 | — |
| 2026-12-27 | 文档 | 重构中英文 README 首页，补齐动态版本、协议、语言、发布工作流和访问量徽章 | — |
| 2026-12-27 | 发布 | 准备 0.4.5，交付自定义主题、编辑增强、预览修复与 README 更新 | `v0.4.5` |
| 2026-12-27 | 变更 / 测试 | 取消 DSH 版本上限，保留最低版本门禁并更新兼容性测试 | — |
| 2026-12-27 | 发布 | 准备 0.4.6，交付开放式 DSH 版本要求 | `v0.4.6` |
| 2026-12-27 | 文档 | 确立 Git tag 必须附中英双语变更报告的发布规范 | — |

## [未发布]

### 文档

- 2026-12-27 · 新增 Git tag 双语变更报告规范，要求使用 annotated tag 保存准确对应的中英文发布说明，并在推送前检查。（`AGENTS.md`）

## 0.4.6 - 2026-12-27

### 变更

- 2026-12-27 · 移除 DSH `0.4.0-rc.1` 版本上限，保留 `>=0.2.1-rc.2` 的最低版本要求，避免新版宿主被版本门禁阻止加载；同步更新锁文件、双语 README 和兼容性回归测试。取消上限不等同于验证所有未来版本。（`package.json`、`package-lock.json`、`README.md`、`README.en.md`、`test/compatibility.test.mjs`）
- 2026-12-27 · 将软件包和锁文件版本更新为 0.4.6，并同步中英文 README 的正式版本兼容性说明，准备通过 `v0.4.6` 标签触发 npm 发布。（`package.json`、`package-lock.json`、`README.md`、`README.en.md`）

## 0.4.5 - 2026-12-27

### 新增

- 2026-12-27 · 流程图配色支持浅色/深色两套草稿、角色及连线取色、对比度校验、全局应用与跨窗口冲突处理；在 SVG 挂载阶段重着色，保留作者样式和缓存。（`src/client/palette.js`、`src/client/palette-settings.js`、`src/client/card.js`）
- 2026-12-27 · 副本编辑器增加随滚动同步的逻辑行号、错误行标记、动态继承 DSH「代码字体」、Mermaid 关键字/注释/字符串/连接线/数字高亮及上下文关键字补全；支持自动提示、Ctrl/⌘+Space、方向键、Enter/Tab 和 Esc。保留原生输入框、撤销与中文输入，长行横向滚动避免行号错位。（`src/client/editor-input.js`、`src/client/editor.js`、`src/client/styles.js`、`scripts/build.mjs`）

### 变更

- 2026-12-27 · 约定所有改动先在 dev 实现和测试，用户明确确认后才合并 main。（`AGENTS.md`）
- 2026-12-27 · 用 Alacritty 风格的 TOML 主题导入、模板下载和整套色板预览取代逐节点角色编辑；浅深主题独立保存，自动推导节点颜色并校正对比度，保留已有色板兼容性。（`src/client/palette.js`、`src/client/palette-settings.js`、`src/client/export.js`）
- 2026-12-27 · TOML 主题文件选择改为统一的设置按钮和带拖入状态的上传区；点击和拖放复用相同的单文件、大小与格式校验，读取时禁用导入，并避免文件被拖至宿主页面。（`src/client/palette-settings.js`、`src/client/styles.js`）

- 2026-12-27 · 更新包及锁文件至 0.4.5，更新中英文 README 新功能说明，准备通过 v0.4.5 标签触发 npm 发布。（package.json、package-lock.json、README.md、README.en.md）

### 修复

- 2026-12-27 · 编辑副本预览统一使用 SVG viewBox 自然尺寸，避免 Mermaid 百分比宽度与画布缩放叠加造成微小图表；预览适应可用空间、隐藏标签页显示时重新适配，并提供放大、缩小、原始大小和比例显示，成功时隐藏错误处理按钮。（`src/client/editor.js`、`src/client/viewport.js`、`src/client/card.js`、`src/client/styles.js`）

### 测试

- 2026-12-27 · 补充色板规范化、草稿与冲突单测，Chromium 验证零重渲染、双窗口同步、320 px 面板和 500 节点换色；记录实机待验项。（`test/custom-palette.test.mjs`、`test/palette-settings.test.mjs`、`docs/custom-colors-validation.md`）
- 2026-12-27 · 增加 TOML 色板解析、非法文件、自动对比度及独立导入草稿回归。（`test/custom-palette.test.mjs`、`test/palette-settings.test.mjs`）
- 2026-12-27 · 增加点击文件选择、拖入反馈、子元素拖离、多文件拒绝、读取锁和正确落入草稿的回归测试。（`test/palette-settings.test.mjs`）
- 2026-12-27 · 新增响应式 SVG 尺寸、隐藏预览画布重新适配及阅读器原有缩放限制的回归单测；Chromium 验证 754 px 画布内时序图显示宽度约 730 px，切换标签、修改稿、缩放及侧栏变窄均通过，原有编辑与侧栏用例 43、46 通过。（`test/viewport-drag.test.mjs`）
- 2026-12-27 · 增加编辑器高亮无损、按图类型补全、关键字替换范围和代码字体继承回归；Chromium 用例 50 验证 360 px 侧栏的 122 行长稿横纵滚动、宿主字体热切换、语法高亮、错误行、补全撤销与中文输入事件，原有用例 43、46、47 通过。（`test/editor-input.test.mjs`）

### 文档

- 2026-12-27 · 在本地设计目录新增提案 15，明确深浅色编辑、预览与应用、手写样式保护及全屏和导出验收，避免调整配色时改写源码或重复渲染。（`docs/design/15-custom-colors.md`、`docs/design/README.md`）
- 2026-12-27 · 重构中英文 README，采用居中徽章和快速导航、安装优先、功能表格及效果预览，区分正式版与 dev 功能，保留部署、技术原理和测试说明。（`README.md`、`README.en.md`）

## 0.4.4 - 2026-12-27

- 2026-12-23 · 在本地整理优化设计目录与 13 份专题设计，明确图表导出、性能、大图阅读、纠错、设置、目录和编辑的实施依赖与验收条件，方便后续分阶段开发。
- 2026-12-23 · 在 `.gitignore` 中忽略 `/docs/design/`，让设计文档仅保留在本地。

### 修复

- 2026-12-27 · 将 DSH 版本门禁上限更新为 `0.4.0-rc.1`，保留旧版本下限并限制未核对的后续版本；核对官方候选版的代码块 DOM、设置及侧栏插槽、客户端注册与配置注入接口，真实 RC 宿主验收待补。（`package.json`、`package-lock.json`、双语 README、`test/compatibility.test.mjs`）

### 测试

- 2026-12-27 · 使用与 RC.1 官方源码一致的 Alpha.1 app-boot 版本判定器验证新旧宿主边界，全部 172 项自动化测试通过；复核构建产物一致性。

### 变更

- 2026-12-27 · 将包与锁文件版本更新至 0.4.4，通过 `v0.4.4` 标签触发 npm 发布。

## 0.4.3 - 2026-12-24

- 2026-12-24 · 在本地 `docs/design/14-ui-ux.md` 记录全屏缩放、窄屏搜索定位与侧栏焦点问题，补充工具栏、编辑流程和动画的交互规则与验收步骤，方便分批实施。

### 文档

- 2026-12-24 · 为本地提案 14 补充模拟宿主复现数据和 8 组验收用例，增加 `docs/design/14-motion.html`，便于直接对照缩放取消、窄屏查找和旧图提示的预期行为。

### 修复

- 2026-12-24 · 全屏倍率输入按 Esc 恢复实际比例，再按 Esc 才关闭查找。校验百分比并统一键盘与按钮的缩放步长，避免误改视口或拦截宿主快捷键。编辑器独立显示预览错误和下载通知，确保旧图可辨认且只有最新成功预览可导出。（`viewer.js`、`viewport.js`、`editor.js`、`share.js`）

### 变更

- 2026-12-24 · 将编辑副本移到工具栏，目录移至「更多」，按可用宽度收纳图像操作。查找跟随栏高调整，手动拖动后暂停自动定位。目录显示加载与匹配数量，切换草稿前确认修改，返回侧栏时恢复行焦点。为全屏、菜单和节点定位增加可中断过渡，响应系统减少动态效果设置。同步中英文使用说明和构建产物。（`src/client/`、`lib/client.js`、`README.md`、`README.en.md`）

### 测试

- 2026-12-24 · 本地 Chromium 验收加入倍率取消、无效输入、预览失败后下载、草稿切换和连续全屏开关，扩展窄屏查找与 500 节点搜索检查，覆盖提案 14 的交互回归。

- 2026-12-24 · 在 DSH Desktop 0.3.0-rc.4 和 Web 0.4.0-alpha.1 的隔离配置中验证倍率取消、查找和编辑，确认后台窗口退出全屏时也能清理浮层。更新包版本、锁文件和双语说明至 0.4.3。

## 0.4.2 - 2026-12-24

### 修复

- 2026-12-24 · 将 DSH 兼容范围扩展至 0.4.0-alpha.1，使插件可通过新版宿主的版本检查。（`package.json`、`package-lock.json`）

### 变更

- 2026-12-24 · 将包和锁文件更新至 0.4.2，在中英文 README 写明兼容范围和 Alpha Web 验收环境。

## 0.4.1 - 2026-12-23

### 变更

- 2026-12-23 · 在 DSH 右侧栏增加「本对话图表」入口，支持在同一标签页定位图表、编辑副本和预览。宿主未提供侧栏服务时，卡片菜单仍可打开目录和编辑器。（`src/client/sidebar.js`、`src/client/directory.js`、`src/client/editor.js`）

- 2026-12-23 · 更新包与锁文件至 0.4.1。（`package.json`、`package-lock.json`）

### 文档

- 2026-12-23 · 在中英文 README 中补充侧栏目录、图表定位、修改稿导出和旧宿主入口的操作说明。（`README.md`、`README.en.md`）

## 0.4.0 - 2026-12-23

### 修复

- 2026-12-23 · 用调色盘、方向图、放大镜和小地图图标替代图表阅读区的文字按钮，统一点击区域并保留悬停提示和键盘操作。（`src/client/card.js`、`src/client/viewer.js`、`src/client/reading.js`）

### 新增

- 2026-12-23 · 增加全屏流程图搜索、一跳上下游高亮、锁定和小地图，复用视口坐标完成缩放和定位。（`src/client/diagram.js`、`src/client/reading.js`、`src/client/viewport.js`）
- 2026-12-23 · 在插件详情加入分组偏好与缓存管理，提供宿主配置来源、跨窗口更新、磁盘额度与清理反馈。（`src/client/register.js`、`src/client/config.js`、`src/client/cache.js`）
- 2026-12-23 · 增加行号与错误上下文、可撤销的单标签建议预览，以及独立的本地编辑、合并防抖预览和修改稿导出。（`src/client/repair.js`、`src/client/editor.js`）
- 2026-12-23 · 在卡片菜单加入本对话图表，按挂载容器隔离，支持标题、类型、错误筛选和定位。（`src/client/directory.js`、`src/client/scan.js`）

### 文档

- 2026-12-23 · 记录 0.3.8 调度与观察模式的实测、启用方法和独立渲染评估，便于核对放行阈值。（[0.3.8 性能验收](0.3.8-validation.md)）
- 2026-12-23 · 补充 0.5.0 本地候选的功能范围、自动化与 DSH Desktop 验收结果。（[0.4.0 验收](0.4.0-validation.md)）

### 变更

- 2026-12-23 · 将包与锁文件版本调整为 0.4.0，对应正式发布标签 `v0.4.0`。（`package.json`、`package-lock.json`）
- 2026-12-23 · 将外观与交互放入响应式分组，布尔选项改为开关，缩短下拉框，突出宿主控制等例外状态，并把缓存操作及确认集中在折叠区。（`src/client/register.js`、`src/client/styles.js`）
- 2026-12-23 · 准备 0.3.8 的本地构建，更新 npm 包及锁文件版本。（`package.json`、`package-lock.json`）
- 2026-12-23 · 将 npm 包及锁文件升级到 0.5.0 本地候选。渲染诊断保留动作和错误类别，解析正文及草稿仅供当前界面显示。（`src/client/queue.js`、`src/client/render.js`）

### 性能

- 2026-12-23 · 增加实验性可见性调度。快速滚动和隐藏窗口时暂停新布局，按视口距离、手动重试及连续等待时间安排前台图，合并并升级同图任务。（`src/client/scheduling.js`、`src/client/queue.js`、`src/client/scan.js`）
- 2026-12-23 · 增加匿名复杂度观察，分开记录特征分析、布局和交互帧时间，支持用有界实测上调预测风险。（`src/client/cost.js`、`src/client/stats.js`）

### 测试

- 2026-12-23 · 验证滚动取消、任务升级、长时间组合输入、隐藏恢复和延迟唤醒，并沿用 0.3.7 样本对照冷启和缓存路径。（`test/scheduling.test.mjs`、`test/cost.test.mjs`、`test/scan-maps.test.mjs`）
- 2026-12-23 · 增补搜索排序、视口映射、修复定位、偏好迁移与旧缓存写入拦截，并在 Chromium 验证完整阅读、编辑和目录工作流。（`test/studio-050.test.mjs`、`test/cache.test.mjs`）

## 0.3.7 - 2026-12-23

### 新增

- 2026-12-23 · 卡片和全屏共用「导出与复制」菜单，支持键盘导航、SVG 下载、复制当前 Mermaid 源码与权限失败时的纯文本复制。错误图仍可复制源码。（`src/client/share.js`）
- 2026-12-23 · 增加实验性 PNG 与图片剪贴板路径。位图使用当前已过滤的 SVG，提供尺寸预算、倍率和背景选择，并支持取消等待和二次手势确认。宿主需显式开启 `pngEnabled` 和 `imageClipboardEnabled`。（`src/client/export.js`、`src/host/index.js`）

### 性能

- 2026-12-23 · 增加可选的性能诊断，记录可见订阅、缓存查询、队列、SVG 注入与近似绘制时间，并独立记录共享引擎执行。（`src/client/scan.js`、`src/client/queue.js`、`src/client/stats.js`）

### 测试

- 2026-12-23 · 增加分享菜单、剪贴板降级、尺寸与资源回收回归，并以 v0.3.6 对照测量复杂图表和缓存收益。（`test/share-export.test.mjs`、[0.3.7 验收与性能基线](0.3.7-validation.md)）

### 变更

- 2026-12-23 · 准备 0.3.7 的本地构建，将 npm 包和锁文件版本更新至 0.3.7。（`package.json`、`package-lock.json`）

## 0.3.6 - 2026-12-19

这一版修复了窄窗口工具栏裁切、长图滚动衔接和渲染错误后的恢复入口。

### 修复

- 2026-12-19 · **修复窄窗口下全屏工具栏裁切。** 工具栏随可用宽度换行，窄窗口中移到画布上方并保持可见。（`src/client/styles.js`）
- 2026-12-19 · **让长图滚动在边界继续滚动对话。** 图内还能滚动时照常查看长图，滚到顶部或底部后可在原处继续滚动对话。（`src/client/styles.js`）
- 2026-12-19 · **让渲染失败后的下一步更明确。** 错误卡片可直接查看源码或重试，超时优先显示重试，等待或失败时禁用依赖图表的操作。（`src/client/card.js`、`src/client/scan.js`、`src/client/styles.js`）

### 测试

- 2026-12-19 · 增加窄窗工具栏和长图滚动样式回归，验证源码与重试入口，并在 Windows DSH 桌面端复验三项交互。（`test/fullscreen-layout.test.mjs`、`qa/harness/run.mjs`）

### 变更

- 2026-12-19 · 将 npm 包和锁文件版本更新为 0.3.6。（`package.json`、`package-lock.json`，`v0.3.6`）

## 0.3.5 - 2026-12-17

这一版在插件设置和错误遮罩中加入诊断日志导出，并在渲染遮罩上显示闪动的插件 Logo。

### 新增

- 2026-12-17 · **导出 Mermaid 诊断日志。** 插件设置和渲染错误遮罩可下载当前窗口的 JSON 日志，保留事件、时间与渲染元数据，省略可能含有图表内容的原始异常文本。（`src/client/export.js`、`src/client/register.js`、`src/client/card.js`，`50c87d7`）
- 2026-12-17 · **渲染遮罩显示插件 Logo。** 排队时静态显示，渲染时以透明度和缩放做缓慢闪动，系统启用减少动态效果时保持静态。（`src/client/card.js`、`src/client/styles.js`，`50c87d7`）

### 修复

- 2026-12-17 · **修复桌面端插件详情缺少「导出日志」。** 在 Cordis 注入 `slots` 服务后注册到插件详情，保留未提供该服务时的图表渲染，并加入回归测试。（`src/client/register.js`、`test/register.test.mjs`，`a85ca0b`）

### 变更

- 2026-12-17 · 将 npm 包和锁文件版本更新为 0.3.5。（`package.json`、`package-lock.json`，`v0.3.5`）

## 0.3.4 - 2026-12-17

这一版减少了长对话中无效的 Mermaid 渲染。多张相同图共享渲染结果，滚出视口的图会取消尚未开始的任务并回收已挂载的 SVG。流式输出更新源码后，旧缓存键不会再被写入新图。

### 修复

- 2026-12-17 · **修复流式输出时的缓存错图。** 源码或主题变化后作废旧请求，后台预渲染按最新源码计算缓存键。升级缓存键版本以避开可能写错的旧记录。卸载插件时断开全局 DOM 观察器。（`src/client/scan.js`、`src/client/config.js`，`35e7839`）
- 2026-12-17 · **隔离重复图的 SVG 引用。** 多张相同图同时显示时，各副本使用独立的 ID，避免箭头和样式指向其他卡片。（`src/client/sanitize.js`，`35e7839`）

### 性能

- 2026-12-17 · **减少多图排队和重复渲染。** 合并相同缓存键的前台任务，离开视口观察范围时取消未开始的任务。每次启动前检查是否仍在滚动或输入，SVG 按帧逐张挂载。DOM 观察器过滤插件自身的更新，每批移除只清理一次孤立卡片。（`src/client/scan.js`、`src/client/queue.js`、`src/client/index.js`，`35e7839`）
- 2026-12-17 · **降低长对话中的 SVG 占用。** 图表离开视口观察范围 800 毫秒后释放 SVG，保留卡片高度，回看时可从缓存恢复。后台预渲染只写缓存，超过 4096 字符的图表等到进入视口观察范围再渲染。（`src/client/card.js`、`src/client/viewport.js`、`src/client/styles.js`、`src/client/scan.js`，`35e7839`）

### 测试

- 2026-12-17 · **新增 7 项多图回归测试。** 覆盖渲染去重、离屏取消、流式缓存一致性、分帧挂载、离屏回收、输入静默与长图预渲染限制。Chromium 验收中，8 张相同复杂图的 Mermaid 渲染从 8 次降至 1 次，移出视口后剩余 7 张已排队的图均未启动。（`test/scan-maps.test.mjs`、`test/queue.test.mjs`，`35e7839`）

### 变更

- 2026-12-17 · 将 npm 包和锁文件版本更新为 0.3.4。（`package.json`、`package-lock.json`，`v0.3.4`）

## 0.3.3 - 2026-12-16

这一版集中在三块：新增基于 Cordis 的渲染与导出日志组件，记录 `debug` / `info` / `warn` / `error` 并保留有界日志环；加固长对话与流式渲染，涵盖调度、主题切换、预渲染、缓存键版本化、字体就绪写入与资源卸载；修复治理键剥离、CSS 作用域、`<use>` 循环校验、后台任务收尾与错误态清理等隐患。`npm test` 共 139 条全部通过。0.3.3 已通过 tag `v0.3.3` 的 GitHub Actions 发布到 npm（run `49764854435`，Trusted Publishing + provenance）。

### 新增

- 2026-12-16 · **新增 Cordis 日志组件。** 新增 `src/client/logger.js`，通过 `ctx.logger('dsh-mermaid-studio')` 转发 `debug` / `info` / `warn` / `error`，Cordis 不可用或抛错时回退 console，日志失败不影响渲染或导出；保留最多 200 条内存记录（`entries` / `tail` / `dump` / `clear`），通过 `__mmsDebug.logger` 与 `__mmsDebug.logs()` 可读。记录只保存 key、uid、耗时、大小等元数据，不保存图表源码或 SVG 正文。（`src/client/logger.js`、`src/client/config.js`、`src/client/index.js`）
- 2026-12-16 · **渲染与导出链路接入日志。** 队列记录 `render.start` / `render.ready` / `render.error`、超时、放弃实例、熔断打开、跳过任务与重置；渲染器记录引擎就绪与预热失败；卡片与扫描器记录注入解析失败、消毒拒绝、注入拒绝、缓存读取失败与降级；SVG 导出记录 `export.start` / `export.ready` / `export.error`，失败时不再误增 `exportCount`，卡片与全屏按钮也能正确消费 rejected Promise。Host 半边改用 `ctx.logger('dsh-mermaid-studio')`，并记录配置注入待处理与注入失败。（`src/client/queue.js`、`src/client/render.js`、`src/client/export.js`、`src/client/card.js`、`src/client/viewer.js`、`src/client/scan.js`、`src/client/cache.js`、`src/client/register.js`、`src/host/index.js`）

### 修复

- 2026-12-16 · **旧任务结果不再可能按新 key 写缓存或覆盖新画面。** `queue` 的每个 outcome 现在携带确切 job；`scan.onOutcome` 校验记录当前 job、key 与 outcome 一致才接收，`rerenderAll` 切换主题时先把在飞 job 标 superseded 并清引用。此前主题切换期间旧主题渲染若在新主题 `cache.get` 返回前完成，会用新 `target.key/theme` 包装旧 SVG 写进 30 天缓存，后台任务还会卡住新主题入队。（`src/client/queue.js`、`src/client/scan.js`）
- 2026-12-16 · **后台预渲染的取消/跳过/注入失败路径统一收尾。** `queue.dropBackground()` 通过 `job.onDrop` 通知被丢弃任务；`pump()` 跳过 stale job 同样通知；`finishBackground` 清 `bgInflight` 与 `target.job`；`onOutcome` 对过期 job 先清理再丢弃，注入失败也走收尾。修复预渲染停摆整个会话、以及卡片滚入视口却被 `enqueue` 的旧 background 引用挡住而永远停在骨架屏的问题。（`src/client/queue.js`、`src/client/scan.js`）
- 2026-12-16 · **治理键剥离改为镜像 Mermaid 11 自身的 directive 语法。** 同时识别 `init`/`initialize` 和可选的冒号（`%%{init {...}}%%`），先剥 BOM 与前导空行再解析 frontmatter，`config:` 下的单行 YAML flow map（如 `flowchart: {htmlLabels: true}`）也递归过滤；`parseLoose` 接受 YAML 裸词标量。此前 `initialize:`、无冒号 init、BOM frontmatter 和 flow map 都能绕过 `securityLevel`/`htmlLabels`/`fontFamily` 等治理键限制。（`src/client/fence.js`）
- 2026-12-16 · **CSS 作用域重建不再用子串判断，并严格校验 `renderId`。** 只把“以 `#<renderId>` 开头且 id 在此结束”的选择器视为已限定，按顶层逗号拆分（不拆 `:is()` 内逗号）；`sanitize()` 只接受 `mms-*` 安全字符格式的 `renderId`。修复 `:not(#<renderId>)` 被原样保留成全局规则、以及被篡改的缓存记录借 `renderId` 给宿主页面染色的路径。（`src/client/sanitize.js`）
- 2026-12-16 · **`<use>` 循环校验改用遍历时建立的精确 id 表，`fe*` 元素只放行显式白名单。** 不再把 `href` 当 CSS 选择器喂给 `querySelector`，修复带 `.`/`:` 的合法 id 漏检循环或抛错；`feImage` 等未列出的滤镜元素不再因 `fe` 前缀被放行。（`src/client/sanitize.js`）
- 2026-12-16 · **超长围栏复用已有卡片并释放旧任务。** 流式内容越过 50,000 字符后继续变化不再每批新建卡片，修复脱离 `record.cards`、无法清理的幽灵卡片与观察泄漏；`parseFence` 只读取一次源码，首行识别只看前 16KB，超长分支不再对全文做 SHA-1 建 key。（`src/client/scan.js`、`src/client/fence.js`）
- 2026-12-16 · **队列回调与手动重置更稳健。** `onStart`、timeout 的 `onOutcome` 包 try/catch，timeout 先安装 abandon 定时器再上报；`reset()` 立即释放仍被悬挂渲染占用的槽位并通知未执行的队列任务，旧 Promise 晚到不再产生结果。`dispose()` 同步清理 `__mmsDebug`，缓存卸载时取消命中计数定时器并阻止卸载期间的迟到读取重新打开数据库。（`src/client/queue.js`、`src/client/index.js`、`src/client/cache.js`）
- 2026-12-16 · **缓存键版本化并覆盖实际渲染配置与生效字体。** 新增 `CONFIG.PIPELINE_VERSION` 作为 key 的 `pipe:` 分量，后处理算法（配色/纵排/规范化）变化时递增即可全量失效；`renderConfig.configToken` 补齐 `baseConfig` 全部字段（`startOnLoad`、`suppressErrorRendering`、`maxEdges`、深色 `themeLineColor`、节点/层级间距与 padding）；新增 `effectiveFontFamily(source, hostFont)`，flowchart/graph 用实际生效的 `FLOWCHART_FONT` 入键，宿主字体变化不再让流程图无谓重渲，其他图种仍按宿主字体入键。字体尚在加载时 `cache.put` 改为等待一次 `document.fonts.ready` 后重试写入，不再永久丢写。（`src/client/config.js`、`src/client/key.js`、`src/client/render.js`、`src/client/scan.js`、`src/client/cache.js`）
- 2026-12-16 · **流式输出替换文本节点/插子元素时也能识别代码块变化。** `handleMutations` 的 childList 分支现在对新增与移除的任意节点（含文本节点、内联 `<span>`）用 `nearestBlock()` 回溯所属 `.md-code-block` 并排入候选，不再只依赖 `characterData` 原地改值。（`src/client/scan.js`）
- 2026-12-16 · **生命周期与错误态收尾。** 新增 `queue.dispose()`：卸载时清掉排队任务并通过 `onDrop` 通知，释放悬挂任务的槽位/定时器且不再重建 mermaid 引擎，`app.dispose()` 调用它；删除 `dropRoot()` 里集合清空后仍执行的两段 `io.unobserve` 死代码；L2 `get` 读到过期/异 schema 记录立即从 IndexedDB 删除并扣减容量计数；全屏打开期间卡片进入 `error` 时关闭持旧 SVG 克隆的 overlay，回到卡片的错误与重试控件。（`src/client/queue.js`、`src/client/index.js`、`src/client/scan.js`、`src/client/cache.js`、`src/client/viewer.js`）
- 2026-12-16 · **性能台账的 longtask 归因覆盖渲染后处理。** 队列的渲染归因窗口改为在 `onOutcome` 同步注入/染色/写缓存之后才关闭，`lastDurationMs`/冷却也包含这段耗时；此前 `sanitize`、`paintFlow`、cache 写入产生的长任务全被算到宿主头上，低估插件自身卡顿。（`src/client/queue.js`）

### 性能

- 2026-12-16 · **主题切换与重置只重渲当前可见卡片。** IntersectionObserver 现在持续跟踪出入视口（`visible` 不再首次可见后永久为真）；`rerenderAll` 只对可见卡立即 `decide`，离屏卡标记 `needsDecide`，回到视口时再按当前主题处理。长对话切主题从“全部卡片解析注入/未命中全部入队渲染”收敛为屏上几张，且滚动回已就绪卡片不会重复注入。（`src/client/scan.js`）
- 2026-12-16 · **流式热路径降本。** MutationObserver 回调不再同步 `flush()`，只收集候选并等 idle 尾部处理；`examine` 不再每次变更计算缓存 key，`decide` 才计算一次；`themeRevision/fontCode/fontFamily` 合并为一次 `getComputedStyle` 采样，scope 哈希按 root+URL 缓存；`createRecord` 的 key 只在建卡时算一次。此前每个流式批次都做全文解析 + 多次样式读取 + SHA-1，再在 300ms 后重复一遍。（`src/client/scan.js`、`src/client/index.js`、`src/client/theme.js` 调用方）
- 2026-12-16 · **渲染避开用户正在进行的交互。** 新增 `RENDER_INPUT_QUIET_MS=120`：未命中缓存的可见卡片要等最后一次 scroll/wheel/key/pointer 事件过去 120ms 才进入队列，缓存命中仍立即注入；内容防抖到期时若卡片已滚出视口则延后，`enqueue` 也拒绝为当前不可见卡片启动前台渲染。省掉滚动途中 ~240ms 的同步 mermaid 阻塞。（`src/client/scan.js`、`src/client/config.js`）
- 2026-12-16 · **预渲染门控收紧。** 增加宿主 DOM 活动静默门槛（流式输出期间不预渲染）、rIC 回调 `didTimeout` 时不启动、`cache.get` 异步返回后重新校验目标/key/队列/activity；按最近视口距离选目标而不是 DOM 顺序第一张，远处卡片每个静默窗口最多预渲染一张，视口附近不受此限。修复 `schedulePrerender` 的 TOCTOU 重复渲染。（`src/client/scan.js`）
- 2026-12-16 · **缓存与渲染尾部开销。** `cache.get` 对同一 key 的并发 L2 读取共享一个 in-flight Promise；`sweep()` 复用本次全量读取写入 `totalBytes`，首次 `put` 不再第二次 `getAll()`；只有配额错误才驱逐半库；缓存记录不再持久化无人读取的 `source`。`cleanupTemp` 改遍历 `body.children` 而不再每次渲染做全文档 `[id^=…]` 扫描；渲染完成不再同步 `getBBox()`，尺寸取 viewBox/属性；缓存命中不再先为骨架读布局；`sizes.set` 相同宽高跳过写 localStorage。（`src/client/cache.js`、`src/client/render.js`、`src/client/scan.js`、`src/client/sizes.js`）
- 2026-12-16 · **自动纵排第二遍渲染不再用骨架遮住已显示的横图。** `onStart` 仅在卡片非 ready 或源码已变化时切 `showRendering()`；旧图保留到纵版 SVG 就绪后原位替换。（`src/client/scan.js`）
- 2026-12-16 · **布局方向记忆：宽流程图第二次挂载直接渲染纵版，手动选择跨重建保留。** 首次自动从 LR 切到 TD 后，按原源码哈希把方向、当时列宽和横向自然尺寸写入 `mms:layout:` 提示（内存 LRU 300 条 + localStorage 上限 200 行）；下次建卡在第一次算 key 前应用提示，直接渲染 TD 并保留横向尺寸用于宽度变化时自动恢复。手动切纵排/横排或纵排渲染失败会写成 manual pin，重建卡片不再被自动逻辑改回；卸载由既有 `mms:*` 清理覆盖。（`src/client/card.js`、`src/client/scan.js`、`src/client/config.js`）
- 2026-12-16 · **L1 命中复用页内“已消毒模板”。** `sanitize.inject` 接受可选模板 id（缓存 key）：首次消毒后把游离文档里的已过滤根节点放进有界 LRU（最多 12 份、按 SVG 文本 3MB 上限），同页后续命中只 `importNode` 克隆，不再重复 DOMParser、白名单遍历和 CSSOM 重建；首次从 L2 读回的记录仍按不可信输入重新消毒。Chromium 实测 164KB / 120 节点复杂图：完整消毒注入 13.9ms → 模板命中 0.7–0.8ms。（`src/client/sanitize.js`、`src/client/card.js`、`src/client/scan.js`）
- 2026-12-16 · **视口、全屏与骨架动画减负。** 全屏 `open()` 删除同步 `fitPage()`，只在下一帧适应一次；全屏期间暂停卡片自己的 ResizeObserver/fit，关闭后恢复。视口控制器缓存 content 尺寸与最近一次 fit 的 view 尺寸（RO 时失效），拖拽每帧不再重复解析 viewBox/读 `clientWidth`；滚轮首个事件仍同步响应，同帧后续事件合并为一次 rAF `zoomAt`。未显示 SVG 的占位卡不再空跑 fit。骨架预留态的扫光由逐帧 `background-position` 重绘改为伪元素 `translateX` 合成器动画。（`src/client/viewport.js`、`src/client/viewer.js`、`src/client/card.js`、`src/client/styles.js`）
- 2026-12-16 · **L2 访问计数拆到独立小记录，命中不再重写整条 SVG。** 之前每次 L2 命中后 800ms 会把整条记录（完整 SVG）`get` 出来更新 `lastUsed/hits` 再 `put` 回去；现在只在一个保留键 `__mms_hits__` 的紧凑元数据记录里合并更新（上限 2000 条），`readAll()` 自动剥离它，不进入字节统计/淘汰候选；淘汰排序用元数据后的有效 `lastUsed`。无需升级 IndexedDB 版本，旧记录直接兼容。（`src/client/cache.js`）

### 测试

- 2026-12-16 · **日志回归 131 → 139。** 新增 `test/logger.test.mjs`，覆盖具名 Cordis logger 与错误串行化、console 回退与抛错隔离、有界日志环、队列错误与超时/熔断日志、SVG 导出成功/失败日志、不泄漏源码或 SVG，以及 Host 注入日志；Chromium harness 新增 #34（Cordis 转发、render start/ready/error、export.ready 与源码/SVG 脱敏）并更新 #20 的降级日志断言，完整套件 33/33 零失败，三条人工项仍为 pending。（`test/logger.test.mjs`、`qa/harness/run.mjs`、`qa/harness/shell.html`、`qa/cases.json`）
- 2026-12-16 · **回归用例 104 → 117。** 新增覆盖：`init`/`initialize`/无冒号、BOM/前导空行/frontmatter flow map 的治理键剥离；`:not(renderId)` 作用域、非法 `renderId`、带点 id 的 `<use>` 循环、未列出的 `fe*` 元素；并发缓存读取去重与 `sweep` 复用总量；`dropBackground` 通知与 `reset` 立即释放槽位；后台任务被丢弃后预渲染继续、过期 job 结果不注入不缓存、`rerenderAll` 跳过离屏卡片。（`test/fence.test.mjs`、`test/sanitize.test.mjs`、`test/queue.test.mjs`、`test/cache.test.mjs`、`test/scan-maps.test.mjs`）
- 2026-12-16 · **回归用例 117 → 122。** 新增 `test/layout-hints.test.mjs` 覆盖自动纵排提示、手动横排 pin 与非旋转源码；sanitize 测试新增模板命中不重复解析、字符串变化重新消毒；cache 测试新增 L2 命中只写紧凑 meta 记录且不改 SVG 记录；全屏控件测试的 fit 次数断言更新为“下一帧一次”，对应删除同步 fit。（`test/layout-hints.test.mjs`、`test/sanitize.test.mjs`、`test/cache.test.mjs`、`test/fullscreen-controls.test.mjs`）
- 2026-12-16 · **回归用例 122 → 131。** 新增 `test/render-config.test.mjs` 覆盖全量 configToken、flowchart 实际字体与 `PIPELINE_VERSION` 入键；cache 新增字体就绪延迟写入与 L2 过期即删；queue 新增 dispose 不重建引擎且不再产出结果；fullscreen 新增暂停/恢复卡片控制器与 error 关闭 overlay；scan 新增 childList 插入/移除节点回溯所属代码块。浏览器验收侧对齐过时契约：#1/#4b/#5 按当前常驻工具行与两个文字按钮更新断言，#30 改测 `.mms-vp` 预留高度，#32/#33 改为取 `.mms-stage > svg`（原来取到工具栏图标，并非子图渲染回归），#13 改按完整缓存 key 定位记录（记录不再存 `source`），并同步 `cases.json`；完整 harness 32/32 零失败，#11/#18/#24 三条人工项仍为 pending，`acceptance --check` 通过，`--gate` 仅剩人工回滚演练 #18。（`qa/harness/run.mjs`、`qa/cases.json` 为本地验收通道，按仓库约定不入库）

## 0.3.2 - 2026-12-15

这一版改的是全屏预览的外壳：它不再是带暗色遮罩和圆角的居中模态框，而是从 DSH 标题栏下沿铺满整个窗口；画布随窗口尺寸自动重新适应并居中，右上角继续保留纵排/配色、缩放、导出和退出等悬浮控件。README 中英文同步更新全屏说明与三张全屏截图，新增 CSS 布局契约测试，`npm test` 共 104 条全部通过。0.3.2 已通过 tag `v0.3.2` 的 GitHub Actions 发布到 npm（run `49566010734`，Trusted Publishing + provenance）。

### 变更

- 2026-12-15 · **全屏预览改为铺满标题栏以下的整个窗口。** 去掉居中模态框的 `92vw × 88vh` 尺寸、暗色模糊遮罩、外边框与圆角，浮层从宿主标题栏下沿一直铺到窗口四边；Windows 沿用 `--dsh-windows-titlebar-height` 精确让出标题栏，原生全屏时回到顶边，macOS 非全屏沿用 `--dsh-frame-top-clearance` 为交通灯条留位。画布高度随剩余空间伸缩，仍由 ResizeObserver 在窗口缩放时重新适应并居中；右上悬浮工具栏保留纵排/配色、放大缩小、百分比输入、重置、导出与退出全屏按钮。（`src/client/styles.js`、`src/client/viewer.js`）

### 测试

- 2026-12-15 · 新增 `test/fullscreen-layout.test.mjs`，钉住满幅外壳、零边框零圆角、Windows/macOS 标题栏让位规则与悬浮工具栏的指针/焦点可达性。`npm test` 102 → 104 条全部通过；本地 Chromium 探针验证了 1280×900 与 900×640 下浮层贴合标题栏下沿、画布铺满、窗口缩小时宽图重新缩放并居中，以及缩放和退出按钮生效。

### 文档

- 2026-12-15 · README 中英文补充全屏铺满标题栏以下区域、自适应与控件保留的说明，更新测试数量与覆盖范围；重截 `fullscreen.png`、`fullscreen-vertical.png`、`fullscreen-colors-off.png`，新截图展示标题栏保留、画布满幅的无边框预览。（`README.md`、`README.en.md`、`docs/screenshots/`）

## 0.3.1 - 2026-12-15

这一版把卡片里的自动配色与纵排/横排切换带进了全屏视图。全屏工具栏左侧出现与卡片同款的文字按钮，两处共用状态：切方向会重排并重新适应画布，切配色不重置缩放，退出后卡片保持相同方向和配色。README 中英文补充了按钮状态说明、纵排与关闭配色两张新截图，以及本地测试运行方法和覆盖范围。0.3.1 已通过 tag `v0.3.1` 的 GitHub Actions 发布到 npm（run `49459677914`，Trusted Publishing + provenance）。

### 新增

- 2026-12-15 · **全屏视图也能切换自动配色与纵排/横排。** 全屏工具栏复用卡片的 `mms-layout` / `mms-colors` 按钮，直接调用卡片同一套切换动作并订阅其状态；方向切换重排后，全屏替换为最新 SVG 并重新适应页面，配色切换不触发重新适应，退出全屏后卡片保持相同方向和配色。非流程图仍隐藏配色按钮，不能旋转的图仍隐藏方向按钮；Tab 焦点循环跳过隐藏或禁用控件，配色刷新读取卡片当前显示的 SVG，卡片 pending/error 时标签与画面也不脱节。新增 `test/fullscreen-controls.test.mjs` 钉住按钮状态、SVG 刷新、焦点循环与销毁清理，README 同步补充全屏能力。（`src/client/card.js`、`src/client/viewer.js`、`test/fullscreen-controls.test.mjs`、`README.md`、`README.en.md`、`docs/screenshots/fullscreen.png`）

### 文档

- 2026-12-15 · **README 双语补全全屏视图的开关说明、状态截图与测试指南。** 功能段写清全屏工具栏的两个文字按钮及其状态：方向按钮在「切换纵排 / 恢复横排」间变化，配色按钮在「自动配色 ✓ / 自动配色」间变化；说明两处共用状态、退出保持、配色不重置缩放，以及不支持的图隐藏对应按钮。效果预览保留横排全屏图，并新增 `fullscreen-vertical.png` 与 `fullscreen-colors-off.png` 展示纵排和关闭配色后的界面。新增「测试」章节，记录 `npm test` 当前 102 条用例、运行命令与 `test/fullscreen-controls.test.mjs` 的覆盖范围；`AGENTS.md` §5 同步允许 README 放测试说明。截图由真实 Chromium 探针从最终构建生成。顺手把误留在 `[未发布]` 的 OIDC 发布记录归回 0.3.0，时间线导语不再指向已不存在的 `[未发布]`。（`README.md`、`README.en.md`、`AGENTS.md`、`docs/screenshots/fullscreen-vertical.png`、`docs/screenshots/fullscreen-colors-off.png`、`docs/screenshots/fullscreen.png`）

## 0.3.0 - 2026-12-14

这一版改的是**卡片本身**。聊天栏约 640px 宽时，长横图按宽度缩放后字太小；换纵排后，原先受 42vh 限制的画布又会裁掉首尾节点。现在卡片按缩放后的图高展开、最高 70% 视口，更长的图在卡片内纵向滚动；工具栏从画布上移到画布上方；简单的横向流程图过宽时自动纵排；流程图按中英文标签、出入度、判定菱形和子图分组配色，深浅两套色板、单图可关。重截 README 截图时还抓到一个自己引入的缺陷：配色阶段给文字加的字重会把长标签的末字挤出 mermaid 预先量好的框。

### 新增

- 2026-12-13 · `card.js` 和 `scan.js` 为窄栏中的长横图提供自动纵排和手动恢复。按节点语义、连接和分组配色，支持深浅主题和单图关闭，方便区分分支。

### 变更

- 2026-12-14 · **发布从长期 `NPM_TOKEN` 切到 npm Trusted Publishing（OIDC）。** 账号开了「发布需 2FA」后，仓库 secret 里那个 token 连试 5 次都是 `EOTP`（`This operation requires a one-time password`）；npm 登录时自己也提示「绕过 2FA 的 token 正在被限制用于直接发布」。workflow 改为 `id-token: write`、去掉 `NODE_AUTH_TOKEN` 与 setup-node 的 `registry-url`（留着一个 `_authToken=${NODE_AUTH_TOKEN}` 占位会让 npm 报错）、发布加 `--provenance`，并把 npm 升到支持 OIDC 的版本。npm 侧需在包的 Trusted publishers 里绑定 `Hankai233/dsh-mermaid-studio` + `npm-publish.yml`；绑定后 `NPM_TOKEN` secret 可以删掉。已绑定；0.3.0 即经此路径发布（run `49315624444`，带 SLSA provenance）。（`.github/workflows/npm-publish.yml`）（`d5364e6`）
- 2026-12-13 · `viewport.js` 按缩放后的图高设置卡片高度，`styles.js` 将工具栏移出画布，避免首尾节点被裁剪或遮挡。同步双语说明并补充布局、分类和对比度测试。
- 2026-12-14 · **卡片高度封顶 70% 视口，超出部分改为卡片内纵向滚动。** 内联布局原先只有 8160px 兜底，一张纵排流程图能把卡片撑到比屏幕高好几倍；`overflow:hidden` 又连滚动条都没有，读者只能靠拖拽找首尾。现在 `inlineLayout()` 返回 `clipped` / `scrollHeight`，`fit()` 在裁切时把画布置顶、写一个 1px 占位元素撑出可滚动高度，纵向滚动交给原生。窗口高度读不到（无 DOM 的单元测试）时退回原行为，纯函数测试因此不需要浏览器。上限进 `CONFIG.INLINE_MAX_VH` / `INLINE_MIN_PX`。（`src/client/viewport.js`、`src/client/styles.js`、`src/client/config.js`、`README.md`、`README.en.md`）（`141a424`）
- 2026-12-14 · **收掉工具栏常驻之后留下的死代码与隐式状态。** `.mms-card:hover .mms-float` 在工具栏改常驻后不再产生任何效果（`.mms-card > .mms-float` 那条已覆盖），删掉；基类 `.mms-float` 仍留给全屏 overlay 的浮条。`paintFlow` 里两处 `hints.classes.has('default')` 是死条件 —— `classes` 只装 `classDef` 名，没写 `classDef` 时不含 `'default'`，写了 `classDef default` 时 `authored()` 已经先拦下。`state` 补上 `vertical` / `manualLayout` / `canRotate` / `originalSize` 四个隐式字段，状态形状回到一处可读。`render.js` 的流程图字体栈提成 `FLOWCHART_FONT`，并写清它为什么不进缓存签名（签名看不到源码；`flowchart=…` 标记已经区分了输出，宿主换字体最多多渲一次）。（`src/client/card.js`、`src/client/styles.js`、`src/client/render.js`）（`7fbf737`）

### 修复

- 2026-11-14 · **清掉身份事故的残留，四处一起收。** ① 文档里不再写那个错误身份的字面值，只写清规则的成败：规则该记的是「不许用 `-c` 临时覆盖身份」，那个假地址留在文档里除了散布它没有任何作用。② `0.2.2` 的记录里引用了 4 个旧提交号：强推后它们已不在任何分支上，但 GitHub **仍能按 SHA 取到**（不可达对象不会立即回收），写进记录既指不到历史、又给那个错误身份多留一处入口 —— 改成描述换号这件事本身，不再指名旧号。③ 本机 reflog 与不可达对象仍留着那 4 个旧提交（`git log --reflog` 还查得到），已 `reflog expire --expire=now --all` + `gc --prune=now` 清掉，本机任何 git 视图都不会再显示那个作者。④ 需要留档的真实状态：那 4 个提交在 GitHub 上是**不可达但仍可取到**的对象，且被归到真实账号 `hanka`（显示名 Hanna Seweryn），所以仓库侧栏的 Contributors 仍会显示 2 个人 —— 默认分支、`/graphs/contributors`、`contributors` API 都只有 1 个（Hankai233）。客户端无法回收这些对象，彻底清除只能请 GitHub Support 处理（或等其内部 GC，不保证）。**教训**：`git fetch origin <sha>` 失败不代表对象在 GitHub 上不存在，那个判断是错的，正确做法是查 `repos/{owner}/{repo}/commits/{sha}`。（`AGENTS.md`、`docs/CHANGELOG.md`）（`a9edbfa`）
- 2026-12-14 · **子图配色不再一律灰。** `paintFlow` 拿源码里的子图 id 去查簇的分组，但 mermaid 生成的簇 `id` 是 `<diagramId>-<子图id>`（节点那边早就剥了前缀，簇这边漏了），于是 `groups.get()` 恒不命中，所有簇都落到 `aux`，README 里「按分组配色」实际不成立；`style` / `class` 写在子图上同理不生效。新增 `bareId()` 统一剥前缀，簇查不到自己的 id 时退到「簇内节点」的语义；两条都用纯函数用例覆盖，不必起浏览器。（`src/client/card.js`、`test/adaptive-flow.test.mjs`）（`141a424`）
- 2026-12-14 · **三处小修。** ① 带 YAML frontmatter 的 `LR` 流程图不再跳过纵排：`verticalSource()` 的正则没有 `m` 标志（它靠 `%%` 分组手工跳过注释行），frontmatter 挡在首行就永远匹配不到；改成先切掉 frontmatter 再改写正文，补了一条用例。② 切向纵排失败、`decide()` 命中负缓存时，`layoutButton` 会一直灰着 —— `disabled` 只在 `showSvg()` 复位，`showError()` 里补一次复位。③ 配色一旦抛错，此前每次注入都会重试并再闪一次「已保留原图配色」；现在用 `colorsBroken` 记住，只有用户再点一次按钮才重试。（`src/client/card.js`、`test/adaptive-flow.test.mjs`）（`7fbf737`）
- 2026-12-14 · **配色不再把标签的最后一个字挤出框。** 配色阶段给节点文字加了 `font-weight:500`，而 mermaid 是按 400 量好框宽的：长标签（例如「消息里的 mermaid 围栏」）正好用满量好的宽度，加粗后多出几像素，`foreignObject` 一裁，末字就没了。重截 README 截图时发现。事后染色只该改颜色，不该改尺寸 —— 去掉了这行，绘制结果与未配色时逐像素同宽。（`src/client/card.js`）（`8834455`）

### 文档

- 2026-12-14 · `AGENTS.md` 第 6 节加例外：合并外部 PR 时保留原作者身份。§6 只约束本仓库自己产生的提交，判断依据是「谁写的这段改动」而不是「谁合的」—— 不为了满足规则去重写别人的提交，否则贡献会从对方账号上抹掉。（`AGENTS.md`）（`141a424`）
- 2026-12-14 · README 的浅色 / 暗色两张卡片截图换成新版界面（工具栏在画布上方、节点带语义配色、卡片按图高收紧），中英两版的图片说明一起改。截图由 `qa/shot.mjs` 在真实 Chromium 里跑 `qa/harness/shell.html` 生成：同一张图的亮暗两张一次成对，省得两张图随着改版慢慢漂移。（`README.md`、`README.en.md`、`docs/screenshots/`）（`8834455`）

## 0.2.2 - 2026-11-14

这一版只做一件事：**多张图不再连着把主线程占满**。串行队列本来只保护 `mermaid.initialize()` 的全局配置，两张图之间没有让出任务，渲染多张时页面整段无法绘制、也无法响应输入（实测 8 张 120 节点的图，2.2 秒里 96% 是连续主线程块，最长 517ms 没有一帧）。现在两张图之间会真正停一下再开下一张，冷却按上一张的实际耗时自适应；等不到的卡片有遮罩和「排队中 / 渲染中」文案。README 的图标挪到标题下方居中，另外这次改动里 agent 写错了提交身份，已重写修正并把规则写进 `AGENTS.md`。

### 文档

- 2026-11-13 · **README 顶部加插件图标（中英双版），用 `<picture>` 跟随深浅主题。** GitHub 支持按 `prefers-color-scheme` 切 `<source>`：深色主题取 `assets/icons/icon-dark.svg`（`#5b7bff`），浅色取 `icon-light.svg`（`#002fa7`）—— 单张透明图在 GitHub 深色底上只有 1.8:1，等于看不见；`<img>` 保留作降级，npm 这类不解析 `<picture>` 的渲染器仍会显示浅色版。图标与插件页那张 64 网格的 `icon.svg` 同源，只是走 1024 的矢量版。（`README.md`、`README.en.md`）
- 2026-11-14 · **图标从标题上挪到标题下并居中。** 压在标题上面时，仓库页第一眼是一片空白加一张小图，标题被推到下面；改成「标题 → 居中图标 → 一句话简介」，`<p align="center">` 包住 `<picture>`，深浅两套的降级路径不变。（`README.md`、`README.en.md`）（`02353ff`）
- 2026-11-14 · **提交身份修正为 `KaiHan <hankai233@outlook.com>`，规则写进 `AGENTS.md` 第 6 节。** 本轮改动里 agent 用 `git -c user.name/user.email` 临时覆盖了身份，写进去的是一个不属于本账号的 `noreply` 地址 —— GitHub 按邮箱归因，那 4 个已推送的提交因此成了未关联作者，贡献也不计。已用 `git filter-branch --env-filter` 重写这 4 个提交（换号后强推，旧号作废），本文件里引用旧号的 7 处一并改成新号；仓库本地 `user.name` / `user.email` 已设成这个身份。（`AGENTS.md`、`docs/CHANGELOG.md`）

### 性能

- 2026-11-14 · **两张图之间让出任务并冷却，冷却值按上一张的实际耗时自适应（下限 32ms、上限 120ms）。** 串行只保证 `mermaid.initialize()` 的全局配置不被两张图抢，并不保证浏览器能画：`finish()` 里直接 `pump()`，下一张渲染接在同一任务后面。`qa/probe-freeze.mjs` 实测「8 张 120 节点图」整批 2219ms 里有 2129ms 是连续主线程块（占 96%），rAF 最长 517ms 没有一帧，长任务之间只有 5~8ms 缝隙。改成任务间冷却后同样 8 张：最长无帧间隔 517→333ms，整批期间画出的帧 26→75，>250ms 的无帧间隔 3→2；代价是整批耗时 2219→3280ms —— 工作总量没变，只是摊开成看得见的 8 步。第一张图不受影响（只在两张之间等），单张图仍然是「要就立刻渲」。（`src/client/queue.js`、`src/client/config.js`）（`becaf82`）
- 2026-11-14 · **冷却不做成一刀切。** 17ms 的小图付 120ms 空转，12 张就从 486ms 变成 1901ms；改成 `clamp(MIN_RENDER_GAP_MS, 上一张耗时, RENDER_COOLDOWN_MS)`（32/32~120）之后同样 12 张是 955ms，期间画出的帧 20→61 —— 快图只付一帧，慢图才用满上限。（`src/client/queue.js`）（`becaf82`）

### 变更

- 2026-11-14 · **待渲染卡片补上遮罩，并区分「排队中 / 渲染中」。** 此前记住了尺寸的卡片在 `data-sized="1"` 下把三根脉冲条藏掉，待渲染就是一个没有任何指示的空框；加了节流之后「等」变成常态，空框更容易被读成坏了。遮罩沿用画布底色，文案走 `::after{content:attr(data-label)}`（状态切换不加 DOM 节点），记住了尺寸的盒子改用横向扫光表示在干活，`prefers-reduced-motion` 下静止。`scan.js` 给前台作业挂 `onStart`，队列真正拿到槽位时才把文案从「排队中」换成「渲染中」—— 加了冷却之后这两个词才真的不是一回事。（`src/client/card.js`、`src/client/styles.js`、`src/client/scan.js`）（`becaf82`）

### 测试

- 2026-11-14 · 队列节流两条用例：相邻两张渲染之间有冷却且第一张不延迟；便宜图只付一帧而不是整个冷却上限。原有两条排序 / 断路器用例显式传 `cooldownMs: 0`，它们验的是顺序不是节奏。（`test/queue.test.mjs`）（`becaf82`）

## 0.2.1 - 2026-11-13

只有 CI 动过：publish 工作流的 `actions/checkout` 与 `actions/setup-node` 从 v4 升到 v5，消掉 0.2.0 那次运行里的 Node 20 弃用告警。插件代码、构建产物与包内容与 0.2.0 一致。

### 变更

- 2026-11-13 · **publish 工作流的 `actions/checkout` 与 `actions/setup-node` 从 v4 升到 v5。** 0.2.0 那次运行带了告警「Node.js 20 is deprecated…forced to run on Node.js 24」—— v4 系列的 action 仍以 Node 20 为目标，靠 runner 强制抬到 24 才跑起来；v5 自身就跑在 Node 24 上，告警随之消失。`node-version` 仍显式钉在 24、构建与测试步骤一字未动，所以这次只动 workflow。（`.github/workflows/npm-publish.yml`）

## 0.2.0 - 2026-11-13

插件页第一次真正显示本包的图标：换成时序线的 64 网格版，并补上 `package.json` 顶层一直缺的 `icon` 字段（没有它，宿主拿不到 `meta.icon`，旧图标从未被任何界面读到）。1024 的深浅双版留在 `assets/icons/` 给 README 与宣发。

### 新增

- 2026-11-13 · **换成时序线图标，并补上 `package.json` 里一直缺的 `icon` 字段 —— 这个字段不在，插件页根本读不到本包的图标。** 宿主插件页（`dsh-client-ui-plugin-manager`）用 `PackageArtwork` 把 `pkg.meta.icon` 当 `<img src>` 渲染：行内 30px、卡片 36px，外面套 `.rowIcon` 的 0.5px 边框；`meta.icon` 由 `package.json` 顶层 `icon` 字段解析（内置插件都这么写，如 `dsh-experimental-inspector` 的 `"icon": "./icon.svg"`），而本包此前只有 `files` 里的 `icon.svg`、没有 `icon` 字段，所以旧图标不会被任何界面读到。新 `icon.svg` 按 64 网格重画：三条生命线 + 一条消息 + 一条虚线回程，线宽 3.5、方框 10（缩到 30px 还剩 1.6px 笔画），并省掉 1024 版的第二枚箭头（30px 下两枚箭头只会糊成一片）；颜色取 `#3d6bff`，白色面上 4.2:1、深色面上 3.8:1 —— `<img>` 渲染拿不到 `currentColor`，旧文件里的 `stroke="currentColor"` 实际会被解析成黑色，所以深浅两个主题只能用一档中间色，而不是继承。`assets/icons/` 另存 1024 的深浅双版（`#002fa7` / `#5b7bff`，透明底）给 README 与宣发用，`files` 加上 `assets`。（`4b7f815`，`icon.svg`、`package.json`、`assets/icons/`）

### 文档

- 2026-11-13 · **README 收窄到 `AGENTS.md` 第 5 节的白名单内容（中英双版）。** 删掉「性能相关的三个机制」「怎么自己判断快慢」两节与英文版的 `Limits` 段：性能数字和调试台账属于本文件与代码注释，放进 README 会让首页变成性能报告；删掉「开发」一节，`npm run build` / `npm test` 的用法在第 2 节和 CI 里已经有约束。部署改成三条路：dsh desktop 输入包名安装（插件页 → 添加插件 → 安装第三方插件 → `@hankai233/dsh-mermaid-studio`）、从源代码构建后按本地目录装、让 Agent 构建安装；装后校验，以及与 `dsh-mermaid-smooth` 的冲突提示，也不进 README，白名单里没有这两项。顺带修掉 Agent 提示里的旧写法 —— 原先让人手改 `profile/package.json` 的 `dsh.profile.bundles`，且那里写的是短名 `dsh-mermaid-studio`，与 `package.json` 的 scoped 包名和第 3 节的注册 ID 不一致；现在改走插件页或 `plugin_manager install_bundle`，两边都对得上。（`ccc05c6`，`README.md`、`README.en.md`）

## 0.1.1 - 2026-11-13

0.1.0 已发布到 npm；0.1.1 是验收审查后的修复版本：三个高危（≥21 个围栏丢图、源码含 `undefined` 不渲染、缓存写路径全库扫）、两个中危（指令剥离爆栈、断路器后无出口）、七个低危 + 一条既有缺陷（中文 subgraph 标题误判）。单元 87 条、真实浏览器 32 条全绿。

### 修复

- 2026-11-11 · **注册 ID 与包名不一致，导致 DSH 启动时报 `web boot: 1 entry did not activate`。** `src/client/register.js` 用的是短名 `dsh-mermaid-studio`，而宿主按 `package.json` 的 `name`（`@hankai233/dsh-mermaid-studio`）建 client 模块行；短名让加载器判定「脚本执行了但没注册」，回退到单包 URL 再执行一遍，第二次 `__ModuleLoader__.load()` 撞上 `duplicate factory registration`，插件拿不到 fiber。改为完整包名并加回归测试。（`fb90bc5`）
- 2026-11-12 · **缓存键把源码里的 `undefined` 误判成哨兵，整图不渲染。** 哨兵判据是子串匹配（`value.indexOf('undefined') >= 0`），而 `src:` 段就是图源码，`A["is x undefined?"]`、叫 `null`/`unknown` 的节点、讲 JS 的图都会命中；异常抛在 `createRecord()` 的 `keyFor()` 里，**卡片还没创建**就被 flush 的 try/catch 吞成一条 stats 记录，用户只看到「这张图就是不渲染」且没有错误卡。改为整值相等（`=== 'undefined' / 'null' / 'unknown'`）：真缺失的字段因为字符串拼接结果恰好是整值仍会被抓住。（`src/client/key.js`）
- 2026-11-12 · **首次出现 ≥21 个围栏时，第 21 个起被静默丢弃、永远停在源码态。** `flush()` 用 `Array.from(candidates).slice(0, BATCH_MAX)` 后直接 `clear()`，超出 20 的候选永久消失；切会话/刷新/恢复长对话正是「root 一次就带满围栏」的形态，而静态历史不再有 mutation 把它们加回来。改为分批消费：从 Set 迭代器每批取 `BATCH_MAX` 个、取出即删（集合严格收缩，天然防死循环），剩余走与 `candidate()` 相同的 idle 调度再排一批；`dropRoot()` 之后该根不再恢复调度。（`src/client/scan.js`）
- 2026-11-12 · **指令剥离的递归把围栏直接逼到 `RangeError`，图永远不渲染。** `stripInitDirectives()` 每遇到一条要保留的 `%%{wrap}%%` 就递归一次尾巴，实测约 5000 条（≈60 KB）即 `Maximum call stack size exceeded`；异常被 `flush()` 捕获成一条 stats 计数，围栏既不出图也不报错。改成单向前进游标 + 一次 O(n) 扫描，栈深变 O(1)：同样输入从「爆栈」变成 0.75 ms，且 2000 条时的输出与旧实现逐字节相同。（`src/client/fence.js`）
- 2026-11-12 · **断路器打开后新卡片的骨架一直转，没有任何出口。** `pump()` 在 `breakerOpen` 时直接 return，但 `push()` 仍把 job 推进 `pending`；之后建的卡片 `resetButton.hidden` 初始为 true，只有 `showError()` 才会显示，于是既无超时、也无错误卡、也无重置按钮，`pending` 还随滚动持续增长。改为打开时立即结算：走原有 `onOutcome` 通道发 `timeout`（带 `breaker: true`）而非 `error` —— `error` 会写 `NEGATIVE_TTL_MS` 负缓存，`reset()` 之后那张卡还要被「5 分钟内不自动重试」卡住，恢复不干净；`timeout` 不写负缓存，而重置按钮的显示条件恰好是 `isBreakerOpen()`。（`src/client/queue.js`）
- 2026-11-12 · **松开鼠标后不按键移动也在平移图表。** `setPointerCapture` 失败被 try/catch 吞掉，而 `onPointerMove` 从不检查 `event.buttons`；捕获失败时在卡片外松手，`pointerup` 根本到不了本元素，`drag` 就一直非 null，直到下一次 `pointerdown`。补 `buttons === 0` 视为释放（`pointerType: 'touch'` 排除，避免把触摸拖拽误判成松开），并在捕获失败时挂一个 window 级一次性 `pointerup`/`pointercancel` 兜住「松手后再没有 move」的残留。（`src/client/viewport.js`）
- 2026-11-12 · **切换主题时旧图和新骨架叠在一起闪一下。** `decide()` 无条件 `card.showPending()`，而 `showPending()` 只翻 `data-mms-state`、不清 stage，骨架是覆盖层 —— 旧 SVG 还在，两者同时可见。改为按「**同一份源码**」判断（不是同一个 key：换主题时 key 变、source 不变），同源时保留旧图，新 SVG 落地直接被 `inject` 换掉。（`src/client/scan.js`）
- 2026-11-12 · **L1 里命中但不可用的记录被刷新成最新，永不淘汰。** L1 命中会把记录提到 LRU 尾部，而 `get()` 发现 `isUsable()` 为 false 时直接掉头去查 L2，那条过期/旧 schema 的记录从此稳坐最新位、占着坑。改为不可用即从 L1 删除（同时扣减字节计数），L2 照旧查（别的标签页可能写了可用副本）。（`src/client/cache.js`）
- 2026-11-12 · **两处只增不减的 Map。** 后台预渲染去重表 `bgAttempted` 每个不同源码留一个键、只在 dispose 清空；失败负缓存 `app.negative` 的 TTL 只在**读**时判断，条目永不删除。前者改为插入序 Map + 上限 400（按溢出量淘汰最旧，不清空 —— 清空会让所有离屏图立刻重排一遍，正是这道闸门要防的 burst）；后者改为写时清扫过期 + 上限 200（仍超限则丢最旧写入，方向只会让某张图**提前**可重试，不会变死路）。（`src/client/scan.js`）
- 2026-11-13 · **中文 subgraph 标题会让整张图变成错误卡（既有缺陷，不是本轮改动引入）。** mermaid 用 subgraph 的标题拼 cluster 的 id（`subgraph 分组甲` → `id="mms-b-1-1-分组甲"`），而 `sanitize.js` 的 `ID_VALUE` 只放行 ASCII，于是 `attrValueAllowed('id', …)` 判为 `unsafe value for id`，整张图被 `blocked` 成「渲染结果包含被阻止的内容」。节点与边标签走的是文本、不走 id，所以这个坑一直没暴露 —— 直到真实浏览器第一次渲染带中文 subgraph 的流程图。id 是文档内的名字，不能发起请求也不能执行脚本，收紧到 ASCII 换不来任何安全性，只会误杀；改为放行 Unicode 区段（`\u00A0-\uFFFF`），仍然拒绝空白、引号、`<>`、`#`、括号、反斜杠等可能冲出属性或选择器的字符。（`src/client/sanitize.js`）

### 性能

- 2026-11-12 · **`__mmsStats` 增加耗时台账。** 渲染耗时进环形缓冲（窗口 20），暴露 `renderLastMs` / `renderP50` / `renderP95` 与当次源码行数、字符数；`PerformanceObserver` 收整页 longtask，按队列记录的渲染窗口分出 `longTaskCount` 与 `longTaskRenderCount`。没有它，发布后每一次「很慢」的反馈都无法裁决。（`3802789`，`src/client/stats.js`、`src/client/queue.js`、`src/client/index.js`）
- 2026-11-12 · **缓存写入加字体守卫。** `document.fonts.status !== 'loaded'` 时跳过 L1/L2 写入：缓存记录会把量算尺寸冻结 30 天，字体未就绪时存进去的错几何无法自愈。平台没有 FontFaceSet 时视为就绪，不得因此关掉缓存。（`3802789`，`src/client/cache.js`，计数 `cacheSkipFont`）
- 2026-11-12 · **骨架预留尺寸，消除「空盒子 → 窜出大图」。** 新增 chunk `src/client/sizes.js`：按缓存键同步读 localStorage 尺寸备忘（上限 200 条、按龄剪枝），建卡即占住高度；无记录时按源码行数猜 96–420 px。读不到就猜，永不阻塞渲染。（`3802789`，`src/client/sizes.js`、`src/client/card.js`、`src/client/scan.js`）
- 2026-11-12 · **受控预渲染：把 ~240 ms 主线程阻塞从滚动时刻移走。** 视口外、源码稳定 ≥600 ms 的围栏在「用户停手 ≥1 s + 空闲」时提前渲染并写缓存。闸门是主体：仅 `cacheEnabled`、仅已发生至少一次手势之后（加载期保持零长任务）、标签页可见、队列空、一次一个；前台渲染插到后台任务之前并丢弃排队后台任务；后台失败不写负缓存、不弹错误卡、不计入熔断。（`3802789`，`src/client/scan.js`、`src/client/queue.js`、`src/client/index.js`、`src/client/config.js`）
- 2026-11-12 · **缓存写入不再每次都 `getAll()` 全库：字节总量改为增量记账。** 原来 `put()` 之后必跑 `enforceCapacity()`，而它用 `store.getAll()` 把整个 L2 反序列化进堆；缓存越满，每张图落盘越卡，卡顿正好落在「渲染完成」的尾部。现在打开库后惰性初始化一次总量，`put` 只做一次按键 `get` 拿旧尺寸（仅覆盖写需要差值），删除/淘汰扣减，**只有总量超过 cap 才允许一次全库扫描**，且该扫描兼作校准（把总量重算为快照精确值）；`dropDatabase()` 让计数器失效，配额重试分支保持原有行为。（`src/client/cache.js`）
- 2026-11-12 · **L1 内存缓存只按条数裁剪，不按字节 —— 真正的 OOM 源。** `L1_MAX = 50` 但每条记录随身带完整 SVG，50 张 1–2 MB 的图约 100 MB 常驻堆，而 `CACHE_MAX_MB = 32` 只管 L2，L1 完全没有反压。改为加字节预算（取 L2 cap 的一半，16 MB），覆盖写先扣旧值再加新值（否则同一张图反复渲染会把计数器顶爆），超预算按 LRU 从尾部淘汰；单条大于整条预算的记录不留在 L1（L2 仍有，下次是慢命中而非未命中）。（`src/client/cache.js`）
- 2026-11-12 · **每建一张卡就扫一遍 origin 的 localStorage 键。** `set()` 末尾用 `keys().length > max` 判断是否剪枝，而 `keys()` 要 `Object.keys(localStorage)` 过滤出本插件的行 —— localStorage 是整个 origin 共享的，宿主和别的插件可能有上千个键，而 localStorage 是同步阻塞的。改为进程内计数（首次成功写入扫一次，之后 O(1) 增减），每 32 次写入重新计数一次以纠正别的标签页造成的漂移；写入抛 quota 错时立即剪枝并重试一次。上限 200 仍然强制，`size()` 变 O(1)。（`src/client/sizes.js`）
- 2026-11-12 · **超长围栏在「判定超长」之前先被完整解析了一遍。** `parseFence()` 先 `stripGovernanceKeys(raw)`（内部走指令剥离，O(n·k) 且含每指令切片重拼），之后才计算 `overLong` —— 一个 200 KB 的「误贴进 ```mermaid 围栏的日志」会先被完整啃一遍再被丢弃。改为按 `raw.length` 先做廉价闸门，超长直接返回 `overLong` 短路，不做剥离与归一化。（`src/client/fence.js`）

### 变更

- 2026-11-12 · **删除 `baseConfig` 里从未生效的 `htmlLabels` 参数。** 它被接收但从未写入配置，也不在缓存键里，注释却称 per-call；不翻成 `false` 是因为插入布局实测只差约 0.5 ms，却会改变标签换行与裁剪。（`3802789`，`src/client/render.js`）
- 2026-11-12 · **收窄 sanitize 白名单里的定位类 CSS，并补上资源上限。** 白名单放行 `position/top/left/z-index/background`，因此 foreignObject 里一个 `position:fixed;inset:0;z-index:2147483647` 的面板理论上能盖住宿主 UI（图内容来自助手输出）。现在之所以打不穿，全靠 `.mms-card{overflow:hidden}` + `.mms-vp/.mms-stage` 的 `contain:paint` 兜着 —— 这是一条只差一行的防线。**没有删属性**（mermaid 的 htmlLabels 依赖 `position:absolute/relative` 排版），只收紧取值：`position` 只允许 `static/relative/absolute`，`z-index` 限 ±100（定 100 而非 10，是因为 mermaid 11.17.2 自己的主题 CSS 就发 `z-index:100`，定小会静默吃掉真实声明；其 dist 里 `position:fixed/sticky` 出现 0 次）。同时新增单属性值 100k 上限与 `<style>` 文本 200k 上限（走 `blocked` 拒绝，绝不截断 —— 截断 `d`/CSS 会产出语法残缺的 SVG），并删除不可达的 `styleValueSafe()`（`style` 属性在 `attrValueAllowed` 之前就被 `filterInlineStyle` 分支 `continue` 掉了，留着只会误导下一个改这里的人）。（`src/client/sanitize.js`）

### 文档

- 2026-11-12 · **建立本文件与 `AGENTS.md`：把「每次改动都要留一条记录」变成仓库约定**，并补上此前两条历史（注册 ID 修复、首版 P0 性能项）。README（中/英）加一行指向本文件。（`docs/CHANGELOG.md`、`AGENTS.md`）
- 2026-11-12 · README（中/英）补「三个性能机制」与「怎么自己判断快慢」，并把过时的「单张 50–90 ms」换成实测数字：120 节点/103 边约 230 ms，小图 10 ms 级，引擎首次求值另付约 180 ms。（`3802789`）
- 2026-11-12 · **CHANGELOG 加时间线：每条记录带日期，新增「时间线」一节按日期正序看完整脉络。** 分类只能看出「改了什么」，看不出先后 —— 哪几件事是同一轮试出来的、哪些隔了一天才补的，只有时间线能回答。同一条规矩写进 `AGENTS.md` 第 1 节。（`docs/CHANGELOG.md`、`AGENTS.md`）

### 测试

- 2026-11-12 · 新增 `test/stats.test.mjs`、`test/sizes.test.mjs`、`test/queue.test.mjs`（13 条）：分位与窗口上界、备忘剪枝与无存储降级、前后台抢占、后台超时不开熔断、字体守卫、耗时入账。
- 2026-11-12 · 新增 `test/key.test.mjs`、`test/cache.test.mjs`、`test/scan.test.mjs`（10 条）：哨兵整值判据（源码含 `undefined`/`null`/`unknown` 仍出 key、缺失字段仍抛）、写路径 `getAll` 调用数不随记录数增长（40 次 put 仅 1 次）且覆盖写不涨总量、超 cap 的回收仍把库压到 cap 以下、25/45 个候选全部分批建卡与 dispose 后不再建卡。合计 39 条全绿。
- 2026-11-12 · 验收用例新增 case 30（真实 Chromium）：断言「建卡即预留高度」「未发生手势前不预渲染」「视口外被预渲染且不计入 `renderCount`」。原 28 条全绿，合计 29/29。（`3802789`）
- 2026-11-12 · 新增 `test/fence-recursion.test.mjs`、`test/queue-breaker.test.mjs`、`test/cache-l1.test.mjs`、`test/sizes-keys.test.mjs`、`test/sanitize.test.mjs`、`test/scan-maps.test.mjs`、`test/viewport-drag.test.mjs`（47 条，合计 86 条全绿）：6000 条非 init 指令不再爆栈且 2000 条时输出与旧实现逐字节相同；断路器打开后 `push` 的 job 必定被结算、`reset()` 后恢复接单、`releaseSlot()` 会关窗口；40 次 put 的 `getAll` 恒为 1（证明 L1 记账没把上一轮的 L2 增量记账弄回去）、L1 字节总量不超预算、覆盖写不涨总量；1000 次 `set()` 的扫键次数 39（改前 1000）；`position:fixed` 被拒而 `position:absolute` 通过、超长属性与超长 `<style>` 被拒；`bgAttempted` 在 450 个不同 key 下不超过 400 且同 key 不重复预渲染、负缓存写入时清扫过期条目；`buttons === 0` 的 move 不产生平移而真实按住仍按 rAF 合并成每帧一次。**注意 `test/scan-maps.test.mjs` 里 `BG_CAP = 400` 是 `scan.js` `BG_ATTEMPTED_MAX` 的镜像值，改上限要同时改两处。**
- 2026-11-12 · 七份新测试都做了变异验证：把修复逐条注回「改前行为」（去掉有界 cap、去掉负缓存清扫、无条件 `showPending`、删掉 `buttons` 判断），对应断言必须变红 —— 用来排除「测试空转通过」。
- 2026-11-13 · 真实浏览器验收（Chromium + `qa/harness/run.mjs`）首次跑通全量：**32/32 通过（3 条 pending：11 需并装旧插件、18 需真 profile、24 需真实键盘）**。安装 `playwright-core` 用 `--no-save --no-package-lock`，`package.json`/lock 均未改动。
- 2026-11-13 · 新增验收用例 #31（恢复长对话：21 个围栏一次到位，断言全部建卡、每张有键、无错误态）、#32（收窄定位类 CSS 后 subgraph 边界盒与标签仍有非零尺寸、注入树里 `position:fixed/sticky` 为 0、`z-index` 全在 ±100 内）、#33（中文 subgraph 标题的 id 被放行）。三条都用独立 page，因为 #10 会卸载插件，共享页上再无关可观察。
- 2026-11-13 · 修订验收用例 #4 与 #21 的断言：**这两条原来把「旧的有 bug 行为」写成了契约** —— #4 用合成的 `pointermove` 且不带 `buttons`（真实浏览器拖拽必带 `buttons:1`），于是把「松手仍平移」的修复判成失败；#21 断言「剩余项留在队列等待重置」，而那条正是死路本身。改为按新契约断言，并各补一条反向守卫（`buttons=0` 的移动不得平移；熔断挡下的项必须当场结算且 `reset()` 后能恢复接单）。
- 2026-11-13 · 端到端结果：单元 87 条全绿（新增中文 id 用例），浏览器 32 条全绿，`npm run build` 产物 sha256 可复现。
