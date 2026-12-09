/**
 * BR-134 v2, BR-100 v3: the e-mail match key. Undefined unless the value
 * holds exactly one `@` and an ASCII-only domain part; otherwise the local
 * part unchanged, `@`, and the domain part with `A`–`Z` mapped to `a`–`z`.
 * No Unicode case mapping applies. The key serves comparison only.
 */
export function emailMatchKey(value: string): string | undefined {
  const at = value.indexOf("@");
  if (at < 0 || at !== value.lastIndexOf("@")) return undefined;
  const domain = value.slice(at + 1);
  // Any code point above U+007F in the domain leaves the key undefined.
  if (/[^\u0000-\u007F]/u.test(domain)) return undefined;
  return `${value.slice(0, at + 1)}${domain.replaceAll(/[A-Z]/gu, (letter) =>
    String.fromCodePoint(Number(letter.codePointAt(0)) + 0x20),
  )}`;
}
