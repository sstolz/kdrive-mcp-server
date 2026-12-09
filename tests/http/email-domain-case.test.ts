// F-065: allowlisted e-mail domains match case-insensitively through the
// resolved configuration, the callback, the token endpoint, bearer admission
// and an MCP tool call (BR-134 v2, BR-100 v3, BR-138 v2). Synthetic keys, a
// fake upstream and a fake clock only.
import { describe, expect, it } from "vitest";
import { jsonStringBytes } from "../../src/auth/proxy/token-budget.js";
import {
  bodyJson,
  configurationFor,
  httpFixture,
  jsonRpc,
  oauthLogin,
  type Fixture,
} from "../helpers/http.js";
import { harness, location } from "../helpers/proxy.js";

const INFO = jsonRpc("tools/call", 3, {
  name: "kdrive_info",
  arguments: { file_id: 3 },
});
/** 254 bytes: the BR-023 entry bound. */
const E254 = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(56)}.test`;
/** E254 with its domain in uppercase. */
const E254_UPPER = `${"a".repeat(64)}@${"B".repeat(63)}.${"C".repeat(63)}.${"D".repeat(56)}.TEST`;

function payloadOf(token: string): Record<string, unknown> {
  const part = token.split(".")[1] ?? "";
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;
}

/** Initialize, initialized and one tool call through `handle()`. */
async function useToken(f: Fixture, token: string): Promise<void> {
  const { response, session } = await f.initialize(token);
  expect(response.status).toBe(200);
  const done = await f.mcp(
    token,
    jsonRpc("notifications/initialized", undefined),
    session,
  );
  expect(done.status).toBe(202);
  const called = await f.mcp(token, INFO, session);
  expect(called.status).toBe(200);
  const result = (await bodyJson(called)).result as Record<string, unknown>;
  expect(result).toBeDefined();
  expect(result.isError).not.toBe(true);
}

async function refreshThrough(
  f: Fixture,
  refreshToken: string,
  clientId: string,
): Promise<Record<string, unknown>> {
  const response = await f.send("POST", "/mcp/oauth/token", {
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
    }).toString(),
  });
  expect(response.status).toBe(200);
  return await bodyJson(response);
}

describe("F-065 BR-134 v2 BR-100 v3 mixed-case e-mail domains end to end", () => {
  it("BR-134 v2 BR-100 v3 AC-02 a mixed-case allowlisted email logs in and calls a tool; another local-part case is refused", async () => {
    const env = { OAUTH_ALLOWED_EMAILS: "User@Example.COM" };
    const f = await httpFixture({ env });
    const login = await oauthLogin(f, {
      sub: "other",
      email: "User@Example.COM",
      email_verified: true,
    });
    expect(login.accessToken).toEqual(expect.any(String));
    // Only the e-mail can authorize: the subject is not allowlisted.
    expect(payloadOf(login.accessToken).sub).toBe("other");
    expect(payloadOf(login.accessToken).email).toBe("User@Example.COM");
    expect(payloadOf(login.accessToken).email_verified).toBe(true);
    await useToken(f, login.accessToken);

    const emails = (await configurationFor({ env })).oauthAllowedEmails;
    const h = await harness({ emails: [...emails] });
    const client = await h.register();
    const flow = await h.approve(client, "v".repeat(43));
    const done = await h.callback(flow, {
      sub: "other",
      email: "user@Example.COM",
      email_verified: true,
    });
    expect(done.status).toBe(302);
    const target = location(done);
    expect(target.searchParams.get("error")).toBe("access_denied");
    expect(target.searchParams.has("code")).toBe(false);
    expect(h.logs.some((entry) => entry.name === "identity_refused")).toBe(
      true,
    );
  });

  it("BR-134 v2 BR-100 v3 AC-03 an uppercase-domain claim at the entry bound passes callback, token, bearer admission and refresh", async () => {
    expect(Buffer.byteLength(E254)).toBe(254);
    expect(jsonStringBytes(E254_UPPER)).toBe(256);
    const f = await httpFixture({ env: { OAUTH_ALLOWED_EMAILS: E254 } });
    const login = await oauthLogin(f, {
      sub: "other",
      email: E254_UPPER,
      email_verified: true,
    });
    expect(login.accessToken).toEqual(expect.any(String));
    expect(login.refreshToken).toEqual(expect.any(String));
    await useToken(f, login.accessToken);
    const refreshed = await refreshThrough(
      f,
      login.refreshToken ?? "",
      login.clientId,
    );
    const rotated = refreshed.access_token as string;
    expect(rotated).toEqual(expect.any(String));
    await useToken(f, rotated);
    for (const token of [login.accessToken, rotated]) {
      expect(payloadOf(token).sub).toBe("other");
      expect(payloadOf(token).email).toBe(E254_UPPER);
      expect(payloadOf(token).email_verified).toBe(true);
      expect(Buffer.byteLength(token)).toBeLessThanOrEqual(4096);
    }
  });
});
