import type { Alias, Method } from "../../scripts/real-acceptance/operator.ts";
import type {
  Provider,
  Params,
  Reply,
  Setup,
} from "../../scripts/real-acceptance/probe.ts";
import type { Options } from "./support.ts";
export function providerDouble(setup: Setup, options: Options) {
  const items = new Map<number, Record<string, unknown>>([
    [10, { id: 10, user_id: "9" }],
    [
      11,
      {
        id: 11,
        parent_id: 10,
        user_id: "9",
        name: setup.anchorName,
        last_modified_at: setup.modified,
      },
    ],
  ]);
  if ("owner" in options) {
    for (const item of items.values()) {
      item.user_id = options.owner;
    }
  }
  if (options.fault === "residual")
    items.set(13, {
      id: 13,
      parent_id: 10,
      user_id: "9",
      name: "old-live-probe",
    });
  const content = new Map<number, string>([[11, setup.initial]]);
  let lostReadback = false;
  let shareEnabled = false;

  function inventory(params: Params): Reply {
    const identity =
      options.variant === "no-identity"
        ? {}
        : {
            account: { id: "8" },
            user: {
              id: options.variant === "identity-mismatch" ? "foreign" : "9",
            },
          };
    let drives: { id: number; received?: boolean }[] = params.cursor
      ? [{ id: 102, received: true }]
      : [{ id: 101 }];
    if (options.variant === "extra-drive") drives.push({ id: 103 });
    if (options.variant === "missing-drive") drives = [];
    if (options.variant === "duplicate" && params.cursor)
      drives = [{ id: 101 }];
    return {
      status: 200,
      data: { ...identity, drives },
      has_more: options.variant === "truncated" ? undefined : !params.cursor,
      cursor: "page-two",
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
            (item) => item.parent_id === 10 && item.is_trashed !== true,
          ),
          has_more: false,
        };
      case "download":
        return { status: 200, content: content.get(params.id!) ?? "" };
      case "versions":
        return options.unsupported
          ? { status: 405 }
          : { status: 200, data: [{ id: 1 }] };
      case "share":
        return options.unsupported
          ? { status: 405 }
          : { status: 200, data: { enabled: shareEnabled } };
      case "trash-read":
        return params.id === undefined
          ? {
              status: 200,
              data: [...items.values()].filter(
                (item) => item.is_trashed === true,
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
      items.set(12, {
        id: 12,
        parent_id: 10,
        user_id: "9",
        name: params.name,
        last_modified_at: 1000,
      });
      if (options.fault === "lost-create" || options.fault === "dispatch")
        throw new Error("lost create private-canary");
      return { status: 200, data: { id: 12 } };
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
    Object.assign(items.get(params.id!)!, body);
    return { status: 200, data: items.get(params.id!) };
  }
  function dispose(params: Params): Reply {
    if (options.fault === "cleanup")
      throw new Error("cleanup lost private-canary");
    items.get(params.id!)!.is_trashed = true;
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
        return inventory(params);
      case "create":
      case "upload":
        return upload(route, params, body);
      case "timestamp":
        return timestamp(params, body);
      case "share":
        if (method === "POST" && !options.unsupported) shareEnabled = true;
        return read(route, params);
      case "share-delete":
        shareEnabled = false;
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
  } = {
    calls: [],
    tokenCalls: [],
    writes: [],
    trashed: false,
    request: (route, method, params, body, _signal, token) => {
      provider.tokenCalls.push({ route, token });
      return Promise.resolve().then(() => respond(route, method, params, body));
    },
  };
  return provider;
}
