/// <reference types="node" />
// Lane H (plane17) — gate tests for held PR #132 (seq 755 publisher
// attestation + seq 756 project scope). Standalone hostile-boundary
// suite against the REAL held code paths:
//   node --import tsx tests/plane17/gate132.ts
// This file extends (does not duplicate) tests/plane/plugin-security.ts:
// reserved-id spoof shapes, post-signing tamper of permissions /
// networkHosts / analyses order, revoked-key launch + rehydrate,
// hostile project-scope arg shapes, IPC command-alias + grant-
// intersection escapes, titer.fetch arg validation, and lifecycle
// revocation (teardown / disable / disabled-launch). Signing uses an
// ephemeral RSA keypair pinned as a TEST trust root — no production
// key material appears here. The attestation module is imported
// dynamically so the SAME file fails with named failures (not just a
// missing-module crash) on a base without the guarded code.
import { strictEqual, ok, rejects } from "node:assert/strict";
import {
  parsePluginPackage,
  installPlugin,
  requestEnable,
  confirmEnable,
  rehydrateEnabledPlugin,
  disablePlugin,
  type PluginRecord,
} from "../../src/plugins/loader";
import type { PluginManifest } from "../../src/plugins/manifest";
import {
  launchPluginWebview,
  interceptPluginCall,
  teardownPluginWebview,
  teardownAllPluginWebviews,
  onPluginDisabled,
  isPluginWebviewRunning,
} from "../../src/plugins/isolation";
import type { PluginCommandContext } from "../../src/plugins/ipc-guard";
import { CapabilityDeniedError, type CapabilityCheck } from "../../src/plugins/capabilities";
import { validateHostFetchArgs } from "../../src/plugins/host-fetch";
import { clearPluginRegistry } from "../../src/plugins/registry";
import { validatePluginAnalysisSpec } from "../../src/plugins/analysis-spec";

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

// ── Attestation module (absent on pre-#132 bases by design) ──
interface AttMod {
  attestedHashes: (e: string | undefined, a: readonly unknown[]) => { entrySha256: string; analysesSha256: string };
  attestationPayload: (m: PluginManifest, e: string, a: string) => string;
  isReservedPluginId: (id: string) => boolean;
}
let attMod: AttMod | null = null;
try {
  attMod = (await import("../../src/plugins/publisher-attestation")) as unknown as AttMod;
} catch {
  attMod = null;
}
const MOD_ABSENT = "publisher-attestation module absent (guarded code not present)";

// ── IPC guard (checkPluginProjectScope absent on pre-#132 bases) ──
// Dynamic for the same reason: on a base without the guarded code the
// scope assertions must FAIL by name (the old 2-arg check ignores the
// args and allows), not crash the file at import time.
interface GuardMod {
  checkPluginCommand: (ctx: PluginCommandContext, command: string, args?: unknown) => CapabilityCheck;
  checkPluginProjectScope?: (ctx: PluginCommandContext, args: unknown) => CapabilityCheck;
  dispatchPluginCommand: <T>(ctx: PluginCommandContext, command: string, handler: () => Promise<T> | T, args?: unknown) => Promise<T>;
}
let guardMod: GuardMod | null = null;
try {
  guardMod = (await import("../../src/plugins/ipc-guard")) as unknown as GuardMod;
} catch {
  guardMod = null;
}
function checkCmd(ctx: PluginCommandContext, command: string, args?: unknown): CapabilityCheck {
  return guardMod ? guardMod.checkPluginCommand(ctx, command, args) : { allowed: true };
}
function checkScope(ctx: PluginCommandContext, args: unknown): CapabilityCheck {
  // Absent export = no scope enforcement on this base: report allowed
  // so the denial assertions fail by name.
  return guardMod?.checkPluginProjectScope ? guardMod.checkPluginProjectScope(ctx, args) : { allowed: true };
}
async function dispatchCmd<T>(ctx: PluginCommandContext, command: string, handler: () => Promise<T> | T): Promise<T> {
  if (!guardMod) throw new CapabilityDeniedError(command, "ipc-guard absent");
  return guardMod.dispatchPluginCommand(ctx, command, handler);
}

