import {
  mkdtemp,
  writeFile,
  symlink,
  mkdir,
  chmod,
  rm,
} from "node:fs/promises";
import fs from "node:fs/promises";
import { syntheticPem } from "./helpers/proxy.js";
import { runMain } from "./helpers/main.js";
import { stateBinding } from "../src/auth/proxy/binding.js";
import { loadSigningKey, signAccessToken } from "../src/auth/proxy/keys.js";
import {
  MAX_PAYLOAD_BYTES,
  tokenBudget,
} from "../src/auth/proxy/token-budget.js";
import { readBoundedFile } from "../src/config-files.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  loadConfiguration,
  ConfigurationError,
  type FileReader,
} from "../src/config.js";

const base = { KDRIVE_ID: "7", KDRIVE_TOKEN: "SYNTHETIC_TOKEN" };
const http = {
  KDRIVE_MCP_TRANSPORT: "http",
  MCP_PUBLIC_URL: "https://service.example/mcp",
  OAUTH_MODE: "delegate",
  OAUTH_ISSUER: "https://issuer.example",
  OAUTH_ALLOWED_SUBJECTS: "subject",
};
const proxy = {
  ...http,
  OAUTH_MODE: "proxy",
  OAUTH_UPSTREAM_CLIENT_ID: "client",
  OAUTH_UPSTREAM_CLIENT_SECRET: "SYNTHETIC_UPSTREAM",
  OAUTH_SIGNING_KEY_FILE: "/synthetic/key",
  OAUTH_ALLOWED_REDIRECT_URIS: "https://client.example/callback",
};
const bytes = (text: string) => Buffer.from(text);
function load(
  env: Record<string, string> = {},
  argv: string[] = [],
  yaml?: string,
) {
  return loadConfiguration({
    argv,
    env: { ...base, ...env },
    cwd: "/work",
    readFile: async (path) =>
      await Promise.resolve(
        bytes(
          path === "/work/settings.yaml" ? (yaml ?? "{}") : "SYNTHETIC_FILE",
        ),
      ),
  });
}
function error(code: string, setting: string) {
  return { code, setting };
}
afterEach(() => vi.restoreAllMocks());

// F-048 characterization: BR-023 v4 keeps grammar and selected-list semantics.
it("TestBR023_deny_validation_and_source_selection_unchanged", async () => {
  const patterns = [
    "/",
    "/*",
    "/Private",
    "/Private/*",
    "/Private/Doc?ments/**",
    "**/Confidential/**",
    "/Documents/Confidential/**",
  ];
  expect((await load({ KDRIVE_MCP_DENY: patterns.join(",") })).deny).toEqual(
    patterns,
  );
  for (const pattern of ["relative", "/a/**b", "/a//b", "/a/[b]", "/a/"]) {
    await expect(load({ KDRIVE_MCP_DENY: pattern })).rejects.toMatchObject(
      error("INVALID_VALUE", "deny"),
    );
  }
  const limit = "/" + "é".repeat(511) + "x";
  expect(Buffer.byteLength(limit)).toBe(1024);
  expect((await load({ KDRIVE_MCP_DENY: limit })).deny).toEqual([limit]);
  await expect(load({ KDRIVE_MCP_DENY: limit + "x" })).rejects.toMatchObject(
    error("LIMIT_EXCEEDED", "deny"),
  );
  const many = Array.from({ length: 256 }, (_, index) => `/Other${index}/**`);
  expect((await load({ KDRIVE_MCP_DENY: many.join(",") })).deny).toEqual(many);
  await expect(
    load({ KDRIVE_MCP_DENY: [...many, "/Extra/**"].join(",") }),
  ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "deny"));
  await expect(load({ KDRIVE_MCP_DENY: "/a,/a" })).rejects.toMatchObject(
    error("INVALID_VALUE", "deny"),
  );
  const yaml = 'deny: ["/Yaml/**", "/Other/**"]\n';
  const args = ["--config", "settings.yaml"];
  expect((await load({}, args, yaml)).deny).toEqual(["/Yaml/**", "/Other/**"]);
  expect((await load({ KDRIVE_MCP_DENY: "/Env/**" }, args, yaml)).deny).toEqual(
    ["/Env/**"],
  );
  expect(
    (
      await load(
        { KDRIVE_MCP_DENY: "/Env/**" },
        [...args, "--deny", "/Cli/**,/Second/**"],
        yaml,
      )
    ).deny,
  ).toEqual(["/Cli/**", "/Second/**"]);
  expect(
    (await load({ KDRIVE_MCP_DENY: "/Env/**" }, [...args, "--deny", ""], yaml))
      .deny,
  ).toEqual([]);
});

describe("BR-017 BR-018 inventory and source precedence", () => {
  // Every one of the 34 inventory rows is represented, including both secret pairs.
  const rows = [
    ["transport", "KDRIVE_MCP_TRANSPORT", "--http", "http", "http"],
    ["token", "KDRIVE_TOKEN", "", "SYNTHETIC_INLINE", "SYNTHETIC_INLINE"],
    [
      "tokenFile",
      "KDRIVE_TOKEN_FILE",
      "--token-file",
      "/synthetic/token",
      "/synthetic/token",
    ],
    ["driveId", "KDRIVE_ID", "--drive-id", "7", 7],
    ["driveIds", "KDRIVE_IDS", "--drive-ids", "7,8", [7, 8]],
    ["mode", "KDRIVE_MCP_MODE", "--mode", "share", "share"],
    [
      "roots",
      "KDRIVE_MCP_ROOTS",
      "--roots",
      "7:42",
      [{ driveId: 7, kind: "id", value: 42 }],
    ],
    [
      "deny",
      "KDRIVE_MCP_DENY",
      "--deny",
      "/private,**/tmp",
      ["/private", "**/tmp"],
    ],
    ["maxTreeItems", "KDRIVE_MCP_MAX_TREE_ITEMS", "--max-tree-items", "23", 23],
    [
      "sharedWithMe",
      "KDRIVE_MCP_SHARED_WITH_ME",
      "--shared-with-me",
      "1",
      true,
    ],
    ["sharedWrite", "KDRIVE_MCP_SHARED_WRITE", "--shared-write", "1", true],
    ["maxReadBytes", "KDRIVE_MCP_MAX_READ_BYTES", "--max-read-bytes", "21", 21],
    [
      "maxExtractBytes",
      "KDRIVE_MCP_MAX_EXTRACT_BYTES",
      "--max-extract-bytes",
      "22",
      22,
    ],
    [
      "extractTimeoutMs",
      "KDRIVE_MCP_EXTRACT_TIMEOUT_MS",
      "--extract-timeout-ms",
      "24",
      24,
    ],
    [
      "maxOutputChars",
      "KDRIVE_MCP_MAX_OUTPUT_CHARS",
      "--max-output-chars",
      "25",
      25,
    ],
    [
      "auditLog",
      "KDRIVE_MCP_AUDIT_LOG",
      "--audit-log",
      "audit.log",
      "/work/audit.log",
    ],
    [
      "allowPublicLinks",
      "KDRIVE_MCP_ALLOW_PUBLIC_LINKS",
      "--allow-public-links",
      "1",
      true,
    ],
    [
      "inviteDomains",
      "KDRIVE_MCP_INVITE_DOMAINS",
      "--invite-domains",
      "Example.COM",
      ["example.com"],
    ],
    ["httpHost", "MCP_HTTP_HOST", "--host", "localhost", "localhost"],
    ["httpPort", "MCP_HTTP_PORT", "--port", "8443", 8443],
    [
      "publicUrl",
      "MCP_PUBLIC_URL",
      "--public-url",
      "https://service.example/mcp/",
      "https://service.example/mcp",
    ],
    [
      "insecureNoAuth",
      "KDRIVE_MCP_INSECURE_NO_AUTH",
      "--insecure-no-auth",
      "0",
      false,
    ],
    ["oauthMode", "OAUTH_MODE", "--oauth-mode", "proxy", "proxy"],
    [
      "oauthIssuer",
      "OAUTH_ISSUER",
      "--oauth-issuer",
      "https://issuer.example/",
      "https://issuer.example",
    ],
    [
      "oauthAudience",
      "OAUTH_AUDIENCE",
      "--oauth-audience",
      "https://service.example/mcp/",
      "https://service.example/mcp",
    ],
    [
      "oauthAllowedSubjects",
      "OAUTH_ALLOWED_SUBJECTS",
      "--oauth-allowed-subjects",
      "Subject",
      ["Subject"],
    ],
    [
      "oauthAllowedEmails",
      "OAUTH_ALLOWED_EMAILS",
      "--oauth-allowed-emails",
      "User@Example.COM",
      ["User@example.com"],
    ],
    [
      "oauthUpstreamClientId",
      "OAUTH_UPSTREAM_CLIENT_ID",
      "--oauth-upstream-client-id",
      "client",
      "client",
    ],
    [
      "oauthUpstreamClientSecret",
      "OAUTH_UPSTREAM_CLIENT_SECRET",
      "",
      "SYNTHETIC_UPSTREAM",
      "SYNTHETIC_UPSTREAM",
    ],
    [
      "oauthUpstreamClientSecretFile",
      "OAUTH_UPSTREAM_CLIENT_SECRET_FILE",
      "--oauth-upstream-client-secret-file",
      "/synthetic/secret",
      "/synthetic/secret",
    ],
    [
      "oauthSigningKeyFile",
      "OAUTH_SIGNING_KEY_FILE",
      "--oauth-signing-key-file",
      "/synthetic/key",
      "/synthetic/key",
    ],
    [
      "oauthAllowedRedirectUris",
      "OAUTH_ALLOWED_REDIRECT_URIS",
      "--oauth-allowed-redirect-uris",
      "https://client.example/callback?q=1",
      ["https://client.example/callback?q=1"],
    ],
    // F-019 BR-290: resolved against the working directory like auditLog.
    [
      "oauthStateFile",
      "OAUTH_STATE_FILE",
      "--oauth-state-file",
      "state/oauth.sqlite",
      "/work/state/oauth.sqlite",
    ],
    // F-028 BR-291: the CIMD origin list.
    [
      "oauthAllowedClientIdOrigins",
      "OAUTH_ALLOWED_CLIENT_ID_ORIGINS",
      "--oauth-allowed-client-id-origins",
      "https://client.example.com,https://other.example.org:8443",
      ["https://client.example.com", "https://other.example.org:8443"],
    ],
  ] as const;
  it.each(rows)(
    "normalizes inventory %s from every supported source",
    async (key, name, cli, raw, expected) => {
      const env: Record<string, string> = { ...base, ...proxy };
      if (key === "tokenFile") delete env.KDRIVE_TOKEN;
      if (key === "oauthUpstreamClientSecretFile")
        delete env.OAUTH_UPSTREAM_CLIENT_SECRET;
      const reader = async () => await Promise.resolve(bytes("SYNTHETIC_FILE"));
      const result = await loadConfiguration({
        env: { ...env, [name]: raw },
        argv: [],
        cwd: "/work",
        readFile: reader,
      });
      expect(result[key]).toEqual(expected);
      if (!cli) return;
      const cliArgs = key === "transport" ? [cli] : [`${cli}=${raw}`];
      const cliResult = await loadConfiguration({
        env: { ...env, [name]: "invalid ignored" },
        argv: cliArgs,
        cwd: "/work",
        readFile: reader,
      });
      expect(cliResult[key]).toEqual(expected);
      delete env[name];
      const yamlValue =
        typeof expected === "boolean"
          ? expected
          : Array.isArray(expected)
            ? raw.split(",")
            : raw;
      const yamlResult = await loadConfiguration({
        env,
        argv: ["--config", "settings.yaml"],
        cwd: "/work",
        readFile: async (path) =>
          await Promise.resolve(
            path === "/work/settings.yaml"
              ? bytes(`${key}: ${JSON.stringify(yamlValue)}\n`)
              : bytes("SYNTHETIC_FILE"),
          ),
      });
      expect(yamlResult[key]).toEqual(expected);
    },
  );
  it("replaces whole lists and atomically selects credential sources without reading losers", async () => {
    const readFile = vi.fn(
      async (path: string) =>
        await Promise.resolve(
          bytes(
            path === "/work/settings.yaml"
              ? "tokenFile: /ignored\ndeny: [/old]\n"
              : "SYNTHETIC_CLI\n",
          ),
        ),
    );
    const config = await loadConfiguration({
      argv: [
        "--config",
        "settings.yaml",
        "--token-file",
        "/chosen",
        "--deny",
        "",
      ],
      env: {
        ...base,
        KDRIVE_TOKEN_FILE: "/ignored-env",
        KDRIVE_MCP_DENY: "/env",
      },
      cwd: "/work",
      readFile,
    });
    expect(config.token).toBe("SYNTHETIC_CLI");
    expect(config.deny).toEqual([]);
    expect(readFile.mock.calls.map((c) => c[0])).toEqual([
      "/work/settings.yaml",
      "/chosen",
    ]);
    await expect(load({ KDRIVE_TOKEN_FILE: "" })).rejects.toMatchObject(
      error("CONFLICTING_SETTINGS", "token"),
    );
    await expect(
      load({ KDRIVE_MCP_MODE: "" }, [], "mode: read"),
    ).rejects.toMatchObject(error("INVALID_VALUE", "mode"));
  });
  it.each([
    [["--token", "CANARY"], "UNKNOWN_OPTION", "cli"],
    [["positional"], "UNKNOWN_OPTION", "cli"],
    [["--"], "UNKNOWN_OPTION", "cli"],
    [["--mode", "read", "--mode", "share"], "DUPLICATE_OPTION", "cli"],
    [["--http", "--http"], "DUPLICATE_OPTION", "cli"],
    [["--http", "--stdio"], "CONFLICTING_SETTINGS", "transport"],
    [["--http=1"], "INVALID_VALUE", "transport"],
    [["--mode"], "INVALID_VALUE", "mode"],
    [["--config"], "INVALID_VALUE", "configFile"],
    [["--mode", "--roots", "7:1"], "INVALID_VALUE", "mode"],
    [["--mode", "-bad"], "INVALID_VALUE", "mode"],
    [["--help", "--version"], "INVALID_VALUE", "cli"],
    [["--help", "--unknown"], "INVALID_VALUE", "cli"],
    [["--mode="], "INVALID_VALUE", "mode"],
    [Array.from({ length: 129 }, () => "x"), "LIMIT_EXCEEDED", "cli"],
    [["x".repeat(65537)], "UNKNOWN_OPTION", "cli"],
    [["--mode=" + "x".repeat(65537)], "LIMIT_EXCEEDED", "mode"],
  ])("maps CLI structure case %#", async (argv, code, setting) => {
    await expect(load({}, argv)).rejects.toMatchObject(error(code, setting));
  });
  it("checks structures before winning values and reads no implicit files", async () => {
    const reader = vi.fn(async () => await Promise.resolve(bytes("{}")));
    await loadConfiguration({
      env: base,
      argv: [],
      cwd: "/work",
      readFile: reader,
    });
    expect(reader).not.toHaveBeenCalled();
    await expect(
      load({ KDRIVE_UNKNOWN: "CANARY", KDRIVE_MCP_MODE: "x" }, ["--bad"]),
    ).rejects.toMatchObject(error("UNKNOWN_OPTION", "cli"));
    await expect(
      load({ OAUTH_UNKNOWN: "CANARY", KDRIVE_MCP_MODE: "x" }),
    ).rejects.toMatchObject(error("UNKNOWN_SETTING", "environment"));
    await expect(
      load({ KDRIVE_MCP_MODE: "x".repeat(65537) }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "mode"));
    await expect(
      load({}, ["--config", "settings.yaml"], "mode: []\n"),
    ).rejects.toMatchObject(error("INVALID_VALUE", "mode"));
  });
  it.each([
    "",
    "null",
    "[]",
    "mode: read\nmode: share",
    "mode: !custom read",
    "mode: &a read",
    "mode: *a",
    "<<: {}",
    "mode: {nested: value}",
    "? [a,b]\n: x",
    "1: value",
    "mode: null",
    "---\nmode: read\n---\nmode: share",
    "mode: [unfinished",
  ])("rejects forbidden YAML structure %s", async (yaml) => {
    await expect(
      load({}, ["--config", "settings.yaml", "--mode", "read"], yaml),
    ).rejects.toMatchObject(error("CONFIG_SYNTAX", "configFile"));
  });
  it("orders YAML structural, unknown-key and primitive failures and bounds bytes", async () => {
    await expect(
      load({}, ["--config", "settings.yaml"], "unknown: x\nmode: {}\n"),
    ).rejects.toMatchObject(error("CONFIG_SYNTAX", "configFile"));
    await expect(
      load({}, ["--config", "settings.yaml"], "unknown: x\nmode: []\n"),
    ).rejects.toMatchObject(error("UNKNOWN_SETTING", "configFile"));
    await expect(
      load({}, ["--config", "settings.yaml"], "token: CANARY"),
    ).rejects.toMatchObject(error("UNKNOWN_SETTING", "configFile"));
    await expect(
      load({}, ["--config", "settings.yaml"], "sharedWrite: 1"),
    ).rejects.toMatchObject(error("INVALID_VALUE", "sharedWrite"));
    await expect(
      load({}, ["--config", "settings.yaml"], "driveIds: [true]"),
    ).rejects.toMatchObject(error("INVALID_VALUE", "driveIds"));
    await expect(
      load({}, ["--config", "settings.yaml"], "#".repeat(65537)),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "configFile"));
    await expect(
      loadConfiguration({
        env: base,
        argv: ["--config", "/x"],
        readFile: async () => await Promise.resolve(Buffer.from([0xff])),
      }),
    ).rejects.toMatchObject(error("CONFIG_SYNTAX", "configFile"));
    await expect(
      loadConfiguration({
        env: base,
        argv: ["--config", "/x"],
        readFile: async () => {
          await Promise.resolve();
          throw new Error("CANARY path");
        },
      }),
    ).rejects.toMatchObject(error("CONFIG_READ_FAILED", "configFile"));
  });
});

