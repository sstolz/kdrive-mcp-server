import { bComposition } from "./b-double.ts";
import { v2Composition, jsonReply, type Exchange } from "./v2-double.ts";
import type { Reply } from "../../scripts/real-acceptance/probe.ts";
export const INFO_NOW = 1_800_000_000;
export const INFO_CANARY = "private-info-envelope-canary";
export function enriched(
  item: Record<string, unknown>,
  store: Map<number, Record<string, unknown>>,
  size: number,
) {
  const parents: Record<string, unknown>[] = [];
  let parent = store.get(item.parent_id as number);
  while (parent && parent.id !== 1) {
    parents.unshift({ ...parent });
    parent = store.get(parent.parent_id as number);
  }
  return {
    ...item,
    size,
    last_modified_at:
      item.type === "dir" ? INFO_NOW - 10 : item.last_modified_at,
    path: "/" + [...parents.map((p) => p.name), item.name].join("/"),
    parents,
  };
}

/** Supply complete provider metadata, including real-system Private ancestry. */
export function infoComposition(B = false) {
  const b = B ? bComposition() : undefined;
  const a = b?.a ?? v2Composition({ privateMarker: true });
  if (b) {
    a.items.set(2, { ...a.items.get(3), id: 2, parent_id: 1, name: "Private" });
    a.items.get(3)!.parent_id = 2;
  }
  const trace: { call: Exchange; at: number; reply: Reply }[] = [];
  const decorateA = (call: Exchange, reply: Reply) => {
    const item = a.items.get(call.params.id ?? 0);
    if (call.route !== "item" || !item || reply.status !== 200) return;
    const data = enriched(
      item,
      a.items,
      Buffer.byteLength(a.content.get(call.params.id!) ?? ""),
    );
    return jsonReply({ ...reply.raw, data, private_note: INFO_CANARY });
  };
  a.faults.push(decorateA);
  if (b) {
    b.faults.push((call, reply) => {
      if (
        call.route !== "b-item" ||
        call.token !== a.setup.token ||
        reply.status !== 200
      )
        return;
      const item = b.items.get(call.params.id!);
      if (!item) return;
      return jsonReply({
        ...reply.raw,
        data: {
          ...item,
          size: 999,
          last_modified_at: INFO_NOW - 20,
          path: `/Shared/${String(item.name)}`,
          parents: [],
          capabilities: { can_read: true, can_write: true },
        },
        private_note: INFO_CANARY,
      });
    });
    a.before.push((call) => {
      if (call.route !== "init" || !b.writes.some((x) => x.route === "b-share"))
        return;
      return jsonReply({
        result: "success",
        data: {
          drives: [
            { id: 101, role: "admin" },
            { id: 202, role: "external" },
          ],
        },
        private_note: INFO_CANARY,
      });
    });
  }
  const provider = b?.provider ?? a.provider;
  const request = provider.request.bind(provider);
  provider.request = async (...args) => {
    const reply = await request(...args);
    trace.push({
      call: {
        route: args[0],
        method: args[1],
        params: args[2],
        body: args[3],
        token: args[5],
      },
      at: a.operator.time.now(),
      reply: structuredClone(reply),
    });
    return reply;
  };
  return { a, b, provider, trace, summary: a.summary };
}
