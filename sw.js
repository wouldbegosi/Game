// 오프라인 지원: 인터넷이 되면 최신 파일을 받아 저장하고, 안 되면 저장해 둔 파일로 실행합니다.
// 대본이나 그림을 바꿔 다시 올리면, 인터넷이 연결된 상태로 한 번 열 때 자동으로 새 내용이 반영됩니다.
// 파일을 content/assets/fonts 폴더에 넣어 올렸든, 폴더 없이 한곳에 올렸든 모두 동작합니다.
const CACHE = "naeil-samugwan-v3";
const CORE = ["./", "./index.html", "./style.css", "./app.js", "./manifest.webmanifest",
  "./icon-180.png", "./icon-192.png", "./icon-512.png"];
const CONTENT = ["settings.csv", "stages.csv", "questions.csv", "dialogue.csv", "articles.csv", "article_groups.csv"];

// 있는 파일만 저장 (없는 파일 때문에 전체 설치가 실패하지 않도록)
async function cacheSome(cache, urls) {
  await Promise.all(urls.map(async (u) => {
    try {
      const res = await fetch(u, { cache: "no-cache" });
      if (res.ok) await cache.put(u, res);
    } catch (e) { /* 건너뜀 */ }
  }));
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cacheSome(cache, CORE);
    await cacheSome(cache, CONTENT.flatMap(n => ["./content/" + n, "./" + n]));
    // 글꼴: fonts/fonts.css 또는 fonts.css 중 있는 쪽을 읽어 그 안의 글꼴 파일까지 저장
    for (const cssUrl of ["./fonts/fonts.css", "./fonts.css"]) {
      try {
        const res = await fetch(cssUrl, { cache: "no-cache" });
        if (!res.ok) continue;
        await cache.put(cssUrl, res.clone());
        const css = await res.text();
        const base = new URL(cssUrl, self.location.href);
        const files = [...new Set([...css.matchAll(/url\(([^)]+)\)/g)].map(m => new URL(m[1].replace(/['"]/g, ""), base).href))];
        await cacheSome(cache, files);
      } catch (err) { /* 글꼴이 일부 빠져도 게임은 동작합니다 */ }
    }
    self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("naeil-samugwan") && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, err => { clearTimeout(t); reject(err); });
  });
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  const isFont = req.url.endsWith(".woff2");
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (isFont) {
      const hit = await cache.match(req);
      if (hit) return hit;
    }
    try {
      const res = await withTimeout(fetch(req, { cache: "no-cache" }), 3000);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === "navigate") {
        const index = await cache.match("./index.html");
        if (index) return index;
      }
      return new Response("오프라인 상태이고 저장된 파일이 없습니다.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  })());
});
