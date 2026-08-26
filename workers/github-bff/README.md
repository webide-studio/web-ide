# Web IDE GitHub BFF（Cloudflare Workers）

受控 Backend-for-Frontend：GitHub OAuth（PKCE）登录、短期会话、Webhook 验签与白名单 GitHub REST 代理。浏览器只持有 HttpOnly 会话 Cookie，令牌与 OAuth state 存于 KV。

## 路由

| 路由                        | 说明                                                                  |
| --------------------------- | --------------------------------------------------------------------- |
| `GET /health`               | 健康检查                                                              |
| `GET /auth/github/start`    | 生成 state + PKCE verifier 写入 KV，302 到 GitHub 授权页              |
| `GET /auth/github/callback` | 用 code + verifier 换取 access token，写入 KV 会话并回跳 `APP_ORIGIN` |
| `GET /auth/logout`          | 删除 KV 会话并清除会话 Cookie，回跳 `APP_ORIGIN`                      |
| `POST /webhooks/github`     | HMAC-SHA256 验签（`x-hub-signature-256`）                             |
| `/api/github/<path>`        | 白名单代理到 `api.github.com`，凭会话 Cookie 认证                     |

白名单：`/user`、`/user/repos` 与 `repos/{owner}/{repo}` 下的 `actions`、`check-runs`、`commits`、`deployments`、`issues`、`pulls`、`releases`、`statuses`、`contents`、`git`；其余路径返回 `endpoint_not_allowed`。

## 部署前清单

部署者需要准备以下值（全部不可提交进仓库）：

| 项目                         | 来源                                                 |
| ---------------------------- | ---------------------------------------------------- |
| Cloudflare 账号              | 用于部署 Worker 与创建 KV namespace                  |
| KV namespace id              | 下文步骤 2 创建后获得                                |
| GitHub OAuth App             | https://github.com/settings/developers 新建          |
| └ Client ID                  | 创建后显示                                           |
| └ Client Secret              | 创建后生成一次                                       |
| └ Authorization callback URL | `https://<worker-domain>/auth/github/callback`       |
| 前端正式 Origin              | 即 `APP_ORIGIN`，例如 `https://your-app.example.com` |
| Webhook secret               | 自定随机串，需同时填入 GitHub Webhook 配置           |

## 部署步骤

```sh
npm install

# 1. 登录 Cloudflare
npx wrangler login

# 2. 创建 KV namespace，把输出的 id 写入 wrangler.jsonc 的 SESSIONS.id
npx wrangler kv namespace create SESSIONS

# 3. 在 wrangler.jsonc 中填入真实值：
#    "APP_ORIGIN": "https://<前端正式 Origin>"
#    "GITHUB_CLIENT_ID": "<OAuth App Client ID>"
#    kv_namespaces[0].id = "<步骤 2 的 id>"

# 4. 写入 secrets（交互式输入）
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put GITHUB_WEBHOOK_SECRET

# 5. 类型检查并部署
npm run check
npx wrangler deploy
```

在 GitHub OAuth App 设置中把回调地址设为 `https://<worker-domain>/auth/github/callback`；如需 Webhook，地址设为 `https://<worker-domain>/webhooks/github`，Content type 选 `application/json`，Secret 与 `GITHUB_WEBHOOK_SECRET` 一致。

### 验证

```sh
curl https://<worker-domain>/health   # {"ok":true}
```

浏览器访问 `https://<worker-domain>/auth/github/start` 应跳转 GitHub 授权页，同意后回到 `APP_ORIGIN` 并带上会话 Cookie。

## 本地开发

```sh
cp .dev.vars.example .dev.vars   # 填入本地值（已被 gitignore）
npm run dev
```

本地回调地址使用 `http://localhost:8787/auth/github/callback`，可另建一个开发用 OAuth App。`.dev.vars` 仅作用于 `wrangler dev`；生产 secrets 一律通过 `wrangler secret put` 管理。

## 安全模型

- 浏览器仅保存 `web_ide_github_session` HttpOnly Cookie；access token 只存在于服务端 KV，带 TTL 自动过期。
- CORS 凭据模式固定允许 `APP_ORIGIN`，其他来源无法携带会话读取 API。
- 不做任意 URL 代理；每次发布时核对本 README 的路由表与代码一致。
