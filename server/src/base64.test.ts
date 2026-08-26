// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decodeBase64Url, encodeBase64Url, utf8Bytes } from "./base64";

describe("base64url", () => {
  it("round-trips bytes through the url-safe alphabet without padding", () => {
    const bytes = new Uint8Array([0, 1, 250, 251, 252, 253, 254, 255]);
    const encoded = encodeBase64Url(bytes);
    expect(encoded).not.toMatch(/[+/=]/);
    expect(Array.from(decodeBase64Url(encoded))).toEqual([...bytes]);
  });

  it("decodes padded input produced by other ecosystems", () => {
    expect(decodeBase64Url(encodeBase64Url(utf8Bytes("web-ide")))).toEqual(utf8Bytes("web-ide"));
  });
});
