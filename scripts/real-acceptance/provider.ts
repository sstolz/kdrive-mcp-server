import { Agent, request } from "node:https";
import type { Duplex } from "node:stream";
import { object } from "./admission.ts";
import type { Provider, Params, Reply } from "./probe.ts";
import type { Alias } from "./operator.ts";
import type { Lookup, Connect } from "../../src/kdrive/transport.ts";
import type { Route, MutationRoute } from "../../src/kdrive/routes.ts";
import { withinDeadline } from "../deadline.ts";
// Scripts load compiled sources: Node does not remap their .js specifiers.
const compiled = (name: string) =>
  new URL(`../../dist/kdrive/${name}.js`, import.meta.url).href;
export async function productionProvider(
  network: { lookup?: Lookup; connect?: Connect } = {},
): Promise<Provider> {
  const t = (await import(
    compiled("transport")
  )) as typeof import("../../src/kdrive/transport.ts");
  const production = (await import(
    compiled("production")
  )) as typeof import("../../src/kdrive/production.ts");
  const productionLookup = network.lookup ?? production.productionLookup;
  const productionConnect = network.connect ?? production.productionConnect;
  const { isPublicAddress } = (await import(
    compiled("address")
  )) as typeof import("../../src/kdrive/address.ts");
  const { routes, mutationRoutes } = (await import(
    compiled("routes")
  )) as typeof import("../../src/kdrive/routes.ts");
  const id = (n: number | undefined) => {
    if (!Number.isSafeInteger(n) || Number(n) < 1)
      throw new Error("target refused");
    return String(n);
  };
  function route(
    alias: Alias,
    p: Params,
    method: string,
    body: unknown,
  ): Route {
    const d = id(p.drive),
      f = p.id === undefined ? "" : id(p.id);
    switch (alias) {
      case "init":
        return {
          template: "/2/drive/init",
          target: `${routes.init().target}${p.cursor ? `&cursor=${encodeURIComponent(p.cursor)}` : ""}`,
        };
      case "item":
        return routes.item(p.drive, Number(f));
      case "children":
        return routes.children(p.drive, Number(f), p.cursor);
      case "download":
        return routes.download(p.drive, Number(f));
      case "trash":
        return mutationRoutes.trash(p.drive, Number(f));
      case "trash-read":
        return p.id === undefined
          ? {
              template: "/3/drive/{d}/trash",
              target: `/3/drive/${d}/trash?directory_id=${id(p.parent)}&limit=50`,
            }
          : routes.trash(p.drive, Number(f));
      case "create":
      case "upload": {
        const bytes = typeof body === "string" ? body : "qualification";
        return mutationRoutes.upload(
          p.drive,
          Number(p.parent),
          p.name ?? "",
          Buffer.byteLength(bytes),
          alias === "create" ? "error" : "version",
        );
      }
      case "version-delete":
        return {
          template: "/2/drive/{d}/files/{f}/versions/{v}",
          target: `/2/drive/${d}/files/${f}/versions/${id(p.version)}`,
        };
      case "trash-purge":
        return {
          template: "/2/drive/{d}/trash/{f}",
          target: `/2/drive/${d}/trash/${f}`,
        };
      case "versions":
        return {
          template: "/2/drive/{d}/files/{f}/versions",
          target: `/2/drive/${d}/files/${f}/versions`,
        };
      case "timestamp":
        return {
          template: "/2/drive/{d}/files/{f}",
          target: `/2/drive/${d}/files/${f}`,
        };
      case "share":
      case "share-delete":
        return {
          template: "/2/drive/{d}/files/{f}/link",
          target: `/2/drive/${d}/files/${f}/link`,
        };
      default:
        throw new Error(
          `unbounded route ${method === "GET" ? "read" : "write"}`,
        );
    }
  }
  async function get(
    host: string,
    target: string,
    headers: Record<string, string>,
    signal: AbortSignal,
  ): Promise<{ status: number; body: Buffer; location?: string }> {
    const addresses = await productionLookup(host, { all: true });
    if (
      signal.aborted ||
      addresses.length === 0 ||
      !addresses.every((a) => isPublicAddress(a.address))
    )
      throw new Error("network refused");
    const address = addresses[0]?.address;
    if (!address) throw new Error("network refused");
    // Reuse the transport's TLS-verified connector. Agent pins the checked address.
    class DirectAgent extends Agent {
      override createConnection(): Duplex {
        return productionConnect({
          host: address,
          port: 443,
          servername: host,
        });
      }
    }
    const agent = new DirectAgent({ keepAlive: false });
    try {
      return await new Promise((resolve, reject) => {
        const req = request({
          hostname: host,
          path: target,
          method: "GET",
          headers,
          agent,
          signal,
        });
        req.on("error", () => reject(new Error("request failed")));
        req.on("response", (response) => {
          const chunks: Buffer[] = [];
          let size = 0;
          response.on("error", () => reject(new Error("body failed")));
          response.on("aborted", () => reject(new Error("body failed")));
          response.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > t.JSON_LIMIT) {
              req.destroy();
              reject(new Error("body bound"));
            } else chunks.push(chunk);
          });
          response.on("end", () => {
            if (
              response.headers["content-encoding"] &&
              response.headers["content-encoding"] !== "identity"
            ) {
              reject(new Error("encoding refused"));
              return;
            }
            resolve({
              status: response.statusCode ?? 0,
              body: Buffer.concat(chunks),
              ...(typeof response.headers.location === "string"
                ? { location: response.headers.location }
                : {}),
            });
          });
        });
        req.end();
      });
    } finally {
      agent.destroy();
    }
  }
  function parse(status: number, body: Buffer | undefined): Reply {
    if (status < 200 || status >= 300 || !body?.length) return { status };
    try {
      const raw = object(JSON.parse(body.toString("utf8")) as unknown);
      if (raw.result !== "success") throw new Error("envelope");
      return {
        status,
        data: raw.data,
        has_more: raw.has_more,
        cursor: raw.cursor,
      };
    } catch {
      throw new Error("response not qualified");
    }
  }
  return {
    async request(alias, method, p, body, signal, token) {
      const r = route(alias, p, method, body);
      if (method === "GET") {
        const reply = await get(
          t.API_HOST,
          r.target,
          { authorization: `Bearer ${token}`, "accept-encoding": "identity" },
          signal,
        );
        if (alias === "download")
          return {
            status: reply.status,
            content: reply.body.toString("utf8"),
            ...(reply.location ? { location: reply.location } : {}),
          };
        return parse(reply.status, reply.body);
      }
      const transport = t.createTransport({
        token,
        lookup: productionLookup,
        connect: productionConnect,
      });
      const upload = alias === "upload" || alias === "create";
      const bytes = upload
        ? Buffer.from(typeof body === "string" ? body : "qualification")
        : Buffer.from(JSON.stringify(body ?? {}));
      const reply = await withinDeadline(5000, async () =>
        transport.mutate(
          {
            ...r,
            method,
            ...(upload
              ? { contentType: "application/octet-stream" as const }
              : {}),
          } as MutationRoute,
          bytes,
          signal,
        ),
      );
      return parse(reply.status, reply.body);
    },
    async storage(location, signal) {
      const target = t.storageTarget(location);
      if (!target) throw new Error("redirect refused");
      const r = await get(
        target.host,
        target.target,
        { "accept-encoding": "identity" },
        signal,
      );
      if (r.status >= 300 && r.status < 400)
        throw new Error("redirect refused");
      return { status: r.status, content: r.body.toString("utf8") };
    },
  };
}
