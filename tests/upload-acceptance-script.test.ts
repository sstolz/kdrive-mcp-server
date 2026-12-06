// F-018 BR-287: the owner-run upload acceptance script, run end to end
// against the synthetic kDrive (injected lookup/connect and token file), so
// its tool calls and checks are exercised before an owner run.
import { afterEach, describe, expect, it } from "vitest";
import {
  formatUploadReport,
  reset,
  uploadAcceptance,
  uploadAcceptanceState,
} from "../scripts/kdrive-upload-acceptance.js";
import { leaks } from "../scripts/kdrive-write-acceptance.js";
import {
  CANARY,
  DRIVE,
  STORAGE_HOST,
  kdriveFixture,
  success,
  type Node,
  type Reply,
  type Seen,
} from "./helpers/kdrive.js";
import { tokenFile } from "./helpers/main.js";

const ROOT = 30;
let cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const step of cleanup.toReversed()) await step();
  cleanup = [];
});

/** A synthetic kDrive that applies uploads and folder creation to its tree. */
function writable(nodes: Node[], rename = false) {
  const bytes = new Map<number, Buffer>();
  let next = 900;
  const upload = (r: Seen): Promise<Reply> | undefined => {
    if (r.method !== "POST" || !r.path.endsWith("/upload")) return undefined;
    const { req } = r.raw!;
    return (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const body = Buffer.concat(chunks);
      const parent = Number(r.query.get("directory_id"));
      const sent = r.query.get("file_name") ?? "";
      const collision = nodes.some(
        (n) => n.parent === parent && n.name === sent && n.type === "dir",
      );
      const name = rename
        ? collision
          ? `${sent}-stored`
          : sent.replace("\uFB01", "fi")
        : sent;
      const existing = nodes.find(
        (n) => n.parent === parent && n.name === name && n.type === "file",
      );
      if (existing && r.query.get("conflict") === "error")
        return {
          status: 409,
          json: {
            result: "error",
            error: { code: "file_already_exists_error" },
          },
        };
      const node: Node = existing ?? {
        id: next++,
        parent,
        type: "file",
        name,
        size: 0,
      };
      if (!existing) nodes.push(node);
      (node as { size: number }).size = body.length;
      bytes.set(node.id, body);
      return success({
        id: node.id,
        type: "file",
        name,
        size: body.length,
        parent_id: parent,
      });
    })();
  };
  const folder = (r: Seen): Promise<Reply> | undefined => {
    const m = /^\/3\/drive\/\d+\/files\/(\d+)\/directory$/u.exec(r.path);
    if (r.method !== "POST" || !m) return undefined;
    const { req } = r.raw!;
    return (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const { name } = JSON.parse(Buffer.concat(chunks).toString()) as {
        name: string;
      };
      const node: Node = {
        id: next++,
        parent: Number(m[1]),
        type: "dir",
        name,
      };
      nodes.push(node);
      return success({
        id: node.id,
        type: "dir",
        name,
        parent_id: node.parent,
      });
    })();
  };
  /** Per-file storage bytes, ranges included. */
  const storage = (r: Seen): Reply | undefined => {
    if (r.host !== STORAGE_HOST) return undefined;
    const data = bytes.get(Number(r.path.split("/").at(-1)));
    if (!data) return undefined;
    const etag = '"e1"';
    const range = /^bytes=(\d+)-(\d+)$/u.exec(r.headers.range ?? "");
    if (!range) return { status: 200, body: data, headers: { etag } };
    const start = Number(range[1]),
      end = Math.min(Number(range[2]), data.length - 1);
    if (start >= data.length)
      return {
        status: 416,
        body: "",
        headers: { "content-type": "text/html" },
      };
    return {
      status: 206,
      body: data.subarray(start, end + 1),
      headers: {
        "content-range": `bytes ${String(start)}-${String(end)}/${String(data.length)}`,
        etag,
        "accept-ranges": "bytes",
      },
    };
  };
  return [upload, folder, storage] as unknown as ((
    r: Seen,
  ) => Reply | undefined)[];
}

