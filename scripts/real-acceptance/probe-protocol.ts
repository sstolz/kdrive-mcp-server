export { Presence } from "./presence.ts";
import { appendFileSync, fsyncSync, openSync, closeSync } from "node:fs";
import { object } from "./admission.ts";
import {
  exploratory,
  type Operator,
  type Alias,
  type Method,
} from "./operator.ts";
export const TOKEN_FAILURE =
  "ACCEPTANCE_TOKEN_INVALID_OR_ACCESS_LOST: token invalid or access lost; verify test-drive access or replace the affected account token in the protected real-acceptance environment and update its expiry setup record";
export type Status =
  "qualified" | "not qualified" | "pending setup" | "failed" | "not run";
export interface Credentials {
  token: string;
  bSetup?: import("./b-protocol.ts").BSetup;
  bToken?: string | undefined;
  aEmail?: string | undefined;
}
export type Setup = Credentials | ResolvedSetup;
export interface ResolvedSetup {
  token: string;
  bSetup?: import("./b-protocol.ts").BSetup;
  bToken?: string | undefined;
  aEmail?: string | undefined;
  identity: { account: string; user: string };
  drives: number[];
  drive: number;
  prefix: number;
  anchor: number;
  anchorName: string;
  initial: string;
  modified: number;
  B?: Omit<ResolvedSetup, "B">;
}
export interface Params {
  drive: number;
  id?: number;
  parent?: number;
  name?: string;
  cursor?: string;
  size?: number;
  conflict?: "error" | "version";
  version?: number;
  modified?: number;
  access?: number;
}
export interface Reply {
  status: number;
  emptyBody?: boolean;
  raw?: Record<string, unknown>;
  headers?: Record<string, string>;
  result?: unknown;
  data?: unknown;
  has_more?: unknown;
  cursor?: unknown;
  content?: string;
  location?: string;
}
export interface Provider {
  request(
    route: Alias,
    method: Method,
    params: Params,
    body: unknown,
    signal: AbortSignal,
    token: string,
  ): Promise<Reply>;
  storage?(location: string, signal: AbortSignal): Promise<Reply>;
}
export interface Intent {
  operation?: string;
  route: Alias;
  params: Params;
  expected: unknown;
  state: "intent" | "dispatched" | "ack" | "unresolved";
}
export class Journal {
  readonly entries: Intent[] = [];
  unresolved = false;
  readonly targets = new Set<number>();
  private readonly file: string | undefined;
  constructor(file?: string) {
    this.file = file;
  }
  record(entry: Intent) {
    if (this.entries.length >= 240) throw new Error("journal bound");
    this.entries.push(structuredClone(entry));
    if (this.file) {
      const fileDescriptor = openSync(this.file, "a", 0o600);
      try {
        appendFileSync(fileDescriptor, `${JSON.stringify(entry)}\n`);
        fsyncSync(fileDescriptor);
      } finally {
        closeSync(fileDescriptor);
      }
    }
  }
}
export type IdentityBinding =
  | "init-match"
  | "first-create-bound"
  | "contradiction"
  | "unresolved"
  | "not-attempted";
export interface ProbeResult {
  shareAbsence: import("./v3-protocol.ts").ShareAbsence;
  shareCleanupAbsence: import("./v3-protocol.ts").CleanupAbsence;
  mutationFailureStatus: import("./v3-protocol.ts").MutationFailures;
  fieldPresence?: import("./presence.ts").FieldPresence;
  identityBinding?: IdentityBinding;
  success: boolean;
  results: Record<string, Status>;
  cleanup: "clean" | "retained trash/history" | "unresolved" | "not needed";
  failure: "none" | "token invalid or access lost" | "refused" | "probe failed";
}
export const unsupported = (reply: Reply) =>
  [401, 403, 404, 405, 422, 501].includes(reply.status);
export function good(reply: Reply) {
  if (reply.status === 401) throw new Error(TOKEN_FAILURE);
  if (reply.status < 200 || reply.status >= 300)
    throw new Error("probe failed");
  return reply;
}
export function numeric(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 1)
    throw new Error("invalid id");
  return Number(value);
}
export async function call(
  setup: Setup,
  provider: Provider,
  operator: Operator,
  route: Alias,
  method: Method = "GET",
  params: Partial<Params> = {},
  body?: unknown,
  expectedAccess = route === "trash-read"
    ? params.id !== undefined
    : !exploratory(route, method),
  onDispatch?: () => void,
) {
  operator.reserve(route === "download" ? 2 : 1, 47);
  const reply = await operator.call(
    route,
    method,
    (signal) => {
      onDispatch?.();
      return provider.request(
        route,
        method,
        { drive: "drive" in setup ? setup.drive : 0, ...params },
        body,
        signal,
        setup.token,
      );
    },
    expectedAccess,
  );
  if (route === "download" && reply.status === 302) {
    const storage = provider.storage?.bind(provider);
    const location = reply.location;
    if (!storage || !location) throw new Error("redirect refused");
    return operator.call("storage", "GET", (signal) =>
      storage(location, signal),
    );
  }
  return reply;
}
/** Fixed fail-closed provider predicates; synthetic success is not observation. */
export const providerChecks = {
  share(reply: Reply): string | undefined {
    const data = object(reply.data);
    return typeof data.right === "string" ? data.right : undefined;
  },
  versions(reply: Reply): number[] | undefined {
    if (!Array.isArray(reply.data)) return undefined;
    return reply.data.map((value) => numeric(object(value).id));
  },
};
