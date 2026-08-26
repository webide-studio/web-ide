// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseSubscription } from "./store";
import { normalizePushMessage, sendWebPush } from "./push";
import { generateVapidKeys } from "./vapid";
import { encodeBase64Url } from "./base64";

async function makeSubscription(endpoint: string) {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const authSecret = new Uint8Array(16);
  crypto.getRandomValues(authSecret);
  return { endpoint, keys: { p256dh: encodeBase64Url(publicRaw), auth: encodeBase64Url(authSecret) } };
}

describe("parseSubscription", () => {
  it("accepts well-formed https subscriptions only", () => {
    const valid = { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "pk", auth: "au" } };
    expect(parseSubscription(valid)).toEqual(valid);
    expect(parseSubscription({ ...valid, endpoint: "http://insecure.dev" })).toBeNull();
    expect(parseSubscription({ ...valid, keys: undefined })).toBeNull();
    expect(parseSubscription({ ...valid, endpoint: "not a url" })).toBeNull();
    expect(parseSubscription(null)).toBeNull();
  });
});

describe("normalizePushMessage", () => {
  it("requires a title and clamps oversized fields", () => {
    expect(normalizePushMessage({ title: " hi ", body: "b".repeat(600) })).toEqual({
      title: " hi ",
      body: "b".repeat(500),
      url: undefined,
      tag: undefined,
    });
    expect(normalizePushMessage({ title: "" })).toBeNull();
    expect(normalizePushMessage("nope")).toBeNull();
  });
});

describe("sendWebPush", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("posts an encrypted aes128gcm request carrying vapid authorization", async () => {
    const vapidKeys = await generateVapidKeys();
    const subscription = await makeSubscription("https://push.example.com/send/1");
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendWebPush(subscription, { title: "Hello", url: "/?from=push" }, vapidKeys, "mailto:t@e.dev");
    expect(result).toBe("sent");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(subscription.endpoint);
    const headers = new Headers(init.headers);
    expect(headers.get("Content-Encoding")).toBe("aes128gcm");
    expect(headers.get("Content-Type")).toBe("application/octet-stream");
    expect(headers.get("Authorization")).toMatch(/^vapid t=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+, k=/);
    const body = init.body as Uint8Array;
    // header(21+65) + ciphertext(plaintext+delimiter+tag)
    expect(body.length).toBeGreaterThan(86);
  });

  it("treats 410/404 as gone and other failures as failed", async () => {
    const vapidKeys = await generateVapidKeys();
    const subscription = await makeSubscription("https://push.example.com/send/2");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 410 })));
    await expect(sendWebPush(subscription, { title: "x" }, vapidKeys, "mailto:t@e.dev")).resolves.toBe("gone");

    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
    await expect(sendWebPush(subscription, { title: "x" }, vapidKeys, "mailto:t@e.dev")).resolves.toBe("gone");

    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
    await expect(sendWebPush(subscription, { title: "x" }, vapidKeys, "mailto:t@e.dev")).resolves.toBe("failed");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("network down");
      }),
    );
    await expect(sendWebPush(subscription, { title: "x" }, vapidKeys, "mailto:t@e.dev")).resolves.toBe("failed");
  });
});
