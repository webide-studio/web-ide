// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createVapidAuthorization, generateVapidKeys } from "./vapid";
import { decodeBase64Url } from "./base64";

function parseJwt(token: string) {
  const decodeSegment = (segment: string) => {
    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
    return atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  };
  const [header, payload, signature] = token.split(".");
  return {
    header: JSON.parse(decodeSegment(header)),
    payload: JSON.parse(decodeSegment(payload)),
    signature,
    signingInput: `${header}.${payload}`,
  };
}

function tokenFromAuthorization(authorization: string) {
  return authorization.split(" ")[1].replace(/^t=/, "").replace(/,$/, "");
}

describe("vapid", () => {
  it("generates a usable P-256 pair", async () => {
    const keys = await generateVapidKeys();
    expect(decodeBase64Url(keys.publicKey)).toHaveLength(65);
    expect(decodeBase64Url(keys.publicKey)[0]).toBe(4);
    expect(decodeBase64Url(keys.privateKey)).toHaveLength(32);
  });

  it("signs an ES256 JWT that verifies against the public key", async () => {
    const keys = await generateVapidKeys();
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc123";
    const authorization = await createVapidAuthorization(keys, "mailto:test@webide.site", endpoint);

    expect(authorization.startsWith("vapid t=")).toBe(true);
    const [, , keyPart] = authorization.split(" ");
    const token = tokenFromAuthorization(authorization);
    expect(keyPart.replace("k=", "")).toBe(keys.publicKey);
    const { header, payload, signature, signingInput } = parseJwt(token);
    expect(header).toEqual({ typ: "JWT", alg: "ES256" });
    expect(payload.aud).toBe(new URL(endpoint).origin);
    expect(payload.sub).toBe("mailto:test@webide.site");
    expect(payload.exp).toBeGreaterThan(Date.now() / 1000);

    // Verify with WebCrypto using the raw r||s signature format.
    const point = decodeBase64Url(keys.publicKey);
    const jwk = {
      kty: "EC",
      crv: "P-256",
      x: btoa(String.fromCharCode(...point.slice(1, 33))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
      y: btoa(String.fromCharCode(...point.slice(33, 65))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
      ext: true,
    };
    const verifyKey = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, [
      "verify",
    ]);
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      verifyKey,
      decodeBase64Url(signature) as BufferSource,
      new TextEncoder().encode(signingInput) as BufferSource,
    );
    expect(valid).toBe(true);
  });

  it("scopes the audience to each endpoint origin", async () => {
    const keys = await generateVapidKeys();
    const a = await createVapidAuthorization(keys, "mailto:t@e.dev", "https://push.example.com/send/1");
    const b = await createVapidAuthorization(keys, "mailto:t@e.dev", "https://other.example.net/push/x");
    expect(parseJwt(tokenFromAuthorization(a)).payload.aud).toBe("https://push.example.com");
    expect(parseJwt(tokenFromAuthorization(b)).payload.aud).toBe("https://other.example.net");
  });
});
