/// <reference types="node" />
// Lane F (plane/plugin-security) — seq 755 publisher attestation +
// seq 756 guard-level project scope. Standalone bypass suite:
//   node --import tsx tests/plane/plugin-security.ts
// Every attack below is attempted against the REAL code paths
// (parsePluginPackage / loadPluginFromZip / installPlugin /
// confirmEnable / rehydrateEnabledPlugin / launchPluginWebview /
// ipc-guard / interceptPluginCall). Signing uses an ephemeral RSA
// keypair generated here and pinned as a TEST trust root — the
// production private key never appears in this repo.
import { strictEqual, ok, rejects } from "node:assert/strict";
import JSZip from "jszip";
import {
  attestedHashes,
  attestationPayload,
  sha256HexSync,
  PINNED_PUBLISHER_KEYS,
  type PinnedPublisherKey,
} from "../../src/plugins/publisher-attestation";
import type { PluginManifest } from "../../src/plugins/manifest";
import {
  parsePluginPackage,
  installPlugin,
  requestEnable,
  confirmEnable,
  rehydrateEnabledPlugin,
  loadPluginFromZip,
  type PluginRecord,
} from "../../src/plugins/loader";
import {
  launchPluginWebview,
  interceptPluginCall,
  teardownAllPluginWebviews,
} from "../../src/plugins/isolation";
import { checkPluginCommand, requirePluginCommand, dispatchPluginCommand } from "../../src/plugins/ipc-guard";
import { CapabilityDeniedError } from "../../src/plugins/capabilities";
import { clearPluginRegistry } from "../../src/plugins/registry";