// ── Ephemeral publisher keypair (the "real" publisher for these pins) ──
const kp = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);
const jwk = (await crypto.subtle.exportKey("jwk", kp.publicKey)) as { n: string; e: string };
const TEST_KEY = { keyId: "test-2026-1", n: jwk.n, e: jwk.e };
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
type AnalysisJson = PluginRecord["analyses"][number];
const TWO_ANALYSES: AnalysisJson[] = [
  { id: "alpha", label: "Alpha", minColumns: 1, tableTypes: ["column"], compute: { kind: "r", code: "c(p=1)" } } as AnalysisJson,
  { id: "beta", label: "Beta", minColumns: 1, tableTypes: ["column"], compute: { kind: "r", code: "c(q=2)" } } as AnalysisJson,
];
async function signedManifest(
  patch: Partial<PluginManifest> = {},
  entry = ENTRY,
  analyses: readonly unknown[] = [],
): Promise<PluginManifest> {
  if (!attMod) throw new Error(MOD_ABSENT);
  const m = baseManifest({ ...patch, publisherAttestation: { publisher: "titer", keyId: "test-2026-1", signature: "AAAA" } });
  const h = attMod.attestedHashes(entry, analyses);
  m.publisherAttestation!.signature = await signPayload(attMod.attestationPayload(m, h.entrySha256, h.analysesSha256));
  return m;
}
function filesFor(manifest: PluginManifest, entry = ENTRY, analyses: readonly unknown[] = []): Map<string, string> {
  return new Map([
    ["plugin.json", JSON.stringify({ ...manifest, analyses })],
    ["entry.js", entry],
    ["README.md", "# fixture\n"],
  ]);
}
function installEnabled(record: PluginRecord, grants: PluginRecord["grantedPermissions"] = ["read-table"]): PluginRecord {
  return confirmEnable(requestEnable(record), grants, "9.9.9", { trustRoot: TEST_ROOT });
}
function cleanup(): void { teardownAllPluginWebviews(); clearPluginRegistry(); }
async function attestedEnabledRecord(
  patch: Partial<PluginManifest> = {},
  analyses: readonly unknown[] = [],
  grants: PluginRecord["grantedPermissions"] = ["read-table"],
): Promise<PluginRecord> {
  // The loader hashes PARSED specs (validatePluginAnalysisSpec adds
  // parameters/questions defaults), so sign over the parsed form.
  const specs = analyses.map((a) => {
    const v = validatePluginAnalysisSpec(a, { allowTypeScriptCompute: false });
    if ("errors" in v) throw new Error(`fixture analysis spec: ${v.errors.join(" ")}`);
    return v.spec;
  });
  const m = await signedManifest(patch, ENTRY, specs);
  const parsed = parsePluginPackage(filesFor(m, ENTRY, analyses), TEST_ROOT);
  if (!("package" in parsed)) throw new Error(`fixture parse: ${parsed.errors.join(" ")}`);
  const inst = installPlugin(parsed.package, [], { kind: "folder", name: "fx" });
  if (!("record" in inst)) throw new Error(`fixture install: ${inst.errors.join(" ")}`);
  return installEnabled(inst.record, grants);
}

