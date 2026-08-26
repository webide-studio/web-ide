import type { KVNamespaceLike } from "./store";
import { deleteSubscription, listSubscriptions, parseSubscription, saveSubscription } from "./store";
import { normalizePushMessage, sendWebPush } from "./push";

/** Web IDE push notification service for Cloudflare Workers.
 *
 * Bindings/secrets (see server/README.md):
 *  - SUBSCRIPTIONS      KV namespace storing PushSubscriptionRecord values
 *  - VAPID_PUBLIC_KEY   base64url uncompressed P-256 point (also served publicly)
 *  - VAPID_PRIVATE_KEY  base64url 32-byte P-256 scalar (secret)
 *  - ADMIN_TOKEN        bearer token guarding POST /send (secret)
 *  - ALLOWED_ORIGINS    comma-separated browser origins allowed by CORS
 */

export interface Env {
  SUBSCRIPTIONS: KVNamespaceLike;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  ADMIN_TOKEN: string;
  ALLOWED_ORIGINS?: string;
}

const MAX_FANOUT = 1000;
const VAPID_SUBJECT = "mailto:contact@webide.site";

function corsHeaders(env: Env, request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  if (!origin) return {};
  const allowed = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const match = allowed.includes(origin) || allowed.includes("*");
  return match
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        Vary: "Origin",
      }
    : {};
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(env, request);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname.replace(/\/+$/, "")}`;

    if (route === "GET /vapid-public-key") {
      return json({ publicKey: env.VAPID_PUBLIC_KEY }, 200, cors);
    }

    if (route === "POST /subscribe") {
      const record = parseSubscription(await readJson(request));
      if (!record) return json({ error: "invalid subscription" }, 400, cors);
      await saveSubscription(env.SUBSCRIPTIONS, record);
      return new Response(null, { status: 204, headers: cors });
    }

    if (route === "POST /unsubscribe") {
      const body = await readJson(request) as { endpoint?: unknown } | null;
      if (typeof body?.endpoint !== "string") return json({ error: "invalid endpoint" }, 400, cors);
      await deleteSubscription(env.SUBSCRIPTIONS, body.endpoint);
      return new Response(null, { status: 204, headers: cors });
    }

    if (route === "POST /send") {
      const authorization = request.headers.get("Authorization");
      if (!env.ADMIN_TOKEN || authorization !== `Bearer ${env.ADMIN_TOKEN}`) {
        return json({ error: "unauthorized" }, 401, cors);
      }
      const message = normalizePushMessage(await readJson(request));
      if (!message) return json({ error: "invalid message" }, 400, cors);
      let sent = 0;
      let pruned = 0;
      let failed = 0;
      const subscriptions = (await listSubscriptions(env.SUBSCRIPTIONS)).slice(0, MAX_FANOUT);
      await Promise.all(
        subscriptions.map(async (subscription) => {
          const result = await sendWebPush(
            subscription,
            message,
            { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
            VAPID_SUBJECT,
          );
          if (result === "sent") sent += 1;
          else if (result === "gone") {
            await deleteSubscription(env.SUBSCRIPTIONS, subscription.endpoint);
            pruned += 1;
          } else failed += 1;
        }),
      );
      return json({ sent, pruned, failed }, 200, cors);
    }

    return json({ error: "not found" }, 404, cors);
  },
};