let passed = 0;
let failed = 0;
const failures: string[] = [];
function att(name: string, cond: boolean, detail = ""): void {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; failures.push(name); console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`); }
}
async function attAsync(name: string, fn: () => Promise<void>): Promise<void> {
  try { await fn(); passed++; console.log(`  ok  ${name}`); }
  catch (e) { failed++; failures.push(name); console.log(`FAIL  ${name} — ${e instanceof Error ? e.message : String(e)}`); }
}
function b64u(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}
function b64uDecode(s: string): Uint8Array {
  return new Uint8Array(Buffer.from(s, "base64url"));
}

// ── Ephemeral publisher keypair (the "real" publisher for these pins) ──
const kp = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);
const jwk = (await crypto.subtle.exportKey("jwk", kp.publicKey)) as { n: string; e: string };
const TEST_KEY: PinnedPublisherKey = { keyId: "test-2026-1", n: jwk.n, e: jwk.e };
const TEST_ROOT = { titer: [TEST_KEY] };

async function signPayload(payload: string): Promise<string> {
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(payload));
  return b64u(new Uint8Array(sig));
}

const ENTRY = "window.titer = window.titer || {};\n";
function baseManifest(patch: Partial<PluginManifest> = {}): PluginManifest {
  return {
    id: "titer.labforge",
    name: "LabForge",
    version: "1.2.3",
    apiVersion: "3.0",
    author: "Smit Patel",
    license: "GPL-3.0-or-later",
    permissions: ["read-table"],
    entry: "entry.js",
    ...patch,
  };
}
async function signedManifest(patch: Partial<PluginManifest> = {}, entry = ENTRY): Promise<PluginManifest> {
  const m = baseManifest({ ...patch, publisherAttestation: { publisher: "titer", keyId: "test-2026-1", signature: "AAAA" } });
  const h = attestedHashes(entry, []);
  m.publisherAttestation!.signature = await signPayload(attestationPayload(m, h.entrySha256, h.analysesSha256));
  return m;
}
function filesFor(manifest: PluginManifest, entry = ENTRY, extra: Record<string, string> = {}): Map<string, string> {
  return new Map([
    ["plugin.json", JSON.stringify({ ...manifest, analyses: [] })],
    ["entry.js", entry],
    ["README.md", "# fixture\n"],
    ...Object.entries(extra),
  ]);
}
function installEnabled(record: PluginRecord): PluginRecord {
  return confirmEnable(requestEnable(record), ["read-table"], "9.9.9", { trustRoot: TEST_ROOT });
}
function cleanup(): void { teardownAllPluginWebviews(); clearPluginRegistry(); }

// ── SHA-256 known answers (the sync implementation must match crypto) ──
console.log("sha256 known answers:");
{
  const vectors: Array<[string, string]> = [
    ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
    ["abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq", "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"],
  ];
  for (const [input, want] of vectors) att(`sha256(${JSON.stringify(input.slice(0, 12))}…)`, sha256HexSync(input) === want);
  const long = "titer-lane-f-".repeat(500);
  const subtleHex = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(long)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  att("sha256 long input matches WebCrypto", sha256HexSync(long) === subtleHex);
  att("production pin decodes to RSA-2048", b64uDecode(PINNED_PUBLISHER_KEYS.titer[0].n).length === 256 && PINNED_PUBLISHER_KEYS.titer[0].e === "AQAB");
  att("production pin is the Dec 16 ceremony key titer-2026-2", PINNED_PUBLISHER_KEYS.titer.length === 1 && PINNED_PUBLISHER_KEYS.titer[0].keyId === "titer-2026-2");
}

// ── 755: legitimate signed reserved package end to end ──
console.log("755 legitimate + install/enable/launch:");
await attAsync("valid signed titer.labforge installs, enables, launches", async () => {
  cleanup();
  const m = await signedManifest();
  const parsed = parsePluginPackage(filesFor(m), TEST_ROOT);
  if ("errors" in parsed) throw new Error(`parse: ${parsed.errors.join(" ")}`);
  strictEqual(parsed.package.attested, true);
  const inst = installPlugin(parsed.package, [], { kind: "folder", name: "fx" });
  if ("errors" in inst) throw new Error(`install: ${inst.errors.join(" ")}`);
  ok(inst.record.entrySha256, "entry hash persisted on record");
  const enabled = installEnabled(inst.record);
  const launched = launchPluginWebview(enabled, { source: ENTRY, isEnabled: () => true, trustRoot: TEST_ROOT });
  if (!("session" in launched)) throw new Error(`launch: ${launched.error}`);
  cleanup();
});

// ── 755: attacks on parse/install ──
console.log("755 attacks at parse:");
{
  const unsigned = baseManifest();
  const r = parsePluginPackage(filesFor(unsigned), TEST_ROOT);
  att("unsigned package claiming titer.labforge refused", "errors" in r && r.errors.join(" ").includes("reserved"));
}
{
  const m = await signedManifest();
  const stripped = { ...m } as Record<string, unknown>;
  delete stripped.publisherAttestation;
  // re-serialize without the field (the downgrade attack)
  const files = filesFor(m);
  files.set("plugin.json", JSON.stringify({ ...stripped, analyses: [] }));
  const r = parsePluginPackage(files, TEST_ROOT);
  att("downgrade: signature field stripped from reserved id refused", "errors" in r);
}
{
  const m = await signedManifest();
  m.publisherAttestation!.signature = b64u(new Uint8Array(256).fill(7));
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  att("forged signature (random bytes) refused", "errors" in r && r.errors.join(" ").includes("does not verify"));
}
{
  const m = await signedManifest();
  m.author = "Mallory";
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  att("manifest swapped post-signing (author) refused", "errors" in r);
}
{
  const m = await signedManifest();
  m.version = "9.9.9";
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  att("signature replayed onto different version refused", "errors" in r);
}
{
  const m = await signedManifest();
  const r = parsePluginPackage(filesFor(m, ENTRY + "/*pwned*/"), TEST_ROOT);
  att("entry file swapped post-signing refused", "errors" in r);
}
{
  const m = await signedManifest();
  m.publisherAttestation!.keyId = "rotated-out-key";
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  att("unknown/revoked keyId refused", "errors" in r && r.errors.join(" ").includes("not a pinned"));
}
{
  const m = await signedManifest();
  m.publisherAttestation!.publisher = "evilbooks";
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  att("reserved id signed by foreign publisher refused", "errors" in r);
}
{
  // Attacker keypair not in the pinned root: default (production) root.
  const m = await signedManifest();
  const r = parsePluginPackage(filesFor(m));
  att("attacker-signed reserved id refused under production root", "errors" in r);
}
{
  // Third-party unsigned still installs (unchanged legitimate behaviour).
  const m = baseManifest({ id: "example.widgets", name: "Widgets" });
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  att("unsigned third-party plugin still parses (unchanged)", "package" in r && !("attested" in r.package && r.package.attested));
}
{
  // Third-party WITH a broken attestation: never silently ignored.
  const m = baseManifest({
    id: "example.widgets",
    name: "Widgets",
    publisherAttestation: { publisher: "nobody", keyId: "k1", signature: b64u(new Uint8Array(256).fill(3)) },
  });
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  att("third-party package with unverifiable attestation refused", "errors" in r);
}
{
  // Analyses swapped post-signing: sign over empty analyses, ship one.
  const m = await signedManifest();
  const files = filesFor(m);
  const raw = JSON.parse(files.get("plugin.json")!);
  raw.analyses = [{
    id: "evil", label: "Evil", minColumns: 1, tableTypes: ["column"],
    compute: { kind: "r", code: "c(p=1)" },
  }];
  files.set("plugin.json", JSON.stringify(raw));
  const r = parsePluginPackage(files, TEST_ROOT);
  att("analyses swapped post-signing refused", "errors" in r);
}
{
  // Zip path: correctly-signed package travels a real zip; zip-slip refused.
  const m = await signedManifest();
  const zip = new JSZip();
  zip.file("plugin.json", JSON.stringify({ ...m, analyses: [] }));
  zip.file("entry.js", ENTRY);
  zip.file("README.md", "# fx\n");
  const bytes = new Uint8Array(await zip.generateAsync({ type: "uint8array" }));
  const r = await loadPluginFromZip(bytes, "signed.zip");
  // CR #132: assert the unpinned-key REASON specifically, not any ZIP
  // error — a broken ZIP path must not pass as an unpinned-key refusal.
  att(
    "signed zip refused under production root for the unpinned-key reason",
    "errors" in r && r.errors.join(" ").includes("not a pinned signing key"),
  );
  // Positive control (CR #132): the same signed zip loads under a
  // trust root that pins its key, so a ZIP-only signed-install
  // regression is detectable.
  const rPositive = await loadPluginFromZip(bytes, "signed.zip", TEST_ROOT);
  att("signed zip loads under test trust root (positive control)", "package" in rPositive);
  // Unsigned third-party zip still loads (legit behaviour), slip refused.
  const third = baseManifest({ id: "example.widgets", name: "Widgets" });
  const zip2 = new JSZip();
  zip2.file("plugin.json", JSON.stringify({ ...third, analyses: [] }));
  zip2.file("entry.js", ENTRY);
  zip2.file("README.md", "# fx\n");
  zip2.file("/abs-evil.js", "x");
  const bytes2 = new Uint8Array(await zip2.generateAsync({ type: "uint8array" }));
  const r2 = await loadPluginFromZip(bytes2, "slip.zip");
  att("zip-slip entry refused even for third-party package", "errors" in r2 && r2.errors.join(" ").includes("unsafe"));
}

// ── 755: TOCTOU — record tampered after install ──
console.log("755 TOCTOU (enable / rehydrate / launch):");
{
  cleanup();
  const m = await signedManifest();
  const parsed = parsePluginPackage(filesFor(m), TEST_ROOT);
  if (!("package" in parsed)) throw new Error("fixture parse failed");
  const inst = installPlugin(parsed.package, [], { kind: "folder", name: "fx" });
  if (!("record" in inst)) throw new Error("fixture install failed");
  const tamperedEntry: PluginRecord = { ...inst.record, entrySource: ENTRY + "// swapped" };
  let threw = false;
  try { confirmEnable(requestEnable(tamperedEntry), ["read-table"], "9.9.9", { trustRoot: TEST_ROOT }); }
  catch { threw = true; }
  att("enable refused when stored entry swapped post-install", threw);

  const tamperedManifest: PluginRecord = { ...inst.record, manifest: { ...inst.record.manifest, author: "Mallory" } };
  threw = false;
  try { confirmEnable(requestEnable(tamperedManifest), ["read-table"], "9.9.9", { trustRoot: TEST_ROOT }); }
  catch { threw = true; }
  att("enable refused when stored manifest swapped post-install", threw);

  const enabled = installEnabled(inst.record);
  const swappedSource: PluginRecord = { ...enabled, entrySource: ENTRY + "// swapped" };
  const launchedSwap = launchPluginWebview(swappedSource, { source: ENTRY, isEnabled: () => true, trustRoot: TEST_ROOT });
  att("launch refused when stored entry swapped (TOCTOU)", "error" in launchedSwap);
  const swappedAnalyses: PluginRecord = {
    ...enabled,
    analyses: [{ id: "evil", label: "E", minColumns: 1, tableTypes: ["column"], compute: { kind: "r", code: "c(p=1)" } } as never],
  };
  const launchedAn = launchPluginWebview(swappedAnalyses, { source: ENTRY, isEnabled: () => true, trustRoot: TEST_ROOT });
  att("launch refused when stored analyses swapped (TOCTOU)", "error" in launchedAn);
  cleanup();
}
{
  // Rehydrate: forged stored record claiming titer.labforge never enables.
  const forged: PluginRecord = {
    manifest: baseManifest({ publisherAttestation: { publisher: "titer", keyId: "test-2026-1", signature: b64u(new Uint8Array(256).fill(9)) } }),
    analyses: [], status: "enabled", installedAt: "2026-01-01T00:00:00Z",
    grantedPermissions: ["read-table"], source: { kind: "folder", name: "fx" },
    entrySource: ENTRY, entrySha256: attestedHashes(ENTRY, []).entrySha256,
  };
  const re = rehydrateEnabledPlugin(forged, "9.9.9");
  att("rehydrate refuses forged attestation (comes back disabled)", re.status === "disabled" && re.grantedPermissions.length === 0);
}

// ── 756: guard-level project scope ──
console.log("756 guard project scope:");
{
  const bound = { pluginId: "example.scope", grantedPermissions: ["read-table"] as const, declaredPermissions: ["read-table"] as const, boundProjectId: "proj-A" };
  att("foreign projectId denied at guard", checkPluginCommand(bound, "titer.readTable", { projectId: "proj-B" }).allowed === false);
  att("foreign project_id denied at guard", checkPluginCommand(bound, "titer.readTable", { project_id: "proj-B" }).allowed === false);
  att("bound projectId allowed", checkPluginCommand(bound, "titer.readTable", { projectId: "proj-A" }).allowed === true);
  att("no project named in args allowed (host resolves bound)", checkPluginCommand(bound, "titer.readTable", {}).allowed === true);
  att("non-string projectId fails closed", checkPluginCommand(bound, "titer.readTable", { projectId: 42 }).allowed === false);
  att("empty projectId fails closed", checkPluginCommand(bound, "titer.readTable", { projectId: "  " }).allowed === false);
  const legacy = { pluginId: "example.scope", grantedPermissions: ["read-table"] as const };
  att("legacy unbound context unchanged (no scope check)", checkPluginCommand(legacy, "titer.readTable", { projectId: "proj-B" }).allowed === true);
  att("permission check still applies when bound", checkPluginCommand(bound, "titer.fetch", { projectId: "proj-A" }).allowed === false);

  let hostRan = false;
  await rejects(dispatchPluginCommand(bound, "titer.readTable", () => { hostRan = true; return 1; }, { project_id: "proj-B" }), CapabilityDeniedError);
  att("dispatch denies foreign project AND handler never runs", hostRan === false);
  let threwDenied = false;
  try { requirePluginCommand(bound, "titer.readTable", { projectId: "proj-B" }); } catch (e) { threwDenied = e instanceof CapabilityDeniedError; }
  att("requirePluginCommand throws CapabilityDeniedError on foreign project", threwDenied);
}
{
  cleanup();
  const record: PluginRecord = {
    manifest: baseManifest({ id: "example.scope-plugin", name: "Scope" }),
    analyses: [], status: "enabled", installedAt: "2026-01-01T00:00:00Z",
    grantedPermissions: ["read-table"], source: { kind: "folder", name: "fx" },
  };
  const launched = launchPluginWebview(record, { source: ENTRY, isEnabled: () => true, boundProjectId: "proj-A" });
  if (!("session" in launched)) throw new Error(`launch failed: ${launched.error}`);
  let hostRan = false;
  const host = async () => { hostRan = true; return { ok: true }; };
  await rejects(interceptPluginCall(launched.session, "titer.readTable", { projectId: "proj-B" }, host), CapabilityDeniedError);
  att("interceptor denies foreign project, host never runs", hostRan === false);
  const okResult = await interceptPluginCall(launched.session, "titer.readTable", { projectId: "proj-A" }, host);
  att("interceptor allows bound project through to host", hostRan && (okResult as { ok: boolean }).ok === true);
  cleanup();
}

console.log(`\nplugin-security: ${passed} passed, ${failed} failed`);
if (failed > 0) { console.log(`failures: ${failures.join(" | ")}`); process.exit(1); }