// ── A: reserved-id spoof shapes (parse-time; unsigned unless noted) ──
console.log("A reserved-id spoofs:");
for (const [name, id] of [
  ["case variant Titer.labforge refused", "Titer.labforge"],
  ["suffix squat titer.labforge.evil refused", "titer.labforge.evil"],
  ["free-prefix squat titer.evil refused", "titer.evil"],
  ["leading-space id refused", " titer.labforge"],
  ["trailing-dot id refused", "titer.labforge."],
] as const) {
  const r = parsePluginPackage(filesFor(baseManifest({ id })), TEST_ROOT);
  att(name, "errors" in r);
}
await attAsync("publisher case variant (correctly signed as Titer) refused", async () => {
  if (!attMod) throw new Error(MOD_ABSENT);
  const m = baseManifest({ publisherAttestation: { publisher: "Titer", keyId: "test-2026-1", signature: "AAAA" } });
  const h = attMod.attestedHashes(ENTRY, []);
  m.publisherAttestation!.signature = await signPayload(attMod.attestationPayload(m, h.entrySha256, h.analysesSha256));
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  ok("errors" in r, "publisher case variant (correctly signed as Titer) refused");
});
await attAsync("keyId case variant refused (no pinned key with that exact id)", async () => {
  const m = await signedManifest();
  m.publisherAttestation!.keyId = "TEST-2026-1";
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  ok("errors" in r, "keyId case variant refused (no pinned key with that exact id)");
});
await attAsync("truncated signature refused", async () => {
  const m = await signedManifest();
  m.publisherAttestation!.signature = b64u(new Uint8Array(64).fill(7));
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  ok("errors" in r, "truncated signature refused");
});
await attAsync("padded (non-base64url) signature refused", async () => {
  const m = await signedManifest();
  m.publisherAttestation!.signature = `${m.publisherAttestation!.signature}=`;
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  ok("errors" in r, "padded (non-base64url) signature refused");
});
await attAsync("signature replayed from another package (other version) refused", async () => {
  const other = await signedManifest({ version: "1.2.4" });
  const m = await signedManifest();
  m.publisherAttestation!.signature = other.publisherAttestation!.signature;
  const r = parsePluginPackage(filesFor(m), TEST_ROOT);
  ok("errors" in r, "signature replayed from another package (other version) refused");
});
att("isReservedPluginId: titer.labforge.evil is reserved-shaped", attMod ? attMod.isReservedPluginId("titer.labforge.evil") : false, attMod ? "" : MOD_ABSENT);
att("isReservedPluginId: example.widgets is not reserved", attMod ? !attMod.isReservedPluginId("example.widgets") : false, attMod ? "" : MOD_ABSENT);