describe("BR-287 upload acceptance script on a synthetic kDrive", () => {
  it("TestBR287_every_step_passes_within_the_caps_and_the_summary_is_clean", async () => {
    reset();
    const nodes: Node[] = [{ id: ROOT, parent: 1, type: "dir", name: "R" }];
    const f = await kdriveFixture({ nodes });
    cleanup.push(() => f.close());
    f.drive.overrides.push(...writable(f.drive.nodes));
    const secrets = { ids: [DRIVE, ROOT], names: [] as string[] };
    await uploadAcceptance(DRIVE, ROOT, secrets, {
      lookup: f.lookup,
      connect: f.connect,
      tokenFile: tokenFile(),
    });
    const state = uploadAcceptanceState();
    expect(state.steps.filter((s) => !s.pass).map((s) => s.step)).toEqual([]);
    expect(state.steps).toHaveLength(12);
    expect(state.total).toBeLessThanOrEqual(100);
    expect(state.uploaded).toBeLessThanOrEqual(1_048_576);
    expect(state.ms).toBeLessThanOrEqual(300_000);
    const report = formatUploadReport(state);
    expect(leaks(report, { token: CANARY, ...secrets })).toBeUndefined();
    expect(report).toContain('"observed": "parent_id present: yes"');
    // F-018 v2 AC-16: the observed step 9 (c) and step 8 (v2) values.
    expect(report).toContain(
      "9c result succeeded; stored name equals sent: yes",
    );
    // The synthetic server never renames, so nothing is off the kept set.
    expect(report).toContain("off-set children: 0");
  });

  it("TestBR287_v3_reset_isolates_sequential_rehearsals", async () => {
    let now = 100;
    reset({ now: () => now });
    const stoppedFixture = await kdriveFixture({
      nodes: [{ id: ROOT, parent: 1, type: "dir", name: "R" }],
    });
    cleanup.push(() => stoppedFixture.close());
    stoppedFixture.drive.overrides.push((r) =>
      r.method === "POST" && r.path.endsWith("/upload")
        ? { status: 409, json: { result: "error" } }
        : undefined,
    );
    const stoppedSecrets = { ids: [DRIVE, ROOT], names: [] as string[] };
    let tokenReads = 0;
    const token = tokenFile();
    await expect(
      uploadAcceptance(DRIVE, ROOT, stoppedSecrets, {
        lookup: stoppedFixture.lookup,
        connect: stoppedFixture.connect,
        get tokenFile() {
          if (++tokenReads > 1) throw new Error("synthetic phase-2 stop");
          return token;
        },
      }),
    ).rejects.toThrow();
    now = 125;
    const before = uploadAcceptanceState();
    expect(before.total).toBeGreaterThan(0);
    expect(before.counts.size).toBeGreaterThan(0);
    expect(before.writes).toBeGreaterThan(0);
    expect(before.uploaded).toBeGreaterThan(0);
    expect(before.steps.length).toBeGreaterThan(0);
    expect(before.stopped).toBe(true);
    expect(before.ms).toBe(25);

    now = 1_000;
    reset({ now: () => now });
    const fresh = uploadAcceptanceState();
    expect(fresh.steps).toEqual([]);
    expect(fresh.counts.size).toBe(0);
    expect([fresh.total, fresh.writes, fresh.uploaded, fresh.ms]).toEqual([
      0, 0, 0, 0,
    ]);
    expect(fresh.stopped).toBe(false);
    now = 1_017;
    expect(uploadAcceptanceState().ms).toBe(17);
    const f = await kdriveFixture({
      nodes: [{ id: ROOT, parent: 1, type: "dir", name: "R" }],
    });
    cleanup.push(() => f.close());
    f.drive.overrides.push(...writable(f.drive.nodes));
    const secrets = { ids: [DRIVE, ROOT], names: [] as string[] };
    await uploadAcceptance(DRIVE, ROOT, secrets, {
      lookup: f.lookup,
      connect: f.connect,
      tokenFile: tokenFile(),
    });
    const second = uploadAcceptanceState();
    expect(second.steps).toHaveLength(12);
    expect(second.steps.every((s) => s.pass)).toBe(true);
    expect(second.total).toBe(f.upstream.seen.length);
    expect([...second.counts.values()].reduce((a, b) => a + b, 0)).toBe(
      second.total,
    );
    expect(second.writes).toBe(
      f.upstream.seen.filter((r) => r.method !== "GET").length,
    );
    expect(second.uploaded).toBe(115);
    expect(second.ms).toBe(17);
    expect(second.steps.every((s) => s.ms === 0)).toBe(true);
    now = 2_000;
    reset({ now: () => now });
    expect(uploadAcceptanceState().steps).toEqual([]);
    expect(uploadAcceptanceState().counts.size).toBe(0);
    expect(uploadAcceptanceState().total).toBe(0);
    expect(uploadAcceptanceState().writes).toBe(0);
    expect(uploadAcceptanceState().uploaded).toBe(0);
    expect(uploadAcceptanceState().stopped).toBe(false);
    expect(uploadAcceptanceState().ms).toBe(0);
    expect(formatUploadReport(second)).not.toContain('"stopped"');
    expect(formatUploadReport(second)).not.toContain('"writes"');
  });

  it("TestBR287_v3_renamed_ligature_and_collision_are_observed_safely", async () => {
    reset();
    const f = await kdriveFixture({
      nodes: [{ id: ROOT, parent: 1, type: "dir", name: "R" }],
    });
    cleanup.push(() => f.close());
    f.drive.overrides.push(...writable(f.drive.nodes, true));
    const secrets = { ids: [DRIVE, ROOT], names: [] as string[] };
    await uploadAcceptance(DRIVE, ROOT, secrets, {
      lookup: f.lookup,
      connect: f.connect,
      tokenFile: tokenFile(),
    });
    const state = uploadAcceptanceState();
    expect(state.steps).toHaveLength(12);
    expect(state.steps.filter((s) => !s.pass).map((s) => s.step)).toEqual([]);
    expect(state.total).toBeLessThanOrEqual(100);
    expect(state.ms).toBeLessThanOrEqual(300_000);
    expect(state.uploaded).toBeLessThanOrEqual(1_048_576);
    const collision = f.drive.nodes.find((n) => n.name.endsWith("-D-stored"));
    const ligature = f.drive.nodes.find((n) => n.name.endsWith("-k-fi"));
    expect(collision?.parent).toBe(ROOT);
    expect(ligature?.parent).toBe(ROOT);
    expect(collision?.type).toBe("file");
    expect(ligature?.type).toBe("file");
    expect(f.drive.nodes.filter((n) => n.name.endsWith("-D"))).toHaveLength(1);
    const report = formatUploadReport(state);
    expect(report).toContain(
      "9c result uncertain; stored name equals sent: no",
    );
    expect(report).toContain("off-set children: 1");
    expect(
      leaks(report, {
        token: CANARY,
        ids: secrets.ids,
        names: [...secrets.names, collision!.name, ligature!.name],
      }),
    ).toBeUndefined();
  });
});
