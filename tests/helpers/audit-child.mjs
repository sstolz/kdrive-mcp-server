// F-016 AC-09: one writer process appending fixed-size records to one file.
import { openFileSink, serializeAuditRecord } from "../../dist/audit/sink.js";
const [path, label, count] = process.argv.slice(2);
const record = (index, sub) => ({
  ts: "2026-11-09T10:00:00.000Z",
  event: "intent",
  op: index.toString(16).padStart(32, "0"),
  identity: { kind: "oauth", iss: "i", sub },
  tool: "kdrive_rename",
  kind: "rename",
  drive: 101,
  ids: { target: 42 },
});
const base = serializeAuditRecord(record(0, label)).length;
const sub = label + "x".repeat(8000 - base);
// Bounded callers, as in production (#218): each append's 5,000 ms deadline
// runs from its call, so queueing all records at once made the last ones
// expire under a loaded test suite. Batches keep in-process queueing and
// cross-process interleaving, and call order is still the record order.
const BATCH = 16;
const sink = await openFileSink(path);
for (let start = 0; start < Number(count); start += BATCH) {
  await Promise.all(
    Array.from(
      { length: Math.min(BATCH, Number(count) - start) },
      (_, offset) => sink.append(record(start + offset, sub)),
    ),
  );
}
await sink.close();