describe("BR-019 BR-020 drive and root boundaries", () => {
  it("derives defaults while retaining exact allowlists", async () => {
    const singleton = await load();
    expect(singleton.driveIds).toEqual([7]);
    expect(singleton.roots).toEqual([{ driveId: 7, kind: "id", value: 1 }]);
    const list = await loadConfiguration({
      env: { KDRIVE_IDS: "08,7", KDRIVE_TOKEN: "SYNTHETIC" },
      argv: [],
    });
    expect(list.driveId).toBe(8);
    expect(list.driveIds).toEqual([8, 7]);
    await expect(
      loadConfiguration({ env: { KDRIVE_TOKEN: "SYNTHETIC" }, argv: [] }),
    ).rejects.toMatchObject(error("MISSING_REQUIRED", "driveIds"));
    await expect(load({ KDRIVE_IDS: "8,9" })).rejects.toMatchObject(
      error("CONFLICTING_SETTINGS", "driveId"),
    );
    expect(
      (await load({ KDRIVE_IDS: "7,8", KDRIVE_MCP_ROOTS: "8:/Folder,7:042" }))
        .roots,
    ).toEqual([
      { driveId: 8, kind: "path", value: "/Folder" },
      { driveId: 7, kind: "id", value: 42 },
    ]);
  });
  it.each(["0", "-1", "1.1", "9007199254740992", " 7", "+7", "1e2", "NaN", ""])(
    "rejects ID %s",
    async (raw) => {
      await expect(load({ KDRIVE_ID: raw })).rejects.toMatchObject(
        error("INVALID_VALUE", "driveId"),
      );
    },
  );
  it.each([
    [{ KDRIVE_IDS: "7,07" }, "INVALID_VALUE", "driveIds"],
    [
      {
        KDRIVE_IDS: Array.from({ length: 65 }, (_, i) => String(i + 1)).join(
          ",",
        ),
      },
      "LIMIT_EXCEEDED",
      "driveIds",
    ],
    [{ KDRIVE_MCP_ROOTS: "" }, "INVALID_VALUE", "roots"],
    [
      { KDRIVE_IDS: "7,8", KDRIVE_MCP_ROOTS: "7:1" },
      "MISSING_REQUIRED",
      "roots",
    ],
    [
      { KDRIVE_IDS: "7,8", KDRIVE_MCP_ROOTS: "9:1" },
      "DRIVE_NOT_ALLOWED",
      "roots",
    ],
    [{ KDRIVE_MCP_ROOTS: "7:1,07:01" }, "INVALID_VALUE", "roots"],
    ...[
      "relative",
      "/a/",
      "/a//b",
      "/a/../b",
      "/./b",
      "/a\\b",
      "/a\nb",
      "/a,b",
    ].map(
      (path) =>
        [{ KDRIVE_MCP_ROOTS: `7:${path}` }, "INVALID_VALUE", "roots"] as const,
    ),
  ] as const)("rejects root/drive case %j", async (env, code, setting) => {
    await expect(load(env)).rejects.toMatchObject(error(code, setting));
  });
  it("preserves literal YAML paths and allows explicit whole roots", async () => {
    const config = await load(
      {},
      ["--config", "settings.yaml"],
      'roots: ["7:/A, B/%20/é", "7:/"]',
    );
    expect(config.roots.map((r) => r.value)).toEqual(["/A, B/%20/é", "/"]);
    expect((await load({ KDRIVE_ID: "9007199254740991" })).driveId).toBe(
      Number.MAX_SAFE_INTEGER,
    );
  });
});

describe("BR-022 BR-023 values and resource limits", () => {
  for (const mode of ["read", "write", "share"])
    for (const sharedWithMe of [false, true])
      for (const sharedWrite of [false, true])
        for (const allowPublicLinks of [false, true]) {
          it(`switch truth table ${mode}/${sharedWithMe}/${sharedWrite}/${allowPublicLinks}`, async () => {
            const c = await load({
              KDRIVE_MCP_MODE: mode,
              KDRIVE_MCP_SHARED_WITH_ME: sharedWithMe ? "1" : "0",
              KDRIVE_MCP_SHARED_WRITE: sharedWrite ? "1" : "0",
              KDRIVE_MCP_ALLOW_PUBLIC_LINKS: allowPublicLinks ? "1" : "0",
            });
            expect(c.effectiveSharedWrite).toBe(
              sharedWithMe && sharedWrite && mode !== "read",
            );
            expect(c.effectivePublicLinks).toBe(
              allowPublicLinks && mode === "share",
            );
          });
        }
  const bounds = [
    ["KDRIVE_MCP_MAX_TREE_ITEMS", "maxTreeItems", 1000000, 10000],
    ["KDRIVE_MCP_MAX_READ_BYTES", "maxReadBytes", 1073741824, 5000000],
    ["KDRIVE_MCP_MAX_EXTRACT_BYTES", "maxExtractBytes", 1073741824, 50000000],
    ["KDRIVE_MCP_EXTRACT_TIMEOUT_MS", "extractTimeoutMs", 300000, 20000],
    ["KDRIVE_MCP_MAX_OUTPUT_CHARS", "maxOutputChars", 10000000, 200000],
    ["MCP_HTTP_PORT", "httpPort", 65535, 3000],
  ] as const;
  it.each(bounds)("scalar bounds %s", async (name, key, max, def) => {
    expect((await load(http))[key]).toBe(def);
    for (const value of [1, max])
      expect((await load({ ...http, [name]: String(value) }))[key]).toBe(value);
    for (const value of ["0", String(max + 1), "-1", "1.5", " 1", "1e2"])
      await expect(load({ ...http, [name]: value })).rejects.toMatchObject(
        error("INVALID_VALUE", key),
      );
  });
  it("keeps independent byte limits and resolves audit without opening it", async () => {
    expect(
      (
        await load({
          KDRIVE_MCP_MAX_READ_BYTES: "999",
          KDRIVE_MCP_MAX_EXTRACT_BYTES: "1",
        })
      ).maxExtractBytes,
    ).toBe(1);
    const reader = vi.fn(async () => await Promise.resolve(bytes("SYNTHETIC")));
    const config = await loadConfiguration({
      env: { ...base, KDRIVE_MCP_AUDIT_LOG: "relative.log" },
      argv: [],
      cwd: "/work",
      readFile: reader,
    });
    expect(config.auditLog).toBe("/work/relative.log");
    expect(reader).not.toHaveBeenCalled();
  });
  it.each([
    ["KDRIVE_MCP_SHARED_WRITE", "true", "sharedWrite"],
    ["KDRIVE_MCP_MODE", "READ", "mode"],
    ["KDRIVE_MCP_INVITE_DOMAINS", "*.example.com", "inviteDomains"],
    ["KDRIVE_MCP_INVITE_DOMAINS", "example.com,EXAMPLE.COM", "inviteDomains"],
    ["KDRIVE_MCP_INVITE_DOMAINS", "localhost", "inviteDomains"],
    ["KDRIVE_MCP_INVITE_DOMAINS", "a..com", "inviteDomains"],
    ["KDRIVE_MCP_INVITE_DOMAINS", "-x.com", "inviteDomains"],
    ["KDRIVE_MCP_DENY", "/a/**b", "deny"],
    ["KDRIVE_MCP_DENY", "/a//b", "deny"],
    ["KDRIVE_MCP_DENY", "/a/[b]", "deny"],
    ["KDRIVE_MCP_DENY", "relative", "deny"],
    ["KDRIVE_MCP_DENY", "/a,", "deny"],
    ["OAUTH_ALLOWED_SUBJECTS", "a,,b", "oauthAllowedSubjects"],
    ["OAUTH_ALLOWED_EMAILS", "a..b@example.com", "oauthAllowedEmails"],
    ["OAUTH_ALLOWED_EMAILS", "*@example.com", "oauthAllowedEmails"],
    [
      "OAUTH_ALLOWED_EMAILS",
      "a@EXAMPLE.COM,a@example.com",
      "oauthAllowedEmails",
    ],
    ["MCP_HTTP_HOST", "host:80", "httpHost"],
    ["MCP_HTTP_HOST", "[::1]", "httpHost"],
    ["KDRIVE_MCP_AUDIT_LOG", "", "auditLog"],
  ])("rejects malformed %s %s", async (name, value, key) => {
    await expect(load({ ...http, [name]: value })).rejects.toMatchObject(
      error("INVALID_VALUE", key),
    );
  });
  it("normalizes only domain portions and retains exact subjects/globs", async () => {
    const c = await load({
      ...http,
      OAUTH_ALLOWED_SUBJECTS: "Subject,subject",
      OAUTH_ALLOWED_EMAILS: "User@Example.COM,user@example.com",
      KDRIVE_MCP_INVITE_DOMAINS: "Example.COM,sub.example.com",
      KDRIVE_MCP_DENY: "/,**/a?,/b/**/c*",
    });
    expect(c.oauthAllowedEmails).toEqual([
      "User@example.com",
      "user@example.com",
    ]);
    expect(c.oauthAllowedSubjects).toEqual(["Subject", "subject"]);
    expect(c.inviteDomains).toEqual(["example.com", "sub.example.com"]);
  });
  it.each([
    ["KDRIVE_MCP_DENY", "/" + "x".repeat(1024), "deny"],
    ["KDRIVE_MCP_ROOTS", "7:/" + "x".repeat(4096), "roots"],
    ["KDRIVE_MCP_AUDIT_LOG", "x".repeat(4097), "auditLog"],
    ["OAUTH_ALLOWED_SUBJECTS", "x".repeat(1025), "oauthAllowedSubjects"],
    ["OAUTH_UPSTREAM_CLIENT_ID", "x".repeat(1025), "oauthUpstreamClientId"],
    ["MCP_PUBLIC_URL", "https://example.com/" + "x".repeat(4096), "publicUrl"],
    [
      "KDRIVE_MCP_INVITE_DOMAINS",
      Array.from({ length: 257 }, (_, i) => `d${i}.com`).join(","),
      "inviteDomains",
    ],
  ])("enforces bounded %s", async (name, value, key) => {
    await expect(load({ ...proxy, [name]: value })).rejects.toMatchObject(
      error("LIMIT_EXCEEDED", key),
    );
  });
});

