import { Agent, request } from "node:https";
import type { Duplex } from "node:stream";
import type { Lookup, Connect } from "../../src/kdrive/transport.ts";
import { object } from "../real-acceptance/admission.ts";
import { withinDeadline } from "../deadline.ts";
import { diagnosticRoute } from "./routes.ts";
import type { Client, Reply } from "./protocol.ts";
const compiled = (name: string) =>
  new URL(`../../dist/kdrive/${name}.js`, import.meta.url).href;
/** Fixed API host, checked public DNS and the production TLS connector; no redirects. */
export async function diagnosticClient(
  tokens: { A: string; B: string },
  network: { lookup?: Lookup; connect?: Connect } = {},
): Promise<Client> {
  const transport = (await import(
    compiled("transport")
  )) as typeof import("../../src/kdrive/transport.ts");
  const production = (await import(
    compiled("production")
  )) as typeof import("../../src/kdrive/production.ts");
  const { isPublicAddress } = (await import(
    compiled("address")
  )) as typeof import("../../src/kdrive/address.ts");
  const lookup = network.lookup ?? production.productionLookup;
  const connect = network.connect ?? production.productionConnect;
  return {
    sensitiveValues: Object.values(tokens),
    async request(account, op, params = {}, body) {
      const { route, method } = diagnosticRoute(op, params);
      if (method !== "GET") {
        const reply = await withinDeadline(5000, (signal) =>
          transport
            .createTransport({ token: tokens[account], lookup, connect })
            .mutate(
              { ...route, method },
              method === "POST" ? Buffer.from(JSON.stringify(body)) : undefined,
              signal,
            ),
        );
        return parse(reply.status, reply.body, reply.retryAfter);
      }
      return readRequest(tokens[account], route.target, {
        lookup,
        connect,
        isPublicAddress,
        host: transport.API_HOST,
        limit: transport.JSON_LIMIT,
      });
    },
  };
}
interface ReadNetwork {
  lookup: Lookup;
  connect: Connect;
  isPublicAddress: (address: string) => boolean;
  host: string;
  limit: number;
}
function readRequest(token: string, target: string, network: ReadNetwork) {
  return withinDeadline(5000, async (signal) => {
    const addresses = await network.lookup(network.host, { all: true });
    if (
      signal.aborted ||
      !addresses.length ||
      !addresses.every((entry) => network.isPublicAddress(entry.address))
    )
      throw new Error("network refused");
    const selectedAddress = addresses[0]?.address;
    if (!selectedAddress) throw new Error("network refused");
    const address: string = selectedAddress;
    class DirectAgent extends Agent {
      override createConnection(): Duplex {
        return network.connect({
          host: address,
          port: 443,
          servername: network.host,
        });
      }
    }
    const agent = new DirectAgent({ keepAlive: false });
    try {
      return await new Promise<Reply>((resolve, reject) => {
        const req = request({
          hostname: network.host,
          path: target,
          method: "GET",
          agent,
          signal,
          headers: {
            authorization: `Bearer ${token}`,
            accept: "application/json",
            "accept-encoding": "identity",
          },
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
            if (size > network.limit) {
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
            const retry = response.headers["retry-after"];
            resolve(
              parse(
                response.statusCode ?? 0,
                Buffer.concat(chunks),
                typeof retry === "string" && retry.length <= 32
                  ? retry
                  : undefined,
              ),
            );
          });
        });
        req.end();
      });
    } finally {
      agent.destroy();
    }
  });
}

function parse(status: number, body?: Buffer, retryAfter?: string): Reply {
  const result: Reply = {
    status,
    ...(retryAfter === undefined ? {} : { retryAfter }),
  };
  if (status < 200 || status >= 300 || !body?.length) return result;
  try {
    const raw = object(JSON.parse(body.toString("utf8")) as unknown);
    return {
      ...result,
      raw,
      data: raw.result === "success" ? raw.data : undefined,
      has_more: raw.has_more,
      cursor: raw.cursor,
    };
  } catch {
    return result;
  }
}
