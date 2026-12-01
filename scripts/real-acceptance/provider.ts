import { Agent, request } from "node:https";
import type { Duplex } from "node:stream";
import { object } from "./admission.ts";
import type { Provider, Params, Reply } from "./probe.ts";
import type { Alias } from "./operator.ts";
import type { Lookup, Connect } from "../../src/kdrive/transport.ts";
import type { Route } from "../../src/kdrive/routes.ts";
import { withinDeadline } from "../deadline.ts";
// Scripts load compiled sources: Node does not remap their .js specifiers.
const compiled = (name: string) =>
  new URL(`../../dist/kdrive/${name}.js`, import.meta.url).href;
export async function productionProvider(
  network: { lookup?: Lookup; connect?: Connect } = {},
): Promise<Provider> {
  const transportModule = (await import(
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
  const id = (value: number | undefined) => {
    if (!Number.isSafeInteger(value) || Number(value) < 1)
      throw new Error("target refused");
    return String(value);
  };
  function route(
    alias: Alias,
    params: Params,
    method: string,
    body: unknown,
  ): Route {
    const driveId = id(params.drive);
    switch (alias) {
      case "init": {
        const cursorQuery = params.cursor
          ? "&cursor=" + encodeURIComponent(params.cursor)
          : "";
        return {
          template: "/2/drive/init",
          target: routes.init().target + cursorQuery,
        };
      }
      case "item":
        return routes.item(params.drive, Number(id(params.id)));
      case "children":
        return routes.children(
          params.drive,
          Number(id(params.id)),
          params.cursor,
        );
      case "download":
        return routes.download(params.drive, Number(id(params.id)));
      case "trash":
        return mutationRoutes.trash(params.drive, Number(id(params.id)));
      case "trash-read":
        return params.id === undefined
          ? {
              template: "/3/drive/{d}/trash",
              target: `/3/drive/${driveId}/trash?directory_id=${id(params.parent)}&limit=50`,
            }
          : routes.trash(params.drive, Number(id(params.id)));
      case "create":
      case "upload": {
        const bytes = typeof body === "string" ? body : "qualification";
        return mutationRoutes.upload(
          params.drive,
          Number(params.parent),
          params.name ?? "",
          Buffer.byteLength(bytes),
          alias === "create" ? "error" : "version",
        );
      }
      case "version-delete":
        return {
          template: "/2/drive/{d}/files/{f}/versions/{v}",
          target: `/2/drive/${driveId}/files/${id(params.id)}/versions/${id(params.version)}`,
        };
      case "trash-purge":
        return {
          template: "/2/drive/{d}/trash/{f}",
          target: `/2/drive/${driveId}/trash/${id(params.id)}`,
        };
      case "versions":
        return {
          template: "/2/drive/{d}/files/{f}/versions",
          target: `/2/drive/${driveId}/files/${id(params.id)}/versions`,
        };
      case "timestamp":
        return {
          template: "/2/drive/{d}/files/{f}",
          target: `/2/drive/${driveId}/files/${id(params.id)}`,
        };
      case "share":
      case "share-delete":
        return {
          template: "/2/drive/{d}/files/{f}/link",
          target: `/2/drive/${driveId}/files/${id(params.id)}/link`,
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
      !addresses.every((candidate) => isPublicAddress(candidate.address))
    )
      throw new Error("network refused");
    const selectedAddress = addresses[0]?.address;
    if (!selectedAddress) throw new Error("network refused");
    const address: string = selectedAddress;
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
        req.on("error", () => {
          reject(new Error("request failed"));
        });
        req.on("response", (response) => {
          const chunks: Buffer[] = [];
          let size = 0;
          response.on("error", () => {
            reject(new Error("body failed"));
          });
          response.on("aborted", () => {
            reject(new Error("body failed"));
          });
          response.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > transportModule.JSON_LIMIT) {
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
    async request(alias, method, params, body, signal, token) {
      const resolvedRoute = route(alias, params, method, body);
      if (method === "GET") {
        const reply = await get(
          transportModule.API_HOST,
          resolvedRoute.target,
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
      const transport = transportModule.createTransport({
        token,
        lookup: productionLookup,
        connect: productionConnect,
      });
      const upload = alias === "upload" || alias === "create";
      const uploadBody = typeof body === "string" ? body : "qualification";
      const bytes = Buffer.from(
        upload ? uploadBody : JSON.stringify(body ?? {}),
      );
      const reply = await withinDeadline(5000, () =>
        transport.mutate(
          {
            ...resolvedRoute,
            method,
            ...(upload
              ? { contentType: "application/octet-stream" as const }
              : {}),
          },
          bytes,
          signal,
        ),
      );
      return parse(reply.status, reply.body);
    },
    async storage(location, signal) {
      const target = transportModule.storageTarget(location);
      if (!target) throw new Error("redirect refused");
      const reply = await get(
        target.host,
        target.target,
        { "accept-encoding": "identity" },
        signal,
      );
      if (reply.status >= 300 && reply.status < 400)
        throw new Error("redirect refused");
      return { status: reply.status, content: reply.body.toString("utf8") };
    },
  };
}
