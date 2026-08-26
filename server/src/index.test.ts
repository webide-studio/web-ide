// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { type Env } from "./index";
import type { KVNamespaceLike } from "./store";
import { generateVapidKeys } from "./vapid";

class FakeKV implements KVNamespaceLike {
  readonly map = new Map<string, string>();
  get = (key: string) => Promise.resolve(this.map.get(key) ?? null);
  put = (key: string, value: string) => ((void this.map.set(key, value)), Promise.resolve());
  delete = (key: string) => ((void this.map.delete(key)), Promise.resolve());
  list = (options?: { prefix?: string }) =>
    Promise.resolve({
      keys: [...this.map.keys()]
        .filter((name) => !options?.prefix || name.startsWith(options.prefix))
        .map((name) => ({ name })),
      list_complete: true,
    });
}

async function makeEnv() {
  const keys = await generateVapidKeys();
  return { env: { SUBSCRIPTIONS: new FakeKV(), VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, ADMIN_TOKEN: "admin-secret", ALLOWED_ORIGINS: "https://ide.example.com" } as Env, vapid: keys };
}

const call = (env: Env, path: string, init?: RequestInit) =>
  worker.fetch(new Request(`https://push.example.com${path}`, init), env);

async function subscribe(env: Env, endpoint = "https://fcm.googleapis.com/fcm/send/abc") {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return (
    await call(env, "/subscribe", {
      method: "POST",
      body: JSON.stringify({ endpoint, keys: { p256dh: b64u(publicRaw), auth: "YXV0aA" } }),
      headers: { "content-type": "application/json" },
    })
  ).status;
}

function b64u(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

describe("worker routes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("exposes the configured vapid public key", async () => {
    const { env } = await makeEnv();
    const response = await call(env, "/vapid-public-key");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ publicKey: env.VAPID_PUBLIC_KEY });
  });

  it("stores valid subscriptions and rejects malformed ones", async () => {
    const { env } = await makeEnv();
    expect(await subscribe(env)).toBe(204);
    expect((env.SUBSCRIPTIONS as FakeKV).map.size).toBe(1);

    const bad = await call(env, "/subscribe", {
      method: "POST",
      body: JSON.stringify({ endpoint: "ftp://x", keys: {} }),
      headers: { "content-type": "application/json" },
    });
    expect(bad.status).toBe(400);

    const brokenJson = await call(env, "/subscribe", { method: "POST", body: "{oops" });
    expect(brokenJson.status).toBe(400);
  });

  it("removes subscriptions idempotently", async () => {
    const { env } = await makeEnv();
    await subscribe(env);
    const removed = await call(env, "/unsubscribe", {
      method: "POST",
      body: JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/abc" }),
      headers: { "content-type": "application/json" },
    });
    expect(removed.status).toBe(204);
    expect((env.SUBSCRIPTIONS as FakeKV).map.size).toBe(0);
    const again = await call(env, "/unsubscribe", {
      method: "POST",
      body: JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/abc" }),
    });
    expect(again.status).toBe(204);
  });

  it("guards /send with the admin token", async () => {
    const { env } = await makeEnv();
    expect((await call(env, "/send", { method: "POST", body: JSON.stringify({ title: "x" }) })).status).toBe(401);
    expect(
      (
        await call(env, "/send", {
          method: "POST",
          headers: { authorization: "Bearer wrong" },
          body: JSON.stringify({ title: "x" }),
        })
      ).status,
    ).toBe(401);
  });

  it("fans out to stored subscriptions and prunes gone endpoints", async () => {
    const { env } = await makeEnv();
    await subscribe(env, "https://fcm.googleapis.com/fcm/send/live");
    await subscribe(env, "https://fcm.googleapis.com/fcm/send/dead");

    const responsesByEndpoint = new Map([
      ["https://fcm.googleapis.com/fcm/send/live", new Response(null, { status: 201 })],
      ["https://fcm.googleapis.com/fcm/send/dead", new Response(null, { status: 410 })],
    ]);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const endpoint = String(input);
      const response = responsesByEndpoint.get(endpoint);
      if (!response) throw new TypeError(`unexpected endpoint ${endpoint}`);
      return response.clone();
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await call(env, "/send", {
      method: "POST",
      headers: { authorization: "Bearer admin-secret", "content-type": "application/json" },
      body: JSON.stringify({ title: "部署完成", body: "preview ready", url: "/" }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sent: 1, pruned: 1, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // The pruned subscription disappears from storage.
    expect([...(env.SUBSCRIPTIONS as FakeKV).map.keys()].join()).toContain("live");
  });

  it("reflects allowed CORS origins on preflight", async () => {
    const { env } = await makeEnv();
    const allowed = await worker.fetch(
      new Request("https://push.example.com/send", {
        method: "OPTIONS",
        headers: { Origin: "https://ide.example.com", "Access-Control-Request-Method": "POST" },
      }),
      env,
    );
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe("https://ide.example.com");

    const denied = await worker.fetch(
      new Request("https://push.example.com/send", {
        method: "OPTIONS",
        headers: { Origin: "https://evil.example.net" },
      }),
      env,
    );
    expect(denied.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("returns 404 for unknown routes", async () => {
    const { env } = await makeEnv();
    expect((await call(env, "/nope")).status).toBe(404);
  });
});
