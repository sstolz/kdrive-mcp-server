// F-064: issued access tokens fit bearer admission (BR-487 v1, BR-158 v1,
// BR-133 v3, BR-138 v2). Synthetic keys, a fake upstream, a fake clock and a
// loopback CIMD document server only.
import { afterEach, describe, expect, it } from "vitest";
import {
  CIMD_HOST,
  allowEveryAddress,
  cimdCertificates,
  cimdDocument,
  reply,
  scriptedResolver,
  startDocumentServer,
  type DocumentServer,
} from "../helpers/cimd.js";
import {
  HOST,
  INITIALIZE,
  P,
  bodyJson,
  exchange,
  httpFixture,
  jsonRpc,
  listening,
  oauthLogin,
  rawHeader,
  type Fixture,
  type RawResponse,
} from "../helpers/http.js";
import {
  CLAUDE,
  COOKIE,
  FakeUpstream,
  UPSTREAM,
  UPSTREAM_CLIENT,
  s256,
  signIdToken,
  upstreamMetadata,
} from "../helpers/proxy.js";

/** `cs` 257: each JSON escape costs one byte of the 255-byte allowance. */
const SUB257 = `"\\é${"x".repeat(249)}`;
/** `cs` 256, 253 UTF-8 bytes; not an allowlisted address. */
const EMAIL256 = `"é${"x".repeat(238)}@example.com`;
/** `cs` 257: one byte over the email allowance. */
const EMAIL257 = `"é${"x".repeat(239)}@example.com`;
const INFO = jsonRpc("tools/call", 3, {
  name: "kdrive_info",
  arguments: { file_id: 3 },
});

/** A fake upstream whose discovery document lives under another issuer. */
class IssuerUpstream extends FakeUpstream {
  readonly issuer: string;
  constructor(issuer: string) {
    super();
    this.issuer = issuer;
    this.metadata = upstreamMetadata({ issuer });
  }
  override fetchJson(url: string): Promise<{ status: number; json: unknown }> {
    return super.fetchJson(
      url === `${this.issuer}/.well-known/openid-configuration`
        ? `${UPSTREAM}/.well-known/openid-configuration`
        : url,
    );
  }
}

let documents: DocumentServer[] = [];
let closers: Array<() => unknown> = [];
afterEach(async () => {
  for (const close of closers) await close();
  closers = [];
  await Promise.all(documents.map((server) => server.close()));
  documents = [];
});

function payloadOf(token: string): Record<string, unknown> {
  const part = token.split(".")[1] ?? "";
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;
}

