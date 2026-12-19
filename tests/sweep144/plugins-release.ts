/// <reference types="node" />
// Sweep 144 pins (managed consent / release digest): window 87ad73cb..fd4c2e1f.
// Run: node --import tsx tests/sweep144/plugins-release.ts
import assert from "node:assert/strict";
import { managedChannel } from "../../src/marketplace/managed";
import { sha256, tableMatchesDigest } from "../../src/lib/release-source";

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn(); passed++; console.log(`ok   ${name}`);
}

await test("prior-v2 digest matches untouched table, not one edited in new fields", async () => {
  // Prior-v2 preimage for {columns:["A"],rows:[["1"]]} type "column":
  // [version, type, columns, rows, excluded, then 15 absent fields].
  const preimage = JSON.stringify([
    "titer-table-digest:v2", "column", ["A"], [["1"]], [],
    ...Array(15).fill(null),
  ]);
  const prior = await sha256(new TextEncoder().encode(preimage));
  const base = { columns: ["A"], rows: [["1"]] } as never;
  const edited = { columns: ["A"], rows: [["1"]], cellFormulas: { "0,0": "=1" } } as never;
  assert.equal(await tableMatchesDigest("column" as never, base, prior), true);
  assert.equal(await tableMatchesDigest("column" as never, edited, prior), false);
});

await test("malformed managed lifecycle write removes stale consent (fail closed)", async () => {
  const bytes = Buffer.from("x").toString("base64");
  const digest = await sha256(new TextEncoder().encode("x"));
  const store = new Map<string, string>();
  const local = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  const loader = {
    loadPluginFromZip: async () => ({ package: {} }),
    installPlugin: () => ({
      record: {
        manifest: { id: "p", name: "P", version: "1.0.0", apiVersion: "3.0", permissions: ["read-table"] },
        status: "disabled", grantedPermissions: [],
      },
    }),
  };
  const channel = await managedChannel(
    { bytes, sha256: digest, appVersion: "2.13.1", grants: ["read-table"] } as never,
    "2.13.1", loader as never, local as never,
  );
  const key = "titer.marketplace.installed.v1";
  // Well-formed enable persists consent; the record reads back enabled.
  channel.storage.setItem(key, JSON.stringify([
    { manifest: { id: "p" }, status: "enabled", grantedPermissions: ["read-table"] },
  ]));
  assert.ok(channel.storage.getItem(key)?.includes('"enabled"'));
  // Malformed write must remove consent, not leave it to resurrect.
  channel.storage.setItem(key, "not json");
  assert.ok(!channel.storage.getItem(key)?.includes('"enabled"'));
  // Enabled record with non-array grants likewise fails closed.
  channel.storage.setItem(key, JSON.stringify([
    { manifest: { id: "p" }, status: "enabled", grantedPermissions: ["read-table"] },
  ]));
  assert.ok(channel.storage.getItem(key)?.includes('"enabled"'));
  channel.storage.setItem(key, JSON.stringify([
    { manifest: { id: "p" }, status: "enabled", grantedPermissions: "read-table" },
  ]));
  assert.ok(!channel.storage.getItem(key)?.includes('"enabled"'));
});

console.log(`sweep144 plugins-release: ${passed} passed`);
