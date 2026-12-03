import {
  startUpstream,
  transport,
  API_HOST,
  STORAGE_HOST,
  type Seen,
} from "../helpers/kdrive.ts";
import type { Alias, Method } from "../../scripts/real-acceptance/operator.ts";
import type { Params, Provider } from "../../scripts/real-acceptance/probe.ts";

function fileRoute(segments: string[], method: Method, params: Params): Alias {
  const last = segments.at(-1);
  if (last === "directory") {
    params.parent = Number(segments.at(-2));
    return "directory";
  }
  if (last === "versions") {
    params.id = Number(segments.at(-2));
    return "versions";
  }
  if (segments.at(-2) === "versions") {
    params.id = Number(segments.at(-3));
    params.version = Number(last);
    return "version-delete";
  }
  if (last === "link") {
    params.id = Number(segments.at(-2));
    return method === "DELETE" ? "share-delete" : "share";
  }
  if (last === "files") {
    params.id = Number(segments.at(-2));
    return "children";
  }
  params.id = Number(last);
  if (method === "GET") return "item";
  return method === "DELETE" ? "trash" : "timestamp";
}
function uploadRoute(request: Seen, params: Params, anchorName: string): Alias {
  params.parent = Number(request.query.get("directory_id"));
  params.name = request.query.get("file_name") ?? "";
  params.id = params.name === anchorName ? 11 : 12;
  if (request.query.has("last_modified_at")) {
    params.modified = Number(request.query.get("last_modified_at"));
    params.conflict = "version";
    return "timestamp";
  }
  return request.query.get("conflict") === "error" ? "create" : "upload";
}
function decodeRoute(request: Seen, params: Params, anchorName: string): Alias {
  const segments = request.path.split("/");
  const last = segments.at(-1);
  if (request.path === "/2/drive/init") {
    const cursor = request.query.get("cursor");
    if (cursor) params.cursor = cursor;
    return "init";
  }
  if (last === "upload") {
    return uploadRoute(request, params, anchorName);
  }
  if (segments[4] === "trash") {
    if (segments.length === 5) {
      if (request.query.has("directory_id"))
        params.parent = Number(request.query.get("directory_id"));
      return "trash-read";
    }
    params.id = Number(last);
    return request.method === "DELETE" ? "trash-purge" : "trash-read";
  }
  return fileRoute(segments, request.method as Method, params);
}
async function requestBody(request: Seen, route: Alias): Promise<unknown> {
  const chunks: Buffer[] = [];
  if (request.method !== "GET" && request.raw) {
    for await (const chunk of request.raw.req) {
      chunks.push(Buffer.from(chunk as Uint8Array));
    }
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (route === "upload" || route === "create" || route === "timestamp")
    return text;
  return text ? (JSON.parse(text) as unknown) : undefined;
}
function verifyCredentials(request: Seen) {
  if (
    request.host !== API_HOST ||
    request.headers.cookie ||
    request.headers.authorization !== "Bearer private-canary"
  ) {
    throw new Error("origin credential");
  }
}
/** The external wire double, used by the actual launcher rehearsal. */
export async function wireComposition(components: {
  provider: Provider;
  setup: { token: string; anchorName?: string };
  items?: Map<number, Record<string, unknown>>;
}) {
  const upstream = await startUpstream(async (request: Seen) => {
    try {
      if (request.host === STORAGE_HOST) {
        if (request.headers.authorization || request.headers.cookie) {
          throw new Error("storage credential");
        }
        const reply = await components.provider.request(
          "download",
          "GET",
          { drive: 101, id: Number(request.path.split("/").at(-1)) },
          undefined,
          new AbortController().signal,
          "synthetic",
        );
        return { status: reply.status, body: reply.content ?? "" };
      }
      verifyCredentials(request);
      if (request.path.split("/").at(-1) === "download") {
        return {
          status: 302,
          headers: {
            location: `https://${STORAGE_HOST}/probe/${request.path.split("/").at(-2) ?? ""}`,
          },
        };
      }
      const params: Params = { drive: 101 };
      const route = decodeRoute(
        request,
        params,
        components.setup.anchorName ?? "kdrive-mcp-acceptance-anchor.txt",
      );
      const body = await requestBody(request, route);
      if (
        route === "directory" &&
        body &&
        typeof body === "object" &&
        "name" in body
      )
        params.name = String(body.name);
      if (
        (route === "upload" || route === "create" || route === "timestamp") &&
        components.items
      ) {
        const existing = [...components.items.values()].find(
          (item) =>
            item.parent_id === params.parent &&
            item.name === params.name &&
            item.status === "ok",
        );
        if (existing) params.id = Number(existing.id);
        else delete params.id;
      }
      const reply = await components.provider.request(
        route,
        request.method as Method,
        params,
        body,
        new AbortController().signal,
        "synthetic",
      );
      return {
        status: reply.status,
        json: reply.raw ?? {
          result: "success",
          data: reply.data,
          has_more: reply.has_more,
          cursor: reply.cursor,
        },
      };
    } catch {
      request.raw?.req.socket.destroy();
      return { handled: true };
    }
  });
  return {
    network: transport(upstream),
    close: () => upstream.close(),
  };
}
