# Agent 工具接口

Agent 工具体系位于 `src/services/agent/`，按"标准模块 + 注册中心"组织。每个能力域实现统一的 `AgentToolModule` 接口（见 `src/types/agentTools.ts`）：声明自己的 JSON Schema 工具目录并提供 `execute(name, input)` 入口；`registry.ts` 负责注册、按名称精确分发、重名检测、把未捕获异常收敛为 `internal` 结果，并透传 `dispose()` 生命周期。所有调用返回统一的 `{ ok, data }` 或 `{ ok: false, error: { code, message } }`，不依赖 UI 文案或异常字符串。

```text
src/services/agent/
├── index.ts            # 公共门面：ideAgentTools 目录、createIdeAgentExecutor、依赖装配
├── registry.ts         # createAgentToolRegistry：分发 / 校验 / 错误兜底 / dispose
├── toolkit.ts          # 共享基元：ok/fail、schema 构造器、参数提取、远端错误映射
├── workspaceTools.ts   # 工作区文件工具（闭包持有工作区上下文）
├── terminalTools.ts    # 浏览器沙盒终端（会话保持 cwd，dispose 释放 Worker）
├── githubTools.ts      # GitHub Actions 只读查询（getConnection 惰性取凭据）
└── interactionTools.ts # todo_list 与 ask_user_question（注入 TodoBackend/AskUserHandler）
```

## 可发现工具

| 工具                    | 能力                | 写入保护                                           |
| ----------------------- | ------------------- | -------------------------------------------------- |
| `workspace_list`        | 枚举文件与目录      | 只读                                               |
| `workspace_read_file`   | 分页读取 UTF-8 文件 | 二进制只返回元数据                                 |
| `workspace_search`      | 文字搜索及匹配行    | 只读，结果上限 200                                 |
| `workspace_write_file`  | 新建或完整写入      | 覆盖已有文件必须显式 `overwrite: "true"`           |
| `workspace_edit_file`   | 精确替换文本        | 多匹配需 `replace_all: true`                       |
| `workspace_move_file`   | 移动/重命名文件     | 拒绝目标冲突                                       |
| `workspace_delete_path` | 删除文件或目录      | 非空目录需 `recursive: true`；禁止删除最后一个文件 |

## GitHub Actions 工具

`src/services/agent/githubTools.ts` 将 GitHub Actions 的只读查询能力暴露给 Agent，让模型可以自主检查 CI 状态、定位失败任务并读取日志：

| 工具                     | 能力                                         | 说明                                                                                      |
| ------------------------ | -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `github_actions_runs`    | 列出最近工作流运行（可按分支过滤、限制条数） | 运行 id、名称、编号、分支、事件、状态与结论                                               |
| `github_actions_jobs`    | 列出一次运行的 jobs 及每个 step 的状态与结论 | 用于定位失败的 job / step                                                                 |
| `github_actions_job_log` | 读取某个 job 日志的末尾摘录                  | 自动清理 ANSI 控制序列；默认保留末尾约 1.2 万字符（上限 4 万），失败行以 `##[error]` 标注 |

约定与边界：

- 凭据来自用户在 GitHub Actions 面板完成 OAuth 授权后的会话 Cookie（见 `useGitHubStore`）；Agent 无法读取或修改凭据本身。未连接时返回结构化的 `precondition_failed`，提示先完成授权。
- 所有工具均为只读（非 `destructive`），普通模式下自动执行；安全模式仍需审批。
- 远端错误映射为结构化错误码：`unauthorized`（令牌被拒）、`rate_limited`（速率限制）、`not_found`（仓库或日志不存在/过期）、`remote_error`（网络或 API 失败）、`invalid_input`（参数不合法）。
- 可通过可选 `repository` 参数临时查询其它仓库（如 `owner/name` 或完整 URL），权限仍受所连令牌约束。

## 集成

应用内 AI 已会将 `ideAgentTools`（各模块工具目录的联合）发送给已配置的模型，并在收到调用后经 registry 分发执行：

