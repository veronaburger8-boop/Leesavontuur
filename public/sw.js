// Leesavontuur's service worker: it shows a friendly page when there is no
// internet. It deliberately keeps no copies of pages (parent and child pages
// are private), so pages always come fresh from the site.
// For Klankavontuur it also keeps the recordings and pictures a child has
// used (never the whole library at once), so games keep working on a weak
// connection. They change only when their file name changes.
const CACHE = "leesavontuur-offline-v1";
const KLANK_MEDIA = "klank-media-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([OFFLINE, "/icons/icon-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== KLANK_MEDIA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Klankavontuur recordings and pictures: from the device when kept, otherwise
  // fetched once and kept. (Recordings are asked for in parts by some browsers;
  // only whole answers are kept.)
  if (event.request.method === "GET" && url.origin === self.location.origin && (/^\/klank\/(audio|images|icons)\//.test(url.pathname) || url.pathname.startsWith("/api/klank-media/"))) {
    const key = url.pathname + url.search;
    event.respondWith(
      caches.open(KLANK_MEDIA).then(async (cache) => {
        let whole = await cache.match(key);
        if (!whole) {
          const fresh = await fetch(key);
          if (!fresh.ok || fresh.status !== 200) return fresh;
          await cache.put(key, fresh.clone());
          whole = fresh;
        }
        return answerRange(event.request, whole);
      }),
    );
    return;
  }
  // Page loads: when the network fails, show the offline page.
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
});

// Safari's audio player asks for recordings in parts ("Range"); answer with the
// part asked for, cut from the kept whole file.
async function answerRange(request, whole) {
  const range = request.headers.get("range");
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!m) return whole;
  const blob = await whole.blob();
  const start = m[1] === "" ? Math.max(0, blob.size - Number(m[2])) : Number(m[1]);
  const end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), blob.size - 1) : blob.size - 1;
  if (start >= blob.size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${blob.size}` } });
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": whole.headers.get("Content-Type") || "application/octet-stream",
      "Content-Range": `bytes ${start}-${end}/${blob.size}`,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
    },
  });
}
