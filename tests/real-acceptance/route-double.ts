import { shareReply, versionReply } from "./protocol-decisions.ts";
import { object } from "../../scripts/real-acceptance/admission.ts";
import type { Provider, Reply } from "../../scripts/real-acceptance/probe.ts";
import { composition } from "./support.ts";

export const candidateRoutes = {
  anchor: "upload",
  versions: "versions",
  timestamp: "timestamp",
  share: "share",
  versionDelete: "version-delete",
  trash: "trash",
  trashPurge: "trash-purge",
} as const;
export type Candidate = keyof typeof candidateRoutes;
type Request = Parameters<Provider["request"]>;
type Fault = "unsupported" | "contradiction" | "none";
interface State {
  deletedVersion: boolean;
  removedShare: boolean;
  purged: boolean;
  anchorWritten: boolean;
  childWritten: boolean;
  shareCreated: boolean;
}
function selected(candidate: Candidate, [route, method, params]: Request) {
  if (route !== candidateRoutes[candidate]) return false;
  if (candidate === "versions") return true;
  if (method === "GET") return false;
  if (candidate === "timestamp") return true;
  return candidate !== "anchor" || params.id === 11;
}
function syntheticWrite(
  state: State,
  candidate: Candidate,
  fault: Fault,
  route: Request[0],
): Reply | undefined {
  switch (route) {
    case "version-delete":
      state.deletedVersion =
        candidate !== "versionDelete" || fault !== "contradiction";
      return { status: 200 };
    case "share-delete":
      state.removedShare = true;
      return { status: 200 };
    case "trash-purge":
      state.purged = candidate !== "trashPurge" || fault !== "contradiction";
      return { status: 200 };
    default:
      return undefined;
  }
}
function contradictsDownload(
  candidate: Candidate,
  id: number | undefined,
  state: State,
) {
  // V2 also downloads the initial child; corrupt only the version read-back.
  return (
    (candidate === "versions" && id === 12 && state.childWritten) ||
    (candidate === "anchor" && id === 11 && state.anchorWritten)
  );
}
function readReply(
  state: State,
  candidate: Candidate,
  fault: Fault,
  [route, method, params]: Request,
  reply: Reply,
): Reply {
  if (route === "versions" && state.deletedVersion) return versionReply([]);
  if (route === "share" && method === "GET") {
    return shareReply(
      state.shareCreated &&
        !state.removedShare &&
        !(candidate === "share" && fault === "contradiction"),
    );
  }

  if (route === "trash-read" && params.id === 12 && state.purged)
    return { status: 404 };
  return contradictionReply(
    state,
    candidate,
    fault,
    [route, method, params],
    reply,
  );
}
function contradictionReply(
  state: State,
  candidate: Candidate,
  fault: Fault,
  [route, , params]: [Request[0], Request[1], Request[2]],
  reply: Reply,
): Reply {
  if (fault !== "contradiction") return reply;
  if (
    route === "download" &&
    contradictsDownload(candidate, params.id, state)
  ) {
    return { status: 200, content: "contradiction" };
  }
  if (candidate === "trash" && route === "trash-read" && params.id === 12) {
    return { ...reply, data: { ...object(reply.data), status: "ok" } };
  }
  return reply;
}
// Independently successful routes expose accidental cross-route inference.
export function routeComposition(candidate: Candidate, fault: Fault) {
  const c = composition();
  const request = c.provider.request.bind(c.provider);
  const state: State = {
    deletedVersion: false,
    removedShare: false,
    purged: false,
    anchorWritten: false,
    childWritten: false,
    shareCreated: false,
  };
  const attempted: string[] = [];
  c.provider.request = async (...parameters) => {
    const [route, method, params] = parameters;
    attempted.push(`${route}:${method}`);
    if (fault !== "none" && selected(candidate, parameters)) {
      if (fault === "unsupported") return { status: 405 };
      if (candidate === "timestamp") {
        return request(
          route,
          method,
          { ...params, modified: c.setup.modified },
          parameters[3],
          parameters[4],
          parameters[5],
        );
      }
    }
    const synthetic = syntheticWrite(state, candidate, fault, route);
    if (synthetic) return synthetic;
    const reply = await request(...parameters);
    if (route === "share" && method === "POST") state.shareCreated = true;
    if (route === "upload" && params.id === 11)
      state.anchorWritten = parameters[3] !== c.setup.initial;
    if (route === "upload" && params.id === 12) state.childWritten = true;
    return readReply(state, candidate, fault, parameters, reply);
  };
  return { ...c, attempted };
}
