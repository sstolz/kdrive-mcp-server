import type { Route } from "../../src/kdrive/routes.ts";
import type { Coordinates, Operation } from "./protocol.ts";
const compiled = new URL("../../dist/kdrive/routes.js", import.meta.url).href;
const { routes, mutationRoutes } = (await import(
  compiled
)) as typeof import("../../src/kdrive/routes.ts");
function id(value: number | undefined) {
  if (!Number.isSafeInteger(value) || Number(value) < 1)
    throw new Error("target refused");
  return String(value);
}
export function diagnosticRoute(
  op: Operation,
  p: Coordinates,
): { route: Route; method: "GET" | "POST" | "DELETE" } {
  if (p.cursor !== undefined && (!p.cursor || p.cursor.length > 1024))
    throw new Error("cursor refused");
  if (op === "init") return { route: routes.init(), method: "GET" };
  if (op === "unscoped")
    return { route: routes.sharedWithMe(p.cursor), method: "GET" };
  const drive = id(p.drive);
  if (op === "scoped") {
    const base = routes.sharedWithMe(p.cursor);
    return {
      route: {
        template: "/3/drive/{d}/files/shared_with_me",
        target: base.target.replace("/drive/files/", `/drive/${drive}/files/`),
      },
      method: "GET",
    };
  }
  const file = id(p.id);
  const d = Number(drive),
    f = Number(file);
  switch (op) {
    case "children":
      return { route: routes.children(d, f, p.cursor), method: "GET" };
    case "item":
      return { route: routes.item(d, f), method: "GET" };
    case "trash-read":
      return { route: routes.trash(d, f), method: "GET" };
    case "create":
      return { route: mutationRoutes.create(d, f), method: "POST" };
    case "trash":
      return { route: mutationRoutes.trash(d, f), method: "DELETE" };
    case "purge":
      return {
        route: {
          template: "/2/drive/{d}/trash/{f}",
          target: `/2/drive/${drive}/trash/${file}`,
        },
        method: "DELETE",
      };
    case "access":
      return {
        route: {
          template: "/2/drive/{d}/files/{f}/access",
          target: `/2/drive/${drive}/files/${file}/access`,
        },
        method: "GET",
      };
    case "share":
      return {
        route: {
          template: "/2/drive/{d}/files/{f}/access/users",
          target: `/2/drive/${drive}/files/${file}/access/users?lang=en`,
        },
        method: "POST",
      };
    case "revoke":
      return {
        route: {
          template: "/2/drive/{d}/files/{f}/access/users/{user_id}",
          target: `/2/drive/${drive}/files/${file}/access/users/${id(p.user)}`,
        },
        method: "DELETE",
      };
  }
}