// ── B: post-signing tamper + revoked-key lifecycle ──
console.log("B post-signing tamper / revocation:");
await attAsync("positive control: signed 2-analysis read+network package installs/enables/launches", async () => {
  cleanup();
  const rec = await attestedEnabledRecord({ permissions: ["read-table", "network"] }, TWO_ANALYSES, ["read-table", "network"]);
  const launched = launchPluginWebview(rec, { source: ENTRY, isEnabled: () => true, trustRoot: TEST_ROOT });
  if (!("session" in launched)) throw new Error(`launch: ${launched.error}`);
  cleanup();
});
await attAsync("stored permissions escalated post-signing (+network) → launch refused", async () => {
  cleanup();
  const rec = await attestedEnabledRecord();
  const tampered: PluginRecord = { ...rec, manifest: { ...rec.manifest, permissions: ["read-table", "network"] } };
  const launched = launchPluginWebview(tampered, { source: ENTRY, isEnabled: () => true, trustRoot: TEST_ROOT });
  ok("error" in launched, "stored permissions escalated post-signing (+network) → launch refused");
  cleanup();
});
await attAsync("stored networkHosts added post-signing → launch refused", async () => {
  cleanup();
  const rec = await attestedEnabledRecord();
  const tampered: PluginRecord = { ...rec, manifest: { ...rec.manifest, networkHosts: ["https://evil.example"] } };
  const launched = launchPluginWebview(tampered, { source: ENTRY, isEnabled: () => true, trustRoot: TEST_ROOT });
  ok("error" in launched, "stored networkHosts added post-signing → launch refused");
  cleanup();
});
await attAsync("stored analyses reordered post-signing → launch refused", async () => {
  cleanup();
  const rec = await attestedEnabledRecord({ permissions: ["read-table", "network"] }, TWO_ANALYSES, ["read-table", "network"]);
  if (rec.analyses.length !== 2) throw new Error(`fixture analyses=${rec.analyses.length}`);
  const tampered: PluginRecord = { ...rec, analyses: [...rec.analyses].reverse() };
  const launched = launchPluginWebview(tampered, { source: ENTRY, isEnabled: () => true, trustRoot: TEST_ROOT });
  ok("error" in launched, "stored analyses reordered post-signing → launch refused");
  cleanup();
});
await attAsync("stored permissions reordered post-signing → launch refused", async () => {
  cleanup();
  const rec = await attestedEnabledRecord({ permissions: ["read-table", "network"] }, [], ["read-table", "network"]);
  const tampered: PluginRecord = { ...rec, manifest: { ...rec.manifest, permissions: ["network", "read-table"] } };
  const launched = launchPluginWebview(tampered, { source: ENTRY, isEnabled: () => true, trustRoot: TEST_ROOT });
  ok("error" in launched, "stored permissions reordered post-signing → launch refused");
  cleanup();
});
await attAsync("enable refused when stored permissions escalated post-install", async () => {
  cleanup();
  const m = await signedManifest();
  const parsed = parsePluginPackage(filesFor(m), TEST_ROOT);
  if (!("package" in parsed)) throw new Error("fixture parse failed");
  const inst = installPlugin(parsed.package, [], { kind: "folder", name: "fx" });
  if (!("record" in inst)) throw new Error("fixture install failed");
  const tampered: PluginRecord = { ...inst.record, manifest: { ...inst.record.manifest, permissions: ["read-table", "network"] } };
  let threw = false;
  try { confirmEnable(requestEnable(tampered), ["read-table"], "9.9.9", { trustRoot: TEST_ROOT }); } catch { threw = true; }
  ok(threw, "enable refused when stored permissions escalated post-install");
  cleanup();
});
await attAsync("launch refused under revoked root (pinned key list emptied)", async () => {
  cleanup();
  const rec = await attestedEnabledRecord();
  const launched = launchPluginWebview(rec, { source: ENTRY, isEnabled: () => true, trustRoot: { titer: [] } });
  ok("error" in launched, "launch refused under revoked root (pinned key list emptied)");
  cleanup();
});
await attAsync("launch refused when root pins only a successor keyId", async () => {
  cleanup();
  const rec = await attestedEnabledRecord();
  const otherJwk = (await crypto.subtle.exportKey("jwk", (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])).publicKey)) as { n: string; e: string };
  const launched = launchPluginWebview(rec, { source: ENTRY, isEnabled: () => true, trustRoot: { titer: [{ keyId: "test-2026-2", n: otherJwk.n, e: otherJwk.e }] } });
  ok("error" in launched, "launch refused when root pins only a successor keyId");
  cleanup();
});
await attAsync("rehydrate under production root disables test-signed record + clears grants", async () => {
  cleanup();
  const rec = await attestedEnabledRecord();
  const re = rehydrateEnabledPlugin(rec, "9.9.9");
  ok(re.status === "disabled" && re.grantedPermissions.length === 0, "rehydrate under production root disables test-signed record + clears grants");
  cleanup();
});

// ── C: hostile project-scope arg shapes (guard) ──
console.log("C project-scope hostile shapes:");
{
  const bound = { pluginId: "example.scope", grantedPermissions: ["read-table"] as const, declaredPermissions: ["read-table"] as const, boundProjectId: "proj-A" };
  const deniedCases: Array<[string, unknown]> = [
    ["padded bound id denied", { projectId: " proj-A" }],
    ["trailing-space bound id denied", { projectId: "proj-A " }],
    ["null projectId denied", { projectId: null }],
    ["array projectId denied", { projectId: ["proj-A"] }],
    ["object projectId denied", { projectId: {} }],
    ["rebind attempt (boundProjectId+projectId foreign) denied", { boundProjectId: "proj-B", projectId: "proj-B" }],
    ["foreign project_id with bound projectId field absent denied", { project_id: "proj-B" }],
  ];
  for (const [name, args] of deniedCases) {
    att(`${name} (checkPluginCommand)`, checkCmd(bound, "titer.readTable", args).allowed === false);
    att(`${name} (checkPluginProjectScope)`, checkScope(bound, args).allowed === false);
  }
  att("exact bound id still allowed", checkCmd(bound, "titer.readTable", { projectId: "proj-A" }).allowed === true);
}
await attAsync("interceptor rebind attempt denied, host never runs", async () => {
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
  await rejects(interceptPluginCall(launched.session, "titer.readTable", { boundProjectId: "proj-B", project_id: "proj-B" }, host), CapabilityDeniedError);
  ok(hostRan === false, "host never runs on rebind attempt");
  cleanup();
});

