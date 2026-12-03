import type { Route } from "../../src/kdrive/routes.ts";
/** Probe-only composition; the product upload builder retains its contract. */
export function timestampRoute(base: Route, seconds: number): Route {
  if (
    ![1700000000, 1700000001].includes(seconds) ||
    !Number.isSafeInteger(seconds)
  )
    throw new Error("timestamp refused");
  const [path, query] = base.target.split("?");
  const entries = [...new URLSearchParams(query).entries()];
  if (
    !/^\/3\/drive\/[1-9]\d*\/upload$/u.test(path ?? "") ||
    entries.length !== 4 ||
    entries.map(([key]) => key).join(",") !==
      "directory_id,file_name,total_size,conflict" ||
    entries[3]?.[1] !== "version"
  )
    throw new Error("timestamp route refused");
  return {
    ...base,
    target: `${base.target}&last_modified_at=${String(seconds)}`,
  };
}
