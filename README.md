# Orbit Web IDE

> 一个本地优先、可离线使用的浏览器端 Web IDE。基于 React、TypeScript、CodeMirror 6、xterm.js、Web Worker 与 OPFS 构建。

[English overview](#english-overview) · [快速开始](#快速开始) · [架构](#架构) · [贡献](#贡献)

Orbit Web IDE 将编辑器、文件工作区、浏览器沙盒终端与 PWA 能力组合在一个响应式界面中。项目不会访问宿主机文件系统或执行宿主机命令；工作区数据仅保存在当前浏览器的站点存储空间内。

## 功能

- **本地工作区**：使用 Origin Private File System（OPFS）持久化文件、文件夹及元数据；不支持时自动降级到内存模式。
- **文件管理闭环**：创建、重命名、删除文件和目录；支持嵌套路径、冲突校验及“至少保留一个文件”的保护。
- **二进制资产管理**：上传图片、音频、视频、PDF、字体与通用二进制文件；保留 MIME 类型，支持内置查看、下载、OPFS 持久化和 ZIP 无损导入/导出。
- **CodeMirror 6 编辑器**：动态加载语言包，提供语法高亮、上下文补全、代码片段、语法/JSON 诊断、折叠、搜索、历史记录、括号与 JSX/HTML 标签闭合、行号、行尾空白提示、字号/自动换行偏好和按需格式化。
- **大文件保护**：文件达到 500 KB 时由 Worker 分析，并关闭高成本编辑器扩展以保持交互流畅。
- **浏览器沙盒终端**：基于 xterm.js 与 Web Worker，实现命令历史、动态提示符、命令/参数高亮、Tab 补全、管道和重定向。
- **Worker 项目运行时**：使用 `esbuild-wasm` 在独立 Web Worker 中打包工作区 TypeScript、JSX、CSS 与相对模块，并在隔离 iframe 中运行；构建错误可定位到文件和行列。
- **工作区实时预览**：提供自动刷新、手动刷新、桌面/平板/手机视口、控制台与问题诊断。
- **双端体验**：桌面端可拖拽调整资源管理器、预览和终端尺寸；窄屏下改为适配移动端的覆盖式面板。
- **国际化与 PWA**：界面支持中文和英文；支持安装、离线缓存与新版本提示。
- **按需加载**：编辑器语言、终端、预览和命令面板均采用 `React.lazy` 与 `Suspense` 拆分。
- **本地 Git 与 CI 集成**：浏览器端 Git 支持初始化、暂存、提交、分支和历史；GitHub Actions 面板可在 IDE 内查看工作流运行与任务（jobs）的实时状态、流式查看任务日志（自动清理 ANSI、吸底滚动、失败行高亮定位），运行进行中时自动刷新，令牌仅保留在当前会话。AI Agent 可通过只读工具自主查询 CI 状态、定位失败任务并读取日志摘录辅助修复。
- **Agent 工具接口**：以 JSON Schema 暴露安全的工作区与浏览器沙盒终端工具，支持读取、搜索、写入、精确编辑、移动、删除和受限命令执行，带统一结果、路径边界和写入前置条件；Agent 可维护会话级待办计划并在需要决策时向用户提问。
- **多提供商 AI 与 SOLO 模式**：支持 OpenAI 兼容、Anthropic Messages、Google Gemini 及自定义 API 地址/模型；可在完整 IDE 与沉浸式 SOLO 对话界面之间切换，采用会话级 BYOK，密钥不进入任何持久化存储。
- **AI 流式输出与思考过程**：三大协议均通过 SSE 增量解析实现逐字流式输出；推理模型的思考过程（Anthropic extended thinking、Gemini thought summaries、OpenAI 兼容 `reasoning_content`）被单独捕获并以可折叠的“思考过程”区块渲染。
- **AI 多会话管理**：每个工作区对应一个会话组，组内可创建多个独立会话；会话自动以首条消息命名，支持切换、重命名、删除并持久化到本地存储，切换工作区时自动跟随所属会话组。
- **Agent 审批模式**：安全模式（所有操作需审批）、普通模式（默认；常规编辑自动执行、危险操作需确认）与 YOLO 模式（全部自动执行）可随时切换，选择会被记住。
- **聊天 Markdown 渲染**：AI 回复支持完整 Markdown 与 GFM 扩展（表格、任务列表等），代码块、链接（新标签页安全打开）和思考过程均有配套样式。
- **多工作区**：在顶栏创建、切换、重命名和删除命名工作区；每个工作区拥有独立的 OPFS 存储作用域与会话组，历史数据自动迁移为默认工作区。
- **图标系统**：界面图标统一采用 Phosphor Icons，中英文界面与语义状态色保持一致。

> **重要边界**：终端是受限的浏览器内模拟环境，不是 Bash、PowerShell 或 Node.js 运行时。项目运行时能构建工作区内的 TS/JS/JSX/CSS 与相对模块，并提供一个面向常见示例的轻量 React 风格兼容层；它不是 Vite/Node.js，不能安装 npm 依赖、执行服务端 API、使用 Vite 插件或替代完整 React 生态。

## 快速开始

### 前置条件

- Node.js 20 或更高版本（建议使用当前 LTS）
- npm 10 或更高版本
- 推荐使用支持 OPFS 的现代 Chromium、Firefox 或 Safari 浏览器

```bash
git clone <your-fork-or-repository-url>
cd web-ide
npm ci
npm run dev
```

Vite 会在终端输出本地访问地址。开发服务器通常使用 `http://localhost:5173`。

### 常用命令

| 命令                    | 用途                                   |
| ----------------------- | -------------------------------------- |
| `npm run dev`           | 启动开发服务器                         |
| `npm run build`         | 执行 TypeScript 类型检查并构建生产产物 |
| `npm run preview`       | 本地预览生产构建                       |
| `npm run lint`          | 运行 ESLint                            |
| `npm run format`        | 使用 Prettier 格式化整个代码库         |
| `npm run format:check`  | 只校验格式，不写入                     |
| `npm test`              | 运行 Vitest 测试套件                   |
| `npm run test:watch`    | 以监听模式运行测试                     |
| `npm run test:coverage` | 生成 V8 覆盖率报告                     |

覆盖率 HTML 报告生成在 `coverage/index.html`，构建产物生成在 `dist/`；两者均不应提交到版本库。

## 使用说明

### 工作区与持久化

首次打开时，应用将示例文件写入 OPFS。之后的编辑会延迟保存，按下 <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>S</kbd> 可立即保存。底部状态栏会显示 OPFS 或内存模式，以及保存状态。

顶栏提供多工作区管理：下拉切换、`+` 新建（带独立种子项目）、重命名和删除。每个工作区在 OPFS 中拥有独立的存储作用域，互不干扰；删除最后一个工作区会自动重建默认工作区。在此功能引入前保存的历史数据会自动成为默认工作区，无需迁移。

OPFS 数据按浏览器、站点 Origin 与用户配置文件隔离。清除该站点的浏览器存储、使用隐私窗口，或切换浏览器/设备，都可能使工作区不可用。

资源管理器工具栏提供完整的工作区迁移操作：导入 ZIP、上传资产、导出 ZIP、下载当前文件和恢复示例工作区。图片、音视频、PDF、字体、WASM、压缩包及常见二进制扩展名会以 Base64 与 MIME 元数据作为二进制资产存储；图片、音频、视频和 PDF 可直接查看，其他资产可下载。单次上传的每个资产最大 10 MiB；ZIP 最多包含 1,000 个文件，解压后最大 25 MiB。导入或重置会替换整个工作区，执行前请先导出备份。当前版本仍不提供云同步。

### IDE 与 SOLO 模式

顶部的 `SOLO` 按钮可从 IDE 进入全屏对话体验；SOLO 顶部的“打开 IDE”可随时返回。模式选择会保存在当前浏览器，工作区、已配置的提供商和当前会话不会因切换而丢失。

两个界面共享同一套 AI 会话模型：聊天区顶部的会话栏提供下拉切换、`+` 新建、重命名与删除；每个工作区对应一个会话组，组内会话相互独立。发送首条消息时若无会话会自动创建，并以消息内容自动命名。SOLO 底部的“新建对话”即创建新会话；AI 面板的“清空对话”只清空当前激活的会话。

AI 回复以 Markdown 渲染（支持表格等 GFM 扩展）；推理模型的思考过程会实时流入独立的“思考过程”折叠区块，流式期间保持展开并显示动画，完成后保留供回看。会话内容持久化在本地存储中，刷新页面不丢失；API Key 仍只保留在当前浏览器会话内。详见 [AI 提供商](docs/AI_PROVIDERS.md)。

### 编辑器

编辑器会依据文件扩展名异步加载语言支持，包括 TypeScript/JavaScript、HTML、Angular 模板、CSS、Sass、Less、JSON、Markdown、YAML、Python、SQLite/MySQL/PostgreSQL SQL、XML、Vue、C/C++、Java、Go、Rust、PHP、Jinja、Liquid、Lezer Grammar 和 WebAssembly Text。

常规文件启用语言包提供的补全：JavaScript/TypeScript 支持局部变量、片段和常见浏览器 API；HTML、CSS、Sass、Less 与 SQL 支持对应的标签、属性、关键字和属性/变量建议；JSON 额外执行解析诊断，所有已解析语言还会报告语法树错误。大文件模式会保守关闭这些高成本服务以维持编辑响应。

快捷键包括：

| 快捷键                                                      | 操作                 |
| ----------------------------------------------------------- | -------------------- |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>S</kbd>                 | 保存当前文件         |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>P</kbd> 或 <kbd>K</kbd> | 打开命令面板         |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>/</kbd>                 | 切换注释             |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>]</kbd> / <kbd>[</kbd>  | 增加 / 减少缩进      |
| <kbd>Tab</kbd>                                              | 缩进或使用编辑器补全 |
| <kbd>Shift</kbd> + <kbd>Alt</kbd> + <kbd>F</kbd>            | 格式化当前文档       |

编辑器工具栏支持调整字号、切换自动换行、格式化和保存。字号与换行偏好会保存在当前浏览器；大文件模式会关闭格式化及部分高成本编辑器扩展。格式化基于按需加载的 Prettier，支持 TypeScript/JavaScript、JSON、CSS/SCSS、HTML/SVG、Markdown 和 YAML；不支持或语法无效的文件会显示明确反馈。

### 浏览器沙盒终端

终端提示符显示当前持久化模式、工作目录和保存状态。`↑`/`↓` 浏览历史命令；<kbd>Tab</kbd> 可补全命令、参数、选项及工作区路径。路径根目录映射为 `/web-ide`，`~` 同样指向该根目录。

支持以下内建命令：

| 类别       | 命令                                                                                  |
| ---------- | ------------------------------------------------------------------------------------- |
| 导航与查看 | `help`、`pwd`、`cd`、`ls`、`tree`、`find`、`open`                                     |
| 读取与过滤 | `cat`、`less`、`head`、`tail`、`nl`、`wc`、`grep`、`cut`、`tr`、`sed`、`sort`、`uniq` |
| 文件与目录 | `touch`、`write`、`append`、`cp`、`mv`、`rm`、`mkdir`、`rmdir`、`tee`                 |
| 会话与信息 | `history`、`date`、`storage`、`clear`、`echo`、`printf`                               |

管道 `|` 将前一个命令的标准输出传给下一个命令，例如：

```sh
cat src/App.tsx | grep button | head -n 5
find src | sort | uniq
```

重定向 `>` 覆盖写入，`>>` 追加写入，例如：

```sh
echo hello > notes.txt
printf "one\\ntwo" >> notes.txt
```

命令会直接修改浏览器工作区并走正常持久化流程。`cp`、`mv`、`rm` 和 `find` 可管理二进制资产；`cat`、`less`、`write`、`append`、`tee` 与重定向会拒绝按文本读取或覆盖资产，防止破坏其字节内容。终端不支持网络访问、进程管理、包管理、Shell 脚本、环境变量、权限提升或任意 JavaScript 执行。

### 工作区预览

预览优先使用根目录 `index.html`，找不到时使用工作区中的第一个 HTML 文件。对于 `main`/`index` 的 TS、JS、TSX、JSX 入口，运行时会把完整工作区传给独立 Web Worker；Worker 使用 `esbuild-wasm` 解析相对模块、输出 JavaScript/CSS 包，主线程只负责展示结果。相对引用的二进制资产会被转换为受 CSP 保护的 Data URL，CSS `url()`、HTML 图片/媒体/图标和运行时中的 `import logo from './logo.png'` 均可使用工作区资产。若不存在 HTML 而构建成功，预览会提供含 `#root` 的最小文档。

预览支持在多个 HTML 入口之间切换，入口会传递给 Worker 以构建对应脚本；同时提供桌面/平板/手机视口和 75%/100%/125% 缩放。开启“检查元素”后，点击 iframe 内的元素会在检查器中显示选择器、尺寸、ID、类名和文本摘要，且点击会被预览桥截获而不会触发页面交互。

预览 iframe 使用 `sandbox="allow-scripts"` 与严格 CSP：它不具有父页面同源权限，默认不能加载网络资源。用户可手动开启“联网资源”，此时仅允许 HTTPS 的脚本、样式、图片、字体、媒体与请求，以支持 CDN；关闭开关后会立即恢复离线 CSP。控制台输出、Worker 构建错误、运行时异常、缺失资源与缺少 HTML 入口会显示在预览面板的“控制台”和“问题”中。切换自动刷新可暂停编辑时重载，点击刷新或运行按钮可立即更新。

## 架构

```mermaid
flowchart LR
  UI[React UI / Tailwind] --> Store[Zustand stores]
  Store --> OPFSClient[OPFS client]
  OPFSClient -->|RPC| OPFSWorker[OPFS Web Worker]
  OPFSWorker --> OPFS[(Origin Private File System)]
  UI --> Editor[CodeMirror 6]
  UI --> Terminal[xterm.js]
  Terminal --> TerminalClient[Sandbox client]
  TerminalClient -->|RPC| TerminalWorker[Terminal Web Worker]
  TerminalWorker --> Store
  UI --> RuntimeClient[Project runtime client]
  RuntimeClient -->|RPC| RuntimeWorker[esbuild Web Worker]
  RuntimeWorker --> Preview[Sandboxed iframe]
  UI --> AgentLoop[AI agent loop]
  AgentLoop --> ToolRegistry[Agent tool registry]
  ToolRegistry --> GitHubTools[GitHub Actions tools]
  AgentLoop --> ProtocolRegistry[AI protocol registry]
  ProtocolRegistry --> Providers[OpenAI / Anthropic / Gemini SSE]
  UI --> I18n[i18next]
  PWA[Workbox service worker] --> UI
```

更完整的模块职责、数据流、持久化格式和性能策略参见 [架构文档](docs/ARCHITECTURE.md)。终端语法、命令语义与限制参见 [终端文档](docs/TERMINAL.md)。
GitHub 端到端交付集成的安全边界与演进计划参见 [GitHub 集成路线](docs/GITHUB_INTEGRATION.md)。
Agent 工具协议、调用方式与安全保护参见 [Agent 工具接口](docs/AGENT_TOOLS.md)。
AI 提供商协议、配置方式与 BYOK 安全边界参见 [AI 提供商](docs/AI_PROVIDERS.md)。
测试策略、覆盖率门槛与手工冒烟清单参见 [测试指南](docs/TESTING.md)。

## 项目结构

```text
src/
├── components/       # IDE、终端、PWA、AI 聊天与提问卡片等共享组件
├── data/             # 初始工作区与预览数据
├── i18n/             # UI 与终端消息翻译
├── services/
│   ├── agent/        # Agent 工具模块注册中心（工作区/终端/GitHub/交互）
│   ├── ai/           # AI 协议模块注册中心（OpenAI 兼容/Anthropic/Gemini + 通用循环）
│   ├── *Client.ts    # Worker RPC 类型化客户端代理（OPFS/终端沙盒/esbuild 构建）
│   └── browserGit*   # 浏览器端 Git 封装
├── stores/
│   ├── ide/          # IDE 状态（按 slice 组合：文档/工作区/界面/Git + 保存队列）
│   └── *.ts          # AI 会话、GitHub 会话连接、Agent 待办等 store
├── types/            # 跨模块领域类型与 Worker RPC 契约（*Rpc.ts）
├── utils/            # 路径、资产编码、日志文本与归档工具
├── workers/          # 统一 RPC 层（rpc.ts）+ OPFS/终端沙盒/项目运行时 Worker
└── test/             # Vitest 测试初始化
docs/                 # 架构、终端、AI、Agent、测试与开源治理文档
.github/              # Issue 与 Pull Request 模板、质量工作流
```

## 质量保障

测试使用 Vitest、jsdom 和 React Testing Library。当前覆盖率门槛为：行、函数、语句不低于 80%，分支不低于 75%。测试策略、范围和本地排错步骤见 [测试指南](docs/TESTING.md)。

代码风格由 Prettier 强制执行（`.ts` 无分号单引号，`.tsx` 分号双引号），ESLint 通过 `eslint-config-prettier` 关闭冲突规则、专注代码质量。仓库启用了 Husky 钩子：每次提交前会对暂存文件自动运行 `eslint --fix` 与 `prettier --write`（由 lint-staged 驱动），因此提交中的文件始终是格式化且通过静态检查的。

提交前请至少运行：

```bash
npm run lint
npm test
npm run build
```

## 贡献

欢迎提交 Bug 报告、改进建议、文档修正和代码贡献。开始前请阅读：

- [贡献指南](CONTRIBUTING.md)
- [行为准则](CODE_OF_CONDUCT.md)
- [安全政策](SECURITY.md)
- [开源发布清单](docs/OPEN_SOURCE_READINESS.md)

请勿在公开 Issue、提交记录、截图或测试夹具中提交密钥、真实个人数据或其他敏感信息。

## 安全与隐私

Orbit Web IDE 的设计目标是浏览器本地运行：应用不自带后端、账户系统、遥测或远程代码执行能力。PWA 会缓存应用资源，字体请求可能被缓存；工作区内容保持在当前站点的浏览器存储中。安全问题请遵循 [SECURITY.md](SECURITY.md) 的私下报告流程。

一般咨询与社区联系请发送至 [contact@webide.site](mailto:contact@webide.site)。

## 许可证

本项目采用 [GNU Affero General Public License v3.0 only](LICENSE)（AGPL-3.0-only）。你可以在该许可证条件下运行、研究、修改和再分发本项目；项目按“现状”提供，不附带保证。

若你修改并通过网络向用户提供本项目或其衍生版本，AGPLv3 第 13 条要求你向这些远程用户提供相应源码的获取方式。部署前请在界面中提供可访问的源码链接，并确保该链接指向与你运行版本对应的源码。详见 [开源发布清单](docs/OPEN_SOURCE_READINESS.md)。

## English overview

Orbit Web IDE is a local-first browser IDE built with React, TypeScript, CodeMirror 6, xterm.js, Web Workers and OPFS. It offers bilingual UI, offline-ready PWA support, responsive panels, file management, an extensible editor, and a **browser-sandboxed command environment**.

The terminal is not a host shell. The preview includes a Worker-backed TS/JS/JSX/CSS workspace runtime, but it is deliberately not a Node/Vite/npm environment or a full React implementation. Workspace data stays in the current browser origin and falls back to memory when OPFS is unavailable. See the Chinese sections above for setup, command reference, architecture and contribution links.