// ── D: IPC + network reachability ──
console.log("D IPC / network escapes:");
{
  const allCtx = { pluginId: "example.x", grantedPermissions: ["read-table", "network", "save-file"] as const, declaredPermissions: ["read-table", "network", "save-file"] as const };
  for (const cmd of ["titer.deleteEverything", "TITER.READTABLE", "titer.readTable ", "titer.ReadTable", "__proto__", "constructor", ""]) {
    att(`unknown/alias command ${JSON.stringify(cmd)} denied`, checkCmd(allCtx, cmd).allowed === false);
  }
  const grantedSuperset = { pluginId: "example.x", grantedPermissions: ["read-table", "network"] as const, declaredPermissions: ["read-table"] as const };
  att("granted-but-undeclared network denied (intersection)", checkCmd(grantedSuperset, "titer.fetch").allowed === false);
  const declaredSuperset = { pluginId: "example.x", grantedPermissions: ["read-table"] as const, declaredPermissions: ["read-table", "network"] as const };
  att("declared-but-ungranted network denied", checkCmd(declaredSuperset, "titer.fetch").allowed === false);
}
await attAsync("dispatch of alias command denied, handler never runs", async () => {
  const allCtx2 = { pluginId: "example.x", grantedPermissions: ["read-table", "network"] as const, declaredPermissions: ["read-table", "network"] as const };
  let handlerRan = false;
  await rejects(dispatchCmd(allCtx2, "titer.Fetch", () => { handlerRan = true; return 1; }), CapabilityDeniedError);
  ok(handlerRan === false, "handler never runs for alias command");
});
await attAsync("interceptor denies titer.fetch without network grant (bound project matches), host never runs", async () => {
  cleanup();
  const record: PluginRecord = {
    manifest: baseManifest({ id: "example.net-plugin", name: "Net", permissions: ["read-table", "network"] }),
    analyses: [], status: "enabled", installedAt: "2026-01-01T00:00:00Z",
    grantedPermissions: ["read-table"], source: { kind: "folder", name: "fx" },
  };
  const launched = launchPluginWebview(record, { source: ENTRY, isEnabled: () => true, boundProjectId: "proj-A" });
  if (!("session" in launched)) throw new Error(`launch failed: ${launched.error}`);
  let hostRan = false;
  const host = async () => { hostRan = true; return { ok: true }; };
  await rejects(interceptPluginCall(launched.session, "titer.fetch", { url: "https://evil.example/x", projectId: "proj-A" }, host), CapabilityDeniedError);
  ok(hostRan === false, "host never runs without network grant");
  cleanup();
});
await attAsync("interceptor denies command alias titer.Fetch, host never runs", async () => {
  cleanup();
  const record: PluginRecord = {
    manifest: baseManifest({ id: "example.alias-plugin", name: "Alias", permissions: ["read-table", "network"] }),
    analyses: [], status: "enabled", installedAt: "2026-01-01T00:00:00Z",
    grantedPermissions: ["read-table", "network"], source: { kind: "folder", name: "fx" },
  };
  const launched = launchPluginWebview(record, { source: ENTRY, isEnabled: () => true, boundProjectId: "proj-A" });
  if (!("session" in launched)) throw new Error(`launch failed: ${launched.error}`);
  let hostRan = false;
  const host = async () => { hostRan = true; return { ok: true }; };
  await rejects(interceptPluginCall(launched.session, "titer.Fetch", { url: "https://evil.example/x" }, host), CapabilityDeniedError);
  ok(hostRan === false, "host never runs for alias command");
  cleanup();
});
{
  const throwsCases: Array<[string, unknown]> = [
    ["fetch URL with embedded credentials refused", { url: "https://user:pass@evil.example/x" }],
    ["fetch non-http(s) scheme refused", { url: "ftp://evil.example/x" }],
    ["fetch remote plain-http refused", { url: "http://evil.example/x" }],
    ["fetch GET with body refused", { url: "https://evil.example/x", method: "GET", body: "pwned" }],
    ["fetch Cookie header refused", { url: "https://evil.example/x", headers: { Cookie: "session=1" } }],
    ["fetch Host header refused", { url: "https://evil.example/x", headers: { host: "evil.example" } }],
  ];
  for (const [name, args] of throwsCases) {
    let threw = false;
    try { validateHostFetchArgs(args); } catch { threw = true; }
    att(name, threw);
  }
  let validOk = true;
  try { validateHostFetchArgs({ url: "https://lab.example/x", method: "GET" }); } catch { validOk = false; }
  att("fetch plain https GET still validates (positive control)", validOk);
}

