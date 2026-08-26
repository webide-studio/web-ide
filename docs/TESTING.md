# 测试指南

## 工具链

- **Vitest**：测试运行器与 V8 覆盖率采集。
- **jsdom**：浏览器 API 的轻量测试环境。
- **React Testing Library**：从用户可见行为验证组件与流程。
- **@testing-library/user-event**：模拟点击、输入等交互。

测试文件与生产模块同置，命名为 `*.test.ts` 或 `*.test.tsx`。共享测试初始化位于 `src/test/setup.ts`，负责加载 jest-dom 断言、清理渲染结果和提供 `ResizeObserver` mock。

## 运行测试

```bash
npm test
npm run test:watch
npm run test:coverage
```

最后一个命令会在 `coverage/` 生成终端摘要、JSON 数据和 HTML 报告。该目录是构建产物，应保持未跟踪状态。

## 覆盖率策略

覆盖率配置位于 `vitest.config.ts`，当前对关键模块要求：

| 指标       | 最低阈值 |
| ---------- | -------: |
| Lines      |      80% |
| Functions  |      80% |
| Statements |      80% |
| Branches   |      75% |

测试套件覆盖四个层次：纯函数（路径、资产、日志文本、相对时间）、服务层协议（Agent 工具模块、AI 三协议 SSE 适配、Worker RPC 信封，均通过 mock `fetch`/`Response` 或 FakeWorker 验证）、Zustand store（保存生命周期、审批与提问暂停、竞态守卫）以及用户流程组件（资源管理器、命令面板、SOLO 提问卡片等）。

`coverage.include` 覆盖上述可单测的协议与纯逻辑模块（utils、Worker RPC、GitHub Actions 客户端、Agent 工具模块、AI 协议模块与资源管理器）；由真实浏览器 API 驱动的集成面（OPFS 读写、CodeMirror、xterm、Service Worker）不纳入 jsdom 度量。为新增关键逻辑开启覆盖率时，应把对应文件纳入范围并配置可验证的测试边界。

高覆盖率不是目的本身。优先覆盖：

- 成功、失败与边界路径；
- 用户数据丢失风险（删除、重命名、保存失败）；
- 国际化插值与后备语言；
- 状态机转换与异步竞态；
- 可访问的关键用户流程。

## 测试模式

### 纯函数

将不依赖 DOM 或 Worker 的规则放在 `src/utils/`，使用表格驱动用例测试输入规范化、非法输入和边界情况。

### Zustand store

通过 `useIdeStore.getState()`（位于 `src/stores/ide/`）调用动作，在每个测试前重置相关状态。对 `opfsClient` 进行 mock，验证内存状态、冲突处理、后代路径更新及最后文件保护；不要在单元测试中依赖真实浏览器 OPFS。

### 服务层协议

- **AI 协议适配**：用 `vi.stubGlobal('fetch', …)` 返回 `new Response(sse(...))` 模拟 SSE 流，断言增量解析、工具调用聚合与错误映射（见 `src/services/ai/client.test.ts`）。
- **Worker RPC**：用最小 FakeWorker（捕获 `postMessage`、手动派发 message/error 事件）验证信封形状、结构化错误与 dispose 清理（见 `src/workers/rpc.test.ts`）。
- **注册中心**：验证按名分发、重名检测与未知条目的结构化失败（`registry.test.ts`）。

### React 集成测试

通过 `render`、`screen` 和 `userEvent` 验证用户流程。优先使用角色、标签和可见文本：

```tsx
const user = userEvent.setup();
await user.click(screen.getByLabelText("New file"));
await user.type(screen.getByRole("textbox"), "src/Button.tsx");
await user.click(screen.getByRole("button", { name: "Save" }));
```

避免依赖实现细节（组件内部 state、CSS 类名、数组索引）。确需限定同名操作时，可先定位语义容器后使用 `within` 查询。

## Worker 与浏览器 API

OPFS、Web Worker、Service Worker 和 xterm.js 需要真实浏览器环境才能获得完整置信度。单元/集成测试应 mock 边界并验证协议；发布前需在支持 OPFS 的浏览器中执行手工冒烟测试：

1. 首次启动并刷新，确认工作区仍存在。
2. 创建、重命名、删除嵌套文件夹，刷新后检查状态。
3. 在终端运行 `help`、路径补全、管道和重定向。
4. 断网刷新已访问过的生产构建，验证 PWA 更新与离线提示。
5. 在窄屏和桌面宽屏检查面板开关、尺寸调整和键盘操作。

若项目引入端到端测试，应优先使用真实浏览器并单独准备隔离的 Origin/浏览器配置文件，避免污染开发工作区。

## 提交工作流

仓库启用 Husky 钩子（`npm install` 时通过 `prepare` 脚本自动激活）。pre-commit 会对暂存文件运行 lint-staged：

| 文件类型             | 自动执行                            |
| -------------------- | ----------------------------------- |
| `*.ts` / `*.tsx`     | `eslint --fix` + `prettier --write` |
| `*.css/json/md/html` | `prettier --write`                  |

Prettier 约定：`.ts` 无分号单引号，`.tsx` 分号双引号，行宽 120。ESLint 通过 `eslint-config-prettier` 关闭格式冲突规则。钩子只处理本次暂存的文件；如需一次性统一全库格式，运行 `npm run format` 后单独提交。

手工冒烟测试建议补充多工作区与会话场景：

6. 新建第二个工作区并切换，确认文件树、AI 会话组、预览与 Git 仓库互相隔离。
7. 在 AI 面板新建会话、发送消息并刷新页面，确认会话与流式内容恢复。
8. 切换活动文件、调整面板开合后刷新页面，确认活动文件与面板状态按工作区恢复；删除该工作区后再新建，确认不会恢复旧状态。
