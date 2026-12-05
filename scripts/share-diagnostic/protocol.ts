export type Operation =
  | "init"
  | "children"
  | "item"
  | "unscoped"
  | "scoped"
  | "access"
  | "create"
  | "share"
  | "revoke"
  | "trash"
  | "purge"
  | "trash-read";
export interface Coordinates {
  drive?: number;
  id?: number;
  user?: number;
  cursor?: string;
}
export interface Reply {
  status: number;
  data?: unknown;
  raw?: Record<string, unknown>;
  has_more?: unknown;
  cursor?: unknown;
  retryAfter?: string;
}
export interface Client {
  readonly sensitiveValues?: readonly string[];
  request(
    account: "A" | "B",
    op: Operation,
    params?: Coordinates,
    body?: unknown,
  ): Promise<Reply>;
}
export interface Metadata {
  runId: string;
  attempt: string;
  sha: string;
}
export function validateMetadata(value: Metadata) {
  if (
    !/^[1-9]\d{0,19}$/u.test(value.runId) ||
    !/^[1-9]\d{0,5}$/u.test(value.attempt) ||
    !/^[a-f0-9]{40}$/u.test(value.sha)
  )
    throw new Error("metadata refused");
}
export function statusClass(status: number): string {
  if (status >= 500 && status <= 599) return "5xx";
  return Number.isInteger(status) && status >= 100 && status <= 499
    ? String(status)
    : "transport";
}