describe("BR-024 BR-025 v2 transport/auth matrix", () => {
  it.each(["delegate", "delegate-static", "proxy"])(
    "prepares %s without networking",
    async (mode) => {
      const c = await load(
        mode === "proxy" ? proxy : { ...http, OAUTH_MODE: mode },
      );
      expect(c.transport).toBe("http");
      expect(c.oauthAudience).toBe(http.MCP_PUBLIC_URL);
      expect(c.httpHost).toBe("127.0.0.1");
    },
  );
  it("forces insecure loopback and derives the exact origin", async () => {
    const c = await load({
      KDRIVE_MCP_TRANSPORT: "http",
      KDRIVE_MCP_INSECURE_NO_AUTH: "1",
      MCP_HTTP_HOST: "0.0.0.0",
      MCP_HTTP_PORT: "8080",
    });
    expect(c.httpHost).toBe("127.0.0.1");
    expect(c.publicUrl).toBe("http://127.0.0.1:8080");
    const b = await load({}, ["--http", "--insecure-no-auth"]);
    expect(b.insecureNoAuth).toBe(true);
  });
  it.each([
    "MCP_HTTP_HOST",
    "MCP_HTTP_PORT",
    "MCP_PUBLIC_URL",
    "KDRIVE_MCP_INSECURE_NO_AUTH",
    ...Object.keys(proxy).filter((k) => k.startsWith("OAUTH_")),
  ])("rejects explicit HTTP field %s in stdio", async (name) => {
    const values: Record<string, string> = {
      ...proxy,
      MCP_HTTP_HOST: "localhost",
      MCP_HTTP_PORT: "3000",
      KDRIVE_MCP_INSECURE_NO_AUTH: "0",
    };
    await expect(load({ [name]: values[name] ?? "x" })).rejects.toMatchObject({
      code: "CONFLICTING_SETTINGS",
    });
  });
  it.each([
    "OAUTH_MODE",
    "OAUTH_ISSUER",
    "OAUTH_ALLOWED_SUBJECTS",
    "OAUTH_ALLOWED_EMAILS",
    "OAUTH_AUDIENCE",
    "OAUTH_UPSTREAM_CLIENT_ID",
    "OAUTH_UPSTREAM_CLIENT_SECRET",
    "OAUTH_UPSTREAM_CLIENT_SECRET_FILE",
    "OAUTH_SIGNING_KEY_FILE",
    "OAUTH_ALLOWED_REDIRECT_URIS",
  ])("rejects %s in insecure HTTP", async (name) => {
    const values: Record<string, string> = {
      ...proxy,
      OAUTH_AUDIENCE: http.MCP_PUBLIC_URL,
      OAUTH_ALLOWED_EMAILS: "",
      OAUTH_UPSTREAM_CLIENT_SECRET_FILE: "/synthetic/secret",
    };
    await expect(
      load({
        KDRIVE_MCP_TRANSPORT: "http",
        KDRIVE_MCP_INSECURE_NO_AUTH: "1",
        [name]: values[name] ?? "x",
      }),
    ).rejects.toMatchObject({ code: "CONFLICTING_SETTINGS" });
  });
  it.each([
    "OAUTH_UPSTREAM_CLIENT_ID",
    "OAUTH_UPSTREAM_CLIENT_SECRET",
    "OAUTH_UPSTREAM_CLIENT_SECRET_FILE",
    "OAUTH_SIGNING_KEY_FILE",
    "OAUTH_ALLOWED_REDIRECT_URIS",
  ])("rejects proxy field %s with delegate", async (name) => {
    const values: Record<string, string> = {
      ...proxy,
      OAUTH_UPSTREAM_CLIENT_SECRET_FILE: "/synthetic/secret",
    };
    await expect(
      load({ ...http, [name]: values[name] ?? "x" }),
    ).rejects.toMatchObject({ code: "CONFLICTING_SETTINGS" });
  });
  it.each([
    ["MCP_PUBLIC_URL", "publicUrl"],
    ["OAUTH_MODE", "oauthMode"],
    ["OAUTH_ISSUER", "oauthIssuer"],
    ["OAUTH_ALLOWED_SUBJECTS", "oauthAllowedSubjects"],
    ["OAUTH_UPSTREAM_CLIENT_ID", "oauthUpstreamClientId"],
    ["OAUTH_UPSTREAM_CLIENT_SECRET", "oauthUpstreamClientSecret"],
    ["OAUTH_SIGNING_KEY_FILE", "oauthSigningKeyFile"],
    ["OAUTH_ALLOWED_REDIRECT_URIS", "oauthAllowedRedirectUris"],
  ])("requires proxy %s", async (name, key) => {
    const env: Record<string, string> = { ...proxy };
    delete env[name];
    await expect(load(env)).rejects.toMatchObject(
      error("MISSING_REQUIRED", key),
    );
  });
  it.each([
    [
      { ...http, OAUTH_AUDIENCE: "https://other.example" },
      "CONFLICTING_SETTINGS",
      "oauthAudience",
    ],
    [
      { ...proxy, OAUTH_ISSUER: http.MCP_PUBLIC_URL + "/" },
      "CONFLICTING_SETTINGS",
      "oauthIssuer",
    ],
    ...[
      "http://127.0.0.2:3000",
      "http://localhost:3000",
      "http://127.0.0.1:4000",
      "https://127.0.0.1:3000",
    ].map(
      (url) =>
        [
          {
            KDRIVE_MCP_TRANSPORT: "http",
            KDRIVE_MCP_INSECURE_NO_AUTH: "1",
            MCP_PUBLIC_URL: url,
          },
          "CONFLICTING_SETTINGS",
          "publicUrl",
        ] as const,
    ),
    ...[
      "http://service.example",
      "https://u:p@example.com",
      "https://example.com/?q=1",
      "https://example.com/#x",
      "/relative",
    ].map(
      (url) =>
        [
          { ...http, MCP_PUBLIC_URL: url },
          "INVALID_VALUE",
          "publicUrl",
        ] as const,
    ),
    ...[
      // BR-024 v2: other loopback spellings stay rejected.
      "http://127.1/cb",
      "http://LOCALHOST/cb",
      "http://localhost./cb",
      "https://*.example.com/cb",
      "https://example.com/cb#x",
    ].map(
      (url) =>
        [
          { ...proxy, OAUTH_ALLOWED_REDIRECT_URIS: url },
          "INVALID_VALUE",
          "oauthAllowedRedirectUris",
        ] as const,
    ),
  ] as const)("rejects unsafe auth case %j", async (env, code, setting) => {
    await expect(load(env)).rejects.toMatchObject(error(code, setting));
  });
  it("canonicalizes resource URLs and retains byte-exact redirect URIs", async () => {
    const c = await load({
      ...proxy,
      MCP_PUBLIC_URL: "https://SERVICE.example:443/mcp///",
      OAUTH_AUDIENCE: "https://service.example/mcp",
      OAUTH_ALLOWED_REDIRECT_URIS:
        "http://127.0.0.1:9876/cb?q=a%20b,http://[::1]/cb,https://Client.example:443/cb/",
    });
    expect(c.publicUrl).toBe(http.MCP_PUBLIC_URL);
    expect(c.oauthAllowedRedirectUris).toEqual([
      "http://127.0.0.1:9876/cb?q=a%20b",
      "http://[::1]/cb",
      "https://Client.example:443/cb/",
    ]);
  });
});

describe("BR-024 v2 localhost loopback redirect URIs", () => {
  it("BR-024 v2 retains lowercase localhost redirect URIs byte for byte", async () => {
    const c = await load({
      ...proxy,
      OAUTH_ALLOWED_REDIRECT_URIS:
        "http://localhost/cb,http://localhost:8765/callback",
    });
    expect(c.oauthAllowedRedirectUris).toEqual([
      "http://localhost/cb",
      "http://localhost:8765/callback",
    ]);
  });
});

