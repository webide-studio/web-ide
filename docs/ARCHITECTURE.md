# 架构说明

## 设计原则

1. **本地优先**：工作区默认驻留在浏览器 OPFS，而非服务器或宿主机。
2. **明确隔离**：持久化、终端计算与项目构建分别位于独立 Web Worker，UI 线程只负责交互与渲染。
3. **渐进增强**：OPFS 不可用时，IDE 仍以内存模式可编辑；重型面板和语言支持按需加载。
4. **可维护性**：组件、状态、服务、Worker、类型和纯工具按职责分层，跨层通信通过显式的类型化边界完成。
5. **安全保守**：终端是有限命令集，不模拟宿主机权限或任意程序运行。

## 模块边界

| 层 | 位置 | 责任 |
| --- | --- | --- |
| 应用编排 | `src/App.tsx` | 组合面板、快捷键、响应式布局和懒加载边界 |
| 组件层 | `src/components/` | 可访问的 UI、编辑器宿主、终端宿主、PWA 提示 |
| 状态层 | `src/stores/useIdeStore.ts` | 工作区状态、文件动作、保存状态、布局偏好及持久化编排 |
| 服务层 | `src/services/` | Worker 生命周期、请求编号、Promise 协议与错误转译 |
| Worker 层 | `src/workers/` | OPFS 串行读写、文件分析、终端命令解释/管道执行，以及工作区模块构建 |
| 领域层 | `src/types/`、`src/utils/` | 工作区数据模型、路径归一化、文件类型推断 |
| 文案层 | `src/i18n.ts`、`src/i18n/terminalMessages.ts` | 中英文 UI 和终端消息 |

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

保存使用文件级版本号避免旧请求覆盖新状态。若 Worker 或 OPFS 调用失败，状态层会进入内存模式并标记为未保存；界面仍可继续编辑。

### 工作区持久化格式

OPFS 根目录中使用 `web-ide-workspace/` 作为命名空间：

```text
web-ide-workspace/
├── manifest.json       # 文件元数据与文件夹列表
└── files/
    └── <file-id>.json  # 每个 WorkspaceFile 的完整 JSON
```

`manifest.json` 仅保存文件 ID、名称、路径、类型以及文件夹元数据；文件正文存放在 `files/` 下。文本文件使用 UTF-8 字符串；二进制资产使用 Base64、`encoding: "base64"` 与 `mimeType` 元数据保存，避免把任意字节错误解码为文本。Worker 按解码后的字节数计算大小并将所有写入排入单一 Promise 队列，避免并发修改造成 manifest 丢失更新。旧版仅包含文件数组的 manifest 会被兼容读取。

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

预览面板将工作区文件编译为 `srcDoc`，而不是访问宿主机或启动开发服务器。`ProjectRuntimeClient` 把文件快照发送至 `project-runtime.worker.ts`；后者通过 `esbuild-wasm` 解析工作区内的 TS、JS、JSX、TSX、JSON、CSS 与相对模块，将 IIFE JavaScript 和 CSS 返回。二进制模块以 `export default "data:<mime>;base64,…"` 参与构建；预览层还会重写工作区 CSS `url()` 以及 HTML 图片、媒体、字幕和图标的相对引用为 Data URL。编译/链接错误带文件及行列信息，并显示在问题面板。随后预览层把产物注入受限 iframe，并注入控制台/错误消息桥。iframe 使用 `sandbox="allow-scripts"`，且内联 CSP 默认拒绝网络、外部脚本和外部样式；来自预览的消息必须同时匹配 iframe window 与 `orbit-preview` 来源标识才会被 UI 接收。

用户可手动启用“联网资源”开关。启用后，CSP 只允许 HTTPS `connect-src`、脚本、样式、图片、字体与媒体，可加载常见 CDN 资源；它不会授予 iframe 与父页面同源权限，也不会放行 HTTP、宿主机或浏览器特权 API。该许可默认关闭，且只保存在当前预览会话中。

预览可选择任一工作区 HTML 入口，该路径同时传入 `ProjectRuntimeClient`，使对应的模块入口在 Worker 中构建。检查元素模式是单向受控桥：父页面只向当前 iframe window 发送开关消息；iframe 在模式开启时截获点击并仅回传选择器、标签、尺寸、ID、类名与截断文本。这些消息仍需匹配 `event.source` 和 `orbit-preview` 标识，不能访问父页面 DOM 或权限。

这是一项受限的浏览器项目运行时，不是完整 JavaScript 生态。它支持相对模块和 `react`、`react-dom/client`、`react/jsx-runtime` 的轻量兼容实现（`useState`、`useEffect`、`useMemo`、`useCallback` 与 JSX），用于常见的单根组件示例。npm 第三方依赖、动态/裸包导入、Vite 插件、服务端 API、Node 内建模块、完整 React 协调/上下文/路由与热更新均不支持，并会产生构建诊断或需要外部构建环境。这样可以在本地优先、安全隔离和产品体积之间维持清晰边界。

当新增功能时，请先评估它是否应处于主包、惰性边界或 Worker 中；不要仅因实现方便而把 CPU 密集型或 I/O 工作放到 React 渲染路径。

## PWA 与国际化

`vite-plugin-pwa` 生成 Service Worker，并以 `prompt` 模式把更新控制权交给 UI。应用缓存不是用户工作区备份：应用资源由 Cache Storage 管理，工作区由 OPFS 管理，两者生命周期不同。

UI 根据 `navigator.language` 默认选择中文或英文，回退语言为英文。所有新增用户可见文本都必须添加双语翻译；终端 Worker 使用独立的 `terminalMessages.ts`，因为 Worker 不直接依赖 React i18n。

## 扩展清单

新增能力时优先选择相应的扩展点：

| 需求 | 首选位置 |
| --- | --- |
| 新 UI 面板 | `src/components/`，重量较大时建立懒加载边界 |
| 工作区动作 | `useIdeStore.ts`，同时定义持久化和失败降级语义 |
| 新终端命令 | `terminal-sandbox.worker.ts` 与 `terminalMessages.ts` |
| 新语言支持 | `CodeEditor.tsx` 的 `languageLoaders` |
| 新文件类型 | `workspacePath.ts`、领域类型、图标与编辑器加载器 |
| 新二进制格式 | `workspaceAsset.ts` 的 MIME/扩展名表，并补充 ZIP、预览和运行时测试 |
| 新翻译文本 | `src/i18n.ts` 或 `terminalMessages.ts` 的双语资源 |
| 新 PWA 缓存规则 | `vite.config.ts`，并评估离线、更新与隐私影响 |

架构或存储格式的破坏性改动必须先在 Issue 中讨论，并附带迁移策略和回归测试。
