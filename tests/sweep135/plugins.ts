/// <reference types="node" />
// Sweep 135 lane pins (plugins):
//  1. Attested record whose signed entry source is absent from the
//     record (dropped over the 512 KB persistence cap) launches from
//     a caller-supplied source that hash-matches the signed
//     `entrySha256`; a non-matching source and no source still
//     refuse (logic; extends sweep134 pin 3).
//  2. Panel recovery with an over-cap entry source returns a running
//     session launched from the just-downloaded source instead of
//     the "too large to persist / reinstall" error, and does not
//     persist the over-cap source on the record (logic; unattested
//     fixture — the attested arm is pin 1, since the store launch
//     path has no trust-root seam to forge a pinned signature).
//  3. Opening the panel with a live frame does not route through
//     the "Starting the panel…" branch: `setStartingPanel(true)` is
//     guarded on there being no live session, while the
//     relaunchPanelFrame heal stays unconditional (source —
//     React-bound).
// Run: node --import tsx tests/sweep135/plugins.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MarketplaceStore, MARKETPLACE_INSTALLED_KEY } from "../../src/marketplace/store";
import { createMemoryStorage } from "../../src/marketplace/storage";
import type { PluginLoaderPort, PluginRecord as PortRecord } from "../../src/marketplace/loader-port";
import {
  getPluginWebview,
  launchPluginWebview,
  teardownAllPluginWebviews,
} from "../../src/plugins/isolation";
import { clearPluginRegistry } from "../../src/plugins/registry";
import {
  attestationPayload,
  attestedHashes,
} from "../../src/plugins/publisher-attestation";
import type { PluginManifest } from "../../src/plugins/manifest";
import type { PluginRecord } from "../../src/plugins/loader";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}
const ENTRY = "window.titer = window.titer || {};\n";
function cleanup(): void {
  teardownAllPluginWebviews();
  clearPluginRegistry();
}
function portRecord(id: string, patch: Partial<PortRecord> = {}): PortRecord {
  return {
    manifest: {
      id, name: id, version: "1.0.0", apiVersion: "3.0", author: "Pin",
      license: "MIT", permissions: ["read-table"], entry: "entry.js",
    },
    analyses: [],
    status: "enabled",
    installedAt: "2026-01-01T00:00:00.000Z",
    grantedPermissions: ["read-table"],
    source: { kind: "folder", name: "fx" },
    ...patch,
  };
}
function stubPort(over: Partial<PluginLoaderPort> = {}): PluginLoaderPort {
  return {
    loadPluginFromZip: async () => ({ errors: ["stub: no zip loading in pins"] }),
    installPlugin: () => ({ errors: ["stub"] }),
    requestEnable: (r) => ({ ...r, status: "pending-review" as const }),
    confirmEnable: (r, granted) => ({ ...r, status: "enabled" as const, grantedPermissions: [...granted] }),
    disablePlugin: (r) => ({ ...r, status: "disabled" as const, grantedPermissions: [] }),
    rehydrateEnabledPlugin: (r) => r,
    pluginReviewLines: () => [],
    ...over,
  };
}

// ── 1. Attested launch from a hash-matching recovered source ──────
await test("1: attested record without entry source launches hash-matching opts.source only", async () => {
  cleanup();
  const kp = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true, ["sign", "verify"],
  );
  const jwk = (await crypto.subtle.exportKey("jwk", kp.publicKey)) as { n: string; e: string };
  const trustRoot = { titer: [{ keyId: "test-2026-1", n: jwk.n, e: jwk.e }] };
  const manifest: PluginManifest = {
    id: "titer.labforge", name: "LabForge", version: "1.2.3", apiVersion: "3.0",
    author: "Pin", license: "GPL-3.0-or-later", permissions: ["read-table"], entry: "entry.js",
    publisherAttestation: { publisher: "titer", keyId: "test-2026-1", signature: "AAAA" },
  };
  const hashes = attestedHashes(ENTRY, []);
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", kp.privateKey,
    new TextEncoder().encode(attestationPayload(manifest, hashes.entrySha256, hashes.analysesSha256)),
  );
  manifest.publisherAttestation!.signature = Buffer.from(new Uint8Array(sig)).toString("base64url");
  const record: PluginRecord = {
    manifest, analyses: [], status: "enabled",
    installedAt: "2026-01-01T00:00:00.000Z", grantedPermissions: ["read-table"],
    source: { kind: "folder", name: "fx" },
    entrySha256: hashes.entrySha256, // source dropped over persistence cap
  };
  // No source: still refuses the empty frame (sweep134 pin 3).
  const noSource = launchPluginWebview(record, { trustRoot, isEnabled: () => true });
  assert.ok("error" in noSource, "missing signed entry source must refuse, not launch empty");
  // Non-matching substitute: still refuses.
  const wrong = launchPluginWebview(record, {
    trustRoot, isEnabled: () => true, source: "window.evil = true;\n",
  });
  assert.ok("error" in wrong, "source that does not hash to the signed entrySha256 must refuse");
  assert.equal(getPluginWebview("titer.labforge"), undefined, "no session from refused launches");
  // Hash-matching recovered source: launches, running exactly it.
  const recovered = launchPluginWebview(record, {
    trustRoot, isEnabled: () => true, source: ENTRY,
  });
  assert.ok("session" in recovered, `hash-matching recovered source launches: ${JSON.stringify(recovered)}`);
  if ("session" in recovered) assert.equal(recovered.session.source, ENTRY);
  cleanup();
});