describe("BR-026 BR-027 bounded credentials and redaction", () => {
  it.each([
    "",
    "SYNTHETIC\n",
    "SYNTHETIC\r",
    "SYNTHETIC\0",
    "SYNTHETIC\t",
    "SYNTHETIC\x7f",
  ])("rejects environment contents without interpolation %j", async (token) => {
    await expect(load({ KDRIVE_TOKEN: token })).rejects.toMatchObject(
      error("CREDENTIAL_INVALID", "token"),
    );
  });
  it("checks all configuration before any selected credential I/O", async () => {
    const readFile = vi.fn(
      async () => await Promise.resolve(bytes("SYNTHETIC")),
    );
    await expect(
      loadConfiguration({
        env: { KDRIVE_ID: "0", KDRIVE_TOKEN_FILE: "/sensitive/CANARY" },
        argv: [],
        readFile,
      }),
    ).rejects.toMatchObject(error("INVALID_VALUE", "driveId"));
    expect(readFile).not.toHaveBeenCalled();
    await expect(
      loadConfiguration({ env: { KDRIVE_ID: "7" }, argv: [] }),
    ).rejects.toMatchObject(error("MISSING_REQUIRED", "token"));
    await expect(
      load({ KDRIVE_TOKEN: "x".repeat(16385) }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "token"));
    await expect(load({}, ["--token-file", "relative"])).rejects.toMatchObject(
      error("INVALID_VALUE", "tokenFile"),
    );
  });
  it.each([
    [bytes("SYNTHETIC\n"), "SYNTHETIC", undefined],
    [bytes("SYNTHETIC\r\n"), "SYNTHETIC", undefined],
    [bytes("SYNTHETIC\n\n"), "SYNTHETIC", undefined],
    [Buffer.from([0xff]), undefined, "CREDENTIAL_INVALID"],
    [bytes("x".repeat(16385)), undefined, "LIMIT_EXCEEDED"],
    [bytes(""), undefined, "CREDENTIAL_INVALID"],
  ])(
    "bounds and decodes selected credential file",
    async (content, expected, code) => {
      const operation = loadConfiguration({
        env: { KDRIVE_ID: "7", KDRIVE_TOKEN_FILE: "/sensitive/CANARY" },
        argv: [],
        readFile: async () => await Promise.resolve(content),
      });
      if (code)
        await expect(operation).rejects.toMatchObject(
          error(code, code === "LIMIT_EXCEEDED" ? "tokenFile" : "token"),
        );
      else expect((await operation).token).toBe(expected);
    },
  );
  it("sanitizes injected failures and keeps only stable diagnostic data", async () => {
    try {
      await loadConfiguration({
        env: { KDRIVE_ID: "7", KDRIVE_TOKEN_FILE: "/CANARY" },
        argv: [],
        readFile: async () => {
          await Promise.resolve();
          throw new Error("CANARY source excerpt");
        },
      });
      throw new Error("expected failure");
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigurationError);
      expect(JSON.stringify(e)).toBe(
        '{"code":"CREDENTIAL_READ_FAILED","setting":"tokenFile"}',
      );
      expect(String(e)).not.toContain("CANARY");
    }
  });
  it("uses real regular-file/no-follow reads with allowed parent symlinks", async () => {
    const dir = await mkdtemp(join(tmpdir(), "config-files-"));
    const file = join(dir, "token");
    await writeFile(file, "SYNTHETIC\r\n");
    expect(
      (
        await loadConfiguration({
          env: { KDRIVE_ID: "7", KDRIVE_TOKEN_FILE: file },
          argv: [],
        })
      ).token,
    ).toBe("SYNTHETIC");
    const link = join(dir, "link");
    await symlink(file, link);
    for (const path of [link, dir, join(dir, "missing")])
      await expect(
        loadConfiguration({
          env: { KDRIVE_ID: "7", KDRIVE_TOKEN_FILE: path },
          argv: [],
        }),
      ).rejects.toMatchObject(error("CREDENTIAL_READ_FAILED", "tokenFile"));
    await mkdir(join(dir, "real"));
    await writeFile(join(dir, "real", "token"), "SYNTHETIC");
    await symlink(join(dir, "real"), join(dir, "parent"));
    expect(
      (
        await loadConfiguration({
          env: {
            KDRIVE_ID: "7",
            KDRIVE_TOKEN_FILE: join(dir, "parent", "token"),
          },
          argv: [],
        })
      ).token,
    ).toBe("SYNTHETIC");
    await chmod(file, 0);
    await expect(
      loadConfiguration({
        env: { KDRIVE_ID: "7", KDRIVE_TOKEN_FILE: file },
        argv: [],
      }),
    ).rejects.toMatchObject(error("CREDENTIAL_READ_FAILED", "tokenFile"));
    await writeFile(join(dir, "large"), Buffer.alloc(16385));
    await expect(
      loadConfiguration({
        env: { KDRIVE_ID: "7", KDRIVE_TOKEN_FILE: join(dir, "large") },
        argv: [],
      }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "tokenFile"));
  });
  it("rejects replacement identity and growth with synthetic real descriptors", async () => {
    const dir = await mkdtemp(join(tmpdir(), "config-races-"));
    const file = join(dir, "a");
    const other = join(dir, "b");
    await writeFile(file, "SYNTHETIC_A");
    await writeFile(other, "SYNTHETIC_B");
    const originalOpen = fs.open;
    vi.spyOn(fs, "open").mockImplementation(
      async () => await Promise.resolve(originalOpen(other, "r")),
    );
    await expect(readBoundedFile(file, 16384, true)).rejects.toThrow();
    vi.restoreAllMocks();
    vi.spyOn(fs, "open").mockImplementation(async (path, flags) => {
      const handle = await originalOpen(path, flags);
      await writeFile(file, Buffer.alloc(16385));
      return handle;
    });
    await expect(
      loadConfiguration({
        env: { KDRIVE_ID: "7", KDRIVE_TOKEN_FILE: file },
        argv: [],
      }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "tokenFile"));
  });
});

describe("BR-018 BR-023 BR-026 BR-027 boundary and overlap regressions", () => {
  it("canonicalizes uppercase URL schemes through WHATWG", async () => {
    expect(
      (
        await load({
          ...http,
          MCP_PUBLIC_URL: "HTTPS://SERVICE.EXAMPLE:443/mcp/",
          OAUTH_AUDIENCE: "https://service.example/mcp",
        })
      ).publicUrl,
    ).toBe(http.MCP_PUBLIC_URL);
  });
  it("applies byte/count limits before content failures within effective values", async () => {
    await expect(
      load({
        ...http,
        KDRIVE_MCP_MODE: "BAD",
        OAUTH_ALLOWED_SUBJECTS: "é".repeat(513),
      }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "oauthAllowedSubjects"));
    await expect(
      load({ ...http, KDRIVE_MCP_INVITE_DOMAINS: "BAD," + "x".repeat(254) }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "inviteDomains"));
    await expect(
      load({}, ["--bad", "x".repeat(65536), "y".repeat(65536)]),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "cli"));
    await expect(
      load({ OAUTH_UNKNOWN: "x", KDRIVE_MCP_MODE: "x".repeat(65537) }),
    ).rejects.toMatchObject(error("UNKNOWN_SETTING", "environment"));
    await expect(
      load({
        KDRIVE_TOKEN: "",
        KDRIVE_TOKEN_FILE: "relative",
        KDRIVE_ID: "BAD",
      }),
    ).rejects.toMatchObject(error("CONFLICTING_SETTINGS", "token"));
  });
  it("checks YAML primitive shapes even when overridden, but only winning scalar content", async () => {
    await expect(
      load({}, ["--config", "settings.yaml", "--mode", "read"], "mode: [read]"),
    ).rejects.toMatchObject(error("INVALID_VALUE", "mode"));
    expect(
      (
        await load(
          {},
          ["--config", "settings.yaml", "--mode", "read"],
          "mode: BAD",
        )
      ).mode,
    ).toBe("read");
    await expect(
      load({}, ["--config", "settings.yaml"], "sharedWrite: '1'"),
    ).rejects.toMatchObject(error("INVALID_VALUE", "sharedWrite"));
    await expect(
      load({}, ["--config", "settings.yaml"], "maxTreeItems: 1.5"),
    ).rejects.toMatchObject(error("INVALID_VALUE", "maxTreeItems"));
    expect(
      (await load({}, ["--config", "settings.yaml"], "driveIds: [7, 8]"))
        .driveIds,
    ).toEqual([7, 8]);
    await expect(
      load({}, ["--config", "settings.yaml"], "deny: [' /private']"),
    ).rejects.toMatchObject(error("INVALID_VALUE", "deny"));
  });
  it("accepts exact string/list maxima and rejects adjacent values", async () => {
    const path = "/" + "é".repeat(2047) + "a";
    expect(
      (await load({ KDRIVE_MCP_ROOTS: `7:${path}` })).roots[0]?.value,
    ).toBe(path);
    const subjects = Array.from({ length: 256 }, (_, i) => `s${i}`).join(",");
    expect(
      (await load({ ...http, OAUTH_ALLOWED_SUBJECTS: subjects }))
        .oauthAllowedSubjects,
    ).toHaveLength(256);
    await expect(
      load({ ...http, OAUTH_ALLOWED_SUBJECTS: subjects + ",extra" }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "oauthAllowedSubjects"));
    const roots = Array.from({ length: 256 }, (_, i) => `7:${i + 1}`).join(",");
    expect((await load({ KDRIVE_MCP_ROOTS: roots })).roots).toHaveLength(256);
    await expect(
      load({ KDRIVE_MCP_ROOTS: roots + ",7:999" }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "roots"));
    expect(
      (
        await load({
          KDRIVE_IDS: Array.from({ length: 64 }, (_, i) => String(i + 1)).join(
            ",",
          ),
        })
      ).driveIds,
    ).toHaveLength(64);
    expect(
      (await load({ ...http, OAUTH_ALLOWED_SUBJECTS: "é".repeat(512) }))
        .oauthAllowedSubjects[0],
    ).toHaveLength(512);
    expect(
      (await load({ KDRIVE_TOKEN: "x".repeat(16384) })).token,
    ).toHaveLength(16384);
  });
  it("reads no lower priority secret selector and accepts opaque bounded signing bytes", async () => {
    const readFile = vi.fn((path: string) =>
      Promise.resolve(
        path === "/cfg"
          ? bytes(
              "tokenFile: /ignored\noauthUpstreamClientSecretFile: /ignored-secret",
            )
          : Buffer.from([0xff, 0x00, 0x0a]),
      ),
    );
    const c = await loadConfiguration({
      env: { ...base, ...proxy },
      argv: ["--config", "/cfg"],
      readFile,
    });
    expect(c.token).toBe(base.KDRIVE_TOKEN);
    expect(c.oauthUpstreamClientSecret).toBe(
      proxy.OAUTH_UPSTREAM_CLIENT_SECRET,
    );
    expect(c.oauthSigningKey).toEqual(Buffer.from([0xff, 0]));
    expect(readFile.mock.calls.map((c) => c[0])).toEqual([
      "/cfg",
      "/synthetic/key",
    ]);
    for (const [content, code] of [
      [Buffer.alloc(0), "CREDENTIAL_INVALID"],
      [Buffer.alloc(65537), "LIMIT_EXCEEDED"],
    ] as const)
      await expect(
        loadConfiguration({
          env: { ...base, ...proxy },
          argv: [],
          readFile: () => Promise.resolve(content),
        }),
      ).rejects.toMatchObject(error(code, "oauthSigningKeyFile"));
    expect(
      (
        await loadConfiguration({
          env: { ...base, ...proxy },
          argv: [],
          readFile: () => Promise.resolve(Buffer.alloc(65536)),
        })
      ).oauthSigningKey,
    ).toHaveLength(65536);
  });
  it("maps real YAML failures without decoding excerpts or reading credential files", async () => {
    const dir = await mkdtemp(join(tmpdir(), "config-yaml-"));
    for (const file of [dir, join(dir, "missing")])
      await expect(
        loadConfiguration({ env: base, argv: ["--config", file] }),
      ).rejects.toMatchObject(error("CONFIG_READ_FAILED", "configFile"));
    const file = join(dir, "invalid");
    await writeFile(file, Buffer.from([0xff]));
    await expect(
      loadConfiguration({ env: base, argv: ["--config", file] }),
    ).rejects.toMatchObject(error("CONFIG_SYNTAX", "configFile"));
    await writeFile(file, "#".repeat(65536));
    await expect(
      loadConfiguration({ env: base, argv: ["--config", file] }),
    ).rejects.toMatchObject(error("CONFIG_SYNTAX", "configFile"));
    await writeFile(file, "#".repeat(65537));
    await expect(
      loadConfiguration({ env: base, argv: ["--config", file] }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "configFile"));
  });
  it("enforces no-follow during replacement and the streaming limit after metadata", async () => {
    const dir = await mkdtemp(join(tmpdir(), "config-open-race-"));
    const file = join(dir, "token");
    const target = join(dir, "target");
    await writeFile(file, "SYNTHETIC");
    await writeFile(target, "SYNTHETIC_OTHER");
    const originalOpen = fs.open;
    vi.spyOn(fs, "open").mockImplementation(async (path, flags) => {
      await fs.rename(file, join(dir, "old"));
      await symlink(target, file);
      return originalOpen(path, flags);
    });
    await expect(
      loadConfiguration({
        env: { KDRIVE_ID: "7", KDRIVE_TOKEN_FILE: file },
        argv: [],
      }),
    ).rejects.toMatchObject(error("CREDENTIAL_READ_FAILED", "tokenFile"));
    vi.restoreAllMocks();
    const growing = join(dir, "growing");
    await writeFile(growing, "SYNTHETIC");
    vi.spyOn(fs, "open").mockImplementation(async (path, flags) => {
      const handle = await originalOpen(path, flags);
      const stat = await handle.stat();
      vi.spyOn(handle, "stat").mockImplementationOnce(async () => {
        await writeFile(growing, Buffer.alloc(16385));
        return stat;
      });
      return handle;
    });
    await expect(
      loadConfiguration({
        env: { KDRIVE_ID: "7", KDRIVE_TOKEN_FILE: growing },
        argv: [],
      }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "tokenFile"));
  });
  it("rejects final-entry replacement after the bounded read", async () => {
    const dir = await mkdtemp(join(tmpdir(), "config-final-race-"));
    const file = join(dir, "token");
    await writeFile(file, "SYNTHETIC");
    const lstat = fs.lstat;
    let count = 0;
    vi.spyOn(fs, "lstat").mockImplementation(
      async (...args: Parameters<typeof fs.lstat>) => {
        if (++count === 2) {
          await fs.rename(file, join(dir, "old"));
          await writeFile(file, "SYNTHETIC_REPLACEMENT");
        }
        return lstat(...args);
      },
    );
    await expect(
      loadConfiguration({
        env: { KDRIVE_ID: "7", KDRIVE_TOKEN_FILE: file },
        argv: [],
      }),
    ).rejects.toMatchObject(error("CREDENTIAL_READ_FAILED", "tokenFile"));
  });
});
it("BR-017 BR-027 maps values on bare transport flags and atomic upstream conflicts", async () => {
  await expect(load({}, ["--http", "1"])).rejects.toMatchObject(
    error("INVALID_VALUE", "transport"),
  );
  await expect(
    load({ ...proxy, OAUTH_UPSTREAM_CLIENT_SECRET_FILE: "" }),
  ).rejects.toMatchObject(
    error("CONFLICTING_SETTINGS", "oauthUpstreamClientSecret"),
  );
  await expect(
    load({ ...proxy, OAUTH_SIGNING_KEY_FILE: "relative" }),
  ).rejects.toMatchObject(error("INVALID_VALUE", "oauthSigningKeyFile"));
});

