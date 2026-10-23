import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
const code = readFileSync(
  new URL("../apps/web/public/mobile-worker.js", import.meta.url),
  "utf8",
);
function worker(fetcher) {
  const events = {};
  const self = {
    addEventListener: (name, handler) => (events[name] = handler),
    skipWaiting() {},
    clients: { claim() {} },
  };
  vm.runInNewContext(code, { self, Response, fetch: fetcher });
  return events;
}
test("network failure shows a static 503 without saving or caching user data", async () => {
  const events = worker(async () => {
    throw new Error("offline");
  });
  let result;
  events.fetch({
    request: { method: "GET", mode: "navigate" },
    respondWith: (value) => (result = value),
  });
  const response = await result;
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.match(await response.text(), /Tailscale/);
});
test("shared POST bodies and API calls are left to the server", () => {
  const events = worker(() => {
    throw new Error("must not fetch");
  });
  for (const request of [
    { method: "POST", mode: "navigate" },
    { method: "GET", mode: "cors" },
  ])
    events.fetch({
      request,
      respondWith() {
        assert.fail("must not intercept");
      },
    });
});
test("online navigation preserves the exact server response", async () => {
  const server = new Response("private page", { status: 401 });
  const events = worker(async () => server);
  let result;
  events.fetch({
    request: { method: "GET", mode: "navigate" },
    respondWith: (value) => (result = value),
  });
  assert.equal(await result, server);
});
