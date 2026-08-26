# Web IDE Push Worker

Cloudflare Worker that stores Web-Push subscriptions in KV and fans out
encrypted notifications (RFC 8291 `aes128gcm` + VAPID RFC 8292) with zero npm
dependencies — everything is implemented on top of the Workers WebCrypto API.

## Endpoints

| Method | Path                | Auth                     | Body                                        |
| ------ | ------------------- | ------------------------ | ------------------------------------------- |
| GET    | `/vapid-public-key` | none                     | –                                           |
| POST   | `/subscribe`        | none (browser generated) | full `PushSubscription` JSON                 |
| POST   | `/unsubscribe`      | none                     | `{ "endpoint": "https://…" }`                |
| POST   | `/send`             | `Authorization: Bearer $ADMIN_TOKEN` | `{ title, body?, url?, tag? }`   |

CORS: requests from origins listed in `ALLOWED_ORIGINS` (comma separated, `*`
allowed) are accepted; everything else is rejected at preflight.

## Deploy

```bash
cd server
npx wrangler kv namespace create SUBSCRIPTIONS   # copy the id into wrangler.toml
node scripts/generate-vapid.mjs                  # prints the three secrets
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put ADMIN_TOKEN
npx wrangler deploy
```

Set `ALLOWED_ORIGINS` in `wrangler.toml` (or override per environment with
`wrangler versions upload --var`) to your deployed app origin, then paste the
worker URL into the app's Settings → Notifications section.
