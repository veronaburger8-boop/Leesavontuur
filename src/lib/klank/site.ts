// Klankavontuur's own web address. Its pages live under /ka in this project;
// on klankavontuur.co.za they are shown at the top level (/, /speel …).
// Signing in, the privacy policy and terms are shared with Leesavontuur.

const KLANK_HOSTS = ["klankavontuur.co.za", "www.klankavontuur.co.za"];
const SHARED = ["/login", "/signup", "/auth", "/forgot-password", "/reset-password", "/privacy", "/terms", "/unlock", "/api", "/_next", "/klank", "/ka"];

/** True on Klankavontuur's address (also KLANK_HOST, for trying it out on another address). */
export function isKlankHost(host: string | null): boolean {
  const h = (host ?? "").toLowerCase().split(":")[0];
  return KLANK_HOSTS.includes(h) || (!!process.env.KLANK_HOST && h === process.env.KLANK_HOST.toLowerCase());
}

/** The internal page for a path on Klankavontuur's address, or null when the path is shared. */
export function klankRewrite(path: string): string | null {
  if (SHARED.some((p) => path === p || path.startsWith(p + "/"))) return null;
  return path === "/" ? "/ka" : `/ka${path}`;
}

/**
 * Leesavontuur's parent area has no page on Klankavontuur's address; signing in
 * sends parents to "/parent" by default, so show them Klankavontuur's parent page.
 */
export function klankRedirect(path: string): string | null {
  return path === "/parent" || path.startsWith("/parent/") ? "/ouers" : null;
}