describe("BR-017 BR-018 BR-027 frozen v2 CLI budget phases", () => {
  const oversized = "x".repeat(65537);
  it.each([
    [[`--mode=${oversized}`], "LIMIT_EXCEEDED", "mode"],
    [["--mode", oversized], "LIMIT_EXCEEDED", "mode"],
    [["--config", oversized], "LIMIT_EXCEEDED", "configFile"],
    [["--unknown", `--mode=${oversized}`], "UNKNOWN_OPTION", "cli"],
    [[`--mode=${oversized}`, "--unknown"], "UNKNOWN_OPTION", "cli"],
    [["--help", `--mode=${oversized}`], "INVALID_VALUE", "cli"],
    [[`--mode=${oversized}`, "--mode", "read"], "DUPLICATE_OPTION", "cli"],
    [[`--mode=${oversized}`, "--roots"], "INVALID_VALUE", "roots"],
    [[oversized], "UNKNOWN_OPTION", "cli"],
    [
      [`--roots=${oversized}`, `--mode=${"x".repeat(65536)}`],
      "LIMIT_EXCEEDED",
      "cli",
    ],
  ] as const)(
    "maps structure and raw budgets case %#",
    async (argv, code, setting) => {
      await expect(load({}, [...argv])).rejects.toMatchObject(
        error(code, setting),
      );
    },
  );
  it("allows exactly 65536 value bytes in either form and bounds only recognized values", async () => {
    const entries = Array.from(
      { length: 128 },
      (_, i) => `7:/${String(i).padStart(3, "0")}${"x".repeat(505)}`,
    );
    entries[0] += "x";
    const raw = entries.join(",");
    expect(Buffer.byteLength(raw)).toBe(65536);
    for (const argv of [["--roots", raw], [`--roots=${raw}`]])
      expect((await load({}, argv)).roots).toHaveLength(128);
    await expect(load({}, [`--roots=${raw}x`])).rejects.toMatchObject(
      error("LIMIT_EXCEEDED", "roots"),
    );
    await expect(
      load({}, ["--mode=" + "x".repeat(65536)]),
    ).rejects.toMatchObject(error("INVALID_VALUE", "mode"));
  });
});

describe("BR-023 ASCII validation before Unicode case folding (PR review R1)", () => {
  for (const character of ["\u017f", "\u212a"]) {
    it.each([
      [
        "invitation domain",
        "KDRIVE_MCP_INVITE_DOMAINS",
        `${character}.example`,
        "inviteDomains",
      ],
      [
        "email domain",
        "OAUTH_ALLOWED_EMAILS",
        `User@${character}.example`,
        "oauthAllowedEmails",
      ],
      [
        "email local part",
        "OAUTH_ALLOWED_EMAILS",
        `${character}@example.com`,
        "oauthAllowedEmails",
      ],
      [
        "HTTP DNS hostname",
        "MCP_HTTP_HOST",
        `${character}.example`,
        "httpHost",
      ],
      ["HTTP single-label hostname", "MCP_HTTP_HOST", character, "httpHost"],
    ])(
      `rejects ${character} in %s before normalization`,
      async (_context, name, value, setting) => {
        await expect(load({ ...http, [name]: value })).rejects.toMatchObject(
          error("INVALID_VALUE", setting),
        );
      },
    );
  }
  it("keeps ASCII uppercase and A-labels while rejecting Kelvin text before its ASCII lowercase conversion", async () => {
    // The raw Kelvin sign becomes ASCII if lowercased first: validate raw input.
    expect("\u212a.example".toLowerCase()).toBe("k.example");
    await expect(
      load({ KDRIVE_MCP_INVITE_DOMAINS: "\u212a.example" }),
    ).rejects.toMatchObject(error("INVALID_VALUE", "inviteDomains"));
    const config = await load({
      ...http,
      KDRIVE_MCP_INVITE_DOMAINS: "EXAMPLE.COM,XN--BCHER-KVA.EXAMPLE",
      OAUTH_ALLOWED_EMAILS: "User@EXAMPLE.COM,Other@XN--BCHER-KVA.EXAMPLE",
      MCP_HTTP_HOST: "XN--BCHER-KVA.EXAMPLE",
    });
    expect(config.inviteDomains).toEqual([
      "example.com",
      "xn--bcher-kva.example",
    ]);
    expect(config.oauthAllowedEmails).toEqual([
      "User@example.com",
      "Other@xn--bcher-kva.example",
    ]);
  });
});

describe("BR-290 BR-023 v2 BR-024 v3 OAuth state file setting (F-019 AC-01)", () => {
  it("BR-290 resolves a relative path from environment, option and YAML", async () => {
    expect(
      (await load({ ...proxy, OAUTH_STATE_FILE: "a.db" })).oauthStateFile,
    ).toBe("/work/a.db");
    expect(
      (await load(proxy, ["--oauth-state-file", "b.db"])).oauthStateFile,
    ).toBe("/work/b.db");
    expect(
      (
        await load(
          proxy,
          ["--config", "settings.yaml"],
          "oauthStateFile: c.db\n",
        )
      ).oauthStateFile,
    ).toBe("/work/c.db");
    expect(
      (await load({ ...proxy, OAUTH_STATE_FILE: "/abs/d.db" })).oauthStateFile,
    ).toBe("/abs/d.db");
  });

  it("BR-290 has no default", async () => {
    expect((await load(proxy)).oauthStateFile).toBeUndefined();
  });

  it("BR-290 gives the value stderr no special meaning", async () => {
    expect(
      (await load({ ...proxy, OAUTH_STATE_FILE: "stderr" })).oauthStateFile,
    ).toBe("/work/stderr");
  });

  it.each([
    ["stdio", { OAUTH_STATE_FILE: "/s/state.db" }],
    [
      "insecure HTTP",
      {
        KDRIVE_MCP_TRANSPORT: "http",
        KDRIVE_MCP_INSECURE_NO_AUTH: "1",
        OAUTH_STATE_FILE: "/s/state.db",
      },
    ],
    ["delegate", { ...http, OAUTH_STATE_FILE: "/s/state.db" }],
    [
      "delegate-static",
      {
        ...http,
        OAUTH_MODE: "delegate-static",
        OAUTH_STATE_FILE: "/s/state.db",
      },
    ],
  ])("BR-024 v3 refuses the key in %s", async (_name, env) => {
    await expect(load(env)).rejects.toMatchObject(
      error("CONFLICTING_SETTINGS", "oauthStateFile"),
    );
  });

  it("BR-290 refuses a state file that resolves to the audit log", async () => {
    await expect(
      load({
        ...proxy,
        OAUTH_STATE_FILE: "audit/same.log",
        KDRIVE_MCP_AUDIT_LOG: "/work/audit/same.log",
      }),
    ).rejects.toMatchObject(error("CONFLICTING_SETTINGS", "oauthStateFile"));
    await expect(
      load({
        ...proxy,
        OAUTH_STATE_FILE: "/work/audit/same.log",
        KDRIVE_MCP_AUDIT_LOG: "audit/same.log",
      }),
    ).rejects.toMatchObject(error("CONFLICTING_SETTINGS", "oauthStateFile"));
  });

  it("BR-290 refuses an audit log equal to the state journal", async () => {
    await expect(
      load({
        ...proxy,
        OAUTH_STATE_FILE: "/work/state.db",
        KDRIVE_MCP_AUDIT_LOG: "state.db-journal",
      }),
    ).rejects.toMatchObject(error("CONFLICTING_SETTINGS", "oauthStateFile"));
    expect(
      (
        await load({
          ...proxy,
          OAUTH_STATE_FILE: "/work/state.db",
          KDRIVE_MCP_AUDIT_LOG: "state.db-wal",
        })
      ).oauthStateFile,
    ).toBe("/work/state.db");
  });

  it("BR-023 v2 bounds the path to 4,096 characters", async () => {
    expect(
      (await load({ ...proxy, OAUTH_STATE_FILE: "/" + "x".repeat(4095) }))
        .oauthStateFile,
    ).toBe("/" + "x".repeat(4095));
    await expect(
      load({ ...proxy, OAUTH_STATE_FILE: "/" + "x".repeat(4096) }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "oauthStateFile"));
  });

  it.each(["", "a\u0001b", "a\nb", "a\u007fb"])(
    "BR-023 v2 refuses the invalid value %j",
    async (value) => {
      await expect(
        load({ ...proxy, OAUTH_STATE_FILE: value }),
      ).rejects.toMatchObject(error("INVALID_VALUE", "oauthStateFile"));
    },
  );
});

describe("BR-291 BR-023 v3 BR-024 v4 CIMD origin list (F-028 AC-01)", () => {
  const VALID = [
    "https://client.example.com",
    "https://xn--bcher-kva.example",
    "https://a-b.example.org:8443",
    "https://a.b.c.example:65535",
    `https://${"a".repeat(63)}.example`,
  ];
  async function viaEach(value: string[]) {
    const env = await load({
      ...proxy,
      OAUTH_ALLOWED_CLIENT_ID_ORIGINS: value.join(","),
    });
    const option = await load(proxy, [
      `--oauth-allowed-client-id-origins=${value.join(",")}`,
    ]);
    const yaml = await load(
      proxy,
      ["--config", "settings.yaml"],
      `oauthAllowedClientIdOrigins: ${JSON.stringify(value)}\n`,
    );
    return [env, option, yaml].map(
      (config) => config.oauthAllowedClientIdOrigins,
    );
  }

  it("BR-291 loads valid lists from environment, option and YAML", async () => {
    expect(await viaEach(VALID)).toEqual([VALID, VALID, VALID]);
    const sixteen = Array.from(
      { length: 16 },
      (_, n) => `https://c${String(n)}.example.com`,
    );
    expect(await viaEach(sixteen)).toEqual([sixteen, sixteen, sixteen]);
  });

  it("BR-291 defaults to an empty list, also for an empty environment value", async () => {
    expect((await load(proxy)).oauthAllowedClientIdOrigins).toEqual([]);
    expect(
      (await load({ ...proxy, OAUTH_ALLOWED_CLIENT_ID_ORIGINS: "" }))
        .oauthAllowedClientIdOrigins,
    ).toEqual([]);
  });

  const host253 = `${["a".repeat(63), "b".repeat(63), "c".repeat(63)].join(".")}.${"d".repeat(61)}`;
  const INVALID: Array<[string, string[]]> = [
    [
      "17 entries",
      Array.from({ length: 17 }, (_, n) => `https://c${String(n)}.example.com`),
    ],
    [
      "a duplicate",
      ["https://client.example.com", "https://client.example.com"],
    ],
    ["a 1,025-character entry", [`https://${"a".repeat(1009)}.example`]],
    ["http://", ["http://client.example.com"]],
    ["an uppercase host", ["https://Client.example.com"]],
    ["an IP host", ["https://192.0.2.1"]],
    ["localhost", ["https://localhost"]],
    ["a one-label host", ["https://client"]],
    ["a trailing dot", ["https://client.example.com."]],
    ["an all-digit last label", ["https://a.123"]],
    ["an underscore", ["https://client_a.example.com"]],
    ["a label starting with a hyphen", ["https://-client.example.com"]],
    ["a label ending with a hyphen", ["https://client-.example.com"]],
    ["a 64-character label", [`https://${"a".repeat(64)}.example`]],
    ["a 254-character host", [`https://${host253}a`]],
    ["the Unicode host", ["https://b\u00fccher.example"]],
    ["port 443", ["https://client.example.com:443"]],
    ["port 0", ["https://client.example.com:0"]],
    ["port 08080", ["https://client.example.com:08080"]],
    ["port 65536", ["https://client.example.com:65536"]],
    ["a path", ["https://client.example.com/c.json"]],
    ["a trailing slash", ["https://client.example.com/"]],
    ["userinfo", ["https://user@client.example.com"]],
    ["a query", ["https://client.example.com?x=1"]],
    ["a fragment", ["https://client.example.com#f"]],
  ];

  it("BR-291 the 253-character host is valid", async () => {
    expect(host253).toHaveLength(253);
    expect(await viaEach([`https://${host253}`])).toEqual([
      [`https://${host253}`],
      [`https://${host253}`],
      [`https://${host253}`],
    ]);
  });

  it.each(INVALID)(
    "BR-291 refuses %s with INVALID_VALUE from every source",
    async (_case, value) => {
      const expected = error("INVALID_VALUE", "oauthAllowedClientIdOrigins");
      await expect(
        load({ ...proxy, OAUTH_ALLOWED_CLIENT_ID_ORIGINS: value.join(",") }),
      ).rejects.toMatchObject(expected);
      await expect(
        load(proxy, [`--oauth-allowed-client-id-origins=${value.join(",")}`]),
      ).rejects.toMatchObject(expected);
      await expect(
        load(
          proxy,
          ["--config", "settings.yaml"],
          `oauthAllowedClientIdOrigins: ${JSON.stringify(value)}\n`,
        ),
      ).rejects.toMatchObject(expected);
    },
  );

  it.each([
    ["stdio", {}],
    ["delegate", http],
    [
      "authentication off",
      { KDRIVE_MCP_TRANSPORT: "http", KDRIVE_MCP_INSECURE_NO_AUTH: "1" },
    ],
  ])(
    "BR-291 refuses the list with %s as CONFLICTING_SETTINGS",
    async (_case, env) => {
      await expect(
        load({
          ...env,
          OAUTH_ALLOWED_CLIENT_ID_ORIGINS: "https://client.example.com",
        }),
      ).rejects.toMatchObject(
        error("CONFLICTING_SETTINGS", "oauthAllowedClientIdOrigins"),
      );
    },
  );

  it("BR-291 refuses an entry equal to the publicUrl or oauthIssuer origin", async () => {
    for (const origin of ["https://service.example", "https://issuer.example"])
      await expect(
        load({
          ...proxy,
          OAUTH_ALLOWED_CLIENT_ID_ORIGINS: `https://client.example.com,${origin}`,
        }),
      ).rejects.toMatchObject(
        error("CONFLICTING_SETTINGS", "oauthAllowedClientIdOrigins"),
      );
  });
});

