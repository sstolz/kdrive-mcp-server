import { admission, type Admission, type Api } from "./admission.ts";
import {
  qualify,
  type Setup,
  type Provider,
  Journal,
  type ProbeResult,
} from "./probe.ts";
import { Presence, type FieldPresence } from "./presence.ts";
import type { IdentityBinding } from "./probe-protocol.ts";
import type { ProbeChecks } from "./probe-protocol.ts";
import { Operator } from "./operator.ts";
export { TOKEN_FAILURE } from "./probe.ts";
export interface Provenance {
  sha: string;
  run: string;
  attempt: number;
  date: string;
}
export interface Summary extends ProbeResult, Provenance {
  version: 2;
  fieldPresence: FieldPresence;
  identityBinding: IdentityBinding;
  mode: "qualification";
  policy: "qualified" | "refused";
  metrics: ReturnType<Operator["metrics"]>;
  maximumWindow: number;
  pacingWait: number;
  localState: "removed" | "unresolved";
}
export interface RuntimeDeps {
  checks?: ProbeChecks | undefined;
  context: Provenance;
  inspect(): Admission | Promise<Admission>;
  api: Api;
  load(): Setup | Promise<Setup>;
  provider: Provider;
  operator: Operator;
  journal: Journal;
  remove(): void | Promise<void>;
  checkpoint?(summary: Summary): void | Promise<void>;
}
export async function runQualification(
  dependencies: RuntimeDeps,
): Promise<Summary> {
  let policy: Summary["policy"] = "refused";
  let result: ProbeResult = {
    success: false,
    results: {},
    cleanup: "not needed",
    failure: "refused",
  };
  let localState: Summary["localState"] = "unresolved";
  try {
    await admission(
      await dependencies.inspect(),
      dependencies.api,
      (status) => {
        policy = status;
      },
    );
    const setup = await dependencies.load();
    result = {
      success: false,
      results: { B: "pending setup" },
      cleanup: "unresolved",
      failure: "probe failed",
    };
    await dependencies.checkpoint?.({
      version: 2,
      fieldPresence: new Presence().snapshot(),
      identityBinding: "not-attempted",
      mode: "qualification",
      ...dependencies.context,
      success: false,
      results: { B: "pending setup" },
      cleanup: "unresolved",
      failure: "probe failed",
      policy,
      metrics: dependencies.operator.metrics(),
      maximumWindow: dependencies.operator.maximumWindow,
      pacingWait: dependencies.operator.pacingWait,
      localState: "unresolved",
    });
    result = await qualify(
      setup,
      dependencies.provider,
      dependencies.operator,
      dependencies.journal,
      dependencies.checks,
    );
    if (dependencies.checks && result.identityBinding === undefined) {
      result.identityBinding =
        result.results.identity === "qualified"
          ? "init-match"
          : "not-attempted";
    }
  } catch {
    result.success = false;
  } finally {
    try {
      await dependencies.remove();
      localState = "removed";
    } catch {
      result.success = false;
    }
  }
  return {
    version: 2,
    fieldPresence: new Presence().snapshot(),
    identityBinding: "not-attempted",
    mode: "qualification",
    ...dependencies.context,
    ...result,
    policy,
    metrics: dependencies.operator.metrics(),
    maximumWindow: dependencies.operator.maximumWindow,
    pacingWait: dependencies.operator.pacingWait,
    localState,
  };
}
