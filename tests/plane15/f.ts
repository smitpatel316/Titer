/// <reference types="node" />
// Round 15 Lane F pins (Rust/MCP/bridge remainder after #240):
// Low #70 (plugin-permission-intersection l7-hosts assertion strength).
// Standalone: `node --import tsx tests/plane15/f.ts`.
//
// Low #70 is a test-strength finding: the l7 update-hosts check accepted
// "not enabled OR no network grant", which also passes when a plugin
// stays enabled having merely lost its network grant. The required
// workflow (store.ts updatePlugin networkScopeChanged gate) leaves the
// updated plugin disabled pending fresh review. The fix strengthens
// the assertion in tests/checks/plugin-permission-intersection.ts to
// status === "disabled"; check 1 pins that source shape (fails on
// base), checks 2-3 are behavioural controls (pass on base and head):
// the registered l7-hosts check itself, and the host-fetch broker's
// redirect revalidation that the widened-hosts scenario relies on.
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHostFetchHandler } from "../../src/plugins/host-fetch";
import { registerPluginPermissionIntersectionChecks } from "../checks/plugin-permission-intersection";

let n = 0;
const check = (name: string, fn: () => void | Promise<void>) => {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      n++;
      console.log(`ok ${n} - ${name}`);
    });
};

const checkSource = readFileSync(
  new URL("../checks/plugin-permission-intersection.ts", import.meta.url),
  "utf8",
);

// ── Low #70 source pin ──────────────────────────────────────────────────
await check("Low70: l7-hosts assertion requires status === \"disabled\" (no weak disjunction)", () => {
  ok(
    checkSource.includes('strictEqual(\n        updated.record.status,\n        "disabled",'),
    "l7-hosts must assert the updated record is disabled pending fresh review",
  );
  ok(
    !checkSource.includes('updated.record.status !== "enabled" || !updated.record.grantedPermissions.includes("network")'),
    "the weak not-enabled-or-no-network disjunction must be gone",
  );
});

// ── Behavioural control: the registered l7-hosts check passes ──────────
await check("control: registered l7 update-hosts check passes (widened hosts -> disabled)", async () => {
  const collected: [string, () => void | Promise<void>][] = [];
  registerPluginPermissionIntersectionChecks((name, fn) => {
    collected.push([name, fn]);
  });
  const matching = collected.filter(([name]) => name.includes("update-hosts"));
  strictEqual(matching.length, 1, "exactly one l7 update-hosts check is registered");
  await matching[0][1]();
});

// ── Behavioural control: broker revalidates redirect hops ──────────────
await check("control: host-fetch denies redirect to an undeclared origin before the hop", async () => {
  let fetched = 0;
  const stubFetch = (async () => {
    fetched++;
    return new Response("", { status: 302, headers: { location: "https://evil.example/x" } });
  }) as unknown as typeof fetch;
  const handler = createHostFetchHandler({ allowedOrigins: ["https://a.example"], fetchImpl: stubFetch });
  let message = "";
  try {
    await handler("titer.fetch", { url: "https://a.example/x" });
  } catch (err) {
    message = err instanceof Error ? err.message : String(err);
  }
  ok(message.includes("not one of them"), `redirect out of the allowlist must deny (got: ${message})`);
  strictEqual(fetched, 1, "the undeclared second hop must never be requested");
});

console.log(`\n${n} checks passed`);
