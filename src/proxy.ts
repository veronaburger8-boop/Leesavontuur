import { type NextRequest, NextResponse } from "next/server";
import { CHILD_COOKIE, isChildPath, isParentPath } from "@/lib/child-mode";
import { isKlankHost, klankRedirect, klankRewrite } from "@/lib/klank/site";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Klankavontuur has its own address and look: its pages live under /ka.
  const klankHost = isKlankHost(request.headers.get("host"));
  const moved = klankHost ? klankRedirect(path) : null;
  if (moved) {
    const url = request.nextUrl.clone();
    url.pathname = moved;
    url.search = "";
    return NextResponse.redirect(url);
  }
  const klankPath = klankHost ? klankRewrite(path) : null;
  request.headers.set("x-site", klankHost || path === "/ka" || path.startsWith("/ka/") ? "klank" : "lees");
  // Klankavontuur's own pages draw their own header; shared pages (log in, sign up …) get a simple one.
  request.headers.set("x-klank-shared", klankHost && !klankPath ? "1" : "0");

  // In child mode the parent area is locked until the parent enters the PIN.
  // Child mode looks at the page itself (on Klankavontuur's address "/ouers" is the page "/ka/ouers").
  const page = klankPath ?? path;
  if (request.cookies.get(CHILD_COOKIE)?.value === "1" && isParentPath(page)) {
    const url = request.nextUrl.clone();
    url.pathname = "/unlock";
    url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }

  const response = await updateSession(request);
  // Starting to read switches this device to child mode. Background
  // pre-loading of a link (prefetch) doesn't count: only really opening it.
  // Set it once, on opening a page (GET): a cookie sent back with a saved
  // lesson (a POST) would make the page reload and lose the lesson's report.
  const alreadyChild = request.cookies.get(CHILD_COOKIE)?.value === "1";
  const prefetch =
    request.headers.has("next-router-prefetch") ||
    request.headers.get("purpose") === "prefetch" ||
    (request.headers.get("sec-purpose") ?? "").includes("prefetch");
  if (isChildPath(page) && request.method === "GET" && !alreadyChild && !prefetch)
    response.cookies.set(CHILD_COOKIE, "1", {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  if (klankPath) {
    const url = request.nextUrl.clone();
    url.pathname = klankPath;
    const rewritten = NextResponse.rewrite(url, { request: { headers: request.headers } });
    response.cookies.getAll().forEach((c) => rewritten.cookies.set(c));
    return rewritten;
  }
  return response;
}

export const config = {
  // Every page except static files and images.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|pictures/|api/payfast/|api/paystack/|klank/|robots.txt|sitemap.xml|opengraph-image|manifest.webmanifest|sw.js|offline.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)"],
};
