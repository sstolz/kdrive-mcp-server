import { readFileSync } from "node:fs";
import {
  Operator,
  type Alias,
  type Method,
} from "../../scripts/real-acceptance/operator.ts";
import {
  Journal,
  qualify,
  type Params,
  type Provider,
  type Reply,
  type Setup,
} from "../../scripts/real-acceptance/probe.ts";
import { admitted, policy, sha } from "./support.ts";
import {
  runQualification,
  type RuntimeDeps,
} from "../../scripts/real-acceptance/runtime.ts";

export const markerName = "kdrive-mcp-acceptance-marker";
export const prefixName = "kdrive-mcp-acceptance-probe";
export const anchorName = "kdrive-mcp-acceptance-anchor.txt";
export const canonical = "kdrive-mcp-acceptance-anchor-v2\n";
export const canonicalTime = 1700000000;
export interface Exchange {
  route: Alias;
  method: Method;
  params: Params;
  body: unknown;
  token: string;
}
export interface RawPage {
  result?: unknown;
  data?: unknown;
  [key: string]: unknown;
}
export function recordedInit(): RawPage {
  const fixture = JSON.parse(
    readFileSync("tests/fixtures/kdrive/recorded-20261109095250.json", "utf8"),
  ) as {
    exchanges: { template: string; hops: { json?: RawPage }[] }[];
  };
  const raw = fixture.exchanges.find(
    (entry) => entry.template === "/2/drive/init",
  )?.hops[0]?.json;
  if (!raw) throw new Error("recorded init missing");
  return structuredClone(raw);
}
export function jsonReply(raw: RawPage, status = 200): Reply {
  // Projected recordings must be serialized anew, never replay declared lengths.
  const body = JSON.stringify(raw);
  return {
    status,
    ...(JSON.parse(body) as RawPage),
    raw: JSON.parse(body) as RawPage,
    headers: { "content-length": String(Buffer.byteLength(body)) },
  };
}
export function v2Composition(
  options: {
    bootstrap?: boolean;
    privateMarker?: boolean;
    initUser?: unknown;
    setter?: number;
    purge?: number;
  } = {},
) {
  // Token-only Setup contract: no caller-supplied identity/drive/target state.
  const setup: Setup = { token: "private-canary" };
  const items = new Map<number, Record<string, unknown>>();
  const content = new Map<number, string>();
  const item = (id: number, parent: number, name: string, type = "dir") => ({
    id,
    drive_id: 101,
    parent_id: parent,
    name,
    type,
    status: "ok",
    created_by: 9,
  });
  items.set(1, item(1, 1, "root"));
  if (options.privateMarker) items.set(2, item(2, 1, "Private"));
  items.set(3, item(3, options.privateMarker ? 2 : 1, markerName));
  if (!options.bootstrap) {
    items.set(10, item(10, 3, prefixName));
    items.set(11, {
      ...item(11, 10, anchorName, "file"),
      last_modified_at: canonicalTime,
    });
    content.set(11, canonical);
  }
  let time = 0;
  const starts: number[] = [];
  const operator = new Operator({
    now: () => time,
    sleep: (ms) => {
      time += ms;
      return Promise.resolve();
    },
  });
  const journal = new Journal();
  const calls: Exchange[] = [];
  const writes: Exchange[] = [];
  let nextId = 20;
  let shared = false;
  let version = false;
  const init: RawPage = {
    result: "success",
    data: { drives: [{ id: 101, role: "admin" }] },
  };
  if ("initUser" in options)
    (init.data as Record<string, unknown>).user = { id: options.initUser };
  const pages = new Map<string, RawPage>();
  const faults: ((call: Exchange, reply: Reply) => Reply | undefined)[] = [];
  const before: ((call: Exchange) => Reply | undefined)[] = [];
  function trashResponse(params: Params): Reply {
    if (params.id !== undefined && !items.has(params.id))
      return { status: 404 };
    return jsonReply({
      result: "success",
      data:
        params.id === undefined
          ? [...items.values()].filter(
              (entry) =>
                entry.status === "trashed" &&
                (params.parent === undefined ||
                  entry.parent_id === params.parent),
            )
          : items.get(params.id),
      has_more: false,
    });
  }
  function readResponse(route: Alias, params: Params): Reply {
    switch (route) {
      case "init":
        return jsonReply(init);
      case "item":
        return items.has(params.id!)
          ? jsonReply({ result: "success", data: items.get(params.id!) })
          : { status: 404 };
      case "children": {
        const page = pages.get(`${params.id}:${params.cursor ?? ""}`);
        return jsonReply(
          page ?? {
            result: "success",
            data: [...items.values()].filter(
              (entry) =>
                entry.parent_id === params.id &&
                entry.id !== params.id &&
                entry.status === "ok",
            ),
            has_more: false,
          },
        );
      }
      case "download":
        return { status: 200, content: content.get(params.id!) ?? "" };
      case "versions":
        return jsonReply({
          result: "success",
          data: version ? [{ id: 1 }] : [],
        });
      case "share":
        return jsonReply({
          result: "success",
          data: shared
            ? {
                url: "private-link-canary",
                file_id: params.id,
                right: "public",
                valid_until: null,
                access_blocked: false,
              }
            : null,
        });
      case "trash-read":
        return trashResponse(params);
      default:
        return { status: 405 };
    }
  }
  function modifyResponse(call: Exchange): Reply {
    const { route, params, body } = call;
    if (route === "upload") {
      content.set(params.id!, String(body));
      items.get(params.id!)!.last_modified_at = canonicalTime + 1;
      version = true;
    } else if (route === "share") shared = true;
    else if (route === "share-delete") shared = false;
    else if (route === "version-delete") version = false;
    else if (route === "trash") items.get(params.id!)!.status = "trashed";
    else if (route === "trash-purge") {
      if (options.purge) return { status: options.purge };
      items.delete(params.id!);
    } else return { status: 405 };
    return jsonReply({ result: "success", data: items.get(params.id!) });
  }
  function respond(call: Exchange): Reply {
    const { route, method, params, body } = call;
    if (method === "GET") return readResponse(route, params);
    if (route === "directory" || route === "create") {
      const id = nextId++;
      items.set(id, {
        ...item(
          id,
          params.parent ?? params.id!,
          params.name!,
          route === "directory" ? "dir" : "file",
        ),
        last_modified_at: canonicalTime,
      });
      content.set(id, typeof body === "string" ? body : "");
      return jsonReply({ result: "success", data: { id } });
    }
    if (route === "timestamp") {
      if (options.setter) return { status: options.setter };
      content.set(params.id!, String(body));
      items.get(params.id!)!.last_modified_at = params.modified;
    } else return modifyResponse(call);
    return jsonReply({ result: "success", data: items.get(params.id!) });
  }
  const provider: Provider = {
    request: (route, method, params, body, _signal, token) =>
      Promise.resolve().then(() => {
        const call = {
          route,
          method,
          params: structuredClone(params),
          body,
          token,
        };
        calls.push(call);
        starts.push(time);
        if (method !== "GET") writes.push(call);
        const refusal = before
          .map((fault) => fault(call))
          .find((reply) => reply !== undefined);
        const reply = refusal ?? respond(call);
        return faults.reduce(
          (result, fault) => fault(call, result) ?? result,
          reply,
        );
      }),
  };
  const deps: RuntimeDeps = {
    context: { sha, run: "123", attempt: 1, date: "2026-12-02" },
    inspect: admitted,
    api: (route) => Promise.resolve(policy(route)),
    load: () => setup,
    provider,
    operator,
    journal,
    remove: () => undefined,
  };
  return {
    setup,
    provider,
    operator,
    journal,
    deps,
    items,
    content,
    calls,
    writes,
    starts,
    init,
    pages,
    faults,
    before,
    run: () => qualify(setup, provider, operator, journal),
    summary: () => runQualification(deps),
  };
}
export function retained(id: number) {
  return {
    id,
    drive_id: 101,
    parent_id: 10,
    created_by: 9,
    type: "file",
    name: `qualification-${id.toString(16).padStart(32, "0")}`,
    status: "trashed",
  };
}
