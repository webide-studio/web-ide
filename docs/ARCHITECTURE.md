# 架构说明

## 设计原则

1. **本地优先**：工作区默认驻留在浏览器 OPFS，而非服务器或宿主机。
2. **明确隔离**：持久化、终端计算与项目构建分别位于独立 Web Worker，UI 线程只负责交互与渲染。
3. **OPFS 为硬性前提**：启动时主线程写入/读回探针验证 OPFS 可用性，不可用则渲染全屏拦截页、不挂载应用；重型面板和语言支持按需加载。
4. **可维护性**：组件、状态、服务、Worker、类型和纯工具按职责分层，跨层通信通过显式的类型化边界完成。
5. **安全保守**：终端是有限命令集，不模拟宿主机权限或任意程序运行。

## 模块边界

| 层         | 位置                                          | 责任                                                                         |
| ---------- | --------------------------------------------- | ---------------------------------------------------------------------------- |
| 应用编排   | `src/App.tsx`                                 | 组合面板、快捷键、响应式布局和懒加载边界                                     |
| 组件层     | `src/components/`                             | 可访问的 UI、编辑器宿主、终端宿主、PWA 提示                                  |
| 共享组件   | `src/components/MarkdownMessage.tsx` 等       | AI 聊天 Markdown 渲染、思考过程折叠块、会话切换栏与 Agent 提问卡片           |
| IDE 状态层 | `src/stores/ide/`                             | 按 slice 组合：文档动作、工作区注册表、界面偏好、Git 与保存队列              |
| AI 状态层  | `src/stores/useAiStore.ts`                    | 提供商配置、按工作区分组的会话与消息、Agent 审批模式、流式生命周期           |
| 会话级状态 | `src/stores/useGitHubStore.ts` 等小 store     | GitHub 会话连接、Agent 待办计划等仅存内存的共享状态                          |
| Agent 平台 | `src/services/agent/`                         | 工具模块注册中心：工作区/终端/GitHub/交互工具目录、按名分发与生命周期        |
| AI 协议层  | `src/services/ai/`                            | 协议模块注册中心：三大协议流式适配、通用 Agent 循环与系统提示词              |
| 服务层     | `src/services/`（其余）                       | Worker RPC 类型化客户端代理、OPFS 与浏览器 Git 封装                          |
| Worker 层  | `src/workers/`                                | 统一 RPC 信封（`rpc.ts`）；OPFS 分工作区串行读写、终端命令解释、esbuild 构建 |
| 领域层     | `src/types/`、`src/utils/`                    | 工作区数据模型、路径归一化、文件类型推断，以及各 Worker 的 `*Rpc` 契约       |
| 文案层     | `src/i18n.ts`、`src/i18n/terminalMessages.ts` | 中英文 UI 和终端消息                                                         |

### Worker RPC 标准协议

所有主线程 ↔ Worker 通信统一走 `src/workers/rpc.ts` 的信封协议：请求为 `{ id, method, payload }`，响应为 `{ id, ok, result | error }`。每个能力域在 `src/types/*Rpc.ts` 声明一次契约（方法 → 入参/返回），客户端经 `createRpcClient<契约>()` 获得类型化代理，Worker 侧用 `serveRpc(实现)` 注册处理器——两侧由同一契约编译期校验；未知方法与未捕获异常自动收敛为结构化错误。现有契约：`storageRpc`（OPFS）、`terminalRpc`（终端沙盒）、`runtimeRpc`(esbuild 构建)。新增 Worker 能力时按"声明契约 → serveRpc 实现 → createRpcClient 消费"三步接入即可。

AI Provider 协议层（`src/services/ai/`）与 Agent 工具体系（`src/services/agent/`）采用相同的"标准模块 + 注册中心"模式，扩展方式见 [AI 提供商](AI_PROVIDERS.md) 与 [Agent 工具接口](AGENT_TOOLS.md)。

## 运行时数据流

### 编辑与保存

```mermaid
sequenceDiagram
  participant U as 用户
  participant E as CodeMirror
  participant S as Zustand
  participant C as OPFS client
  participant W as OPFS worker
  participant F as OPFS

  U->>E: 编辑内容
  E->>S: updateActiveFile
  S->>S: 更新内存状态与保存状态
  S->>C: 防抖保存（450 ms）
  C->>W: saveFile 请求
  W->>F: 写文件与 manifest
  W-->>C: 文件分析结果
  C-->>S: 更新分析与 saved 状态
```

保存使用文件级版本号避免旧请求覆盖新状态。OPFS 写入失败不会切换存储模式：状态标记为未保存并在控制台记录错误，等待下一次保存重试。

### 工作区持久化格式

OPFS 根目录中使用 `web-ide-workspace/` 作为命名空间。每个工作区占用一个子目录（作用域）；`default` 作用域直接映射到基础目录，因此多工作区功能引入前保存的数据会自动成为默认工作区：

```text
web-ide-workspace/
├── manifest.json       # 默认工作区的文件元数据与文件夹列表
├── files/
│   └── <file-id>.json  # 每个 WorkspaceFile 的完整 JSON
└── ws-<id>/            # 其他工作区各自的作用域目录
    ├── manifest.json
    └── files/<file-id>.json
```

