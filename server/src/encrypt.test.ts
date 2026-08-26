// @vitest-environment node
import { describe, expect, it } from "vitest";
import { encryptAes128Gcm, MAX_PLAINTEXT_BYTES } from "./encrypt";
import { concatBytes, decodeBase64Url, encodeBase64Url, utf8Bytes } from "./base64";

/** Receiver-side implementation of RFC 8291 used to prove the sender output
 * is spec-correct: derive the same keys from the subscriber's private key
 * and decrypt the single record. */
async function decryptAes128Gcm(body: Uint8Array, subscriberPrivate: CryptoKey, subscriberPublicRaw: Uint8Array, authSecret: Uint8Array) {
  const salt = body.slice(0, 16);
  const recordSize = (body[16] << 24) | (body[17] << 16) | (body[18] << 8) | body[19];
  const keyIdLength = body[20];
  const ephemeralPublic = body.slice(21, 21 + keyIdLength);
  const ciphertext = body.slice(21 + keyIdLength);
  expect(recordSize).toBe(4096);

  const ecdhBits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: await crypto.subtle.importKey("raw", ephemeralPublic as BufferSource, { name: "ECDH", namedCurve: "P-256" }, false, []) },
      subscriberPrivate,
      256,
    ),
  );
  const hkdf = async (saltValue: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number) =>
    new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: saltValue as BufferSource,
          info: info as BufferSource,
        },
        await crypto.subtle.importKey("raw", ikm as BufferSource, "HKDF", false, ["deriveBits"]),
        length * 8,
      ),
    );
  // RFC 8291 §4.2: the subscriber's auth secret salts the IKM derivation.
  const ikm = await hkdf(
    authSecret,
    ecdhBits,
    concatBytes(utf8Bytes("WebPush: info"), new Uint8Array(1), subscriberPublicRaw, ephemeralPublic),
    32,
  );
  const cek = await hkdf(salt, ikm, concatBytes(utf8Bytes("Content-Encoding: aes128gcm"), new Uint8Array(1)), 16);
  const nonce = await hkdf(salt, ikm, concatBytes(utf8Bytes("Content-Encoding: nonce"), new Uint8Array(1)), 12);
  const plaintext = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce as BufferSource },
      await crypto.subtle.importKey("raw", cek as BufferSource, "AES-GCM", false, ["decrypt"]),
      ciphertext as BufferSource,
    ),
  );
  expect(plaintext[plaintext.length - 1]).toBe(0x02); // padding delimiter
  return plaintext.slice(0, -1);
}

async function makeSubscriber() {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const authSecret = new Uint8Array(16);
  crypto.getRandomValues(authSecret);
  return {
    private: pair.privateKey,
    p256dh: encodeBase64Url(publicRaw),
    publicRaw,
    authSecret,
    auth: encodeBase64Url(authSecret),
  };
}

describe("encryptAes128Gcm (RFC 8291)", () => {
  it("produces records the subscriber can decrypt", async () => {
    const subscriber = await makeSubscriber();
    const message = JSON.stringify({ title: "构建完成", body: "web-ide ✓ émojis & 中文" });
    const { body } = await encryptAes128Gcm(message, subscriber.p256dh, subscriber.auth);

    expect(body.length).toBeGreaterThan(21 + 65);
    const decrypted = await decryptAes128Gcm(body, subscriber.private, subscriber.publicRaw, subscriber.authSecret);
    expect(new TextDecoder().decode(decrypted)).toBe(message);
  });

  it("uses a fresh salt and ephemeral key per message", async () => {
    const subscriber = await makeSubscriber();
    const a = await encryptAes128Gcm("same", subscriber.p256dh, subscriber.auth);
    const b = await encryptAes128Gcm("same", subscriber.p256dh, subscriber.auth);
    expect(Array.from(a.body.slice(0, 16))).not.toEqual(Array.from(b.body.slice(0, 16)));
    expect(Array.from(a.ephemeralPublicKey)).not.toEqual(Array.from(b.ephemeralPublicKey));
  });

  it("rejects malformed subscriber keys and oversized payloads", async () => {
    const subscriber = await makeSubscriber();
    await expect(encryptAes128Gcm("x", encodeBase64Url(new Uint8Array(64)), subscriber.auth)).rejects.toThrow();
    await expect(encryptAes128Gcm("x", subscriber.p256dh, "!!!")).rejects.toThrow();
    const big = "a".repeat(MAX_PLAINTEXT_BYTES + 1);
    await expect(encryptAes128Gcm(big, subscriber.p256dh, subscriber.auth)).rejects.toThrow(/record capacity/);
  });

  it("decodes the documented header layout", async () => {
    const subscriber = await makeSubscriber();
    const { body } = await encryptAes128Gcm("hello", subscriber.p256dh, subscriber.auth);
    expect(body[20]).toBe(65);
    expect(body[21]).toBe(4);
    expect(decodeBase64Url(subscriber.p256dh)).toHaveLength(65);
  });
});