function payloadBytes(token: string): number {
  return Buffer.from(token.split(".")[1] ?? "", "base64url").length;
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

/** One login, one refresh; each access token opens MCP and calls the tool. */
async function loginAndRefresh(
  f: Fixture,
  claims: Record<string, unknown>,
  issuer = UPSTREAM,
): Promise<string[]> {
  const login = await oauthLogin(f, claims, {}, issuer);
  expect(login.accessToken).toEqual(expect.any(String));
  expect(login.refreshToken).toEqual(expect.any(String));
  await useToken(f, login.accessToken);
  const refreshed = await refreshThrough(
    f,
    login.refreshToken ?? "",
    login.clientId,
  );
  expect(refreshed.refresh_token).toEqual(expect.any(String));
  expect(refreshed.refresh_token).not.toBe(login.refreshToken);
  const accessToken = refreshed.access_token as string;
  await useToken(f, accessToken);
  return [login.accessToken, accessToken];
}

describe("F-064 BR-487 issued tokens fit BR-158 admission", () => {
  it("BR-487 AC-01 a boundary token from a code and from a rotated refresh opens MCP and calls a tool", async () => {
    const issuer = `https://idp.test/${"a".repeat(2154)}`;
    expect(Buffer.byteLength(issuer)).toBe(2171);
    const f = await httpFixture({
      upstream: new IssuerUpstream(issuer),
      env: {
        MCP_PUBLIC_URL: "https://mcp.test/mcp",
        OAUTH_ISSUER: issuer,
        OAUTH_ALLOWED_SUBJECTS: SUB257,
        OAUTH_ALLOWED_EMAILS: "someone@example.com",
      },
    });
    const boundary = await loginAndRefresh(
      f,
      { sub: SUB257, email: EMAIL256, email_verified: false },
      issuer,
    );
    for (const token of boundary) {
      expect(Buffer.byteLength(token)).toBe(4096);
      expect(payloadOf(token).email).toBe(EMAIL256);
      expect(payloadOf(token).email_verified).toBe(false);
      expect(payloadOf(token).sub).toBe(SUB257);
    }

    const projected = await loginAndRefresh(
      f,
      { sub: SUB257, email: EMAIL257, email_verified: "false" },
      issuer,
    );
    for (const token of projected) {
      expect(Buffer.byteLength(token)).toBeLessThanOrEqual(4096);
      expect("email" in payloadOf(token)).toBe(false);
      expect("email_verified" in payloadOf(token)).toBe(false);
    }
  });

  it("BR-487 AC-02 a CIMD boundary token over sockets opens MCP and calls a tool", async () => {
    let origin = "";
    const documentServer = await startDocumentServer((request, response) => {
      reply(
        response,
        200,
        JSON.stringify(cimdDocument(`${origin}${request.url ?? ""}`)),
      );
    });
    documents.push(documentServer);
    origin = `https://${CIMD_HOST}:${String(documentServer.port)}`;
    const clientId = `${origin}/${"c".repeat(1024 - origin.length - 1)}`;
    expect(Buffer.byteLength(clientId)).toBe(1024);
    expect(new URL(clientId).href).toBe(clientId);
    const issuer = `https://idp.test/${"a".repeat(1461)}`;
    expect(Buffer.byteLength(issuer)).toBe(1478);
    const f = await httpFixture({
      upstream: new IssuerUpstream(issuer),
      env: {
        MCP_PUBLIC_URL: "https://mcp.test/mcp",
        OAUTH_ISSUER: issuer,
        OAUTH_ALLOWED_SUBJECTS: SUB257,
        OAUTH_ALLOWED_CLIENT_ID_ORIGINS: origin,
      },
      clientMetadataSeam: {
        resolver: scriptedResolver({ v4: ["127.0.0.1"] }).factory,
        addressPolicy: allowEveryAddress,
        ca: [cimdCertificates().ca],
      },
    });
    const listened = await listening(f);
    closers.push(() => listened.close());
    const call = async (
      method: string,
      target: string,
      headers: Array<[string, string]> = [],
      body?: string,
    ): Promise<RawResponse> => {
      const response = await exchange(listened.port, {
        method,
        target,
        headers: [
          ["Host", HOST],
          ["Connection", "close"],
          ...headers,
          ...(body === undefined
            ? []
            : ([["Content-Length", String(Buffer.byteLength(body))]] as Array<
                [string, string]
              >)),
        ],
        ...(body === undefined ? {} : { body }),
      });
      if (!response) throw new Error(`no response to ${method} ${target}`);
      return response;
    };
    const form: [string, string] = [
      "Content-Type",
      "application/x-www-form-urlencoded",
    ];
    const useOverSockets = async (token: string) => {
      const mcp = (body: string, session?: string) =>
        call(
          "POST",
          "/mcp",
          [
            ["Authorization", `Bearer ${token}`],
            ["Content-Type", "application/json"],
            ["Accept", "application/json, text/event-stream"],
            ...(session === undefined
              ? []
              : ([["Mcp-Session-Id", session]] as Array<[string, string]>)),
          ],
          body,
        );
      const init = await mcp(INITIALIZE);
      expect(init.status).toBe(200);
      const session = rawHeader(init, "mcp-session-id") ?? "";
      expect(
        (await mcp(jsonRpc("notifications/initialized", undefined), session))
          .status,
      ).toBe(202);
      const called = await mcp(INFO, session);
      expect(called.status).toBe(200);
      const result = (JSON.parse(called.body) as Record<string, unknown>)
        .result as Record<string, unknown>;
      expect(result).toBeDefined();
      expect(result.isError).not.toBe(true);
    };

    const verifier = `synthetic-verifier-${"v".repeat(40)}`;
    const page = await call(
      "GET",
      `/mcp/oauth/authorize?${new URLSearchParams({
        response_type: "code",
        client_id: clientId,
        redirect_uri: CLAUDE,
        state: "client-state",
        code_challenge: s256(verifier),
        code_challenge_method: "S256",
        resource: P,
      }).toString()}`,
    );
    expect(page.status).toBe(200);
    const consent = /name="consent" value="([^"]+)"/u.exec(page.body)?.[1];
    const cookie = `${COOKIE}=${/__Host-kdrive-oauth=([^;]+)/u.exec(rawHeader(page, "set-cookie") ?? "")?.[1] ?? ""}`;
    const approved = await call(
      "POST",
      "/mcp/oauth/consent",
      [form, ["Cookie", cookie], ["Origin", "null"]],
      new URLSearchParams({
        consent: consent ?? "",
        decision: "approve",
      }).toString(),
    );
    expect(approved.status).toBe(302);
    const up = new URL(rawHeader(approved, "location") ?? "");
    const iat = Math.floor(f.clock.ms / 1000);
    const upstream = f.upstream as FakeUpstream;
    upstream.tokenReply = {
      status: 200,
      json: {
        token_type: "Bearer",
        access_token: "SYNTHETIC-UPSTREAM-ACCESS",
        id_token: await signIdToken(f.idKey, {
          iss: issuer,
          aud: UPSTREAM_CLIENT,
          sub: SUB257,
          email: "user@example.com",
          nonce: up.searchParams.get("nonce") ?? "",
          iat,
          exp: iat + 300,
        }),
      },
    };
    const callback = await call(
      "GET",
      `/mcp/oauth/callback?${new URLSearchParams({
        code: "SYNTHETIC-UPSTREAM-CODE",
        state: up.searchParams.get("state") ?? "",
      }).toString()}`,
      [["Cookie", cookie]],
    );
    expect(callback.status).toBe(302);
    const code = new URL(
      rawHeader(callback, "location") ?? "",
    ).searchParams.get("code");
    expect(code).toEqual(expect.any(String));
    const issued = await call(
      "POST",
      "/mcp/oauth/token",
      [form],
      new URLSearchParams({
        grant_type: "authorization_code",
        code: code ?? "",
        redirect_uri: CLAUDE,
        code_verifier: verifier,
        client_id: clientId,
      }).toString(),
    );
    expect(issued.status).toBe(200);
    const first = JSON.parse(issued.body) as Record<string, string>;
    await useOverSockets(first.access_token ?? "");
    const rotated = await call(
      "POST",
      "/mcp/oauth/token",
      [form],
      new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: first.refresh_token ?? "",
        client_id: clientId,
      }).toString(),
    );
    expect(rotated.status).toBe(200);
    const second = JSON.parse(rotated.body) as Record<string, string>;
    expect(second.refresh_token).toEqual(expect.any(String));
    expect(second.refresh_token).not.toBe(first.refresh_token);
    await useOverSockets(second.access_token ?? "");
    for (const token of [first.access_token ?? "", second.access_token ?? ""]) {
      expect(Buffer.byteLength(token)).toBe(4096);
      const payload = payloadOf(token);
      expect(payload.client_id).toBe(clientId);
      expect("email" in payload).toBe(false);
      expect("email_verified" in payload).toBe(false);
    }
  }, 30_000);

  it("BR-487 AC-03 short values issue a token of the predicted length that opens MCP", async () => {
    const f = await httpFixture({
      env: { OAUTH_ALLOWED_EMAILS: "user@example.com" },
    });
    const tokens = await loginAndRefresh(f, {
      email: "user@example.com",
      email_verified: true,
    });
    for (const token of tokens) {
      const length = Buffer.byteLength(token);
      expect(length).toBeLessThanOrEqual(4096);
      expect(length).toBe(198 + Math.ceil((4 * payloadBytes(token)) / 3));
      expect(payloadOf(token).email).toBe("user@example.com");
      expect(payloadOf(token).email_verified).toBe(true);
    }
  });

  it("BR-487 AC-12 an email-only allowlist at the entry bound keeps its claims and opens MCP", async () => {
    const domain = `${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(57)}.com`;
    const email = `${"l".repeat(64)}@${domain}`;
    expect(Buffer.byteLength(domain)).toBe(189);
    expect(Buffer.byteLength(email)).toBe(254);
    const f = await httpFixture({
      env: { OAUTH_ALLOWED_SUBJECTS: "", OAUTH_ALLOWED_EMAILS: email },
    });
    const tokens = await loginAndRefresh(f, { email, email_verified: true });
    for (const token of tokens) {
      expect(payloadOf(token).email).toBe(email);
      expect(payloadOf(token).email_verified).toBe(true);
    }
  });
});
