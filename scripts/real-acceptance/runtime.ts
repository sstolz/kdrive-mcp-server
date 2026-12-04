import { qualifyDiscovered } from "./probe-discovery.ts";
import { BProbe, type BState } from "./b-probe.ts";
import {
  bSetup,
  emptyB,
  type BSetup,
  type BQualification,
} from "./b-protocol.ts";
import { admission, type Admission, type Api } from "./admission.ts";
import {
  type Setup,
  type Provider,
  Journal,
  type ProbeResult,
} from "./probe.ts";
import { Presence, type FieldPresence } from "./presence.ts";
import type { IdentityBinding } from "./probe-protocol.ts";
import { Operator } from "./operator.ts";
export { TOKEN_FAILURE } from "./probe.ts";
export interface Provenance {
  sha: string;
  run: string;
  attempt: number;
  date: string;
}
export interface Summary extends ProbeResult, Provenance {
  version: 4;
  bSetup: BSetup;
  tokenLostAccount: Operator["tokenLostAccount"];
  bQualification: BQualification;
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
  context: Provenance;
  inspect(): Admission | Promise<Admission>;
  api: Api;
  load(): Setup | Promise<Setup>;
  provider: Provider;
  operator: Operator;
  journal: Journal;
  remove(): void | Promise<void>;
  persistB?(state: BState, allocation: ReturnType<Operator["snapshot"]>): void;
  checkpoint?(summary: Summary): void | Promise<void>;
}
function mergeBResult(result: ProbeResult, b: BProbe, operator: Operator) {
  result.results.B = b.result(result);
  result.mutationFailureStatus = {
    ...result.mutationFailureStatus,
    ...b.state.failures,
  };
  const flags = result.fieldPresence ?? new Presence().snapshot();
  for (const key of Object.keys(flags) as (keyof FieldPresence)[])
    flags[key] ||= b.state.presence[key];
  result.fieldPresence = flags;
  if (operator.tokenLost || operator.bTokenLost)
    result.failure = "token invalid or access lost";
}
export async function runQualification(
  dependencies: RuntimeDeps,
): Promise<Summary> {
  let bState: BSetup = "absent";
  let b: BProbe | undefined;
  let aDrive = 0,
    aActor = "";
  let policy: Summary["policy"] = "refused";
  let result: ProbeResult = {
    shareAbsence: "not-run",
    shareCleanupAbsence: "not-run",
    mutationFailureStatus: {},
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
    bState = setup.bSetup ?? bSetup(setup.bToken, setup.aEmail);
    if (bState === "present") {
      let dispatchCheckpoint = false;
      const persist = () => {
        if (b)
          dependencies.persistB?.(b.state, dependencies.operator.snapshot());
      };
      const save = async () => {
        persist();
        if (!b?.state.dispatched || dispatchCheckpoint) return;
        await dependencies.checkpoint?.({
          version: 4,
          bSetup: bState,
          tokenLostAccount: dependencies.operator.tokenLostAccount,
          bQualification: { ...b.state.qualification, cleanup: "unresolved" },
          fieldPresence: result.fieldPresence ?? new Presence().snapshot(),
          identityBinding: result.identityBinding ?? "not-attempted",
          mode: "qualification",
          ...dependencies.context,
          ...result,
          results: { ...result.results, B: "failed" },
          cleanup: "unresolved",
          success: false,
          policy,
          metrics: dependencies.operator.metrics(),
          maximumWindow: dependencies.operator.maximumWindow,
          pacingWait: dependencies.operator.pacingWait,
          localState: "unresolved",
        });
        dispatchCheckpoint = true;
      };
      b = new BProbe(
        setup,
        dependencies.provider,
        dependencies.operator,
        dependencies.journal,
        undefined,
        save,
      );
      dependencies.operator.onChange = persist;
    }
    result = {
      shareAbsence: "not-run",
      shareCleanupAbsence: "not-run",
      mutationFailureStatus: {},
      success: false,
      results: { B: bState === "present" ? "not run" : "pending setup" },
      cleanup: "unresolved",
      failure: "probe failed",
    };
    await dependencies.checkpoint?.({
      version: 4,
      bSetup: bState,
      tokenLostAccount: dependencies.operator.tokenLostAccount,
      bQualification: b?.state.qualification ?? emptyB(),
      fieldPresence: new Presence().snapshot(),
      identityBinding: "not-attempted",
      mode: "qualification",
      ...dependencies.context,
      shareAbsence: "not-run",
      shareCleanupAbsence: "not-run",
      mutationFailureStatus: {},
      success: false,
      results: { B: bState === "present" ? "not run" : "pending setup" },
      cleanup: "unresolved",
      failure: "probe failed",
      policy,
      metrics: dependencies.operator.metrics(),
      maximumWindow: dependencies.operator.maximumWindow,
      pacingWait: dependencies.operator.pacingWait,
      localState: "unresolved",
    });
    await b?.init();
    result = await qualifyDiscovered(
      setup,
      dependencies.provider,
      dependencies.operator,
      dependencies.journal,
      {
        bPresent: bState === "present",
        ...(b?.state.drive ? { bDrive: b.state.drive } : {}),
        resolved: (drive, actor) => {
          aDrive = drive;
          aActor = actor;
        },
      },
    );
    if (b) {
      await dependencies.checkpoint?.({
        version: 4,
        bSetup: bState,
        tokenLostAccount: dependencies.operator.tokenLostAccount,
        bQualification: b.state.qualification,
        fieldPresence: result.fieldPresence ?? new Presence().snapshot(),
        identityBinding: result.identityBinding ?? "not-attempted",
        mode: "qualification",
        ...dependencies.context,
        ...result,
        results: { ...result.results, B: "not run" },
        success: false,
        policy,
        metrics: dependencies.operator.metrics(),
        maximumWindow: dependencies.operator.maximumWindow,
        pacingWait: dependencies.operator.pacingWait,
        localState: "unresolved",
      });
      await b.run({ drive: aDrive, actor: aActor, result });
      mergeBResult(result, b, dependencies.operator);
    }
    result.success &&=
      bState === "absent" ||
      (bState === "present" && result.results.B === "qualified");
  } catch {
    result.success = false;
    if (b) result.results.B = b.result(result);
    if (dependencies.operator.tokenLost || dependencies.operator.bTokenLost)
      result.failure = "token invalid or access lost";
  } finally {
    try {
      await dependencies.remove();
      localState = "removed";
    } catch {
      result.success = false;
    }
  }
  return {
    version: 4,
    bSetup: bState,
    tokenLostAccount: dependencies.operator.tokenLostAccount,
    bQualification: b?.state.qualification ?? emptyB(),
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
