import { createVapidAuthorization, type VapidKeyPair } from "./vapid";
import { encryptAes128Gcm } from "./encrypt";

/** A stored push subscription, mirroring PushSubscriptionJSON from the
 * Push API. */
export type PushSubscriptionRecord = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export type PushMessage = {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
};

export type PushSendResult = "sent" | "gone" | "failed";

const TTL_SECONDS = 60 * 60 * 24; // one day is plenty for IDE notifications

/** Sends one encrypted notification to one subscription via its push
 * service. `404/410` mean the subscriber went away and the record should be
 * pruned. */
export async function sendWebPush(
  subscription: PushSubscriptionRecord,
  message: PushMessage,
  vapidKeys: VapidKeyPair,
  subject: string,
): Promise<PushSendResult> {
  let authorization: string;
  let body: Uint8Array;
  try {
    authorization = await createVapidAuthorization(vapidKeys, subject, subscription.endpoint);
    body = (await encryptAes128Gcm(JSON.stringify(message), subscription.keys.p256dh, subscription.keys.auth)).body;
  } catch {
    return "failed";
  }
  let response: Response;
  try {
    response = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        TTL: String(TTL_SECONDS),
        Urgency: "normal",
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "aes128gcm",
        Authorization: authorization,
      },
      body: body as unknown as BodyInit,
    });
  } catch {
    return "failed";
  }
  if (response.ok) return "sent";
  if (response.status === 404 || response.status === 410) return "gone";
  return "failed";
}

/** Serializes a validated message for storage/transport. Kept next to
 * sendWebPush so limits stay in sync with what a notification can carry. */
export function normalizePushMessage(input: unknown): PushMessage | null {
  if (!input || typeof input !== "object") return null;
  const source = input as Partial<PushMessage>;
  if (typeof source.title !== "string" || !source.title.trim()) return null;
  const clamp = (value: string | undefined, max: number) =>
    typeof value === "string" ? value.slice(0, max) : undefined;
  return {
    title: source.title.slice(0, 200),
    body: clamp(source.body, 500),
    url: clamp(source.url, 2000),
    tag: clamp(source.tag, 100),
  };
}
