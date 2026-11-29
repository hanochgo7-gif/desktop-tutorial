// Offline support for the standalone web build (node build.mjs web). The cache name changes with every build.
const CACHE = "melachot-1795950992746";
const CORE = ["./", "manifest.webmanifest", "favicon-48.png", "icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("melachot-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const font = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (url.origin !== self.location.origin && !font) return;
  // printable PDFs (media/*.pdf) open in a new tab, which is also a navigation: treat them like images (cache on use),
  // never as the app page, so they do not overwrite the cached page and an offline miss gets a worded page, not an error
  const file = /\/media\/[^/]+\.pdf$/i.test(url.pathname);
  if (file) {
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => {
        if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return r;
      }).catch(() => new Response(
        '<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>מלאכות הבנייה</title>' +
        '<body style="font:20px/1.6 system-ui,sans-serif;background:#EBECE7;color:#1A1E21;padding:24px;max-width:32em;margin:auto">' +
        "<h1>הקובץ להדפסה לא זמין בלי אינטרנט</h1><p>התחברו לאינטרנט ונסו שוב. אחרי שפותחים קובץ פעם אחת, הוא נשמר גם לשימוש בלי אינטרנט.</p>" +
        '<p><a href="../" style="color:inherit">לחזור לאפליקציה</a></p></body></html>',
        { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
      )))
    );
    return;
  }
  // teacher narration (media/aud-*.mp3): cached on use like images, but audio is fetched with HTTP Range requests
  // (the player asks for "bytes=0-", then for later bytes when the student seeks or resumes), so it gets its own path
  if (/\/media\/aud-[^/]+\.mp3$/i.test(url.pathname)) { e.respondWith(audio(e, req, url)); return; }
  // only the app page itself is stored as "./" (a media file opened in its own tab must never replace it)
  if (req.mode === "navigate" && !/\/(media|src-img)\//.test(url.pathname)) {
    // the page: network first, so a new version appears as soon as the student is online; cached copy when offline
    e.respondWith(
      fetch(req)
        .then((r) => {
          // keep only a good copy of the app page itself: a 404 or error page (a mistyped address) must never replace it
          const scope = new URL(self.registration.scope).pathname;
          const page = url.pathname === scope || url.pathname === scope + "index.html";
          if (r.ok && page) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put("./", copy)); }
          return r;
        })
        .catch(() => caches.match("./"))
    );
    return;
  }
  // images, fonts and icons: cache first, filled as the student opens them
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok || r.type === "opaque") { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return r;
    }))
  );
});

// Audio with Range support, one download per file:
//  - cached (the whole file): a Range request gets a 206 slice of it (Content-Range, Accept-Ranges), so seeking works offline;
//    a request without Range gets the whole file (200).
//  - not cached, request from the start ("bytes=0-" or no Range): the whole file is fetched once, without Range, and streamed
//    to the player while a copy goes into the cache. The player gets it as "206 bytes 0-(n-1)/n" when it asked for a range
//    and the size is known, so it stays seekable; the stream starts playing at once (no waiting for the full download).
//  - not cached, a range in the middle (seeking before the copy is complete, Safari's first "bytes=0-1" probe): passed to the
//    network as it is, and not cached (a 206 can never be stored as the file).
// Offline and not cached: the fetch fails, the player reports an error, and the app says so and skips to the next part.
function parseRange(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((h || "").trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start, end;
  if (m[1] === "") { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  return start <= end && start < size ? { start, end } : { bad: true };
}
const AUD_LOADING = new Set();
async function audio(e, req, url) {
  const key = url.origin + url.pathname;
  const range = req.headers.get("range");
  const hit = await caches.match(key);
  if (hit) {
    if (!range) return hit;
    const blob = await hit.blob();
    const r = parseRange(range, blob.size);
    if (!r) return new Response(blob, { status: 200, headers: { "Content-Type": hit.headers.get("Content-Type") || "audio/mpeg", "Content-Length": String(blob.size), "Accept-Ranges": "bytes" } });
    if (r.bad) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + blob.size } });
    return new Response(blob.slice(r.start, r.end + 1), {
      status: 206,
      headers: { "Content-Type": hit.headers.get("Content-Type") || "audio/mpeg", "Content-Range": "bytes " + r.start + "-" + r.end + "/" + blob.size, "Content-Length": String(r.end - r.start + 1), "Accept-Ranges": "bytes" }
    });
  }
  const fromStart = !range || /^bytes=0-\s*$/.test(range.trim());
  // one full download per file: while it runs, other requests for the same file go to the network as they are
  if (!fromStart || AUD_LOADING.has(key)) return fetch(req);
  const res = await fetch(key, { credentials: "same-origin" });
  if (!res.ok || res.status !== 200) return res;
  const copy = res.clone();
  AUD_LOADING.add(key);
  // the copy keeps downloading into the cache even if the player stops reading (pause, another clip)
  e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {}).then(() => { AUD_LOADING.delete(key); }));
  const size = Number(res.headers.get("Content-Length")) || 0;
  if (!range || !size || res.headers.get("Content-Encoding")) return res;
  return new Response(res.body, {
    status: 206,
    headers: { "Content-Type": res.headers.get("Content-Type") || "audio/mpeg", "Content-Range": "bytes 0-" + (size - 1) + "/" + size, "Content-Length": String(size), "Accept-Ranges": "bytes" }
  });
}
