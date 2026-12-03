import type { Reply } from "../../scripts/real-acceptance/probe-protocol.ts";

// Synthetic candidate response shapes exercise the v2 production predicates;
// they do not establish that these fields have been observed on the provider.
export function shareReply(present: boolean): Reply {
  return {
    status: 200,
    result: "success",
    data: present
      ? { file_id: 12, right: "public", url: "private-link-canary" }
      : null,
  };
}
export function versionReply(ids: number[]): Reply {
  return { status: 200, data: ids.map((id) => ({ id })) };
}
