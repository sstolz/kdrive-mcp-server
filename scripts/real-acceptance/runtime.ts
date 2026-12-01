import { admission, type Admission, type Api } from "./admission.ts";
import {
  qualify,
  type Setup,
  type Provider,
  Journal,
  type ProbeResult,
} from "./probe.ts";
import { Operator } from "./operator.ts";
export { TOKEN_FAILURE } from "./probe.ts";
export interface Provenance {
  sha: string;
  run: string;
  attempt: number;
  date: string;
}
export interface Summary extends ProbeResult, Provenance {
  version: 1;
  mode: "qualification";
  policy: "qualified" | "refused";
  metrics: ReturnType<Operator["metrics"]>;
  maximumWindow: number;
  pacingWait: number;
  localState: "removed" | "unresolved";
}
export interface RuntimeDeps {
  context: Provenance;
  inspect(): Promise<Admission>;
  api: Api;
  load(): Promise<Setup>;
  provider: Provider;
  operator: Operator;
  journal: Journal;
  remove(): Promise<void>;
  checkpoint?(summary: Summary): Promise<void>;
}
export async function runQualification(d: RuntimeDeps): Promise<Summary> {
  let policy: Summary["policy"] = "refused";
  let result: ProbeResult = {
    success: false,
    results: {},
    cleanup: "not needed",
    failure: "refused",
  };
  let localState: Summary["localState"] = "unresolved";
  try {
    await admission(await d.inspect(), d.api, (s) => {
      policy = s;
    });
    const setup = await d.load();
    await d.checkpoint?.({
      version: 1,
      mode: "qualification",
      ...d.context,
      success: false,
      results: { B: setup.B ? "deferred in v1" : "pending setup" },
      cleanup: "unresolved",
      failure: "probe failed",
      policy,
      metrics: d.operator.metrics(),
      maximumWindow: d.operator.maximumWindow,
      pacingWait: d.operator.pacingWait,
      localState: "unresolved",
    });
    result = await qualify(setup, d.provider, d.operator, d.journal);
  } catch {
    result.success = false;
  } finally {
    try {
      await d.remove();
      localState = "removed";
    } catch {
      result.success = false;
    }
  }
  return {
    version: 1,
    mode: "qualification",
    ...d.context,
    ...result,
    policy,
    metrics: d.operator.metrics(),
    maximumWindow: d.operator.maximumWindow,
    pacingWait: d.operator.pacingWait,
    localState,
  };
}
