import { decodeBase64Url, encodeBase64Url, utf8Bytes } from "./base64";

/** VAPID key material encoded exactly like the `web-push` ecosystem does:
 * publicKey is the base64url of the 65-byte uncompressed P-256 point,
 * privateKey is the base64url of the raw 32-byte scalar. */
export type VapidKeyPair = { publicKey: string; privateKey: string };

/** Voluntary Application Server Identification for Web Push (RFC 8292).
 * The Authorization header carries an ES256 JWT plus the raw public key so
 * push services can attribute and verify every request. */

export async function generateVapidKeys(): Promise<VapidKeyPair> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  if (!jwk.d) throw new Error("generated private key is missing scalar");
  return { publicKey: encodeBase64Url(publicRaw), privateKey: encodeBase64Url(decodeBase64Url(jwk.d)) };
}

async function importVapidKeys(keys: VapidKeyPair): Promise<{ signKey: CryptoKey; verifyJwk: JsonWebKey }> {
  const point = decodeBase64Url(keys.publicKey);
  if (point.length !== 65 || point[0] !== 4) throw new Error("VAPID public key must be a 65-byte uncompressed P-256 point");
  const privateScalar = decodeBase64Url(keys.privateKey);
  if (privateScalar.length !== 32) throw new Error("VAPID private key must be a 32-byte P-256 scalar");
  const verifyJwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    x: encodeBase64Url(point.slice(1, 33)),
    y: encodeBase64Url(point.slice(33, 65)),
    ext: true,
  };
  const signKey = await crypto.subtle.importKey(
    "jwk",
    { ...verifyJwk, d: encodeBase64Url(privateScalar) },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  return { signKey, verifyJwk };
}

/** Builds the `vapid t=<jwt>, k=<publicKey>` Authorization header value for
 * one specific push endpoint. Tokens are valid for 12 hours (RFC 8292 caps
 * them at 24). */
export async function createVapidAuthorization(
  keys: VapidKeyPair,
  subject: string,
  endpoint: string,
  now = Date.now(),
): Promise<string> {
  const { signKey } = await importVapidKeys(keys);
  const audience = new URL(endpoint).origin;
  const header = encodeBase64Url(utf8Bytes(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = encodeBase64Url(
    utf8Bytes(JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })),
  );
  const signingInput = `${header}.${payload}`;
  const signature = new Uint8Array(
    // WebCrypto emits IEEE-P1363 raw r||s signatures for ECDSA — exactly
    // what the vapid scheme expects, no DER conversion needed.
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signKey, utf8Bytes(signingInput)),
  );
  return `vapid t=${signingInput}.${encodeBase64Url(signature)}, k=${keys.publicKey}`;
}
