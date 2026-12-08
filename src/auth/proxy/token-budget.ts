// F-064 BR-487 v1: the byte budget of an access token the proxy issues
// (BR-138 v2), against the bearer admission limit (BR-158 v1). Pure.
import { MAX_TOKEN_BYTES } from "../../http/limits.js";

/** BR-023: the byte bound of one `oauthAllowedEmails` entry. */
export const EMAIL_ENTRY_MAX_BYTES = 254;
/** BR-133: the UTF-8 byte bound of the upstream `sub`. */
const SUB_MAX_BYTES = 255;
/** BR-305: the byte bound of a CIMD client ID. */
const CIMD_CLIENT_ID_MAX_BYTES = 1024;
/** A registered client ID: `random(32)` in base64url. */
const REGISTERED_CLIENT_ID_LENGTH = 43;
/** The RFC 7638 SHA-256 thumbprint `kid`, in base64url. */
const KID_LENGTH = 43;
/** An ES256 signature in JWS form. */
const SIGNATURE_BYTES = 64;
/** `jti`: 16 random bytes in base64url. */
const JTI_LENGTH = 22;
/** The smallest 10-digit `iat` or `exp`. */
const TEN_DIGITS = 1_000_000_000;

/** `cs(v)`: the UTF-8 bytes of `v` as a JSON string, quotes included. */
export function jsonStringBytes(value: string): number {
  return Buffer.byteLength(JSON.stringify(value));
}

function base64urlLength(bytes: number): number {
  return Math.ceil((4 * bytes) / 3);
}

const HEADER_BYTES = Buffer.byteLength(
  JSON.stringify({ alg: "ES256", typ: "at+jwt", kid: "k".repeat(KID_LENGTH) }),
);
/** Header, signature and the two dots of the compact form: 198. */
export const TOKEN_OVERHEAD =
  base64urlLength(HEADER_BYTES) + base64urlLength(SIGNATURE_BYTES) + 2;

/** The compact token length for a payload of `payloadBytes` bytes. */
export function tokenBytes(payloadBytes: number): number {
  return TOKEN_OVERHEAD + base64urlLength(payloadBytes);
}

/** The largest payload whose token fits `MAX_TOKEN_BYTES`: 2,923. */
export const MAX_PAYLOAD_BYTES = Math.floor(
  ((MAX_TOKEN_BYTES - TOKEN_OVERHEAD) * 3) / 4,
);

const EMPTY = jsonStringBytes("");
/** Payload bytes outside the five string values: 116. */
const FIXED_PAYLOAD_BYTES =
  Buffer.byteLength(
    JSON.stringify({
      iss: "",
      sub: "",
      upstream_iss: "",
      aud: "",
      client_id: "",
      iat: TEN_DIGITS,
      exp: TEN_DIGITS,
      jti: "j".repeat(JTI_LENGTH),
    }),
  ) -
  5 * EMPTY;
/** BR-133 v3: the largest `cs(sub)`: 257. */
export const SUB_ALLOWANCE = SUB_MAX_BYTES + EMPTY;
/** BR-138 v2: the largest `cs(email)` emitted: 256. */
export const EMAIL_ALLOWANCE = EMAIL_ENTRY_MAX_BYTES + EMPTY;
const REGISTERED_CLIENT_ID_BYTES = REGISTERED_CLIENT_ID_LENGTH + EMPTY;
const CIMD_CLIENT_ID_BYTES = CIMD_CLIENT_ID_MAX_BYTES + EMPTY;
/** `,"email":` + the email allowance + `,"email_verified":false`: 288. */
const EMAIL_MEMBERS_BYTES =
  Buffer.byteLength(',"email":') +
  EMAIL_ALLOWANCE +
  Buffer.byteLength(',"email_verified":false');

export interface TokenBudgetInput {
  /** The BR-296 binding strings (`stateBinding()`). */
  issuer: string;
  audience: string;
  upstreamIssuer: string;
  /** `oauthAllowedClientIdOrigins` is nonempty. */
  clientIdOrigins: boolean;
  /** `oauthAllowedEmails` is nonempty. */
  emails: boolean;
}

export interface TokenBudget {
  /** `Pmax`: the largest payload the configuration can produce. */
  payloadBytes: number;
  /** `Tmax`: the largest compact token. */
  tokenBytes: number;
  /** The bytes left for the three binding strings. */
  room: number;
  /** `Tmax` ≤ `MAX_TOKEN_BYTES`. */
  fits: boolean;
  /** The setting a refusal names: the larger URL contribution. */
  setting: "publicUrl" | "oauthIssuer";
}

/** BR-487 v1: the worst-case size of a token issued under a configuration. */
export function tokenBudget(input: TokenBudgetInput): TokenBudget {
  const reserved =
    FIXED_PAYLOAD_BYTES +
    (input.clientIdOrigins
      ? CIMD_CLIENT_ID_BYTES
      : REGISTERED_CLIENT_ID_BYTES) +
    SUB_ALLOWANCE +
    (input.emails ? EMAIL_MEMBERS_BYTES : 0);
  const issuer = jsonStringBytes(input.issuer);
  const audience = jsonStringBytes(input.audience);
  const upstream = jsonStringBytes(input.upstreamIssuer);
  const payloadBytes = reserved + issuer + audience + upstream;
  const total = tokenBytes(payloadBytes);
  return {
    payloadBytes,
    tokenBytes: total,
    room: MAX_PAYLOAD_BYTES - reserved,
    fits: total <= MAX_TOKEN_BYTES,
    setting: upstream > issuer + audience ? "oauthIssuer" : "publicUrl",
  };
}
