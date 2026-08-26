# AI 提供商与 BYOK

Web IDE 采用 BYOK（Bring Your Own Key）模式。用户可以添加多个提供商、模型和 API 地址；提供商配置保存在本机浏览器的 `localStorage` 中，API Key 经加密后写入 OPFS（见下文“安全建议”），二者均不会上传到任何服务器。会话内容持久化到 `localStorage`（见下文“多会话与持久化”），其中不含任何密钥。

## 支持协议

| 协议               | 生成路径        | 流式路径                                                   | 常见地址                                      |
| ------------------ | --------------- | ---------------------------------------------------------- | --------------------------------------------- |
| OpenAI 兼容        | —（统一走流式） | `POST /chat/completions`（`stream: true`）                 | `https://api.openai.com/v1`、任意兼容服务地址 |
| Anthropic Messages | —（统一走流式） | `POST /v1/messages`（`stream: true`）                      | `https://api.anthropic.com`                   |
| Google Gemini      | —（统一走流式） | `POST v1beta/models/{model}:streamGenerateContent?alt=sse` | `https://generativelanguage.googleapis.com`   |

所有对话与 Agent 循环均使用 SSE 流式请求：客户端解析事件边界、累积文本增量并实时渲染；工具调用参数在流中以分片到达时按索引聚合。

### 协议模块架构

协议实现位于 `src/services/ai/`，与 Agent 工具体系采用同一套"标准模块 + 注册中心"模式：

```text
src/services/ai/
├── index.ts            # 公共门面：模型发现、连通性测试、补全与 Agent 请求
├── http.ts             # 共享基元：endpoint/断言、SSE 事件解析、JSON 工具
├── registry.ts         # createAiProtocolRegistry：按 protocol id 分发，重名即抛错
├── loop.ts             # 协议无关的 agent 循环与系统提示词
└── providers/          # openai.ts / anthropic.ts / gemini.ts
```

每个协议实现统一的 `AiProtocolModule` 接口（见 `src/types/ai.ts`）：`listModels`（模型发现）、`buildHistory`（消息→协议历史）、`streamTurn`（流式一个回合并把工具调用归一化为 `AiToolCall[]`）、`toolResultsMessage`(打包工具结果回填历史)。新增协议只需新增一个模块文件并在默认注册表登记一行——通用循环、审批与 UI 无需任何改动。

## 流式输出与思考过程

回复正文与推理模型的思考过程通过独立通道分别累积和渲染：

| 协议        | 正文增量        | 思考增量                                      | 思考开关                                                                                                           |
| ----------- | --------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| OpenAI 兼容 | `delta.content` | `delta.reasoning_content` / `delta.reasoning` | 由服务端模型决定，无需配置                                                                                         |
| Anthropic   | `text_delta`    | `thinking_delta`                              | 提供商勾选后发送 `thinking: { budget_tokens: 2048 }`，`max_tokens` 提升至 4096，且工具循环会把 thinking 块原样回传 |
| Gemini      | `parts[].text`  | `thought: true` 的文本部分                    | 提供商勾选后发送 `generationConfig.thinkingConfig.includeThoughts: true`                                           |

思考过程以可折叠区块显示在回复上方：流式期间自动展开并附带动画指示，结束后保持展开供回看，用户可随时折叠。

## 浏览器 Agent 工具链

AI 对话已经接入浏览器工作区的受限工具。模型不会收到工作区的完整内容；它需要通过工具按需枚举、搜索和读取文件，再将结果用于回答或修改。这样能限制上下文暴露，也能让文件变更统一经过现有 OPFS 持久化流程。

| 协议               | 工具调用格式                                                       |
| ------------------ | ------------------------------------------------------------------ |
| OpenAI 兼容        | Chat Completions `tools` / `tool_calls`                            |
| Anthropic Messages | `tools`、`tool_use` / `tool_result` 内容块                         |
| Google Gemini      | `functionDeclarations`、`functionCall` / `functionResponse` 内容块 |

