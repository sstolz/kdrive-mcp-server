import {
  v2Composition,
  jsonReply,
  type Exchange,
  type RawPage,
} from "./v2-double.ts";
import type { Provider, Reply } from "../../scripts/real-acceptance/probe.ts";
/** Two independent synthetic stores; no provider credentials or real identifiers. */
export function bComposition(
  options: {
    invitation?: "accepted" | "pending" | "rejected" | "cancelled";
  } = {},
) {
  const a = v2Composition();
  const email = ["synthetic-a", "invalid"].join("@");
  Object.assign(a.setup, { bToken: "private-B-canary" });
  const items = new Map<number, Record<string, unknown>>();
  items.set(3, {
    id: 3,
    drive_id: 202,
    parent_id: 1,
    name: "kdrive-mcp-acceptance-marker",
    type: "dir",
    status: "ok",
    created_by: 19,
  });
  const init: RawPage = {
    result: "success",
    data: { drives: [{ id: 202, role: "admin" }] },
  };
  const calls: Exchange[] = [],
    writes: Exchange[] = [],
    events: string[] = [];
  const before: ((call: Exchange) => Reply | undefined)[] = [];
  const faults: ((call: Exchange, reply: Reply) => Reply | undefined)[] = [];
  let folder = 0,
    sharing = false,
    invitation = false;
  const own = () => ({
    id: items.get(3)?.created_by,
    access: "user",
    right: "manage",
    status: "active",
    email: ["synthetic-b", "invalid"].join("@"),
    name: "synthetic-entry-name",
  });
  const entry = () => ({
    id: 9,
    access: "user",
    right: "write",
    status: options.invitation ?? "accepted",
    email,
    name: "synthetic-entry-name",
  });
  const request = a.provider.request.bind(a.provider);
  function itemReply(params: Exchange["params"], token: string): Reply {
    if (token === a.setup.token && !sharing) return { status: 401 };
    if (!items.has(params.id!)) return { status: 404 };
    return jsonReply({
      result: "success",
      data: { ...items.get(params.id!), capabilities: { can_write: true } },
    });
  }
  function trashReply(params: Exchange["params"]): Reply {
    if (params.id !== undefined && !items.has(params.id))
      return { status: 404 };
    return jsonReply({
      result: "success",
      data:
        params.id === undefined
          ? [...items.values()].filter((item) => item.status === "trashed")
          : items.get(params.id),
      has_more: false,
    });
  }
  function readReply(call: Exchange): Reply {
    const { route, params, token } = call;
    switch (route) {
      case "b-init":
        return jsonReply(init);
      case "b-users":
        return jsonReply({
          data: [
            { id: items.get(3)?.created_by, role: "admin", status: "active" },
          ],
        });
      case "b-invitations":
        return jsonReply({ data: [] });
      case "b-children":
        return jsonReply({
          result: "success",
          data: [...items.values()].filter(
            (item) => item.parent_id === params.id && item.status === "ok",
          ),
          has_more: false,
        });
      case "b-item":
        return itemReply(params, token);
      case "b-access":
        return jsonReply({
          result: "success",
          data: [own(), ...(invitation ? [entry()] : [])],
        });
      case "shared-with-me":
        return jsonReply({
          result: "success",
          data: sharing ? [{ id: folder, drive_id: 202, type: "dir" }] : [],
          has_more: false,
        });
      case "b-trash-read":
        return trashReply(params);
      default:
        return { status: 405 };
    }
  }
  function writeReply(call: Exchange): Reply {
    switch (call.route) {
      case "b-directory":
        folder = 44;
        items.set(folder, {
          ...items.get(3),
          id: folder,
          parent_id: 3,
          name: call.params.name,
        });
        return jsonReply({ result: "success", data: { id: folder } });
      case "b-share":
        invitation = true;
        sharing = !options.invitation || options.invitation === "accepted";
        return jsonReply(
          {
            result: "success",
            data: [
              {
                id: 777,
                result: true,
                message: "synthetic-provider-message",
                access: entry(),
              },
            ],
          },
          201,
        );
      case "b-access-delete":
        invitation = false;
        sharing = false;
        return { status: 204, emptyBody: true };
      case "b-trash":
        if (items.has(folder)) items.get(folder)!.status = "trashed";
        return { status: 204, emptyBody: true };
      case "b-trash-purge":
        items.delete(folder);
        return { status: 204, emptyBody: true };
      default:
        return { status: 405 };
    }
  }
  const provider: Provider = {
    async request(route, method, params, body, signal, token) {
      events.push(route);
      if (!route.startsWith("b-") && route !== "shared-with-me")
        return request(route, method, params, body, signal, token);
      const call: Exchange = {
        route,
        method,
        params: structuredClone(params),
        body,
        token,
      };
      calls.push(call);
      if (method !== "GET") writes.push(call);
      let reply = before
        .map((fault) => fault(call))
        .find((reply) => reply !== undefined);
      if (!reply) {
        reply = method === "GET" ? readReply(call) : writeReply(call);
      }
      return faults.reduce(
        (result, fault) => fault(call, result) ?? result,
        reply,
      );
    },
  };
  a.deps.provider = provider;
  return {
    a,
    operator: a.operator,
    journal: a.journal,
    deps: a.deps,
    provider,
    setup: a.setup,
    items,
    init,
    calls,
    writes,
    events,
    before,
    faults,
    email,
    folder: () => folder,
    summary: a.summary,
    snapshot: () => ({
      items: structuredClone([...items.entries()]),
      folder,
      sharing,
      invitation,
    }),
    restore: (state: {
      items: [number, Record<string, unknown>][];
      folder: number;
      sharing: boolean;
      invitation: boolean;
    }) => {
      items.clear();
      for (const [id, value] of state.items) items.set(id, value);
      folder = state.folder;
      sharing = state.sharing;
      invitation = state.invitation;
    },
  };
}

const aAncestry = ["item", "item"];
export const qualifiedAProtocol = [
  "init",
  "children",
  "item",
  "children",
  "item",
  "children",
  "item",
  "download",
  "trash-read",
  "trash-read",
  ...aAncestry,
  "create",
  "item",
  "download",
  ...aAncestry,
  "item",
  "timestamp",
  "item",
  "download",
  ...aAncestry,
  "item",
  "upload",
  "download",
  ...aAncestry,
  "item",
  "upload",
  "download",
  "versions",
  "share",
  ...aAncestry,
  "item",
  "share",
  "share",
  ...aAncestry,
  "item",
  "version-delete",
  "versions",
  "share",
  ...aAncestry,
  "item",
  "share-delete",
  "share",
  ...aAncestry,
  "item",
  "trash",
  "trash-read",
  "trash-read",
  "trash-read",
  ...aAncestry,
  "trash-read",
  "trash-purge",
  "trash-read",
  "download",
  ...aAncestry,
  "item",
  "timestamp",
  "item",
  "download",
  // Clean final state lists the prefix; the anchor was verified just above.
  "children",
];
