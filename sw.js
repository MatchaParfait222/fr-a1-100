const C = "fr-a1-2.2.0", DATA = "fr-a1-data-f922ed4e79", BOOK = "fr-a1-book-e9d664d77e";
const FILES = ["./", "index.html", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && k !== DATA && k !== BOOK).map(k => caches.delete(k))))); self.clients.claim(); });
// 录音：先查缓存（录音内容变了 DATA 名字就会变）；iPhone 播放音频会发 Range 请求，这里自己切出 206 响应
// 没缓存时：同一个文件只下载一次（grab），边下边交给页面，不等写完缓存；课文长音频的 Range 请求直接走网络，边下边播
const INF = new Map();
function grab(url, name) {
  let g = INF.get(url);
  if (!g) {
    let cp = null;
    const net = fetch(url).then(n => { if (n.ok) cp = n.clone(); return n; });
    const saved = net.then(() => cp && caches.open(name).then(c => c.put(url, cp))).catch(() => {}).finally(() => INF.delete(url));
    g = {net, saved}; INF.set(url, g);
  }
  return g;
}
async function audioResp(req, keep) {
  const name = /\/l\/L\d+\.mp3$/.test(req.url) ? BOOK : DATA, range = req.headers.get("range");
  let r = await (await caches.open(name)).match(req.url);
  if (!r) {
    const g = grab(req.url, name); keep(g.saved);
    if (range && name === BOOK) return fetch(req.url, {headers: {Range: range}});
    const n = (await g.net).clone(); if (!n.ok || !range) return n; r = n;
  }
  if (!range) return r;
  const buf = await r.arrayBuffer(), L = buf.byteLength, m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let s = m[1] ? +m[1] : 0, en = m[2] ? Math.min(+m[2], L - 1) : L - 1; if (!m[1] && m[2]) { s = Math.max(0, L - +m[2]); en = L - 1; }
  return new Response(buf.slice(s, en + 1), {status: 206, headers: {"Content-Type": "audio/mpeg", "Content-Range": "bytes " + s + "-" + en + "/" + L, "Content-Length": String(en - s + 1), "Accept-Ranges": "bytes"}});
}
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET") return;  // 在线翻译等外部请求直接走网络，不缓存
  if (/\/(a|x|l|s)\/[^/]+\.mp3$/.test(u.pathname)) { e.respondWith(audioResp(e.request, p => e.waitUntil(p))); return; }
  if (/\/(dict|pics2?)\.json$/.test(u.pathname)) {  // 词典内容变了 DATA 名字就会变，所以可以一直用缓存
    e.respondWith(caches.open(DATA).then(c => c.match(u.href).then(r => r || fetch(e.request).then(n => { if (n.ok) c.put(u.href, n.clone()); return n; }))));
    return;
  }
  // 页面外壳：有缓存就先用（国内连 GitHub 慢也能秒开），同时在后台取新版，下次打开生效
  const net = fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; });
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(r => { if (r) { e.waitUntil(net.catch(() => {})); return r; } return net; }));
});
