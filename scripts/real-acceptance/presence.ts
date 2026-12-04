/** BR-472: presence records property existence, never its value or validity. */
export const PRESENCE_FIELDS = [
  "userRole",
  "userStatus",
  "invitationStatus",
  "invitationFileId",
  "accessId",
  "accessKind",
  "accessRight",
  "accessStatus",
  "sharedDriveId",
  "capCanWrite",
  "initDrives",
  "initDriveId",
  "initDriveRole",
  "initUserId",
  "initAccountId",
  "initHasMore",
  "initCursor",
  "initUnknownKeys",
  "childrenHasMore",
  "childrenCursor",
  "itemId",
  "itemDriveId",
  "itemParentId",
  "itemName",
  "itemType",
  "itemStatus",
  "itemCreatedBy",
  "itemLastModifiedAt",
  "shareUrl",
  "shareFileId",
  "shareRight",
  "shareValidUntil",
  "shareAccessBlocked",
  "versionId",
  "trashStatus",
  "trashParentId",
  "trashCreatedBy",
  "scopedTrashHasMore",
] as const;
export type FieldPresence = Record<(typeof PRESENCE_FIELDS)[number], boolean>;
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const continuation = [
  "cursor",
  "next",
  "next_cursor",
  "next_page",
  "has_more",
  "truncated",
  "incomplete",
  "total",
  "total_count",
];
export class Presence {
  private readonly flags = Object.fromEntries(
    PRESENCE_FIELDS.map((key) => [key, false]),
  ) as FieldPresence;
  snapshot(): FieldPresence {
    return { ...this.flags };
  }
  private flag(
    key: keyof FieldPresence,
    source: Record<string, unknown>,
    name: string,
  ) {
    if (Object.hasOwn(source, name)) this.flags[key] = true;
  }
  private observeInit(
    raw: Record<string, unknown>,
    data: Record<string, unknown>,
  ) {
    this.flag("initDrives", data, "drives");
    for (const drive of Array.isArray(data.drives) ? data.drives : []) {
      this.flag("initDriveId", record(drive), "id");
      this.flag("initDriveRole", record(drive), "role");
    }
    this.flag("initUserId", record(data.user), "id");
    this.flag("initAccountId", record(data.account), "id");
    this.flag("initHasMore", raw, "has_more");
    this.flag("initCursor", raw, "cursor");
    if (
      Object.keys(raw).some(
        (key) =>
          !["result", "data", "response_at", ...continuation].includes(key),
      ) ||
      Object.keys(data).some(
        (key) =>
          !["drives", "ips", "user", "account", ...continuation].includes(key),
      )
    )
      this.flags.initUnknownKeys = true;
  }
  private observeShare(data: Record<string, unknown>) {
    for (const [key, name] of [
      ["shareUrl", "url"],
      ["shareFileId", "file_id"],
      ["shareRight", "right"],
      ["shareValidUntil", "valid_until"],
      ["shareAccessBlocked", "access_blocked"],
    ] as const)
      this.flag(key, data, name);
  }
  private observeAccess(value: unknown) {
    const data = record(value).data;
    const values: unknown[] = Array.isArray(data)
      ? (data as unknown[])
      : Object.values(record(data)).flatMap((entries): unknown[] =>
          Array.isArray(entries) ? (entries as unknown[]) : [],
        );
    for (const value of values) {
      const entry = record(value);
      const access = entry;
      for (const [key, name] of [
        ["accessId", "id"],
        ["accessKind", "access"],
        ["accessRight", "right"],
        ["accessStatus", "status"],
      ] as const)
        this.flag(key, access, name);
    }
  }
  private observeB(route: string, value: unknown) {
    if (route === "b-access") this.observeAccess(value);
    const data = record(value).data;
    this.observeDriveListing(route, data);
    if (route === "shared-with-me") {
      for (const entry of Array.isArray(data) ? data : [])
        this.flag("sharedDriveId", record(entry), "drive_id");
    }
    if (route === "b-item")
      this.flag("capCanWrite", record(record(data).capabilities), "can_write");
  }
  private observeDriveListing(route: string, data: unknown) {
    if (!Array.isArray(data)) return;
    for (const value of data) {
      const entry = record(value);
      if (route === "b-users") {
        this.flag("userRole", entry, "role");
        this.flag("userStatus", entry, "status");
      }
      if (route === "b-invitations") {
        this.flag("invitationStatus", entry, "status");
        this.flag("invitationFileId", entry, "file_id");
      }
    }
  }
  private observeItem(data: Record<string, unknown>) {
    for (const [key, name] of [
      ["itemId", "id"],
      ["itemDriveId", "drive_id"],
      ["itemParentId", "parent_id"],
      ["itemName", "name"],
      ["itemType", "type"],
      ["itemStatus", "status"],
      ["itemCreatedBy", "created_by"],
      ["itemLastModifiedAt", "last_modified_at"],
    ] as const)
      this.flag(key, data, name);
  }
  observe(
    route: string,
    value: unknown,
    params: { parent?: number; id?: number } = {},
  ) {
    this.observeB(route, value);
    route = route.startsWith("b-") ? route.slice(2) : route;
    const raw = record(value),
      data = record(raw.data);
    if (route === "init") this.observeInit(raw, data);
    if (route === "children") {
      this.flag("childrenHasMore", raw, "has_more");
      this.flag("childrenCursor", raw, "cursor");
    }
    if (route === "item") this.observeItem(data);
    if (route === "share") this.observeShare(data);
    if (route === "versions")
      for (const version of Array.isArray(raw.data) ? raw.data : [])
        this.flag("versionId", record(version), "id");
    if (route === "trash-read") {
      if (params.parent !== undefined && params.id === undefined)
        this.flag("scopedTrashHasMore", raw, "has_more");
      this.flag("trashStatus", data, "status");
      this.flag("trashParentId", data, "parent_id");
      this.flag("trashCreatedBy", data, "created_by");
    }
  }
}