```ts
import { executeIdeAgentTool } from "./services/agent";

const result = await executeIdeAgentTool("workspace_edit_file", {
  path: "src/App.tsx",
  old_text: "old value",
  new_text: "new value",
});
```

`createIdeAgentExecutor({ askUser })` 为每次请求装配独立运行时（终端 cwd、待办后端、GitHub 连接均按会话读取），任务结束调用 `dispose()`。工作区写入通过 Zustand 的 `replaceWorkspace` 进入现有 OPFS 持久化流程；所有路径都被限制为相对工作区路径。

## 终端工具

`src/services/agent/terminalTools.ts` 将现有终端 Web Worker 作为 Agent 工具暴露：

- `terminal_session` 返回当前沙盒工作目录和能力范围。
- `terminal_execute` 执行一条浏览器沙盒命令，支持原有管道和重定向语法，并将文件变化安全回写工作区。

终端工具不会获得宿主 Shell、Node 进程、包安装、网络、环境变量或任意 JavaScript 执行权限。调用方应在一个任务生命周期内复用同一个 `AgentTerminalSession`，以保留当前目录；任务结束时调用 `dispose()` 释放 Worker。

## 交互工具

`src/services/agent/interactionTools.ts` 提供两个会话级交互工具：

| 工具                | 能力                                                                   | 约束                                                                                  |
| ------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `todo_list`         | 维护并读取 Agent 的待办计划（`pending` / `in_progress` / `completed`） | 传入完整列表即整体替换；省略 `items` 则只读。最多 20 条，单条不超过 500 字符          |
| `ask_user_question` | 暂停执行并向用户提出一个聚焦问题，返回用户的回答                       | 提供 2–5 个选项时用户可一键作答，也允许自由输入；用户跳过时返回 `precondition_failed` |

- 待办列表保存在会话级内存 store（`useTodoStore`），不进入持久化层；IDE 与 SOLO 界面通过提问卡片和待办状态实时展示进度。
- 提问流程复用审批的暂停机制：Agent 循环挂起等待 `resolvePendingQuestion(answer)`；取消生成会以未回答结束该次提问。
- 集成方通过 `runIdeAiAgent` 的 `askUser` 回调注入提问处理；未注入时 `ask_user_question` 返回结构化的 `precondition_failed`。

## 应用内审批

工具执行策略由用户选择的 Agent 模式决定（持久化在本地存储，发送期间切换立即生效）：

| 模式                | 只读工具 | `destructive` 工具 |
| ------------------- | -------- | ------------------ |
| 安全 Safe           | 需审批   | 需审批             |
| 普通 Normal（默认） | 自动执行 | 需审批             |
| YOLO                | 自动执行 | 自动执行           |

需要审批时，Agent 循环暂停，UI 展示工具名称与输入并等待“允许一次”或“拒绝”。拒绝会以结构化的前置条件失败结果返回模型，模型可据此改用只读分析或解释下一步。审批不授予持续权限，也不会绕过工作区的路径、二进制资产、覆盖和最后一个文件保护。

集成方通过 `runIdeAiAgent` 的 `approveTool` 回调注入上述策略；`onStreamDelta` 回调则接收正文与思考过程的流式增量（`{ text?, thinking? }`），供界面实时渲染。

## 如何新增工具模块

1. 在 `src/services/agent/` 新建 `<域>Tools.ts`，用 `toolkit.ts` 的 `str/num/fail/ok` 等基元声明 `AgentToolDefinition[]` 并实现执行逻辑。
2. 导出 `create<域>ToolModule(deps)` 工厂，返回满足 `AgentToolModule` 接口的模块；依赖一律通过工厂参数注入（getter 适用于会话级状态），不要在模块内直接读取 UI store。
3. 在 `agent/index.ts` 的 `createIdeAgentRegistry` 中注册该模块，并视需要把目录并入 `ideAgentTools`。
4. 为模块补充单测：目录契约（名称、非破坏性标记）、输入校验、成功映射、错误码映射。registry 会自动获得重名检测与 `internal` 兜底保护。
