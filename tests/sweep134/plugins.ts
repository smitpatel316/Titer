/// <reference types="node" />
// Sweep 134 lane pins (plugins: attestation / project scope / host):
//  1. Stale project-bound session is not handed back by
//     relaunchPanelFrame when the record has no persisted entry
//     source (logic), and the panel dialog routes every open through
//     relaunchPanelFrame (source — React-bound).
//  2. An update stripping a publisher attestation does not silently
//     re-enable under the old grants (logic); loader-port mirror
//     types carry the attestation fields (source).
//  3. An attested plugin whose signed entry source is absent from
//     the record refuses to launch an empty frame (logic).
//  4. Doc truth: manifest.ts checks attestation shape only; the
//     loader parse-time verification is the reserved-id rejection
//     (source).
//  5. Rust lock restore never overwrites via exists+rename, and an
//     empty claimed file is not ownership proof (source — Rust).
// Run: node --import tsx tests/sweep134/plugins.ts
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

// ── 1. Stale-bound session, no persisted entry source ─────────────
await test("1: relaunchPanelFrame tears down a stale-bound session instead of returning it", async () => {
  cleanup();
  const record = portRecord("example.stale"); // no entrySource
  const storage = createMemoryStorage({
    [MARKETPLACE_INSTALLED_KEY]: JSON.stringify([record]),
  });
  const store = new MarketplaceStore({
    loader: stubPort(),
    storage,
    openProjectId: () => "projB",
    fetchText: async () => { throw new Error("offline pin"); },
  });
  const launched = launchPluginWebview(record as unknown as PluginRecord, {
    source: ENTRY, boundProjectId: "projA", isEnabled: () => true,
  });
  assert.ok("session" in launched, "fixture session launched bound to projA");
  const result = await store.relaunchPanelFrame("example.stale");
  assert.ok("error" in result, "stale-bound session must not be handed back for projB");
  assert.equal(getPluginWebview("example.stale"), undefined, "stale session torn down");
  cleanup();
});

await test("1b: panel dialog routes every open through relaunchPanelFrame (source)", () => {
  const src = read("src/plugins/plugin-host-view.tsx");
  assert.ok(!src.includes("if (getPluginWebview(pluginId) !== undefined) return;"),
    "heal must not skip relaunch for a running (possibly stale-bound) frame");
  assert.ok(/\bstore\s*\.\s*relaunchPanelFrame\(pluginId\)/.test(src), "heal calls store.relaunchPanelFrame");
});

// ── 2. Attestation downgrade on update ────────────────────────────
await test("2: update stripping attestation stays disabled, not auto re-enabled", async () => {
  cleanup();
  const old = portRecord("example.signed", {
    manifest: {
      id: "example.signed", name: "Signed", version: "1.0.0", apiVersion: "3.0",
      author: "Pin", license: "MIT", permissions: ["read-table"], entry: "entry.js",
      publisherAttestation: { publisher: "acme", keyId: "acme-1", signature: "AAAA" },
    },
    entrySource: ENTRY,
    entrySha256: "0".repeat(64),
  });
  const storage = createMemoryStorage({
    [MARKETPLACE_INSTALLED_KEY]: JSON.stringify([old]),
  });
  const bytes = new TextEncoder().encode("zip-bytes-pin");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const unsignedManifest = {
    id: "example.signed", name: "Signed", version: "1.1.0", apiVersion: "3.0",
    author: "Pin", license: "MIT", permissions: ["read-table"] as const, entry: "entry.js",
  };
  const port = stubPort({
    loadPluginFromZip: async () => ({
      package: { manifest: { ...unsignedManifest, permissions: ["read-table"] }, analyses: [], warnings: [], entrySource: ENTRY },
    }),
    installPlugin: (parsed) => ({
      record: {
        manifest: parsed.manifest, analyses: [], status: "disabled" as const,
        installedAt: "2026-01-02T00:00:00.000Z", grantedPermissions: [],
        source: { kind: "zip" as const, name: "example.signed-1.1.0.zip" },
        entrySource: ENTRY,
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
      id: "example.signed", name: "Signed", version: "1.1.0", apiVersion: "3.0",
      author: "Pin", license: "MIT",
      downloadUrl: "https://example.com/signed.zip", sha256: sha,
      versions: [{
        version: "1.1.0", publishedAt: "2026-01-02T00:00:00.000Z", changelog: "x",
        downloadUrl: "https://example.com/signed.zip", sha256: sha,
      }],
    }],
  }));
  assert.ok("index" in loaded, `index loads: ${JSON.stringify(loaded)}`);
  const updated = await store.updatePlugin("example.signed", { toVersion: "1.1.0" });
  assert.ok("record" in updated, `update installs: ${JSON.stringify(updated)}`);
  if ("record" in updated) {
    assert.equal(updated.record.status, "disabled",
      "attestation-stripped update must wait for review, not auto re-enable");
    assert.equal(updated.record.manifest.version, "1.1.0");
  }
  cleanup();
});

await test("2b: loader-port mirror carries attestation fields (source)", () => {
  const src = read("src/marketplace/loader-port.ts");
  assert.ok(src.includes("publisherAttestation?"), "port manifest mirrors publisherAttestation");
  assert.ok(src.includes("entrySha256?"), "port mirrors entrySha256");
});

// ── 3. Attested launch with absent signed entry source ────────────
await test("3: attested record without entry source refuses empty-frame launch", async () => {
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
  const launched = launchPluginWebview(record, { trustRoot, isEnabled: () => true });
  assert.ok("error" in launched, "missing signed entry source must refuse, not launch empty");
  assert.equal(getPluginWebview("titer.labforge"), undefined, "no session created");
  // Control: with the signed source present the same record launches.
  const okLaunch = launchPluginWebview(
    { ...record, entrySource: ENTRY }, { trustRoot, isEnabled: () => true },
  );
  assert.ok("session" in okLaunch, "signed source present launches (control)");
  cleanup();
});

// ── 4/5. Source pins ──────────────────────────────────────────────
await test("4: docs name loader parse-time verification as the reserved-id rejection", () => {
  for (const rel of ["src/plugins/manifest.ts", "src/plugins/publisher-attestation.ts", "src/plugins/loader.ts"]) {
    const src = read(rel);
    assert.ok(!src.includes("rejected here,\n   *  structurally"), `${rel}: no structural-rejection claim`);
    assert.ok(!src.includes("manifest.ts requires it for reserved ids"), `${rel}: no manifest-requires claim`);
    assert.ok(!src.includes("already failed structurally"), `${rel}: no already-failed-structurally claim`);
  }
});

await test("5: Rust lock restore is create_new copy, empty claim is not ownership", () => {
  const src = read("src-tauri/src/ai_chat_tools.rs");
  assert.ok(!src.includes("!path.exists() && std::fs::rename(claim, path)"),
    "exists+rename overwrite race removed");
  assert.ok(src.includes("create_new(true).open(path)"), "restore copies via create_new");
  assert.ok(src.includes("!contents.is_empty() && token.starts_with(contents)"),
    "empty claimed file is not unwritten-ownership proof");
});

console.log(`\nsweep134 plugins: ${passed} passed`);
