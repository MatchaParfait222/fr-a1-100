const C = "fr-a1-1.3.0", DATA = "fr-a1-data-54fca70eb1", BOOK = "fr-a1-book-3829ca8824";
const FILES = ["./", "index.html", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && k !== DATA && k !== BOOK).map(k => caches.delete(k))))); self.clients.claim(); });
// 录音：先查缓存（录音内容变了 DATA 名字就会变）；iPhone 播放音频会发 Range 请求，这里自己切出 206 响应
async function audioResp(req) {
  const c = await caches.open(/\/l\/L\d+\.mp3$/.test(req.url) ? BOOK : DATA); let r = await c.match(req.url);
  if (!r) { const n = await fetch(req.url); if (!n.ok) return n; await c.put(req.url, n.clone()); r = n; }
  const range = req.headers.get("range"); if (!range) return r;
  const buf = await r.arrayBuffer(), L = buf.byteLength, m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let s = m[1] ? +m[1] : 0, en = m[2] ? Math.min(+m[2], L - 1) : L - 1; if (!m[1] && m[2]) { s = Math.max(0, L - +m[2]); en = L - 1; }
  return new Response(buf.slice(s, en + 1), {status: 206, headers: {"Content-Type": "audio/mpeg", "Content-Range": "bytes " + s + "-" + en + "/" + L, "Content-Length": String(en - s + 1), "Accept-Ranges": "bytes"}});
}
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET") return;  // 在线翻译等外部请求直接走网络，不缓存
  if (/\/(a|x|l)\/[^/]+\.mp3$/.test(u.pathname)) { e.respondWith(audioResp(e.request)); return; }
  if (u.pathname.endsWith("/dict.json")) {  // 词典内容变了 DATA 名字就会变，所以可以一直用缓存
    e.respondWith(caches.open(DATA).then(c => c.match(u.href).then(r => r || fetch(e.request).then(n => { if (n.ok) c.put(u.href, n.clone()); return n; }))));
    return;
  }
  // 页面外壳：有缓存就先用（国内连 GitHub 慢也能秒开），同时在后台取新版，下次打开生效
  const net = fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; });
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(r => { if (r) { e.waitUntil(net.catch(() => {})); return r; } return net; }));
});
