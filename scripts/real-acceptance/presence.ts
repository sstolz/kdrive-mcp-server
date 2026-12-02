/** BR-472: presence records property existence, never its value or validity. */
export const PRESENCE_FIELDS = [
  "initDrives", "initDriveId", "initDriveRole", "initUserId", "initAccountId",
  "initHasMore", "initCursor", "initUnknownKeys", "childrenHasMore", "childrenCursor",
  "itemId", "itemDriveId", "itemParentId", "itemName", "itemType", "itemStatus",
  "itemCreatedBy", "itemLastModifiedAt", "shareEnabled", "versionId", "trashStatus",
  "trashParentId", "trashCreatedBy", "scopedTrashHasMore",
] as const;
export type FieldPresence = Record<(typeof PRESENCE_FIELDS)[number], boolean>;
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
const continuation = ["cursor", "next", "next_cursor", "next_page", "has_more", "truncated", "incomplete", "total", "total_count"];
export class Presence {
  private readonly flags = Object.fromEntries(PRESENCE_FIELDS.map((key) => [key, false])) as FieldPresence;
  snapshot(): FieldPresence { return { ...this.flags }; }
  observe(route: string, value: unknown) {
    const raw = record(value), data = record(raw.data);
    const flag = (key: keyof FieldPresence, source: Record<string, unknown>, name: string) => {
      if (Object.hasOwn(source, name)) this.flags[key] = true;
    };
    if (route === "init") {
      flag("initDrives", data, "drives");
      for (const drive of Array.isArray(data.drives) ? data.drives : []) {
        flag("initDriveId", record(drive), "id"); flag("initDriveRole", record(drive), "role");
      }
      flag("initUserId", record(data.user), "id"); flag("initAccountId", record(data.account), "id");
      flag("initHasMore", raw, "has_more"); flag("initCursor", raw, "cursor");
      if (Object.keys(raw).some((key) => !["result", "data", "response_at", ...continuation].includes(key)) ||
          Object.keys(data).some((key) => !["drives", "ips", "user", "account", ...continuation].includes(key))) this.flags.initUnknownKeys = true;
    }
    if (route === "children") {
      flag("childrenHasMore", raw, "has_more"); flag("childrenCursor", raw, "cursor");
    }
    if (route === "item") {
      for (const [key, name] of [
        ["itemId", "id"], ["itemDriveId", "drive_id"], ["itemParentId", "parent_id"],
        ["itemName", "name"], ["itemType", "type"], ["itemStatus", "status"],
        ["itemCreatedBy", "created_by"], ["itemLastModifiedAt", "last_modified_at"],
      ] as const) flag(key, data, name);
    }
    if (route === "share") flag("shareEnabled", data, "enabled");
    if (route === "versions") for (const version of Array.isArray(raw.data) ? raw.data : []) flag("versionId", record(version), "id");
    if (route === "trash-read") {
      flag("scopedTrashHasMore", raw, "has_more");
      flag("trashStatus", data, "status"); flag("trashParentId", data, "parent_id"); flag("trashCreatedBy", data, "created_by");
    }
  }
}
