// F-065: the shared e-mail match key (BR-134 v2, BR-100 v3).
import { describe, expect, it } from "vitest";
import { emailMatchKey } from "../../src/auth/email-match.js";
import { configurationFor } from "../helpers/http.js";

describe("F-065 BR-134 v2 e-mail match key", () => {
  it("BR-134 v2 AC-01 match key lowercases only an ASCII domain and is undefined otherwise", async () => {
    const keyed: Array<[string, string]> = [
      ["User@Example.COM", "User@example.com"],
      ["user@EXAMPLE.com", "user@example.com"],
      ["USER@example.com", "USER@example.com"],
      ["user@xn--BCHER-KVA.example", "user@xn--bcher-kva.example"],
      ["\u00FCser@example.com", "\u00FCser@example.com"],
    ];
    for (const [value, key] of keyed) expect(emailMatchKey(value)).toBe(key);

    for (const value of [
      "user",
      "",
      "a@b@example.com",
      '"a@b"@example.com',
      "user@\u212Adrive.test",
      "user@EX\u00C4MPLE.com",
      "user@ex\u00E4mple.com",
      "user@\u0130.test",
    ])
      expect(emailMatchKey(value)).toBeUndefined();

    const resolved = await configurationFor({
      env: {
        OAUTH_ALLOWED_EMAILS:
          "User@Example.COM,a.b+c@SUB.Example.org,x@xn--BCHER-KVA.example",
      },
    });
    expect(resolved.oauthAllowedEmails).toEqual([
      "User@example.com",
      "a.b+c@sub.example.org",
      "x@xn--bcher-kva.example",
    ]);
    for (const entry of resolved.oauthAllowedEmails)
      expect(emailMatchKey(entry)).toBe(entry);
  });
});
