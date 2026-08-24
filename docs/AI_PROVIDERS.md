# AI 提供商与 BYOK

Orbit 采用 BYOK（Bring Your Own Key）模式。用户可以添加多个提供商、模型和 API 地址，但 API Key 只在当前浏览器会话的内存中保存：不会写入 OPFS、`localStorage`、ZIP 导出、工作区文件或 Git 历史。

## 支持协议

| 协议 | API 路径 | 常见地址 |
| --- | --- | --- |
| OpenAI 兼容 | `POST /chat/completions` | `https://api.openai.com/v1`、任意兼容服务地址 |
| Anthropic Messages | `POST /v1/messages` | `https://api.anthropic.com` |
| Google Gemini | `POST /v1beta/models/{model}:generateContent` | `https://generativelanguage.googleapis.com` |

## 浏览器 Agent 工具链

AI 对话已经接入浏览器工作区的受限工具。模型不会收到工作区的完整内容；它需要通过工具按需枚举、搜索和读取文件，再将结果用于回答或修改。这样能限制上下文暴露，也能让文件变更统一经过现有 OPFS 持久化流程。

| 协议 | 工具调用格式 |
| --- | --- |
| OpenAI 兼容 | Chat Completions `tools` / `tool_calls` |
| Anthropic Messages | `tools`、`tool_use` / `tool_result` 内容块 |
| Google Gemini | `functionDeclarations`、`functionCall` / `functionResponse` 内容块 |

Agent 最多执行 12 轮模型—工具往返，避免异常循环。可读取的工具会自动执行；任何可能修改工作区的工具（包括写入、移动、删除和浏览器沙盒终端命令）都会在界面中展示名称与输入，并等待用户单次允许或拒绝。选择“停止”会取消网络请求或等待中的审批。

工具只能访问当前浏览器工作区和已有的浏览器沙盒终端，不能访问宿主机、真实 Shell、Node 进程、网络、环境变量或包管理器。模型输出、工具结果与对话历史均不会写入 OPFS 或 `localStorage`。

实现遵循各提供商的客户端工具调用循环：[OpenAI Chat Completions](https://platform.openai.com/docs/api-reference/chat)、[Anthropic Tool Use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/how-tool-use-works)、[Gemini Function Calling](https://ai.google.dev/gemini-api/docs/generate-content/function-calling)。

## 连通性测试与模型发现

在新增提供商时，可先填写 API 地址与 Key，再选择“测试并获取模型”。该操作只读取模型目录，不会发送生成请求或消耗生成额度；成功后会展示可用模型，并自动填入第一个模型。若已经填写模型 ID，测试还会验证它是否位于当前 Key 可访问的模型列表中。

| 协议 | 发现路径 | 认证方式 |
| --- | --- | --- |
| OpenAI 兼容 | `GET /models` | `Authorization: Bearer` |
| Anthropic Messages | `GET /v1/models` | `x-api-key` + `anthropic-version` |
| Google Gemini | `GET /v1beta/models` | `key` 查询参数 |

模型清单仅用于下拉建议，仍可手动输入模型 ID，便于兼容不支持模型发现的网关或私有部署。

自定义服务必须使用 HTTPS；`localhost` 和 `127.0.0.1` 仅为本地开发例外。应用不会通过自己的服务端转发 BYOK 请求。

## 安全建议

- 只创建最小权限、可撤销和有有效期的 API Key。
- 生产环境建议使用服务端 Token Broker 或厂商的短期令牌机制，不要将长期生产密钥交给共享设备。
- 不要在聊天内容、工作区、截图、Issue、终端输出或 Git 提交中粘贴密钥。
- 关闭/刷新页面会清除已输入的 API Key；提供商元数据会保留，重新打开时需要重新输入 Key。
