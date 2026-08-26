import type { PushSubscriptionRecord } from "./push";

/** Structural subset of Cloudflare's KVNamespace used by this worker.
 * Declaring it locally keeps the service dependency-free while remaining
 * assignable from the real runtime binding. */
export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string; limit?: number; cursor?: string }): Promise<{
    keys: { name: string }[];
    list_complete: boolean;
    cursor?: string;
  }>;
}

const KEY_PREFIX = "sub:";

export function subscriptionKey(endpoint: string): string {
  return `${KEY_PREFIX}${endpoint}`;
}

export async function saveSubscription(kv: KVNamespaceLike, record: PushSubscriptionRecord): Promise<void> {
  await kv.put(subscriptionKey(record.endpoint), JSON.stringify(record));
}

export async function deleteSubscription(kv: KVNamespaceLike, endpoint: string): Promise<void> {
  await kv.delete(subscriptionKey(endpoint));
}

export async function listSubscriptions(kv: KVNamespaceLike): Promise<PushSubscriptionRecord[]> {
  const records: PushSubscriptionRecord[] = [];
  let cursor: string | undefined;
  do {
    const page = await kv.list({ prefix: KEY_PREFIX });
    for (const key of page.keys) {
      const raw = await kv.get(key.name);
      if (!raw) continue;
      try {
        records.push(JSON.parse(raw) as PushSubscriptionRecord);
      } catch {
        await kv.delete(key.name);
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return records;
}

/** Validates an untrusted /subscribe body into a safe record. */
export function parseSubscription(input: unknown): PushSubscriptionRecord | null {
  if (!input || typeof input !== "object") return null;
  const source = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof source.endpoint !== "string") return null;
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(source.endpoint);
  } catch {
    return null;
  }
  if (parsedUrl.protocol !== "https:") return null;
  if (typeof source.keys?.p256dh !== "string" || typeof source.keys?.auth !== "string") return null;
  if (!source.keys.p256dh || !source.keys.auth) return null;
  return { endpoint: source.endpoint, keys: { p256dh: source.keys.p256dh, auth: source.keys.auth } };
}
