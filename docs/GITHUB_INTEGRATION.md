# GitHub 集成路线

Web IDE 的本地工作区和浏览器端 Git 始终可以离线使用。GitHub 集成将把它扩展为交付闭环，而不仅是 Pull Request 客户端。

## 当前可用

- 浏览器端本地 Git：初始化、状态、暂存、提交、分支与历史。
- [Quality workflow](../.github/workflows/quality.yml)：在 `main` 推送、Pull Request 和手动触发时执行 lint、覆盖率测试及生产构建，并保留报告和构建产物 7 天。
- IDE 内 GitHub Actions 面板（Git 面板中）：
  - 查看最近工作流运行：名称、分支、运行编号、触发事件与相对时间，状态图标区分成功、失败、取消/跳过和进行中（脉冲动画）。
  - 展开单次运行可按需加载其 jobs：显示每个 job 的状态、步骤进度（`done/total`）以及首个失败步骤名称，job 可跳转到 GitHub 日志页。
  - 原生日志流：点击 job 的日志按钮即可在面板内流式加载该 job 的日志（`/actions/jobs/{id}/logs`）——边下载边渲染、自动清理 ANSI 控制序列、跟随滚动吸底、超过约 20 万字符仅保留末尾并提示；失败的 job 会自动定位并高亮第一条 `##[error]` 行。
  - 运行进行中时每 30 秒自动刷新；支持手动刷新与空态提示。
  - 错误分类细化：令牌缺失、仓库无效、授权失败、仓库不存在、速率限制和网络失败均有对应文案。
- 客户端通过 OAuth BFF 的会话 Cookie 访问 GitHub；用户点击“连接 GitHub”后直接跳转授权。默认使用同源 BFF，独立 BFF 部署可通过构建期 `VITE_GITHUB_BFF_URL` 配置，不暴露给终端用户。
- AI Agent 的 GitHub Actions 工具（`github_actions_runs` / `github_actions_jobs` / `github_actions_job_log`）：模型可在对话中自主检查运行状态、定位失败的 job 与 step、读取日志末尾摘录并据此诊断代码问题。凭据与面板共用同一会话级连接（`useGitHubStore`）；三个工具均为只读，错误以结构化码返回（详见 [Agent 工具接口](AGENT_TOOLS.md)）。

## 目标闭环

```text
Issue → 分支/工作区 → 编辑与预览 → 提交与 push
→ Actions 构建、测试、安全检查 → 制品与预览部署
→ 环境状态与反馈 → Issue / 下一次迭代
```

## 安全架构

GitHub API、Webhooks 和令牌交换必须经由一个受控 BFF（Backend for Frontend）：

- 采用 GitHub App 和 OAuth Web Flow + PKCE；浏览器不持有 App 私钥。
- BFF 只签发短期会话，不把 access token、refresh token 或凭证写入 OPFS、ZIP 或 Git 提交。
- 每个 API 调用按仓库和最小权限授权；默认仅限用户明确选择的仓库。
- Webhook 在 BFF 验签、去重后再推送安全的状态摘要到浏览器。

## 后续接入顺序

1. GitHub App 登录、仓库选择与远程关联。
2. fetch/pull/push、ahead/behind、冲突处理与默认分支保护。
3. Actions 深度集成：runs、jobs 与原生日志流已在面板内可用；后续补齐 Artifacts 下载和跨 job 搜索。注意：直连 api.github.com 时日志端点经 302 跳转到对象存储，浏览器可能受 CORS 限制；配置 BFF `baseUrl` 后由 Worker 服务端跟随跳转，可稳定工作。
4. 环境、部署、Release、预览地址和回滚。
5. Issue、Projects、PR、Checks 与代码审查。

启用第 1 步前需要部署者提供 GitHub App 的 Client ID、回调地址、服务器端私钥及 BFF 域名；这些值不可提交到仓库。
