# Orbit GitHub BFF（Cloudflare Workers）

## 部署

```sh
npm install
npx wrangler kv namespace create SESSIONS
# 将返回的 id 写入 wrangler.jsonc
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put GITHUB_WEBHOOK_SECRET
npx wrangler deploy
```

将 GitHub App 的回调地址设为 `https://<worker-domain>/auth/github/callback`，Webhook 地址设为 `https://<worker-domain>/webhooks/github`。`APP_ORIGIN` 必须是前端正式 Origin。

此 Worker 将 OAuth state/PKCE verifier 和短期用户令牌存入 KV；浏览器仅保存 HttpOnly 会话 cookie。Worker 只允许白名单 GitHub REST 资源，拒绝任意 URL 代理。