工作区注册表（名称与激活项）保存在 `localStorage` 的 `web-ide-workspaces` 中；切换工作区时会冲刷未完成的保存定时器并使旧版本号失效，避免跨作用域的迟到写入；水合失败时注册表与激活项会回滚到上一个工作区。

编辑器会话按工作区记录在 `web-ide-session` 中：活动文件 ID 与资源管理器、预览、Git、终端面板的开合状态。选择文件或切换面板时写入，工作区水合、切换时恢复，删除工作区时一并清除。浏览器端 Git 仓库同样按工作区隔离：每个工作区在 LightningFS 命名空间 `web-ide-git` 下拥有独立的 `/workspaces/<workspace-id>` 目录，分支与提交历史互不可见。

`manifest.json` 仅保存文件 ID、名称、路径、类型以及文件夹元数据；文件正文存放在 `files/` 下。文本文件使用 UTF-8 字符串；二进制资产使用 Base64、`encoding: "base64"` 与 `mimeType` 元数据保存，避免把任意字节错误解码为文本。Worker 按解码后的字节数计算大小并将所有写入排入单一 Promise 队列，避免并发修改造成 manifest 丢失更新。旧版仅包含文件数组的 manifest 会被兼容读取。

### AI 会话持久化

AI 会话按工作区分组保存在 `localStorage` 的 `web-ide-ai-sessions`：`{ conversations, activeByWorkspace }`。读取时逐条校验并清洗消息结构，超过 100 个会话按最近更新淘汰；API Key 永不进入该存储。提供商注册表（不含密钥）、代理模式、布局与编辑器偏好分别存放在各自的 `web-ide-*` 键中；API Key 由 `secretStore.ts` 以 AES-GCM 加密封装后写入 OPFS（`web-ide-secrets/`），封装密钥为 IndexedDB（`web-ide-keystore`）中的不可导出 CryptoKey——明文不落盘，读写经单一异步队列串行化并在启动时水合。

导入 ZIP 与恢复示例工作区会调用 `replaceWorkspace`：Worker 先写入完整的新文件集合、删除不再存在的旧文件，再一次性写入新的 manifest，并返回每个文件的分析结果。这个操作同样通过队列串行化，避免逐文件导入时留下旧工作区条目。

### 文件与目录语义

- 路径为相对于工作区的正斜杠路径；`..`、`.`、空片段和空路径会被拒绝。
- 文件和目录共享路径命名空间，不能重名。
- 重命名目录会同步变更其子目录和子文件的路径与名称。
- 删除目录会删除其后代；若将删掉最后一个文件，操作被拒绝。
- 文件类型由扩展名推断为 `tsx`、`css`、`html`、`json` 或 `asset`。常见图像、媒体、字体、PDF、WASM 与归档扩展名是 `asset`；上传器会把任意选择的本地文件作为资产。资产在编辑区使用专用查看器，而不会进入 CodeMirror。
- 单个本地上传资产限制为 10 MiB；ZIP 导入遵循工作区 25 MiB 的总解压限制。这样可避免 Base64/Worker 消息在浏览器内存中造成不可控峰值。

## 编辑器策略

`CodeEditor` 将 CodeMirror 基础扩展与语言支持分开：基础能力立即加载；语言包根据当前文件后缀使用动态 `import()` 载入。常规文件启用补全、搜索、折叠、括号匹配、JSX/HTML 标签闭合和 lint：通用 lint 报告行尾空白与 Lezer 语法错误，JSON 使用 `jsonParseLinter` 提供解析诊断；JavaScript/TypeScript、HTML、CSS、Sass、Less 与 SQL 连接各语言包的上下文补全源，SQL 按扩展名选择 SQLite、MySQL 或 PostgreSQL 方言。大文件（当前阈值 500 KB）关闭这些成本较高的扩展。

这些是完全本地、浏览器内的语言服务，不是 Language Server Protocol。类型跨文件分析、项目级 TypeScript 诊断、ESLint 规则集、重命名符号和跳转到定义仍需要未来接入专门的 Worker/LSP 适配层。

## 终端策略

终端 UI 位于主线程，命令解析和状态变更计算位于 `terminal-sandbox.worker.ts`。终端不会直接操作 OPFS；Worker 返回 `upsertFiles`、`deleteFileIds`、`upsertFolders` 或 `deleteFolderIds` 意图，再由 Zustand 使用与界面文件管理相同的保存路径持久化。

这种设计带来两个关键性质：

- 终端命令不会阻塞 React 渲染或 xterm 输入；
- 所有文件写入都统一经过状态层，避免终端与资源管理器出现两个真相来源。

完整命令说明见 [TERMINAL.md](TERMINAL.md)。

## 性能与加载

