# GitHub 集成路线

Orbit 的本地工作区和浏览器端 Git 始终可以离线使用。GitHub 集成将把它扩展为交付闭环，而不仅是 Pull Request 客户端。

## 当前可用

- 浏览器端本地 Git：初始化、状态、暂存、提交、分支与历史。
- [Quality workflow](../.github/workflows/quality.yml)：在 `main` 推送、Pull Request 和手动触发时执行 lint、覆盖率测试及生产构建，并保留报告和构建产物 7 天。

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
3. Actions runs、jobs、日志、Artifacts 和失败行跳转。
4. 环境、部署、Release、预览地址和回滚。
5. Issue、Projects、PR、Checks 与代码审查。

启用第 1 步前需要部署者提供 GitHub App 的 Client ID、回调地址、服务器端私钥及 BFF 域名；这些值不可提交到仓库。
