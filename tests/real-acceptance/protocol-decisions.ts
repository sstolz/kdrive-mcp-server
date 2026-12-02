import type { Reply } from "../../scripts/real-acceptance/probe-protocol.ts";

// Synthetic candidate response shapes exercise the v2 production predicates;
// they do not establish that these fields have been observed on the provider.
export function shareReply(enabled: boolean): Reply {
  return { status: 200, data: { enabled } };
}
export function versionReply(ids: number[]): Reply {
  return { status: 200, data: ids.map((id) => ({ id })) };
}
