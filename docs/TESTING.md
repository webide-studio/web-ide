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

| 指标 | 最低阈值 |
| --- | ---: |
| Lines | 80% |
| Functions | 80% |
| Statements | 80% |
| Branches | 75% |

覆盖率范围刻意聚焦路径处理、终端本地化和资源管理器这一核心可测试行为，避免把由浏览器原生 Worker、CodeMirror 或 xterm 驱动的集成细节伪装成 jsdom 单测。新增关键逻辑时，应把对应文件纳入范围并配置可验证的测试边界。

高覆盖率不是目的本身。优先覆盖：

- 成功、失败与边界路径；
- 用户数据丢失风险（删除、重命名、保存、降级）；
- 国际化插值与后备语言；
- 状态机转换与异步竞态；
- 可访问的关键用户流程。

## 测试模式

### 纯函数

将不依赖 DOM 或 Worker 的规则放在 `src/utils/`，使用表格驱动用例测试输入规范化、非法输入和边界情况。

### Zustand store

通过 `useIdeStore.getState()` 调用动作，在每个测试前重置测试状态。对 `opfsClient` 进行 mock，验证内存状态、冲突处理、后代路径更新及最后文件保护；不要在单元测试中依赖真实浏览器 OPFS。

### React 集成测试

通过 `render`、`screen` 和 `userEvent` 验证用户流程。优先使用角色、标签和可见文本：

```tsx
const user = userEvent.setup()
await user.click(screen.getByLabelText('New file'))
await user.type(screen.getByRole('textbox'), 'src/Button.tsx')
await user.click(screen.getByRole('button', { name: 'Save' }))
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
