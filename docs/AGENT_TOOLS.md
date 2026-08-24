# Agent 工具接口

`src/services/agentWorkspaceTools.ts` 提供面向 LLM/Agent 运行时的工作区工具目录与执行器。工具定义采用 JSON Schema 输入描述；每次调用返回统一的 `{ ok, data }` 或 `{ ok: false, error }` 对象，避免依赖 UI 文案或异常字符串。

## 可发现工具

| 工具 | 能力 | 写入保护 |
| --- | --- | --- |
| `workspace_list` | 枚举文件与目录 | 只读 |
| `workspace_read_file` | 分页读取 UTF-8 文件 | 二进制只返回元数据 |
| `workspace_search` | 文字搜索及匹配行 | 只读，结果上限 200 |
| `workspace_write_file` | 新建或完整写入 | 覆盖已有文件必须显式 `overwrite: "true"` |
| `workspace_edit_file` | 精确替换文本 | 多匹配需 `replace_all: true` |
| `workspace_move_file` | 移动/重命名文件 | 拒绝目标冲突 |
| `workspace_delete_path` | 删除文件或目录 | 非空目录需 `recursive: true`；禁止删除最后一个文件 |

## 集成

应用内 AI 已会将 `ideAgentTools`（工作区工具和终端工具的联合目录）发送给已配置的模型，并在收到调用后使用：

```ts
import { executeIdeAgentTool } from './services/ideAgentTools'

const result = await executeIdeAgentTool('workspace_edit_file', {
  path: 'src/App.tsx',
  old_text: 'old value',
  new_text: 'new value',
})
```

执行器通过 Zustand 的 `replaceWorkspace` 进入现有 OPFS 持久化流程，而非直接读写浏览器文件系统。所有路径都被限制为相对工作区路径，拒绝绝对路径、`..` 和空段。

## 终端工具

`src/services/agentTerminalTools.ts` 将现有终端 Web Worker 作为 Agent 工具暴露：

- `terminal_session` 返回当前沙盒工作目录和能力范围。
- `terminal_execute` 执行一条浏览器沙盒命令，支持原有管道和重定向语法，并将文件变化安全回写工作区。

终端工具不会获得宿主 Shell、Node 进程、包安装、网络、环境变量或任意 JavaScript 执行权限。调用方应在一个任务生命周期内复用同一个 `AgentTerminalSession`，以保留当前目录；任务结束时调用 `dispose()` 释放 Worker。

## 应用内审批

运行时自动执行只读工具；目录中标记为 `destructive` 的调用会暂停 Agent 循环，要求用户在 UI 中“允许一次”或“拒绝”。拒绝会以结构化的前置条件失败结果返回模型，模型可据此改用只读分析或解释下一步。审批不授予持续权限，也不会绕过工作区的路径、二进制资产、覆盖和最后一个文件保护。
