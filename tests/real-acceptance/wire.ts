import { productionProvider } from "../../scripts/real-acceptance/provider.ts";
import {
  startUpstream,
  transport,
  API_HOST,
  STORAGE_HOST,
  type Seen,
} from "../helpers/kdrive.ts";
import type { Alias, Method } from "../../scripts/real-acceptance/operator.ts";
import type { Params } from "../../scripts/real-acceptance/probe.ts";
import type { composition } from "./support.ts";
/** The external wire double, used by the actual launcher rehearsal. */
export async function wireComposition(c: ReturnType<typeof composition>) {
  const upstream = await startUpstream(async (r: Seen) => {
    try {
      let route: Alias;
      const p: Params = { drive: 101 };
      const method = r.method as Method;
      if (r.host === STORAGE_HOST) {
        if (r.headers.authorization || r.headers.cookie)
          throw new Error("storage credential");
        const reply = await c.provider.request(
          "download",
          "GET",
          { drive: 101, id: Number(r.path.split("/").at(-1)) },
          undefined,
          new AbortController().signal,
          "synthetic",
        );
        return { status: reply.status, body: reply.content ?? "" };
      }
      if (
        r.host !== API_HOST ||
        r.headers.cookie ||
        r.headers.authorization !== "Bearer private-canary"
      )
        throw new Error("origin credential");
      const segments = r.path.split("/");
      const last = segments.at(-1);
      if (r.path === "/2/drive/init") {
        route = "init";
        const cursor = r.query.get("cursor");
        if (cursor) p.cursor = cursor;
      } else if (last === "upload") {
        p.parent = Number(r.query.get("directory_id"));
        p.name = r.query.get("file_name") ?? "";
        p.id = p.name === c.setup.anchorName ? 11 : 12;
        route = r.query.get("conflict") === "error" ? "create" : "upload";
      } else if (last === "download") {
        return {
          status: 302,
          headers: {
            location: `https://${STORAGE_HOST}/probe/${segments.at(-2) ?? ""}`,
          },
        };
      } else if (segments[4] === "trash") {
        if (segments.length === 5) {
          p.parent = Number(r.query.get("directory_id"));
          route = "trash-read";
        } else {
          p.id = Number(last);
          route = method === "DELETE" ? "trash-purge" : "trash-read";
        }
      } else if (last === "versions") {
        p.id = Number(segments.at(-2));
        route = "versions";
      } else if (segments.at(-2) === "versions") {
        p.id = Number(segments.at(-3));
        p.version = Number(last);
        route = "version-delete";
      } else if (last === "link") {
        p.id = Number(segments.at(-2));
        route = method === "DELETE" ? "share-delete" : "share";
      } else if (last === "files") {
        p.id = Number(segments.at(-2));
        route = "children";
      } else {
        p.id = Number(last);
        route =
          method === "GET"
            ? "item"
            : method === "DELETE"
              ? "trash"
              : "timestamp";
      }
      const chunks: Buffer[] = [];
      if (method !== "GET" && r.raw)
        for await (const chunk of r.raw.req)
          chunks.push(Buffer.from(chunk as Uint8Array));
      const text = Buffer.concat(chunks).toString("utf8");
      const body: unknown =
        route === "upload" || route === "create"
          ? text
          : text
            ? (JSON.parse(text) as unknown)
            : undefined;
      const reply = await c.provider.request(
        route,
        method,
        p,
        body,
        new AbortController().signal,
        "synthetic",
      );
      return {
        status: reply.status,
        json: {
          result: "success",
          data: reply.data,
          has_more: reply.has_more,
          cursor: reply.cursor,
        },
      };
    } catch {
      r.raw?.req.socket.destroy();
      return { handled: true };
    }
  });
  return {
    provider: await productionProvider(transport(upstream)),
    close: () => upstream.close(),
  };
}