it("BR-421 AC-10 loads the list from environment, option and YAML", async () => {
  const list = ["127.0.0.1", "192.0.2.0/24", "2001:db8::/32"];
  const configurations = [
    await load({ ...proxy, MCP_HTTP_TRUSTED_PROXIES: list.join(",") }),
    await load(proxy, ["--http-trusted-proxies", list.join(",")]),
    await load(
      proxy,
      ["--config", "settings.yaml"],
      `httpTrustedProxies: ${JSON.stringify(list)}`,
    ),
  ];
  for (const config of configurations)
    expect(config.httpTrustedProxies).toEqual(list);
});

it("BR-421 AC-10 an empty value is the empty list", async () => {
  for (const config of [
    await load(proxy),
    await load({ ...proxy, MCP_HTTP_TRUSTED_PROXIES: "" }),
    await load(proxy, ["--http-trusted-proxies", ""]),
    await load(proxy, ["--config", "settings.yaml"], "httpTrustedProxies: []"),
  ])
    expect(config.httpTrustedProxies).toEqual([]);
});

it.each(["stdio", "insecure", "delegate"])(
  "BR-421 BR-024 v5 AC-10 refuses the list with %s as CONFLICTING_SETTINGS",
  async (mode) => {
    const env: Record<string, string> =
      mode === "stdio"
        ? {}
        : mode === "insecure"
          ? { KDRIVE_MCP_TRANSPORT: "http", KDRIVE_MCP_INSECURE_NO_AUTH: "1" }
          : http;
    for (const list of [[], ["127.0.0.1"]]) {
      const expected = error("CONFLICTING_SETTINGS", "httpTrustedProxies");
      await expect(
        load({ ...env, MCP_HTTP_TRUSTED_PROXIES: list.join(",") }),
      ).rejects.toMatchObject(expected);
      await expect(
        load(env, ["--http-trusted-proxies", list.join(",")]),
      ).rejects.toMatchObject(expected);
      await expect(
        load(
          env,
          ["--config", "settings.yaml"],
          `httpTrustedProxies: ${JSON.stringify(list)}`,
        ),
      ).rejects.toMatchObject(expected);
    }
  },
);

// F-047: synthetic file inputs only; readers never consult operator files.
const whitespaceProxy = {
  KDRIVE_MCP_TRANSPORT: "http",
  MCP_PUBLIC_URL: "https://service.example.com/mcp",
  OAUTH_MODE: "proxy",
  OAUTH_ISSUER: "https://issuer.example.org",
  OAUTH_ALLOWED_SUBJECTS: "synthetic-subject",
  OAUTH_UPSTREAM_CLIENT_ID: "synthetic-client",
  OAUTH_UPSTREAM_CLIENT_SECRET: "SYNTHETIC_CLIENT_SECRET",
  OAUTH_SIGNING_KEY_FILE: "/synthetic/key",
  OAUTH_ALLOWED_REDIRECT_URIS: "https://client.example.net/callback",
};
const secretFileCases = [
  {
    name: "token",
    inline: "KDRIVE_TOKEN",
    file: "KDRIVE_TOKEN_FILE",
    setting: "token",
    selector: "tokenFile",
    limit: 16384,
  },
  {
    name: "upstream",
    inline: "OAUTH_UPSTREAM_CLIENT_SECRET",
    file: "OAUTH_UPSTREAM_CLIENT_SECRET_FILE",
    setting: "oauthUpstreamClientSecret",
    selector: "oauthUpstreamClientSecretFile",
    limit: 16384,
  },
  {
    name: "signing",
    inline: undefined,
    file: "OAUTH_SIGNING_KEY_FILE",
    setting: "oauthSigningKeyFile",
    selector: "oauthSigningKeyFile",
    limit: 65536,
  },
] as const;
type SecretFileCase = (typeof secretFileCases)[number];
function secretFileEnvironment(kind: SecretFileCase): Record<string, string> {
  const env: Record<string, string> = { ...base, ...whitespaceProxy };
  if (kind.inline) delete env[kind.inline];
  env[kind.file] = "/synthetic/selected";
  return env;
}
function loadSyntheticFile(kind: SecretFileCase, content: Uint8Array) {
  return loadConfiguration({
    argv: [],
    env: secretFileEnvironment(kind),
    readFile: (path) =>
      Promise.resolve(
        path === "/synthetic/selected" ? content : bytes("SYNTHETIC_KEY"),
      ),
  });
}
function loadedSecret(
  config: Awaited<ReturnType<typeof loadConfiguration>>,
  kind: SecretFileCase,
): unknown {
  if (kind.name === "signing") return config.oauthSigningKey;
  return kind.name === "token"
    ? config.token
    : config.oauthUpstreamClientSecret;
}

for (const [index, kind] of secretFileCases.entries()) {
  if (kind.name === "signing") continue;
  const value =
    kind.name === "token" ? "SYNTHETIC_TOKEN" : "SYNTHETIC_CLIENT_SECRET";
  const interior = kind.name === "token" ? "TOKEN" : "CLIENT";
  const textCase = (
    offset: number,
    label: string,
    rows: readonly (readonly [
      Uint8Array,
      string | undefined,
      "CREDENTIAL_BOM"?,
    ])[],
  ) => {
    const ac = String(index * 7 + offset).padStart(2, "0");
    it.each(
      rows.map(([content, expected, expectedError]) => ({
        content,
        expected,
        expectedError,
      })),
    )(
      `BR-026 v3 AC-${ac} ${kind.name} ${label}`,
      async ({ content, expected, expectedError }) => {
        const operation = loadSyntheticFile(kind, content);
        if (expectedError === "CREDENTIAL_BOM")
          await expect(operation).rejects.toMatchObject(
            error("CREDENTIAL_BOM", kind.setting),
          );
        else if (expected === undefined)
          await expect(operation).rejects.toMatchObject(
            error("CREDENTIAL_INVALID", kind.setting),
          );
        else expect(loadedSecret(await operation, kind)).toBe(expected);
      },
    );
  };
  textCase(
    1,
    "trailing LF",
    ["\n", "\n\n"].map((edge) => [bytes(value + edge), value] as const),
  );
  textCase(
    2,
    "trailing CRLF",
    ["\r\n", "\r\n\r\n"].map((edge) => [bytes(value + edge), value] as const),
  );
  textCase(3, "surrounding spaces and tabs", [
    [bytes(" \t" + value + "\t "), value],
    [bytes("\r\n\t " + value + " \t\r\n"), value],
  ]);
  textCase(
    4,
    "empty after trim",
    ["", " ", "\t", "\r", "\n", " \t\r\n\n"].map(
      (content) => [bytes(content), undefined] as const,
    ),
  );
  textCase(
    5,
    "interior whitespace",
    [" ", "\t", "\r", "\n"].map((separator) => {
      const content = "SYNTHETIC" + separator + interior;
      return [bytes(content), separator === " " ? content : undefined] as const;
    }),
  );
  textCase(6, "nontrimmed Unicode", [
    [bytes("\u00a0" + value + "\u00a0"), "\u00a0" + value + "\u00a0"],
    [bytes("\ufeff" + value + "\ufeff"), undefined, "CREDENTIAL_BOM"],
    [bytes("\u2003" + value), "\u2003" + value],
    [bytes(" \u00a0" + value + "\u00a0\n"), "\u00a0" + value + "\u00a0"],
  ]);
  textCase(7, "NUL and invalid encoding", [
    [bytes(" \t\0" + value + "\n"), undefined],
    [Buffer.from([0x20, 0x09, 0xff, 0x20, 0x0a]), undefined],
  ]);
}

it.each(secretFileCases)(
  "BR-026 v2 BR-023 v4 AC-22 raw file budgets precede trimming",
  async (kind) => {
    const core =
      kind.name === "signing"
        ? Buffer.alloc(kind.limit - 1)
        : bytes("x".repeat(kind.limit - 1));
    const config = await loadSyntheticFile(
      kind,
      Buffer.concat([core, bytes("\n")]),
    );
    expect(loadedSecret(config, kind)).toEqual(
      kind.name === "signing" ? core : core.toString(),
    );
    for (const content of [
      Buffer.concat([
        core,
        kind.name === "signing" ? Buffer.from([0, 10]) : bytes("x\n"),
      ]),
      bytes(" ".repeat(kind.limit + 1)),
    ])
      await expect(loadSyntheticFile(kind, content)).rejects.toMatchObject(
        error("LIMIT_EXCEEDED", kind.selector),
      );
    await expect(
      loadSyntheticFile(kind, bytes(" ".repeat(kind.limit))),
    ).rejects.toMatchObject(error("CREDENTIAL_INVALID", kind.setting));
    if (kind.name !== "signing")
      expect(
        loadedSecret(
          await loadSyntheticFile(
            kind,
            bytes(" ".repeat(kind.limit - 1) + "x"),
          ),
          kind,
        ),
      ).toBe("x");
  },
);

it.each(secretFileCases.filter((kind) => kind.name !== "signing"))(
  "BR-026 v2 AC-23 inline credentials remain unchanged",
  async (kind) => {
    const values = [
      " SYNTHETIC  ",
      " ",
      "",
      "SYNTHETIC\n",
      "SYNTHETIC\r\n",
      "\tSYNTHETIC",
      "SYNTHETIC\t",
      "\u00a0SYNTHETIC\u00a0",
      "\ufeffSYNTHETIC\ufeff",
      "x".repeat(16384),
      "x".repeat(16385),
    ];
    for (const value of values) {
      const operation = loadConfiguration({
        argv: [],
        env: { ...base, ...whitespaceProxy, [kind.inline]: value },
        readFile: () => Promise.resolve(bytes("SYNTHETIC_KEY")),
      });
      if (value.length > 16384)
        await expect(operation).rejects.toMatchObject(
          error("LIMIT_EXCEEDED", kind.setting),
        );
      else if (!value || /[\t\r\n]/u.test(value))
        await expect(operation).rejects.toMatchObject(
          error("CREDENTIAL_INVALID", kind.setting),
        );
      else expect(loadedSecret(await operation, kind)).toBe(value);
    }
  },
);

const diagnosticCases = secretFileCases.flatMap((kind) =>
  [1, 7].flatMap((padding) =>
    (["empty", "oversize", "read"] as const).map((failure) => ({
      kind,
      padding,
      failure,
    })),
  ),
);
it.each(diagnosticCases)(
  "BR-026 v2 BR-027 v1 AC-24 guarded reads and diagnostics remain unchanged",
  async ({ kind, padding, failure }) => {
    const log = vi.spyOn(console, "log");
    const warn = vi.spyOn(console, "warn");
    const stderr = vi.spyOn(console, "error");
    const code =
      failure === "empty"
        ? "CREDENTIAL_INVALID"
        : failure === "oversize"
          ? "LIMIT_EXCEEDED"
          : "CREDENTIAL_READ_FAILED";
    const setting = failure === "empty" ? kind.setting : kind.selector;
    const operation = loadConfiguration({
      argv: [],
      env: secretFileEnvironment(kind),
      readFile: (path) => {
        if (path !== "/synthetic/selected")
          return Promise.resolve(bytes("SYNTHETIC_KEY"));
        if (failure === "read")
          return Promise.reject(new Error("SYNTHETIC_READ_FAILURE"));
        return Promise.resolve(
          bytes(
            " ".repeat(failure === "empty" ? padding : kind.limit + padding),
          ),
        );
      },
    });
    try {
      await operation;
      expect.fail("expected configuration refusal");
    } catch (caught) {
      expect(caught).toBeInstanceOf(ConfigurationError);
      if (!(caught instanceof ConfigurationError)) throw caught;
      expect(JSON.stringify(caught)).toBe(JSON.stringify({ code, setting }));
      expect(caught.message).toBe(
        `Configuration error [${code}] (${setting}).`,
      );
    }
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(stderr).not.toHaveBeenCalled();
  },
);

