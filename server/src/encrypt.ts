import { concatBytes, decodeBase64Url, randomBytes, utf8Bytes } from "./base64";

/** Message encryption for Web Push (RFC 8291) using the `aes128gcm` content
 * coding — the only scheme current push services accept. Implemented on raw
 * WebCrypto so it runs inside Workers with zero dependencies. */

const RECORD_SIZE = 4096;
// Per-record overhead: delimiter (1) + auth tag (16). Padding beyond the
// delimiter is optional, so the plaintext budget is rs - overhead - ... we
// keep one spare byte of headroom for the delimiter.
export const MAX_PLAINTEXT_BYTES = RECORD_SIZE - 1 - 16;

async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, lengthBytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm as BufferSource, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: info as BufferSource },
    key,
    lengthBytes * 8,
  );
  return new Uint8Array(bits);
}

async function ecdhSharedBits(privateKey: CryptoKey, peerPublicKey: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: peerPublicKey }, privateKey, 256));
}

/** Encrypts one message for a subscriber. Returns the full request body:
 * aes128gcm header (salt|record size|key length|ephemeral key) followed by
 * the single encrypted record. */
export async function encryptAes128Gcm(
  plaintext: string,
  p256dh: string,
  authSecret: string,
): Promise<{ body: Uint8Array; ephemeralPublicKey: Uint8Array }> {
  const payload = utf8Bytes(plaintext);
  if (payload.length > MAX_PLAINTEXT_BYTES) throw new Error("push payload exceeds aes128gcm record capacity");
  const theirPublic = decodeBase64Url(p256dh);
  if (theirPublic.length !== 65 || theirPublic[0] !== 4) throw new Error("invalid p256dh key: expected uncompressed P-256 point");
  const authBytes = decodeBase64Url(authSecret);

  const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const theirKey = await crypto.subtle.importKey(
    "raw",
    theirPublic as BufferSource,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const ourPublic = new Uint8Array(await crypto.subtle.exportKey("raw", ephemeral.publicKey));
  const sharedSecret = await ecdhSharedBits(ephemeral.privateKey, theirKey);

  // RFC 8291 §4.2: IKM = HKDF(salt=auth_secret, ikm=ECDH, info="WebPush: info" NUL client_pub server_pub)
  const ikm = await hkdf(
    sharedSecret,
    authBytes,
    concatBytes(utf8Bytes("WebPush: info"), new Uint8Array(1), theirPublic, ourPublic),
    32,
  );
  const salt = randomBytes(16);
  // Both keys expand from the same IKM with distinct info labels.
  const cek = await hkdf(ikm, salt, concatBytes(utf8Bytes("Content-Encoding: aes128gcm"), new Uint8Array(1)), 16);
  const nonce = await hkdf(ikm, salt, concatBytes(utf8Bytes("Content-Encoding: nonce"), new Uint8Array(1)), 12);

  // Record = plaintext || padding delimiter. Zero extra padding.
  const record = concatBytes(payload, new Uint8Array([0x02]));
  const cekKey = await crypto.subtle.importKey("raw", cek as BufferSource, "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce as BufferSource }, cekKey, record as BufferSource),
  );

  const header = concatBytes(
    salt,
    new Uint8Array([0, 0, (RECORD_SIZE >> 8) & 0xff, RECORD_SIZE & 0xff]),
    new Uint8Array([ourPublic.length]),
    ourPublic,
  );
  return { body: concatBytes(header, ciphertext), ephemeralPublicKey: ourPublic };
}
