import { numeric } from "../real-acceptance/probe-protocol.ts";
import {
  Session,
  actorId,
  exact,
  requireSuccess,
  type Target,
} from "./session.ts";
export interface Cleanup {
  result: "clean" | "unresolved";
  failingSteps: string[];
}
export class Cleaner {
  readonly result: Cleanup = { result: "clean", failingSteps: [] };
  private readonly attempted = new Set<string>();
  private readonly session: Session;
  constructor(session: Session) {
    this.session = session;
  }
  fail(step: string) {
    this.result.result = "unresolved";
    if (!this.result.failingSteps.includes(step))
      this.result.failingSteps.push(step);
  }
  async step(name: string, action: () => Promise<void>) {
    if (this.attempted.has(name)) return false;
    this.attempted.add(name);
    try {
      await action();
      return true;
    } catch {
      this.fail(name);
      return false;
    }
  }
  async dispose(target: Target) {
    if (!target.attempted || target.disposed) return;
    const prefix = target.account.toLowerCase();
    const p = () => ({ drive: target.drive, id: target.file });
    const found = await this.step(`${prefix}-locate`, async () => {
      if (!target.file) {
        const matches = (
          await this.session.list(target.account, "children", {
            drive: target.drive,
            id: target.marker,
          })
        ).filter((item) => item.name === target.name);
        if (matches.length !== 1) throw new Error("creation unresolved");
        target.file = numeric(matches[0]?.id);
      }
      const item = requireSuccess(
        await this.session.call(target.account, "item", p()),
      );
      const verified = exact(
        item.data,
        target,
        target.file,
        target.marker,
        target.name,
      );
      if (actorId(verified.created_by) !== target.actor)
        throw new Error("owner contradiction");
    });
    if (!found) return;
    // Never purge without a positive trash metadata check on this exact folder.
    if (
      !(await this.step(`${prefix}-trash`, async () => {
        requireSuccess(await this.session.call(target.account, "trash", p()));
      }))
    )
      return;
    if (
      !(await this.step(`${prefix}-trash-proof`, async () => {
        const reply = requireSuccess(
          await this.session.call(target.account, "trash-read", p()),
        );
        const item = exact(
          reply.data,
          target,
          target.file,
          target.marker,
          target.name,
          "trashed",
        );
        if (actorId(item.created_by) !== target.actor)
          throw new Error("trash owner contradiction");
      }))
    )
      return;
    const purged = await this.step(`${prefix}-purge`, async () => {
      requireSuccess(await this.session.call(target.account, "purge", p()));
    });
    const absent = await this.step(`${prefix}-purge-proof`, async () => {
      if (
        (await this.session.call(target.account, "trash-read", p())).status !==
        404
      )
        throw new Error("purge unproven");
    });
    target.disposed = purged && absent;
  }
}
