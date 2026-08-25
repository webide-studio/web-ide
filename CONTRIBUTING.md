# 贡献指南

感谢你愿意改进 Orbit Web IDE。我们希望每个贡献都可复现、可审查，并尊重项目的本地优先与安全边界。

## 开始前

1. 阅读 [README](README.md)、[架构文档](docs/ARCHITECTURE.md) 和 [行为准则](CODE_OF_CONDUCT.md)。
2. 搜索已有 Issue 与 Pull Request，避免重复工作。
3. 对于较大的功能、架构调整、依赖升级或行为变化，先创建 Issue 说明问题、方案和取舍，取得维护者认可后再投入实现。
4. 安全漏洞请不要创建公开 Issue；请遵循 [安全政策](SECURITY.md)。

## 本地开发

```bash
git clone <your-fork-url>
cd web-ide
npm ci
npm run dev
```

创建一个主题明确的分支：

```bash
git switch -c feat/short-description
```

建议的前缀为 `feat/`、`fix/`、`docs/`、`test/`、`refactor/`、`chore/`。提交信息使用简明祈使句，例如 `feat: add terminal path completion`。不强制特定提交规范，但一项提交应只完成一类可独立审查的改动。

## 工程约定

- 使用 TypeScript；除非确有边界适配需要，不使用 `any`。
- 优先编写小型、明确的模块。跨 UI 层共享的领域类型放在 `src/types/`，无副作用工具放在 `src/utils/`。
- UI 组件不得绕开 Zustand 直接写入持久化层；通过 store 的动作保持状态、Worker 与 OPFS 一致。
- Worker 仅传递可结构化克隆的数据，不传递 DOM、函数或 React 状态。
- 用户可见文案必须进入 `src/i18n.ts` 或 `src/i18n/terminalMessages.ts`，同时提供中文与英文；不要新增硬编码文案。
- 终端功能必须维持浏览器沙盒边界，不能把任意代码执行、网络请求或宿主机访问引入 Worker。
- 保持按需加载边界：较重的 UI 或语言支持应优先使用动态 `import()`、`React.lazy` 和 `Suspense`。
- 不要提交 `node_modules/`、`dist/`、`coverage/`、本地存储导出、密钥或个人数据。

## 测试要求

所有行为改动都应携带恰当的测试。

- 纯路径、解析、格式化逻辑：添加 Vitest 单元测试。
- Zustand 动作、持久化降级与状态转换：添加 store 测试，并 mock Worker 客户端边界。
- 用户流程（对话框、选择、错误提示等）：使用 React Testing Library 编写集成测试，以可访问名称和用户行为查询界面。
- 修复缺陷：添加能在修复前失败的回归测试。

提交前运行：

```bash
npm run lint
npm test
npm run test:coverage
npm run build
```

仓库启用了 Husky：每次提交会自动对暂存文件执行 `eslint --fix` 与 `prettier --write`（lint-staged），格式不符的文件会被自动修正后纳入提交。请勿使用 `--no-verify` 绕过；如钩子未激活，运行一次 `npm install` 或 `npx husky`。

覆盖率阈值配置在 `vitest.config.ts`。请提升关键路径覆盖，而不是为了通过检查而排除刚修改的生产代码。

## Pull Request 要求

请使用仓库的 PR 模板，并确保：

- 标题说明用户可感知的结果，而非仅说明实现手段。
- 描述包含问题背景、方案、影响范围、测试证据和关联 Issue。
- UI 改动提供截图或短录屏，并说明桌面与窄屏表现。
- 新增/修改文案已完成中英文翻译。
- 行为、存储格式、终端命令或快捷键改变时，同步更新 README 与 `docs/`。
- 不混入无关格式化、锁文件大范围变更或私有数据。

维护者可能要求拆分过大的 PR、补充测试、调整设计或更新文档。合并前至少需要通过质量检查；具体审查人数由维护者根据风险决定。

## 报告问题与提出功能

- **Bug**：提供可重复的最小步骤、预期/实际结果、浏览器和操作系统版本，以及控制台错误（请先移除敏感信息）。
- **功能**：描述要解决的用户问题、成功标准、替代方案和可能影响的离线/沙盒边界。
- **文档**：指出准确页面、失效内容和建议表述。

感谢你让 Orbit 更可靠、更清晰、更值得信任。