// ── 2. Recovery launches an over-cap entry without persisting it ──
await test("2: relaunchPanelFrame recovery returns a session for an over-cap entry source", async () => {
  cleanup();
  const bigEntry = `//${"x".repeat(512 * 1024)}\n`; // over the persistence cap
  const record = portRecord("example.bigpanel"); // no entrySource persisted
  const storage = createMemoryStorage({
    [MARKETPLACE_INSTALLED_KEY]: JSON.stringify([record]),
  });
  const bytes = new TextEncoder().encode("zip-bytes-pin");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const port = stubPort({
    loadPluginFromZip: async () => ({
      package: {
        manifest: {
          id: "example.bigpanel", name: "example.bigpanel", version: "1.0.0",
          apiVersion: "3.0", author: "Pin", license: "MIT",
          permissions: ["read-table"], entry: "entry.js",
        },
        analyses: [], warnings: [], entrySource: bigEntry,
      },
    }),
  });
  const store = new MarketplaceStore({
    loader: port, storage, fetchBytes: async () => bytes, openProjectId: () => "projA",
  });
  const loaded = store.loadIndexFromText(JSON.stringify({
    formatVersion: 1,
    updatedAt: "2026-01-02T00:00:00.000Z",
    listings: [{
      id: "example.bigpanel", name: "example.bigpanel", version: "1.0.0", apiVersion: "3.0",
      author: "Pin", license: "MIT",
      downloadUrl: "https://example.com/bigpanel.zip", sha256: sha,
      versions: [{
        version: "1.0.0", publishedAt: "2026-01-02T00:00:00.000Z", changelog: "x",
        downloadUrl: "https://example.com/bigpanel.zip", sha256: sha,
      }],
    }],
  }));
  assert.ok("index" in loaded, `index loads: ${JSON.stringify(loaded)}`);
  const result = await store.relaunchPanelFrame("example.bigpanel");
  assert.ok("session" in result, `over-cap recovery launches instead of reinstall error: ${JSON.stringify(result)}`);
  if ("session" in result) {
    assert.equal(result.session.source, bigEntry, "session runs the just-downloaded source");
    assert.equal(result.session.boundProjectId, "projA");
  }
  assert.equal(
    store.getInstalled("example.bigpanel")?.entrySource, undefined,
    "over-cap source is launched, not persisted on the record",
  );
  assert.ok(
    !read("src/marketplace/store.ts").includes("too large to persist"),
    "recovery no longer discards an over-cap source with a reinstall error",
  );
  cleanup();
});

// ── 3. No starting-panel flash over a live frame ──────────────────
await test("3: starting state is set only with no live session; heal stays unconditional (source)", () => {
  const src = read("src/plugins/plugin-host-view.tsx");
  assert.ok(
    src.includes("if (getPluginWebview(pluginId) === undefined) setStartingPanel(true);"),
    "setStartingPanel(true) is guarded on there being no live session",
  );
  assert.ok(/\bstore\s*\.\s*relaunchPanelFrame\(pluginId\)/.test(src), "heal still calls store.relaunchPanelFrame");
  assert.ok(
    !src.includes("if (getPluginWebview(pluginId) !== undefined) return;"),
    "heal must not skip relaunch for a running (possibly stale-bound) frame",
  );
});

console.log(`\nsweep135 plugins: ${passed} passed`);