it("BR-026 v2 inline spaces remain significant", async () => {
  expect((await load({ KDRIVE_TOKEN: " " })).token).toBe(" ");
});

// F-049: raw byte fixtures, with fixed titles that never interpolate content.
const bom = Buffer.from([0xef, 0xbb, 0xbf]);
const padding = Buffer.from([0x20, 0x09, 0x0d, 0x0a]);
const synthetic = bytes("SYNTHETIC");
const raw = (...parts: Uint8Array[]) => Buffer.concat(parts);
function bomRows(
  ac: string,
  label: string,
  contents: readonly Uint8Array[],
  kinds: readonly SecretFileCase[] = secretFileCases,
) {
  it.each(
    kinds.flatMap((kind) => contents.map((content) => ({ kind, content }))),
  )(`BR-026 v3 F-049 AC-${ac} ${label}`, async ({ kind, content }) => {
    await expect(loadSyntheticFile(kind, content)).rejects.toMatchObject(
      error("CREDENTIAL_BOM", kind.setting),
    );
  });
}
bomRows("01", "token leading BOM", [raw(bom, synthetic)], [secretFileCases[0]]);
it("BR-026 v3 F-049 AC-02 upstream leading BOM", async () => {
  const kind = secretFileCases[1];
  const reader = vi.fn<FileReader>(() => Promise.resolve(raw(bom, synthetic)));
  await expect(
    loadConfiguration({
      argv: [],
      env: secretFileEnvironment(kind),
      readFile: reader,
    }),
  ).rejects.toMatchObject(error("CREDENTIAL_BOM", kind.setting));
  expect(reader).toHaveBeenCalledTimes(1);
  expect(reader).toHaveBeenCalledWith("/synthetic/selected", 16384, true);
});
bomRows(
  "03",
  "signing leading BOM",
  [
    raw(bom, bytes(syntheticPem().replace(/\n$/u, ""))),
    raw(bom, Buffer.from([0xff, 0])),
  ],
  [secretFileCases[2]],
);
bomRows("04", "raw BOM before trim", [
  raw(bytes("  "), bom, synthetic),
  raw(bom, bytes("  "), synthetic),
  raw(padding, bom, synthetic, padding),
]);
bomRows("05", "BOM only and repeated occurrences", [
  bom,
  raw(padding, bom, padding),
  raw(bom, bom, synthetic),
]);
bomRows("06", "all file BOM positions refused", [
  raw(synthetic, bom),
  raw(synthetic, bom, bytes("Y")),
  raw(synthetic, padding, bom),
  raw(synthetic, padding, bom, padding),
  raw(padding, synthetic, bom, padding),
]);
bomRows("07", "nontrim prefix cannot hide BOM", [
  raw(Buffer.from([0xc2, 0xa0]), bom, synthetic),
  raw(Buffer.from([0xe2, 0x80, 0x83]), bom, synthetic),
]);
it.each(
  secretFileCases
    .slice(0, 2)
    .flatMap((kind) =>
      [
        "\ufeffSYNTHETIC",
        "SYNTHETIC\ufeffY",
        "SYNTHETIC\ufeff",
        " \ufeffSYNTHETIC ",
      ].map((value) => ({ kind, value })),
    ),
)(
  "BR-026 v3 F-049 AC-08 inline BOM remains significant",
  async ({ kind, value }) => {
    if (!kind.inline) throw new Error("expected inline selector");
    const reader = vi.fn(() => Promise.resolve(bytes("SYNTHETIC_KEY")));
    const config = await loadConfiguration({
      argv: [],
      env: { ...base, ...whitespaceProxy, [kind.inline]: value },
      readFile: reader,
    });
    expect(loadedSecret(config, kind)).toBe(value);
    expect(reader).toHaveBeenCalledTimes(1);
    expect(reader).toHaveBeenCalledWith("/synthetic/key", 65536, true);
  },
);
it.each(
  secretFileCases.flatMap((kind) =>
    [false, true].map((overflow) => ({ kind, overflow })),
  ),
)("BR-026 v3 F-049 AC-09 raw limit before BOM", async ({ kind, overflow }) => {
  // BR-023 v4: a returned oversize buffer still loses before content checks.
  await expect(
    loadSyntheticFile(
      kind,
      raw(bom, Buffer.alloc(kind.limit - 3 + Number(overflow), 0x78)),
    ),
  ).rejects.toMatchObject(
    error(
      overflow ? "LIMIT_EXCEEDED" : "CREDENTIAL_BOM",
      overflow ? kind.selector : kind.setting,
    ),
  );
});
it.each(secretFileCases)(
  "BR-026 v3 F-049 AC-10 padding and BOM count toward limit",
  async (kind) => {
    await expect(
      loadSyntheticFile(
        kind,
        raw(padding, bom, Buffer.alloc(kind.limit - 6, 0x20)),
      ),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", kind.selector));
  },
);
it.each(secretFileCases)(
  "BR-026 v3 BR-027 v3 F-049 AC-11 read failure before BOM",
  async (kind) => {
    const operation = loadConfiguration({
      argv: [],
      env: secretFileEnvironment(kind),
      readFile: () => Promise.reject(new Error("SYNTHETIC_READ_CANARY\ufeff")),
    });
    await expect(operation).rejects.toMatchObject(
      error("CREDENTIAL_READ_FAILED", kind.selector),
    );
    await expect(operation).rejects.not.toHaveProperty("cause");
    await expect(operation).rejects.toHaveProperty(
      "message",
      `Configuration error [CREDENTIAL_READ_FAILED] (${kind.selector}).`,
    );
  },
);
bomRows(
  "12",
  "BOM before text validation",
  [
    raw(bom, Buffer.from([0xff])),
    raw(bom, Buffer.from([0])),
    raw(padding, bom, Buffer.from([0xff, 0]), padding),
  ],
  secretFileCases.slice(0, 2),
);
it.each(
  secretFileCases
    .slice(0, 2)
    .flatMap((kind) =>
      [
        [0xef],
        [0xef, 0xbb],
        [0xff, 0xfe, 0x78, 0],
        [0xff],
        [0x78, 0],
        [0x78, 9, 0x79],
      ].map((content) => ({ kind, content })),
    ),
)(
  "BR-026 v3 F-049 AC-13 other invalid text unchanged",
  async ({ kind, content }) => {
    await expect(
      loadSyntheticFile(kind, Buffer.from(content)),
    ).rejects.toMatchObject(error("CREDENTIAL_INVALID", kind.setting));
  },
);
it.each(
  secretFileCases.flatMap((kind) =>
    [Buffer.alloc(0), padding].map((content) => ({ kind, content })),
  ),
)(
  "BR-026 v3 F-049 AC-14 empty and ASCII trim unchanged",
  async ({ kind, content }) => {
    await expect(loadSyntheticFile(kind, content)).rejects.toMatchObject(
      error("CREDENTIAL_INVALID", kind.setting),
    );
  },
);
it.each(
  secretFileCases.slice(0, 2).flatMap((kind) =>
    [
      { content: raw(padding, synthetic, padding), expected: "SYNTHETIC" },
      { content: bytes("X Y"), expected: "X Y" },
    ].map((row) => ({ kind, ...row })),
  ),
)(
  "BR-026 v3 F-049 AC-14 empty and ASCII trim unchanged",
  async ({ kind, content, expected }) => {
    expect(loadedSecret(await loadSyntheticFile(kind, content), kind)).toBe(
      expected,
    );
  },
);
it.each([
  { content: Buffer.from([0xff, 0, 10]), expected: Buffer.from([0xff, 0]) },
  { content: Buffer.from([0xef, 0xbb]), expected: Buffer.from([0xef, 0xbb]) },
])(
  "BR-026 v3 F-049 AC-15 opaque signing bytes unchanged",
  async ({ content, expected }) => {
    expect(
      loadedSecret(
        await loadSyntheticFile(secretFileCases[2], content),
        secretFileCases[2],
      ),
    ).toEqual(expected);
  },
);
it.each(
  secretFileCases.flatMap((kind) =>
    (kind.inline ? [false, true] : [false]).map((conflict) => ({
      kind,
      conflict,
    })),
  ),
)(
  "BR-026 v3 F-049 AC-16 configuration errors before reads",
  async ({ kind, conflict }) => {
    const env = secretFileEnvironment(kind);
    if (conflict && kind.inline) env[kind.inline] = "SYNTHETIC";
    else env.KDRIVE_ID = "0";
    const reader = vi.fn<FileReader>(() =>
      Promise.resolve(raw(bom, synthetic)),
    );
    await expect(
      loadConfiguration({ argv: [], env, readFile: reader }),
    ).rejects.toMatchObject(
      error(
        conflict ? "CONFLICTING_SETTINGS" : "INVALID_VALUE",
        conflict ? kind.setting : "driveId",
      ),
    );
    expect(reader).not.toHaveBeenCalled();
  },
);
it.each(secretFileCases.slice(0, 2))(
  "BR-026 v3 F-049 AC-17 selection and no fallback unchanged",
  async (kind) => {
    if (!kind.inline) throw new Error("expected inline selector");
    const reader = vi.fn<FileReader>(() =>
      Promise.resolve(raw(bom, synthetic)),
    );
    const env = { ...base, ...whitespaceProxy, [kind.inline]: "SYNTHETIC" };
    const selectedInline = await loadConfiguration({
      argv: ["--config", "settings.yaml"],
      env,
      cwd: "/work",
      readFile: (path, ...args) => {
        if (path === "/work/settings.yaml")
          return Promise.resolve(
            bytes(`${kind.selector}: /synthetic/selected\n`),
          );
        if (path === "/synthetic/selected") return reader(path, ...args);
        return Promise.resolve(bytes("SYNTHETIC_KEY"));
      },
    });
    expect(loadedSecret(selectedInline, kind)).toBe("SYNTHETIC");
    expect(reader).not.toHaveBeenCalled();
    const option =
      kind.name === "token"
        ? "--token-file"
        : "--oauth-upstream-client-secret-file";
    await expect(
      loadConfiguration({
        argv: [option, "/synthetic/selected"],
        env,
        readFile: reader,
      }),
    ).rejects.toMatchObject(error("CREDENTIAL_BOM", kind.setting));
    expect(reader).toHaveBeenCalledTimes(1);
  },
);
it.each(
  secretFileCases.flatMap((kind) =>
    [
      raw(bom, synthetic),
      raw(padding, bom, synthetic, padding),
      raw(bom, bom, synthetic),
    ].map((content) => ({ kind, content })),
  ),
)(
  "BR-026 v3 BR-027 v3 F-049 AC-18 fixed BOM diagnostics",
  async ({ kind, content }) => {
    const logs = [
      vi.spyOn(console, "log"),
      vi.spyOn(console, "warn"),
      vi.spyOn(console, "error"),
    ];
    const operation = loadSyntheticFile(kind, content);
    try {
      await operation;
      expect.fail("expected BOM refusal");
    } catch (caught) {
      expect(caught).toBeInstanceOf(ConfigurationError);
      // Keep the existing Error name, with no extra enumerable payload.
      expect(Object.keys(caught as ConfigurationError).sort()).toEqual([
        "code",
        "name",
        "setting",
      ]);
      expect(JSON.stringify(caught)).toBe(
        JSON.stringify(error("CREDENTIAL_BOM", kind.setting)),
      );
      expect(caught).not.toHaveProperty("cause");
      expect((caught as Error).message).toBe(
        `Configuration error [CREDENTIAL_BOM] (${kind.setting}).`,
      );
    }
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  },
);
it("BR-026 v3 F-049 AC-26 YAML config BOM unchanged", async () => {
  const operation = load(
    {},
    ["--config", "settings.yaml"],
    "\ufeffmode: read\n",
  );
  await expect(operation).resolves.toHaveProperty("mode", "read");
  await expect(operation).resolves.not.toHaveProperty("code", "CREDENTIAL_BOM");
});

it.each(
  secretFileCases.flatMap((kind) =>
    [
      "missing",
      "nonregular",
      "final symlink",
      "parent symlink",
      "open identity",
      "final identity",
      "replacement symlink",
      "streaming overflow",
    ].map((scenario) => ({ kind, scenario })),
  ),
)(
  "BR-026 v3 BR-027 v3 F-049 AC-24 guarded reads precede BOM inspection",
  async ({ kind, scenario }) => {
    const directory = await mkdtemp(join(tmpdir(), "config-bom-guard-"));
    const file = join(directory, "selected");
    const target = join(directory, "other");
    const content = raw(bom, synthetic);
    const originalOpen = fs.open;
    try {
      await writeFile(file, content);
      await writeFile(target, content);
      let selected = file;
      if (scenario === "missing") selected = join(directory, "missing");
      if (scenario === "nonregular") selected = directory;
      if (scenario === "final symlink") {
        selected = join(directory, "link");
        await symlink(file, selected);
      }
      if (scenario === "parent symlink") {
        await symlink(directory, join(directory, "parent"));
        selected = join(directory, "parent", "selected");
      }
      if (scenario === "open identity")
        vi.spyOn(fs, "open").mockImplementation(() =>
          originalOpen(target, "r"),
        );
      if (scenario === "final identity") {
        const originalLstat = fs.lstat;
        let count = 0;
        vi.spyOn(fs, "lstat").mockImplementation(
          async (...args: Parameters<typeof fs.lstat>) => {
            if (++count === 2) {
              await fs.rename(file, join(directory, "old"));
              await writeFile(file, content);
            }
            return originalLstat(...args);
          },
        );
      }
      if (scenario === "replacement symlink")
        vi.spyOn(fs, "open").mockImplementation(async (path, flags) => {
          await fs.rename(file, join(directory, "old"));
          await symlink(target, file);
          return originalOpen(path, flags);
        });
      if (scenario === "streaming overflow")
        vi.spyOn(fs, "open").mockImplementation(async (path, flags) => {
          const handle = await originalOpen(path, flags);
          const stat = await handle.stat();
          vi.spyOn(handle, "stat").mockImplementationOnce(async () => {
            await writeFile(file, raw(bom, Buffer.alloc(kind.limit - 2, 0x78)));
            return stat;
          });
          return handle;
        });
      const env = secretFileEnvironment(kind);
      env[kind.file] = selected;
      const operation = loadConfiguration({ argv: [], env });
      const code =
        scenario === "parent symlink"
          ? "CREDENTIAL_BOM"
          : scenario === "streaming overflow"
            ? "LIMIT_EXCEEDED"
            : "CREDENTIAL_READ_FAILED";
      await expect(operation).rejects.toMatchObject(
        error(
          code,
          scenario === "parent symlink" ? kind.setting : kind.selector,
        ),
      );
    } finally {
      vi.restoreAllMocks();
      await rm(directory, { recursive: true, force: true });
    }
  },
);

// F-064: BR-487 token budget and BR-488 subject allowance (BR-023 v5).
describe("F-064 BR-487 and BR-488 proxy token bounds", () => {
  const SUB257 = `"\\é${"x".repeat(249)}`;
  const ac01 = (extra: number) => ({
    ...proxy,
    MCP_PUBLIC_URL: "https://mcp.test/mcp",
    OAUTH_ALLOWED_SUBJECTS: SUB257,
    OAUTH_ALLOWED_EMAILS: "someone@example.com",
    OAUTH_ISSUER: `https://idp.test/${"a".repeat(2154 + extra)}`,
  });
  const ac02 = (extra: number) => ({
    ...proxy,
    MCP_PUBLIC_URL: "https://mcp.test/mcp",
    OAUTH_ALLOWED_CLIENT_ID_ORIGINS: "https://client.example.com",
    OAUTH_ALLOWED_SUBJECTS: SUB257,
    OAUTH_ISSUER: `https://idp.test/${"a".repeat(1461 + extra)}`,
  });
  const ac05 = {
    ...proxy,
    OAUTH_ISSUER: "https://idp.test",
  };

  it("BR-487 AC-04 one byte over the budget refuses startup", async () => {
    expect(Buffer.byteLength(ac01(0).OAUTH_ISSUER)).toBe(2171);
    expect(Buffer.byteLength(ac02(0).OAUTH_ISSUER)).toBe(1478);
    await expect(load(ac01(0))).resolves.toBeDefined();
    await expect(load(ac02(0))).resolves.toBeDefined();
    await expect(load(ac01(1))).rejects.toMatchObject(
      error("LIMIT_EXCEEDED", "oauthIssuer"),
    );
    await expect(load(ac02(1))).rejects.toMatchObject(
      error("LIMIT_EXCEEDED", "oauthIssuer"),
    );
    await expect(load(ac01(1))).rejects.toBeInstanceOf(ConfigurationError);

    const run = await runMain({
      argv: [],
      env: { ...base, ...ac01(1) },
      lookup: undefined,
      connect: undefined,
    });
    expect(run.stderr()).toBe(
      "Configuration error [LIMIT_EXCEEDED] (oauthIssuer).\n",
    );
    expect(run.exits).toEqual([1]);
    expect(run.handle).toBeUndefined();
    expect(run.stdout()).toBe("");
  });

  it("BR-487 AC-05 the refusal names publicUrl when the public URL dominates", async () => {
    const publicUrl = `https://mcp.test/${"a".repeat(1224)}`;
    expect(Buffer.byteLength(publicUrl)).toBe(1241);
    await expect(
      load({ ...ac05, MCP_PUBLIC_URL: publicUrl }),
    ).resolves.toBeDefined();
    await expect(
      load({ ...ac05, MCP_PUBLIC_URL: `${publicUrl}a` }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "publicUrl"));
  });

  it("BR-487 AC-06 the budget measures canonical and escaped binding strings", async () => {
    const publicUrl = "https://mcp.test/mcp";
    const issuerOf = (n: number) => `https://idp.test/${"é".repeat(n)}`;
    const budgetOf = (n: number) =>
      tokenBudget({
        ...stateBinding({ publicUrl, oauthIssuer: issuerOf(n) }),
        clientIdOrigins: false,
        emails: false,
      });
    let n = 0;
    while (budgetOf(n).payloadBytes <= MAX_PAYLOAD_BYTES) n += 1;
    expect(n).toBe(408);
    expect(budgetOf(408).payloadBytes).toBe(2929);
    expect(budgetOf(407).payloadBytes).toBe(2923);
    expect(budgetOf(407).payloadBytes).toBe(481 + 6 * 407);
    expect(Buffer.byteLength(issuerOf(408))).toBeLessThanOrEqual(4096);
    const env = (count: number) => ({
      ...ac05,
      MCP_PUBLIC_URL: publicUrl,
      OAUTH_ISSUER: issuerOf(count),
    });
    await expect(load(env(408))).rejects.toMatchObject(
      error("LIMIT_EXCEEDED", "oauthIssuer"),
    );
    await expect(load(env(407))).resolves.toBeDefined();

    // A `"` survives in a WHATWG host and costs two bytes in the payload.
    const quoted = stateBinding({
      publicUrl: 'https://mc"p.test/mcp',
      oauthIssuer: "https://idp.test",
    });
    expect(quoted.issuer).toBe('https://mc"p.test/mcp');
    const key = loadSigningKey(new TextEncoder().encode(syntheticPem()));
    const clientId = `https://client.example.com/${"c".repeat(1024 - 27)}`;
    expect(Buffer.byteLength(clientId)).toBe(1024);
    const token = await signAccessToken(key, {
      iss: quoted.issuer,
      sub: SUB257,
      upstream_iss: quoted.upstreamIssuer,
      aud: quoted.audience,
      client_id: clientId,
      iat: 1_800_000_000,
      exp: 1_800_003_600,
      jti: "j".repeat(22),
      email: `"é${"x".repeat(238)}@example.com`,
      email_verified: false,
    });
    const payload = Buffer.from(token.split(".")[1] ?? "", "base64url");
    const budget = tokenBudget({
      ...quoted,
      clientIdOrigins: true,
      emails: true,
    });
    expect(budget.payloadBytes).toBe(payload.length);
    expect(Buffer.byteLength(token)).toBe(budget.tokenBytes);
  });

  it("BR-488 AC-07 proxy-mode subject entries are bounded by the sub allowance", async () => {
    const cases: Array<[string, boolean]> = [
      ["x".repeat(255), true],
      ["x".repeat(256), false],
      [`"${"x".repeat(254)}`, false],
      [`"${"x".repeat(253)}`, true],
      [`${"é".repeat(127)}x`, true],
    ];
    for (const [subject, accepted] of cases) {
      const loading = load({ ...proxy, OAUTH_ALLOWED_SUBJECTS: subject });
      if (accepted) await expect(loading, subject).resolves.toBeDefined();
      else
        await expect(loading, subject).rejects.toMatchObject(
          error("LIMIT_EXCEEDED", "oauthAllowedSubjects"),
        );
    }
    await expect(
      load({
        ...proxy,
        OAUTH_ALLOWED_SUBJECTS: "x".repeat(256),
        OAUTH_ISSUER: `https://idp.test/${"a".repeat(3000)}`,
      }),
    ).rejects.toMatchObject(error("LIMIT_EXCEEDED", "oauthAllowedSubjects"));
  });

  it("BR-488 AC-08 delegate modes keep the 1,024-byte subject bound and no token budget", async () => {
    const publicUrl = `https://service.example/${"a".repeat(2000 - 24)}`;
    const issuer = `https://issuer.example/${"b".repeat(2000 - 23)}`;
    expect(Buffer.byteLength(publicUrl)).toBe(2000);
    expect(Buffer.byteLength(issuer)).toBe(2000);
    const env = (subject: string) => ({
      ...http,
      MCP_PUBLIC_URL: publicUrl,
      OAUTH_ISSUER: issuer,
      OAUTH_ALLOWED_SUBJECTS: subject,
    });
    await expect(load(env("x".repeat(1024)))).resolves.toBeDefined();
    await expect(
      load({ ...env("x".repeat(1024)), OAUTH_MODE: "delegate-static" }),
    ).resolves.toBeDefined();
    await expect(load(env("x".repeat(1025)))).rejects.toMatchObject(
      error("LIMIT_EXCEEDED", "oauthAllowedSubjects"),
    );
  });
});

describe("BR-024 v6 public URL host (F-067)", () => {
  const refused = (publicUrl: string) =>
    load({ ...http, MCP_PUBLIC_URL: publicUrl });
  it.each(['https://mc"p.test/mcp', "https://mc%22p.test/mcp"])(
    "BR-024 v6 AC-01 refuses a public URL host holding a double quote (%s)",
    async (publicUrl) => {
      await expect(refused(publicUrl)).rejects.toMatchObject(
        error("INVALID_VALUE", "publicUrl"),
      );
    },
  );
  it.each([
    ..."`{}$&'()*+,;=!~".split("").map((c) => `https://mc${c}p.test/mcp`),
    "https://mc%7Bp.test/mcp",
  ])(
    "BR-024 v6 AC-02 refuses a public URL host holding %s",
    async (publicUrl) => {
      await expect(refused(publicUrl)).rejects.toMatchObject(
        error("INVALID_VALUE", "publicUrl"),
      );
    },
  );
  it.each([
    ["https://kdrive_mcp:3000/mcp", "https://kdrive_mcp:3000/mcp"],
    ["https://MC_P.Example/mcp", "https://mc_p.example/mcp"],
    ["https://bücher.example/mcp", "https://xn--bcher-kva.example/mcp"],
    ["https://127.0.0.1:8443/mcp", "https://127.0.0.1:8443/mcp"],
    ["https://[2001:DB8::1]:8443/mcp", "https://[2001:db8::1]:8443/mcp"],
    ["https://mc%41p.example/mcp", "https://mcap.example/mcp"],
    ["https://service.example/m\"c'|x", "https://service.example/m%22c'|x"],
  ])(
    "BR-024 v6 AC-03 accepts and canonicalizes the public URL %s",
    async (publicUrl, canonical) => {
      const c = await load({ ...http, MCP_PUBLIC_URL: publicUrl });
      expect(c.publicUrl).toBe(canonical);
    },
  );
  it("BR-024 v6 AC-03 accepts and canonicalizes the public URL http://127.0.0.1:3000/mcp", async () => {
    const c = await load({
      KDRIVE_MCP_TRANSPORT: "http",
      KDRIVE_MCP_INSECURE_NO_AUTH: "1",
      MCP_PUBLIC_URL: "http://127.0.0.1:3000/mcp",
    });
    expect(c.publicUrl).toBe("http://127.0.0.1:3000/mcp");
  });
  it.each([
    [
      "insecure HTTP",
      {
        KDRIVE_MCP_TRANSPORT: "http",
        KDRIVE_MCP_INSECURE_NO_AUTH: "1",
        MCP_PUBLIC_URL: 'http://mc"p.test:3000/mcp',
      },
    ],
    ["stdio", { MCP_PUBLIC_URL: 'https://mc"p.test/mcp' }],
  ])(
    "BR-024 v6 AC-04 a refused public URL host is a value error before cross-field checks (%s)",
    async (_name, env) => {
      await expect(load(env)).rejects.toMatchObject(
        error("INVALID_VALUE", "publicUrl"),
      );
    },
  );
});
