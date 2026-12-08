// F-064 AC-11: the BR-487 budget function against the compact serialization
// jose produces. Synthetic keys only.
import { describe, expect, it } from "vitest";
import { loadSigningKey, signAccessToken } from "../../src/auth/proxy/keys.js";
import {
  MAX_PAYLOAD_BYTES,
  TOKEN_OVERHEAD,
  tokenBudget,
  tokenBytes,
} from "../../src/auth/proxy/token-budget.js";
import { syntheticPem } from "../helpers/proxy.js";

const binding = {
  issuer: "https://mcp.test/mcp",
  audience: "https://mcp.test/mcp",
  upstreamIssuer: "https://idp.test",
};

describe("F-064 BR-487 token budget function", () => {
  it("BR-487 AC-11 the budget function matches the compact serialization", async () => {
    const rooms = [
      [false, false, 2505],
      [false, true, 2217],
      [true, false, 1524],
      [true, true, 1236],
    ] as const;
    for (const [clientIdOrigins, emails, room] of rooms) {
      const budget = tokenBudget({ ...binding, clientIdOrigins, emails });
      expect(budget.room, `${String(clientIdOrigins)}/${String(emails)}`).toBe(
        room,
      );
      // 22 + 22 + 18 bytes of binding strings on top of the reserved bytes.
      expect(budget.payloadBytes).toBe(MAX_PAYLOAD_BYTES - room + 62);
    }
    expect(TOKEN_OVERHEAD).toBe(198);
    expect(MAX_PAYLOAD_BYTES).toBe(2923);
    expect(tokenBytes(2923)).toBe(4096);
    expect(tokenBytes(2924)).toBe(4097);

    const key = loadSigningKey(new TextEncoder().encode(syntheticPem()));
    expect(key.kid).toHaveLength(43);
    const empty = Buffer.byteLength(JSON.stringify({ pad: "" }));
    const payload = { pad: "x".repeat(2923 - empty) };
    expect(Buffer.byteLength(JSON.stringify(payload))).toBe(2923);
    const token = await signAccessToken(key, payload);
    expect(Buffer.byteLength(token)).toBe(4096);
    const longer = await signAccessToken(key, { pad: `${payload.pad}x` });
    expect(Buffer.byteLength(longer)).toBe(4097);
  });
});
