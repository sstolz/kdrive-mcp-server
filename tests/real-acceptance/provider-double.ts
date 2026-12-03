import { shareReply, versionReply } from "./protocol-decisions.ts";
import type { Alias, Method } from "../../scripts/real-acceptance/operator.ts";
import type {
  Provider,
  Params,
  Reply,
  ResolvedSetup as Setup,
} from "../../scripts/real-acceptance/probe.ts";
import type { Options } from "./support.ts";
export function providerDouble(setup: Setup, options: Options) {
  // Synthetic v2 shapes exercise discovery; candidate fields remain unobserved.
  const itemShape = (
    id: number,
    parent: number,
    name: string,
    type = "dir",
  ) => ({
    id,
    parent_id: parent,
    name,
    type,
    drive_id: 101,
    status: "ok",
    created_by: "9",
  });
  const items = new Map<number, Record<string, unknown>>([
    [1, itemShape(1, 1, "root")],
    [3, itemShape(3, 1, "kdrive-mcp-acceptance-marker")],
    [10, itemShape(10, 3, "kdrive-mcp-acceptance-probe")],
    [
      11,
      {
        ...itemShape(11, 10, setup.anchorName, "file"),
        last_modified_at: setup.modified,
      },
    ],
  ]);
  if ("owner" in options) {
    for (const id of [10, 11]) {
      const item = items.get(id)!;
      item.created_by = options.owner;
    }
  }
  if (options.fault === "residual")
    items.set(13, {
      ...itemShape(13, 10, "old-live-probe", "file"),
    });
  const content = new Map<number, string>([[11, setup.initial]]);
  let nextId = 12;
  let lostReadback = false;
  let sharePresent = false;

  function inventory(): Reply {
    const drives = [{ id: 101, role: "admin" }];
    if (options.variant === "extra-drive")
      drives.push({ id: 102, role: "external" });
    if (options.variant === "duplicate")
      drives.push({ id: 101, role: "admin" });
    if (options.variant === "missing-drive") drives.length = 0;
    return {
      status: 200,
      data: {
        drives,
        ...(options.variant === "no-identity"
          ? {}
          : {
              user: {
                id: options.variant === "identity-mismatch" ? "foreign" : 9,
              },
            }),
        ...(options.variant === "truncated" ? { has_more: true } : {}),
      },
    };
  }

  function item(params: Params): Reply {
    if (params.id === 12 && options.fault === "readback" && !lostReadback) {
      lostReadback = true;
      throw new Error("private-canary");
    }
    return {
      status: items.has(params.id!) ? 200 : 404,
      data: items.get(params.id!),
    };
  }
  function read(route: Alias, params: Params): Reply {
    switch (route) {
      case "item":
        return item(params);
      case "children":
        return {
          status: 200,
          data: [...items.values()].filter(
            (item) =>
              item.parent_id === params.id &&
              item.id !== params.id &&
              item.status !== "trashed",
          ),
          has_more: false,
        };
      case "download":
        return { status: 200, content: content.get(params.id!) ?? "" };
      case "versions":
        return options.unsupported ? { status: 405 } : versionReply([1]);
      case "share":
        return options.unsupported ? { status: 405 } : shareReply(sharePresent);
      case "trash-read":
        return params.id === undefined
          ? {
              status: 200,
              data: [...items.values()].filter(
                (item) => item.status === "trashed",
              ),
              has_more: false,
            }
          : { status: 200, data: items.get(params.id) };
      default:
        return { status: 405 };
    }
  }
  function upload(route: Alias, params: Params, body: unknown): Reply {
    if (route === "create") {
      const id = nextId++;
      items.set(id, {
        ...itemShape(id, 10, params.name!, "file"),
        last_modified_at: setup.modified,
      });
      content.set(id, String(body));
      if (options.fault === "lost-create" || options.fault === "dispatch")
        throw new Error("lost create private-canary");
      return { status: 200, data: { id } };
    }
    if (route === "upload") {
      content.set(params.id!, String(body));
      items.get(params.id!)!.last_modified_at = setup.modified + 10;
      return { status: 200, data: items.get(params.id!) };
    }
    return { status: 405 };
  }
  function timestamp(params: Params, body: unknown): Reply {
    if (options.unsupported) return { status: 405 };
    content.set(params.id!, String(body));
    items.get(params.id!)!.last_modified_at = params.modified;
    return { status: 200, data: items.get(params.id!) };
  }
  function dispose(params: Params): Reply {
    if (options.fault === "cleanup")
      throw new Error("cleanup lost private-canary");
    items.get(params.id!)!.status = "trashed";
    provider.trashed = true;
    return { status: 200 };
  }
  function respond(
    route: Alias,
    method: Method,
    params: Params,
    body: unknown,
  ): Reply {
    provider.calls.push(route);
    if (options.unauthorized) return { status: 401 };
    if (method !== "GET") {
      provider.writes.push({
        route,
        ...(params.id === undefined ? {} : { id: params.id }),
      });
    }
    switch (route) {
      case "init":
        return inventory();
      case "create":
      case "upload":
        return upload(route, params, body);
      case "timestamp":
        return timestamp(params, body);
      case "share":
        if (method === "POST" && !options.unsupported) sharePresent = true;
        return read(route, params);
      case "share-delete":
        sharePresent = false;
        return { status: 200 };
      case "trash":
        return dispose(params);
      default:
        return read(route, params);
    }
  }
  const provider: Provider & {
    calls: string[];
    tokenCalls: { route: Alias; token: string }[];
    writes: { route: Alias; id?: number }[];
    trashed: boolean;
    shareState(): boolean;
  } = {
    calls: [],
    tokenCalls: [],
    writes: [],
    trashed: false,
    shareState: () => sharePresent,
    request: (route, method, params, body, _signal, token) => {
      provider.tokenCalls.push({ route, token });
      return Promise.resolve().then(() => {
        const reply = respond(route, method, params, body);
        return reply.status >= 200 &&
          reply.status < 300 &&
          (method !== "DELETE" || reply.data !== undefined)
          ? { ...reply, result: "success" }
          : reply;
      });
    },
  };
  return provider;
}
