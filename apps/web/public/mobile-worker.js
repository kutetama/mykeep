// Network-only worker. No CacheStorage, source pages, API replies or personal
// documents are stored offline. In particular, share POSTs are never intercepted.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || event.request.mode !== "navigate")
    return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          `<!doctype html>
<html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>연결 확인 | Karakeep</title><style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:12vh auto;padding:24px;line-height:1.7}a{display:inline-flex;align-items:center;min-height:44px;color:#2563eb}</style>
<h1>보관함에 연결할 수 없습니다</h1><p>인터넷과 Tailscale 연결을 확인하세요. 노트북도 켜져 있고 연결돼 있어야 합니다.</p><p>연결이 끊긴 동안에는 새 링크를 저장할 수 없습니다.</p><a href="/">다시 연결하기</a></html>`,
          {
            status: 503,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        ),
    ),
  );
});