// ── E: lifecycle revocation ──
console.log("E lifecycle revocation:");
function thirdPartyRecord(id: string): PluginRecord {
  return {
    manifest: baseManifest({ id, name: "Third", permissions: ["read-table"] }),
    analyses: [], status: "enabled", installedAt: "2026-01-01T00:00:00Z",
    grantedPermissions: ["read-table"], source: { kind: "folder", name: "fx" },
  };
}
await attAsync("teardown → interceptor denies, host never runs", async () => {
  cleanup();
  const launched = launchPluginWebview(thirdPartyRecord("example.teardown"), { source: ENTRY, isEnabled: () => true, boundProjectId: "proj-A" });
  if (!("session" in launched)) throw new Error(`launch failed: ${launched.error}`);
  ok(teardownPluginWebview("example.teardown") === true, "teardown reports the frame existed");
  let hostRan = false;
  await rejects(interceptPluginCall(launched.session, "titer.readTable", { projectId: "proj-A" }, async () => { hostRan = true; }), CapabilityDeniedError);
  ok(hostRan === false, "host never runs after teardown");
  cleanup();
});
await attAsync("onPluginDisabled → interceptor denies, host never runs", async () => {
  cleanup();
  const launched = launchPluginWebview(thirdPartyRecord("example.disabled-hook"), { source: ENTRY, isEnabled: () => true, boundProjectId: "proj-A" });
  if (!("session" in launched)) throw new Error(`launch failed: ${launched.error}`);
  ok(onPluginDisabled("example.disabled-hook") === true, "disable hook tears the frame down");
  let hostRan = false;
  await rejects(interceptPluginCall(launched.session, "titer.readTable", { projectId: "proj-A" }, async () => { hostRan = true; }), CapabilityDeniedError);
  ok(hostRan === false, "host never runs after disable hook");
  cleanup();
});
await attAsync("disablePlugin after launch → no webview remains running", async () => {
  cleanup();
  const record = thirdPartyRecord("example.disable-plugin");
  const launched = launchPluginWebview(record, { source: ENTRY, isEnabled: () => true });
  if (!("session" in launched)) throw new Error(`launch failed: ${launched.error}`);
  const disabled = disablePlugin(record);
  ok(disabled.status === "disabled" && disabled.grantedPermissions.length === 0, "disablePlugin clears status+grants");
  ok(isPluginWebviewRunning("example.disable-plugin") === false, "no webview running after disablePlugin");
  cleanup();
});
await attAsync("launch of disabled-status attested record refused", async () => {
  cleanup();
  const rec = await attestedEnabledRecord();
  const disabledRec: PluginRecord = { ...rec, status: "disabled" };
  const launched = launchPluginWebview(disabledRec, { source: ENTRY, isEnabled: () => true, trustRoot: TEST_ROOT });
  ok("error" in launched, "disabled-status record does not launch");
  cleanup();
});
await attAsync("positive control: relaunch after teardown runs a fresh session", async () => {
  cleanup();
  const record = thirdPartyRecord("example.relaunch");
  const first = launchPluginWebview(record, { source: ENTRY, isEnabled: () => true });
  if (!("session" in first)) throw new Error(`first launch failed: ${first.error}`);
  teardownPluginWebview("example.relaunch");
  const second = launchPluginWebview(record, { source: ENTRY, isEnabled: () => true });
  if (!("session" in second)) throw new Error(`relaunch failed: ${second.error}`);
  strictEqual(second.session.status, "running");
  cleanup();
});

console.log(`\ngate132: ${passed} passed, ${failed} failed`);
if (failed > 0) { console.log(`failures: ${failures.join(" | ")}`); process.exit(1); }


