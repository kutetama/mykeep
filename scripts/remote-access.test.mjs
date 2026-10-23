import assert from "node:assert/strict";
import { test } from "node:test";
import { remoteAccessPlan } from "./remote-access.mjs";
import { updatePublicOrigin } from "./set-public-origin.mjs";

test("does not invent a working remote URL when installation or login is missing", () => {
  for (const tailscaleInstalled of [true, false]) {
    const plan = remoteAccessPlan({
      origin: "http://10.50.2.106:3000",
      tailscaleInstalled,
    });
    assert.equal(plan.proposedOrigin, null);
    assert.deepEqual(plan.commands, []);
    assert.equal(plan.changesApplied, false);
  }
});
test("produces a private Serve plan without public Funnel or device routing changes", () => {
  const plan = remoteAccessPlan({
    origin: "http://localhost:3000",
    tailscaleInstalled: true,
    status: {
      BackendState: "Running",
      Self: { DNSName: "notebook.example.ts.net." },
    },
  });
  assert.equal(plan.proposedOrigin, "https://notebook.example.ts.net");
  assert(
    plan.commands[0].includes("serve --bg --https=443 http://127.0.0.1:3000"),
  );
  assert(
    !plan.commands.join(" ").match(/funnel|exit-node|advertise-routes|reset/),
  );
});
test("rejects malformed DNS status before generating any configuration commands", () => {
  const plan = remoteAccessPlan({
    origin: "http://localhost:3000",
    tailscaleInstalled: true,
    status: {
      BackendState: "Running",
      Self: { DNSName: "bad.ts.net; injected" },
    },
  });
  assert.equal(plan.proposedOrigin, null);
  assert.deepEqual(plan.commands, []);
});
test("changes only the app origin and preserves unrelated API settings", () => {
  const content =
    "NEXTAUTH_URL=http://localhost:3000\r\nAPI_KEY=TEST_DUMMY_NOT_A_SECRET\r\nTRANSLATION_MODEL=example\r\n";
  const result = updatePublicOrigin(content, "https://notebook.example.ts.net");
  assert(result.includes("NEXTAUTH_URL=https://notebook.example.ts.net"));
  assert(result.includes("API_KEY=TEST_DUMMY_NOT_A_SECRET"));
  assert(result.includes("TRANSLATION_MODEL=example"));
  for (const url of [
    "javascript:alert(1)",
    "https://user:password@host.test",
    "https://host.test/path",
    "https://host.test/?x=1",
    "https://host.test/#x",
  ])
    assert.throws(() => updatePublicOrigin(content, url));
  assert.throws(() =>
    updatePublicOrigin(
      content + "NEXTAUTH_URL=http://other.test",
      "https://host.test",
    ),
  );
});
