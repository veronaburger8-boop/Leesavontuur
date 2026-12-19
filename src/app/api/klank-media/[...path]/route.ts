import { createAdminClient } from "@/lib/supabase/admin";

// Klankavontuur recordings and pictures uploaded in the admin area (kept in the
// database). Like the files that came with the website, published ones are
// public. The address carries a version, so a file never changes at one address.

const PATH = /^(audio\/(af|en)\/[a-z0-9_-]+\.mp3|images\/[a-z0-9_-]+\.(webp|png|jpg))$/;

export async function GET(request: Request, { params }: RouteContext<"/api/klank-media/[...path]">) {
  const path = (await params).path.join("/");
  if (!PATH.test(path)) return new Response("Not found", { status: 404 });
  const { data } = await createAdminClient()
    .from("klank_media")
    .select("data, mime")
    .eq("path", path)
    .eq("status", "published")
    .not("data", "is", null)
    .maybeSingle<{ data: string; mime: string }>();
  if (!data) return new Response("Not found", { status: 404 });
  const body = Buffer.from(data.data, "base64");
  const headers: Record<string, string> = {
    "Content-Type": data.mime,
    "Cache-Control": "public, max-age=31536000, immutable",
    "Accept-Ranges": "bytes",
  };
  // Safari's audio player asks for recordings in parts.
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (m) {
    const start = m[1] === "" ? Math.max(0, body.length - Number(m[2])) : Number(m[1]);
    const end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
    if (start >= body.length || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${body.length}` } });
    return new Response(new Uint8Array(body.subarray(start, end + 1)), {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${body.length}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(new Uint8Array(body), { headers: { ...headers, "Content-Length": String(body.length) } });
}
