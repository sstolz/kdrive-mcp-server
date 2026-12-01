import {
  providerChecks,
  good,
  collectDrives,
  verifyInventory,
  qualifyIdentityValues,
  type Reply,
  type ProbeChecks,
} from "../../scripts/real-acceptance/probe-protocol.ts";
import type { Options } from "./support.ts";

// Abstract protocol decisions, NOT provider response fields or qualification
// evidence. Recorded init lacks identity/completeness; share/version candidate
// response contracts have not been observed. Downstream tests inject decisions
// independently, while the real boundary is tested with recorded shapes.
const shares = new WeakMap<Reply, boolean>();
const versions = new WeakMap<Reply, number[]>();
export function shareReply(enabled: boolean): Reply {
  const reply: Reply = { status: 200 };
  shares.set(reply, enabled);
  return reply;
}
export function versionReply(ids: number[]): Reply {
  const reply: Reply = { status: 200 };
  versions.set(reply, ids);
  return reply;
}
export function protocolDecisions(options: Options = {}): ProbeChecks {
  return {
    ...providerChecks,
    async boundary(setup, provider, operator) {
      for (let page = 0; page < 2; page++) {
        good(
          await operator.call("init", "GET", (signal) =>
            provider.request(
              "init",
              "GET",
              { drive: setup.drive },
              undefined,
              signal,
              setup.token,
            ),
          ),
        );
      }
      const found = new Set<number>();
      const ids = options.variant === "missing-drive" ? [] : [101, 102];
      if (options.variant === "extra-drive") ids.push(103);
      if (options.variant === "duplicate") ids.push(101);
      collectDrives({ drives: ids.map((id) => ({ id })) }, found);
      if (options.variant === "truncated")
        throw new Error("inventory not qualified");
      verifyInventory(found, setup.drives);
      const available = options.variant !== "no-identity";
      const identity = qualifyIdentityValues(
        available ? "8" : undefined,
        available
          ? options.variant === "identity-mismatch"
            ? "foreign"
            : "9"
          : undefined,
        setup.identity,
      );
      return {
        inventory: "qualified",
        identity: identity ? "qualified" : "not qualified",
      };
    },
    share: (reply) => shares.get(reply),
    versions: (reply) => versions.get(reply),
  };
}