- `PreviewPanel`、`CommandPalette`、`CodeEditor` 和 `XtermTerminal` 均通过 `React.lazy`/`Suspense` 分包。
- 语言扩展仅在对应文件被打开时下载。
- 文件内容分析与 OPFS I/O 移出主线程。
- `project-runtime.worker.ts` 使用 `esbuild-wasm` 编译工作区，WASM 与 Worker 独立于主 UI 包；PWA 会预缓存该 WASM 资源以支持离线运行。
- 终端使用 xterm.js 的 `FitAddon` 与 `ResizeObserver` 适应容器尺寸。
- PWA 使用 Workbox 预缓存构建资源，并对字体请求采用运行时缓存。

## 工作区预览

预览面板将工作区文件编译为 `srcDoc`，而不是访问宿主机或启动开发服务器。`ProjectRuntimeClient` 把文件快照发送至 `project-runtime.worker.ts`；后者通过 `esbuild-wasm` 解析工作区内的 TS、JS、JSX、TSX、JSON、CSS 与相对模块，将 IIFE JavaScript 和 CSS 返回。二进制模块以 `export default "data:<mime>;base64,…"` 参与构建；预览层还会重写工作区 CSS `url()` 以及 HTML 图片、媒体、字幕和图标的相对引用为 Data URL。编译/链接错误带文件及行列信息，并显示在问题面板。随后预览层把产物注入受限 iframe，并注入控制台/错误消息桥。iframe 使用 `sandbox="allow-scripts"`，且内联 CSP 默认拒绝网络、外部脚本和外部样式；来自预览的消息必须同时匹配 iframe window 与 `ide-preview` 来源标识才会被 UI 接收。

用户可手动启用“联网资源”开关。启用后，CSP 只允许 HTTPS `connect-src`、脚本、样式、图片、字体与媒体，可加载常见 CDN 资源；它不会授予 iframe 与父页面同源权限，也不会放行 HTTP、宿主机或浏览器特权 API。该许可默认关闭，且只保存在当前预览会话中。

预览可选择任一工作区 HTML 入口，该路径同时传入 `ProjectRuntimeClient`，使对应的模块入口在 Worker 中构建。检查元素模式是单向受控桥：父页面只向当前 iframe window 发送开关消息；iframe 在模式开启时截获点击并仅回传选择器、标签、尺寸、ID、类名与截断文本。这些消息仍需匹配 `event.source` 和 `ide-preview` 标识，不能访问父页面 DOM 或权限。

这是一项受限的浏览器项目运行时，不是完整 JavaScript 生态。它支持相对模块和 `react`、`react-dom/client`、`react/jsx-runtime` 的轻量兼容实现（`useState`、`useEffect`、`useMemo`、`useCallback` 与 JSX），用于常见的单根组件示例。npm 第三方依赖、动态/裸包导入、Vite 插件、服务端 API、Node 内建模块、完整 React 协调/上下文/路由与热更新均不支持，并会产生构建诊断或需要外部构建环境。这样可以在本地优先、安全隔离和产品体积之间维持清晰边界。

当新增功能时，请先评估它是否应处于主包、惰性边界或 Worker 中；不要仅因实现方便而把 CPU 密集型或 I/O 工作放到 React 渲染路径。

## PWA 与国际化

`vite-plugin-pwa` 生成 Service Worker，并以 `prompt` 模式把更新控制权交给 UI。应用缓存不是用户工作区备份：应用资源由 Cache Storage 管理，工作区由 OPFS 管理，两者生命周期不同。

UI 根据 `navigator.language` 默认选择中文或英文，回退语言为英文。所有新增用户可见文本都必须添加双语翻译；终端 Worker 使用独立的 `terminalMessages.ts`，因为 Worker 不直接依赖 React i18n。

## 扩展清单

新增能力时优先选择相应的扩展点：

| 需求            | 首选位置                                                                      |
| --------------- | ----------------------------------------------------------------------------- |
| 新 UI 面板      | `src/components/`，重量较大时建立懒加载边界                                   |
| 工作区动作      | `src/stores/ide/` 对应 slice，同时定义持久化与失败上报语义                    |
| 新终端命令      | `terminal-sandbox.worker.ts` 的 `stage` 与 `terminalMessages.ts`              |
| 新语言支持      | `CodeEditor.tsx` 的 `languageLoaders`                                         |
| 新文件类型      | `workspacePath.ts`、领域类型、图标与编辑器加载器                              |
| 新二进制格式    | `workspaceAsset.ts` 的 MIME/扩展名表，并补充 ZIP、预览和运行时测试            |
| 新翻译文本      | `src/i18n.ts` 或 `terminalMessages.ts` 的双语资源                             |
| 新 AI 协议      | `src/services/ai/providers/` 新模块 + 注册（见 [AI 提供商](AI_PROVIDERS.md)） |
| 新 Agent 工具域 | `src/services/agent/` 新模块 + 注册（见 [Agent 工具接口](AGENT_TOOLS.md)）    |
| 新 Worker 能力  | 声明 `*Rpc` 契约 → `serveRpc` 实现 → `createRpcClient` 消费                   |
| 新 PWA 缓存规则 | `vite.config.ts`，并评估离线、更新与隐私影响                                  |

架构或存储格式的破坏性改动必须先在 Issue 中讨论，并附带迁移策略和回归测试。