Agent 最多执行 12 轮模型—工具往返，避免异常循环。工具执行遵循全局统一的审批模式（见下文“Agent 审批模式”）；被拒绝的操作会以结构化的前置条件失败结果返回模型。选择“停止”会取消网络请求或等待中的审批，已流式输出的部分内容会被保留。

工具只能访问当前浏览器工作区和已有的浏览器沙盒终端，不能访问宿主机、真实 Shell、Node 进程、网络、环境变量或包管理器。

## Agent 审批模式

顶栏与 SOLO 设置中的“代理模式”决定工具调用的审批策略，发送期间切换立即生效：

| 模式                | 只读操作 | 危险操作（写入/编辑/移动/删除/终端命令）           |
| ------------------- | -------- | -------------------------------------------------- |
| 安全 Safe           | 需审批   | 需审批                                             |
| 普通 Normal（默认） | 自动执行 | 需审批，界面展示名称与输入后等待“允许一次”或“拒绝” |
| YOLO                | 自动执行 | 自动执行                                           |

选择持久化在本地存储中；拒绝不授予持续权限，也不会绕过工作区的路径、二进制资产、覆盖和最后一个文件保护。

## 多会话与持久化

AI 会话按工作区分组：每个工作区拥有独立的会话组，组内可创建多个命名会话。会话栏支持切换、新建、重命名和删除；首条用户消息会自动作为会话标题。

会话内容（含思考过程）保存在 `localStorage` 的 `web-ide-ai-sessions` 中，刷新页面不丢失；超出 100 个会话时按最近使用淘汰。该存储不含 API Key——密钥单独保存在 `web-ide-ai-keys` 中，删除提供商时同步清除对应密钥。

实现遵循各提供商的客户端工具调用循环：[OpenAI Chat Completions](https://platform.openai.com/docs/api-reference/chat)、[Anthropic Tool Use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/how-tool-use-works)、[Gemini Function Calling](https://ai.google.dev/gemini-api/docs/generate-content/function-calling)。

## 连通性测试与模型发现

在新增提供商时，可先填写 API 地址与 Key，再选择“测试并获取模型”。该操作只读取模型目录，不会发送生成请求或消耗生成额度；成功后会展示可用模型，并自动填入第一个模型。若已经填写模型 ID，测试还会验证它是否位于当前 Key 可访问的模型列表中。

| 协议               | 发现路径             | 认证方式                          |
| ------------------ | -------------------- | --------------------------------- |
| OpenAI 兼容        | `GET /models`        | `Authorization: Bearer`           |
| Anthropic Messages | `GET /v1/models`     | `x-api-key` + `anthropic-version` |
| Google Gemini      | `GET /v1beta/models` | `key` 查询参数                    |

模型清单仅用于下拉建议，仍可手动输入模型 ID，便于兼容不支持模型发现的网关或私有部署。

自定义服务必须使用 HTTPS；`localhost` 和 `127.0.0.1` 仅为本地开发例外。应用不会通过自己的服务端转发 BYOK 请求。

## 安全建议

- 只创建最小权限、可撤销和有有效期的 API Key。
- 生产环境建议使用服务端 Token Broker 或厂商的短期令牌机制，不要将长期生产密钥交给共享设备。
- 不要在聊天内容、工作区、截图、Issue、终端输出或 Git 提交中粘贴密钥。
- API Key 加密后保存在浏览器中：明文经 AES-GCM 封装为密文信封写入 OPFS（`web-ide-secrets/web-ide-ai-keys`），加密封装密钥是 IndexedDB（`web-ide-keystore`）中不可导出的 CryptoKey。拷贝磁盘上的存储数据无法还原密钥；但同源脚本仍可调用同样的浏览器 API 解密，请在受信任的设备与扩展环境下使用，并在共享设备上用完即删提供商。
