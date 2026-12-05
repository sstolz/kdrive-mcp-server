import { expect } from "vitest";
import type {
  Client,
  Operation,
  Coordinates,
  Reply,
} from "../../scripts/share-diagnostic/protocol.ts";
const ok = (data: unknown): Reply => ({ status: 200, data, has_more: false });
export class Double implements Client {
  time = 0;
  writes: string[] = [];
  folder = new Map<number, Record<string, unknown>>();
  shared = false;
  revoked = false;
  ticks = 0;
  revokeTicks = 0;
  delay = 0;
  revokeDelay = 0;
  never = false;
  direct404 = false;
  dirty = false;
  purgeFails = false;
  rateLimits = 0;
  scoped404 = false;
  privateMarker = false;
  private item(account: "A" | "B", id: number, parent: number, name: string) {
    return {
      id,
      parent_id: parent,
      name,
      drive_id: account === "A" ? 100001 : 200002,
      created_by: account === "A" ? 500005 : 600006,
      type: "dir",
      status: "ok",
    };
  }
  request(
    account: "A" | "B",
    op: Operation,
    p: Coordinates = {},
    body?: unknown,
  ): Promise<Reply> {
    const drive = account === "A" ? 100001 : 200002;
    const marker = account === "A" ? 300003 : 400004;
    const user = account === "A" ? 500005 : 600006;
    if (op === "init")
      return Promise.resolve(
        ok({ drives: [{ id: drive, role: "admin" }], user: { id: user } }),
      );
    if (op === "children")
      return Promise.resolve(this.children(account, p, marker));
    const hidden = this.privateMarker && account === "A";
    if (op === "item" && hidden && p.id === 710071)
      return Promise.resolve(
        ok({ ...this.item(account, 710071, 1, "Private"), created_by: null }),
      );
    if (op === "item" && p.id === marker)
      return Promise.resolve(
        ok(
          this.item(
            account,
            marker,
            hidden ? 710071 : 1,
            "kdrive-mcp-acceptance-marker",
          ),
        ),
      );
    if (
      op === "unscoped" ||
      op === "scoped" ||
      (op === "item" && account === "A" && p.drive === 200002)
    )
      return Promise.resolve(this.visibility(op));
    if (op === "access")
      return Promise.resolve(
        ok({
          users: [{ id: 500005, status: "accepted", email: "private-canary" }],
        }),
      );
    return Promise.resolve(this.readOrWrite(account, op, p, body));
  }
  private readOrWrite(
    account: "A" | "B",
    op: Operation,
    p: Coordinates,
    body: unknown,
  ): Reply {
    if (op === "item")
      return this.folder.has(p.id!)
        ? ok(this.folder.get(p.id!))
        : { status: 404 };
    if (op === "trash-read")
      return this.folder.get(p.id!)?.status === "trashed"
        ? ok(this.folder.get(p.id!))
        : { status: 404 };
    return this.write(account, op, p, body);
  }
  private children(account: "A" | "B", p: Coordinates, marker: number) {
    const hidden = this.privateMarker && account === "A";
    if (p.id === 1)
      return ok([
        hidden
          ? { ...this.item(account, 710071, 1, "Private"), created_by: null }
          : this.item(account, marker, 1, "kdrive-mcp-acceptance-marker"),
      ]);
    if (hidden && p.id === 710071)
      return ok([
        this.item(account, marker, 710071, "kdrive-mcp-acceptance-marker"),
      ]);
    const entries = [...this.folder.values()].filter(
      (f) => f.parent_id === p.id && f.status === "ok",
    );
    return ok(
      this.dirty && account === "B"
        ? [this.item(account, 900009, marker, "existing")]
        : entries,
    );
  }
  private visibility(op: Operation): Reply {
    if (op === "scoped" && this.scoped404) return { status: 404 };
    if (this.shared && op === "unscoped") {
      if (this.revoked) this.revokeTicks++;
      else this.ticks++;
    }
    if (this.shared && this.rateLimits > 0) {
      this.rateLimits--;
      return { status: 429, retryAfter: "2" };
    }
    const visible =
      this.shared &&
      !this.never &&
      this.ticks > this.delay &&
      (!this.revoked || this.revokeTicks <= this.revokeDelay);
    if (op === "item")
      return visible && !this.direct404
        ? ok(this.folder.get(800008))
        : { status: 404 };
    return ok(visible ? [this.folder.get(800008)] : []);
  }
  private write(
    account: "A" | "B",
    op: Operation,
    p: Coordinates,
    body: unknown,
  ): Reply {
    this.writes.push(op);
    if (op === "create") {
      const id = account === "A" ? 700017 : 800008;
      const value = this.item(
        account,
        id,
        account === "A" ? 300003 : 400004,
        (body as { name: string }).name,
      );
      this.folder.set(id, value);
      return ok(value);
    }
    if (op === "share") {
      expect(body).toEqual({ user_ids: [500005], right: "write" });
      this.shared = true;
      return ok([{ result: true }]);
    }
    if (op === "revoke") {
      this.revoked = true;
      return ok({});
    }
    if (op === "trash") {
      this.folder.get(p.id!)!.status = "trashed";
      return ok({});
    }
    if (op === "purge") {
      if (this.purgeFails) return { status: 500 };
      this.folder.delete(p.id!);
      return ok({});
    }
    throw new Error("unexpected double request");
  }
}
