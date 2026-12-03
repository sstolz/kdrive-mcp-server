import { v2Composition, jsonReply, retained } from "./v2-double.ts";
/** D14 costliest path, with every listing and download using its full bound. */
export function counterComposition() {
  const c = v2Composition({ bootstrap: true, privateMarker: true });
  for (let id = 100; id < 107; id++)
    c.items.set(id, { ...retained(id), parent_id: 20 });
  let finalizing = false;
  let probe = 0;
  const cleanup = c.operator.cleanup.bind(c.operator);
  c.operator.cleanup = async () => {
    probe = c.operator.metrics().reduce((sum, row) => sum + row.count, 0);
    finalizing = true;
    await cleanup();
  };
  c.before.push((call) => {
    if (call.route === "children") {
      const page = Number(call.params.cursor ?? "0");
      if (page < 7)
        return jsonReply({
          result: "success",
          data: [],
          has_more: true,
          cursor: String(page + 1),
        });
    }
    if (
      finalizing &&
      call.route === "trash-read" &&
      call.params.parent !== undefined
    )
      return { status: 400 };
    return undefined;
  });
  let bytes = "";
  c.faults.push((call, reply) => {
    if (call.route !== "download") return undefined;
    bytes = reply.content ?? "";
    return { status: 302, location: "private-storage-canary" };
  });
  c.provider.storage = () => Promise.resolve({ status: 200, content: bytes });
  return {
    ...c,
    counts: () => {
      const total = c.operator
        .metrics()
        .reduce((sum, row) => sum + row.count, 0);
      return { probe, cleanup: total - probe, total };
    },
  };
}
