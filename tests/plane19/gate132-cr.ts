/// <reference types="node" />
// Lane B (plane19) — CodeRabbit findings pin suite for held PR #132
// (seq 755 publisher attestation + seq 756 project scope), Round 19
// merge-readiness pass. Standalone:
//   node --import tsx tests/plane19/gate132-cr.ts
// Each case pins one coderabbitai review comment on #132 (2026-12-15
// review of the pre-rebase head) against the CURRENT code:
//   A ipc-guard: every supplied project alias is validated, not only
//     the preferred one (projectId vs project_id dual-alias escape).
//   B publisher lookup: only own-property array key sets are accepted;
//     inherited/hostile publisher names fail closed instead of throwing.
//   C canonicalJson: non-finite numbers and over-deep nesting throw
//     (fail closed) instead of encoding as null / overflowing the stack.
//   D loader parse: over-deep analyses content is a validation error.
//   E verifyRecordAttestation: hostile stored analyses → failed verdict,
//     never a throw (marketplace update recovery relies on rejection).
//   F isolation reuse: a running session is reused only when its
//     boundProjectId matches the new launch binding.
//   G isolation source tie: an attested launch executes the attested
//     entry source, never a caller-supplied substitute.
//   H marketplace store: all four production launch sites pass the
//     host open-project identity as boundProjectId (DI-declared).
//   I open-project provider registry: exact reads (trim only tests
//     for blank, CR #132 round-2), fail-silent.
//   J CR round-2 on 6ec85441: keyId inside signed payload; malformed
//     stored signed manifest → failed verdict not throw; unsigned
//     packages skip attestation hashing (1e999 max parses; record
//     re-verify passes unsigned un-canonicalisable analyses).
// Modules added by #132 are imported dynamically so this file fails
// with named failures (not a missing-module crash) on a base without
// the guarded code (origin/main 83f3fc1e). Signing uses an ephemeral
// RSA keypair pinned as a TEST trust root — no production key material.
import { ok, strictEqual } from "node:assert/strict";
import {
  parsePluginPackage,
  installPlugin,
  requestEnable,
  confirmEnable,
  type PluginRecord,
} from "../../src/plugins/loader";
import type { PluginManifest } from "../../src/plugins/manifest";
import {
  launchPluginWebview,
  getPluginWebview,
  teardownPluginWebview,
  teardownAllPluginWebviews,
} from "../../src/plugins/isolation";
import type { PluginCommandContext } from "../../src/plugins/ipc-guard";
import type { CapabilityCheck } from "../../src/plugins/capabilities";
import { clearPluginRegistry } from "../../src/plugins/registry";
import { validatePluginAnalysisSpec } from "../../src/plugins/analysis-spec";
import { MarketplaceStore, MARKETPLACE_INSTALLED_KEY } from "../../src/marketplace/store";
import { createMemoryStorage } from "../../src/marketplace/storage";
import type { PluginLoaderPort, PluginRecord as PortRecord } from "../../src/marketplace/loader-port";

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
function cleanup(): void { teardownAllPluginWebviews(); clearPluginRegistry(); }

// ── Guarded modules (absent on pre-#132 bases by design) ──
interface AttMod {
  attestedHashes: (e: string | undefined, a: readonly unknown[]) => { entrySha256: string; analysesSha256: string };
  attestationPayload: (m: PluginManifest, e: string, a: string) => string;
  canonicalJson: (v: unknown) => string;
  verifyPublisherAttestation: (
    m: PluginManifest, e: string, a: string,
    root?: Readonly<Record<string, readonly { keyId: string; n: string; e: string }[]>>,
  ) => { ok: boolean; attested?: boolean; reason?: string };
  verifyRecordAttestation: (
    m: PluginManifest, a: readonly unknown[], entrySource: string | undefined,
    entrySha256: string | undefined,
    root?: Readonly<Record<string, readonly { keyId: string; n: string; e: string }[]>>,
  ) => { ok: boolean; attested?: boolean; reason?: string };
}
let attMod: AttMod | null = null;
try {
  attMod = (await import("../../src/plugins/publisher-attestation")) as unknown as AttMod;
} catch {
  attMod = null;
}
const MOD_ABSENT = "publisher-attestation module absent (guarded code not present)";
function needAtt(): AttMod {
  if (!attMod) throw new Error(MOD_ABSENT);
  return attMod;
}

interface GuardMod {
  checkPluginCommand: (ctx: PluginCommandContext, command: string, args?: unknown) => CapabilityCheck;
  checkPluginProjectScope?: (ctx: PluginCommandContext, args: unknown) => CapabilityCheck;
}
let guardMod: GuardMod | null = null;
try {
  guardMod = (await import("../../src/plugins/ipc-guard")) as unknown as GuardMod;
} catch {
  guardMod = null;
}
function checkScope(ctx: PluginCommandContext, args: unknown): CapabilityCheck {
  return guardMod?.checkPluginProjectScope ? guardMod.checkPluginProjectScope(ctx, args) : { allowed: true };
}
function checkCmd(ctx: PluginCommandContext, command: string, args?: unknown): CapabilityCheck {
  return guardMod ? guardMod.checkPluginCommand(ctx, command, args) : { allowed: true };
}

interface OpenProjectMod {
  setOpenProjectIdProvider: (fn: (() => string | undefined) | undefined) => void;
  currentOpenProjectId: () => string | undefined;
}
let openProjectMod: OpenProjectMod | null = null;
try {
  openProjectMod = (await import("../../src/plugins/open-project")) as unknown as OpenProjectMod;
} catch {
  openProjectMod = null;
}

// ── Ephemeral publisher keypair (TEST trust root only) ──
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
async function signedManifest(
  patch: Partial<PluginManifest> = {},
  entry = ENTRY,
  analyses: readonly unknown[] = [],
): Promise<PluginManifest> {
  const m = baseManifest({ ...patch, publisherAttestation: { publisher: "titer", keyId: "test-2026-1", signature: "AAAA" } });
  const h = needAtt().attestedHashes(entry, analyses);
  m.publisherAttestation!.signature = await signPayload(needAtt().attestationPayload(m, h.entrySha256, h.analysesSha256));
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
async function attestedEnabledRecord(
  patch: Partial<PluginManifest> = {},
  analyses: readonly unknown[] = [],
  grants: PluginRecord["grantedPermissions"] = ["read-table"],
): Promise<PluginRecord> {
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
function deepValue(depth: number): unknown {
  let v: unknown = { leaf: "x" };
  for (let i = 0; i < depth; i++) v = { options: [v] };
  return v;
}

// ── A: ipc-guard validates EVERY supplied project alias ──
console.log("A guard dual-alias validation:");
const BOUND_CTX: PluginCommandContext = {
  pluginId: "example.rep",
  boundProjectId: "projA",
  grantedPermissions: ["read-table"],
  declaredPermissions: ["read-table"],
};
att("A1 foreign project_id denied even when projectId matches", !checkScope(BOUND_CTX, { projectId: "projA", project_id: "projB" }).allowed);
att("A2 foreign projectId denied even when project_id matches", !checkScope(BOUND_CTX, { projectId: "projB", project_id: "projA" }).allowed);
att("A3 both aliases matching allowed", checkScope(BOUND_CTX, { projectId: "projA", project_id: "projA" }).allowed);
att("A4 project_id alone matching allowed", checkScope(BOUND_CTX, { project_id: "projA" }).allowed);
att("A5 projectId alone matching allowed", checkScope(BOUND_CTX, { projectId: "projA" }).allowed);
att("A6 single foreign projectId denied", !checkScope(BOUND_CTX, { projectId: "projB" }).allowed);
att("A7 unreadable second alias denied (non-string project_id)", !checkScope(BOUND_CTX, { projectId: "projA", project_id: 42 }).allowed);
att("A8 blank second alias denied", !checkScope(BOUND_CTX, { projectId: "projA", project_id: "  " }).allowed);
att("A9 dispatch check denies dual-alias escape on granted command", !checkCmd(BOUND_CTX, "titer.readTable", { projectId: "projA", project_id: "projB" }).allowed);
att("A10 dispatch check allows both aliases matching", checkCmd(BOUND_CTX, "titer.readTable", { projectId: "projA", project_id: "projA" }).allowed);
att("A11 args naming no project allowed", checkScope(BOUND_CTX, { tableId: "t1" }).allowed);
att("A12 non-object args allowed (no project named)", checkScope(BOUND_CTX, "raw").allowed);

// ── B: publisher lookup accepts only own-property arrays, never throws ──
console.log("B publisher lookup hardening:");
await attAsync("B1 __proto__ publisher fails closed without throwing", async () => {
  const a = needAtt();
  const m = baseManifest({ id: "example.rep", publisherAttestation: { publisher: "__proto__", keyId: "test-2026-1", signature: "AAAA" } });
  const h = a.attestedHashes(ENTRY, []);
  const v = a.verifyPublisherAttestation(m, h.entrySha256, h.analysesSha256, TEST_ROOT);
  strictEqual(v.ok, false);
});
await attAsync("B2 toString publisher fails closed without throwing", async () => {
  const a = needAtt();
  const m = baseManifest({ id: "example.rep", publisherAttestation: { publisher: "toString", keyId: "test-2026-1", signature: "AAAA" } });
  const h = a.attestedHashes(ENTRY, []);
  const v = a.verifyPublisherAttestation(m, h.entrySha256, h.analysesSha256, TEST_ROOT);
  strictEqual(v.ok, false);
});
await attAsync("B3 constructor publisher fails closed without throwing", async () => {
  const a = needAtt();
  const m = baseManifest({ id: "example.rep", publisherAttestation: { publisher: "constructor", keyId: "test-2026-1", signature: "AAAA" } });
  const h = a.attestedHashes(ENTRY, []);
  const v = a.verifyPublisherAttestation(m, h.entrySha256, h.analysesSha256, TEST_ROOT);
  strictEqual(v.ok, false);
});
await attAsync("B4 non-array own trust-root entry fails closed without throwing", async () => {
  const a = needAtt();
  const m = baseManifest({ id: "example.rep", publisherAttestation: { publisher: "evil", keyId: "k1", signature: "AAAA" } });
  const h = a.attestedHashes(ENTRY, []);
  const root = { evil: "not-an-array" } as unknown as Readonly<Record<string, readonly { keyId: string; n: string; e: string }[]>>;
  const v = a.verifyPublisherAttestation(m, h.entrySha256, h.analysesSha256, root);
  strictEqual(v.ok, false);
});
await attAsync("B5 null trust-root key entry fails closed without throwing", async () => {
  const a = needAtt();
  const m = await signedManifest();
  const root = { titer: [null] } as unknown as Readonly<Record<string, readonly { keyId: string; n: string; e: string }[]>>;
  const h = a.attestedHashes(ENTRY, []);
  const v = a.verifyPublisherAttestation(m, h.entrySha256, h.analysesSha256, root);
  strictEqual(v.ok, false);
});
await attAsync("B6 valid ephemeral signature still verifies (control)", async () => {
  const a = needAtt();
  const m = await signedManifest();
  const h = a.attestedHashes(ENTRY, []);
  const v = a.verifyPublisherAttestation(m, h.entrySha256, h.analysesSha256, TEST_ROOT);
  strictEqual(v.ok, true);
});

// ── C: canonicalJson fails closed on non-finite / over-deep values ──
console.log("C canonicalJson hardening:");
function throwsType(fn: () => unknown): boolean {
  try { fn(); return false; } catch (e) { return e instanceof TypeError; }
}
att("C1 Infinity rejected", attMod !== null && throwsType(() => attMod!.canonicalJson({ x: Infinity })));
att("C2 NaN rejected", attMod !== null && throwsType(() => attMod!.canonicalJson({ x: NaN })));
att("C3 nested -Infinity rejected", attMod !== null && throwsType(() => attMod!.canonicalJson([1, [2, [-Infinity]]])));
att("C4 depth-200 nesting rejected", attMod !== null && throwsType(() => attMod!.canonicalJson(deepValue(200))));
att("C5 depth-32 nesting canonicalises (control)", attMod !== null && typeof attMod.canonicalJson(deepValue(32)) === "string");
att("C6 ordinary values canonicalise (control)", attMod !== null && attMod.canonicalJson({ b: 1, a: [true, null, "s"] }) === '{"a":[true,null,"s"],"b":1}');

// ── D: loader parse rejects over-deep analyses as a validation error ──
console.log("D loader nesting-depth validation:");
await attAsync("D1 VALID package with deep metadata parses to a depth validation error (no throw)", async () => {
  // CR #132 round-2: the parameter is fully valid (key/kind/default +
  // a real option) — depth is the ONLY defect, so this refusal proves
  // the depth guard itself, not an incidental parameter error.
  const spec = {
    id: "alpha", label: "Alpha", minColumns: 1, tableTypes: ["column"],
    compute: { kind: "r", code: "c(p=1)" },
    parameters: [{
      key: "p", kind: "choice", label: "P", default: "a",
      options: [{ value: "a", label: "A", deep: deepValue(60) }],
    }],
  };
  const m = baseManifest({ id: "example.deep" });
  const r = parsePluginPackage(filesFor(m, ENTRY, [spec]) as Map<string, string>);
  ok("errors" in r, "expected errors");
  if ("errors" in r) ok(r.errors.length === 1 && /depth|nest/i.test(r.errors[0]!), `sole depth error in: ${r.errors.join(" | ")}`);
});
await attAsync("D2 shallow VALID package parses (control)", async () => {
  const spec = {
    id: "alpha", label: "Alpha", minColumns: 1, tableTypes: ["column"],
    compute: { kind: "r", code: "c(p=1)" },
    parameters: [{ key: "p", kind: "choice", label: "P", default: "a", options: [{ value: "a", label: "A" }] }],
  };
  const m = baseManifest({ id: "example.deep" });
  const r = parsePluginPackage(filesFor(m, ENTRY, [spec]) as Map<string, string>);
  ok("package" in r, "expected package");
});

// ── E: verifyRecordAttestation never throws on hostile stored analyses ──
console.log("E record re-verification hardening:");
await attAsync("E1 Infinity in stored analyses -> failed verdict, no throw", async () => {
  const a = needAtt();
  const m = await signedManifest();
  const v = a.verifyRecordAttestation(m, [{ x: Infinity }], ENTRY, undefined, TEST_ROOT);
  strictEqual(v.ok, false);
});
await attAsync("E2 depth-200 stored analyses -> failed verdict, no throw", async () => {
  const a = needAtt();
  const m = await signedManifest();
  const v = a.verifyRecordAttestation(m, [deepValue(200)], ENTRY, undefined, TEST_ROOT);
  strictEqual(v.ok, false);
});

// ── F: isolation session reuse requires the same boundProjectId ──
console.log("F isolation boundProjectId reuse:");
cleanup();
{
  const record: PluginRecord = {
    manifest: baseManifest({ id: "example.rep" }),
    analyses: [],
    status: "enabled",
    installedAt: "2026-01-01T00:00:00.000Z",
    grantedPermissions: ["read-table"],
    source: { kind: "folder", name: "fx" },
    entrySource: ENTRY,
  };
  const first = launchPluginWebview(record, { source: ENTRY, boundProjectId: "projA", isEnabled: () => true });
  att("F1 first launch carries boundProjectId", "session" in first && first.session.boundProjectId === "projA");
  const second = launchPluginWebview(record, { source: ENTRY, boundProjectId: "projB", isEnabled: () => true });
  att("F2 relaunch under a different project replaces the session", "session" in second && "session" in first && second.session !== first.session && second.session.boundProjectId === "projB");
  const third = launchPluginWebview(record, { source: ENTRY, boundProjectId: "projB", isEnabled: () => true });
  att("F3 relaunch under the same project reuses the session", "session" in third && "session" in second && third.session === second.session);
  const fourth = launchPluginWebview(record, { source: ENTRY, isEnabled: () => true });
  att("F4 transition to unbound replaces the session", "session" in fourth && "session" in third && fourth.session !== third.session && fourth.session.boundProjectId === undefined);
  const fifth = launchPluginWebview(record, { source: ENTRY, boundProjectId: "projA", isEnabled: () => true });
  att("F5 transition unbound -> bound replaces the session", "session" in fifth && "session" in fourth && fifth.session !== fourth.session && fifth.session.boundProjectId === "projA");
  teardownPluginWebview("example.rep");
}
cleanup();

// ── G: attested launch executes the attested source, never a substitute ──
console.log("G isolation attested-source tie:");
await attAsync("G1 attested launch with a substitute source is refused, no session", async () => {
  const record = await attestedEnabledRecord();
  teardownPluginWebview(record.manifest.id);
  const launched = launchPluginWebview(record, { source: "EVIL();\n", trustRoot: TEST_ROOT, isEnabled: () => true });
  ok("error" in launched, "expected refusal");
  strictEqual(getPluginWebview(record.manifest.id), undefined);
});
await attAsync("G2 attested launch with the attested source runs it", async () => {
  const record = await attestedEnabledRecord();
  teardownPluginWebview(record.manifest.id);
  const launched = launchPluginWebview(record, { source: ENTRY, trustRoot: TEST_ROOT, isEnabled: () => true });
  ok("session" in launched, "expected session");
  if ("session" in launched) strictEqual(launched.session.source, ENTRY);
  teardownPluginWebview(record.manifest.id);
});
await attAsync("G3 attested launch without a source option runs the record source", async () => {
  const record = await attestedEnabledRecord();
  teardownPluginWebview(record.manifest.id);
  const launched = launchPluginWebview(record, { trustRoot: TEST_ROOT, isEnabled: () => true });
  ok("session" in launched, "expected session");
  if ("session" in launched) strictEqual(launched.session.source, ENTRY);
  teardownPluginWebview(record.manifest.id);
});
cleanup();

// ── H: marketplace store passes the open-project identity at every launch ──
console.log("H marketplace boundProjectId plumbing:");
function portRecord(id: string, status: PortRecord["status"]): PortRecord {
  return {
    manifest: {
      id, name: id, version: "1.0.0", apiVersion: "3.0", author: "Pin",
      license: "MIT", permissions: ["read-table"], entry: "entry.js",
    },
    analyses: [],
    status,
    installedAt: "2026-01-01T00:00:00.000Z",
    grantedPermissions: ["read-table"],
    source: { kind: "folder", name: "fx" },
    entrySource: ENTRY,
  };
}
function stubPort(): PluginLoaderPort {
  return {
    loadPluginFromZip: async () => ({ errors: ["stub: no zip loading in pins"] }),
    installPlugin: () => ({ errors: ["stub"] }),
    requestEnable: (r) => r,
    confirmEnable: (r, granted) => ({ ...r, status: "enabled" as const, grantedPermissions: [...granted] }),
    disablePlugin: (r) => ({ ...r, status: "disabled" as const }),
    rehydrateEnabledPlugin: (r) => r,
    pluginReviewLines: () => [],
  };
}
await attAsync("H1 startup rehydration launch is project-bound", async () => {
  cleanup();
  const storage = createMemoryStorage({
    [MARKETPLACE_INSTALLED_KEY]: JSON.stringify([portRecord("example.startup", "enabled")]),
  });
  const store = new MarketplaceStore({ loader: stubPort(), storage, openProjectId: () => "projA" });
  void store;
  const session = getPluginWebview("example.startup");
  ok(session !== undefined, "startup session running");
  strictEqual(session?.boundProjectId, "projA");
});
await attAsync("H2 confirmEnable launch is project-bound", async () => {
  cleanup();
  const storage = createMemoryStorage({
    [MARKETPLACE_INSTALLED_KEY]: JSON.stringify([portRecord("example.enable", "disabled")]),
  });
  const store = new MarketplaceStore({ loader: stubPort(), storage, openProjectId: () => "projA" });
  store.confirmEnable("example.enable", ["read-table"]);
  const session = getPluginWebview("example.enable");
  ok(session !== undefined, "enable session running");
  strictEqual(session?.boundProjectId, "projA");
});
await attAsync("H3 relaunchPanelFrame launch is project-bound and follows project flips", async () => {
  cleanup();
  let currentProject: string | undefined = "projA";
  const storage = createMemoryStorage({
    [MARKETPLACE_INSTALLED_KEY]: JSON.stringify([portRecord("example.relaunch", "enabled")]),
  });
  // Seed disabled so construction does not pre-launch; enable via stub path below.
  storage.setItem(MARKETPLACE_INSTALLED_KEY, JSON.stringify([portRecord("example.relaunch", "disabled")]));
  const store = new MarketplaceStore({ loader: stubPort(), storage, openProjectId: () => currentProject });
  store.confirmEnable("example.relaunch", ["read-table"]);
  const first = getPluginWebview("example.relaunch");
  strictEqual(first?.boundProjectId, "projA");
  currentProject = "projB";
  const relaunched = await store.relaunchPanelFrame("example.relaunch");
  ok("session" in relaunched, "expected relaunch session");
  if ("session" in relaunched) {
    strictEqual(relaunched.session.boundProjectId, "projB");
    att("H3b project flip replaces the session", relaunched.session !== first);
  }
});
await attAsync("H4 store without a project provider launches unbound (legacy omission)", async () => {
  cleanup();
  const storage = createMemoryStorage({
    [MARKETPLACE_INSTALLED_KEY]: JSON.stringify([portRecord("example.legacy", "enabled")]),
  });
  new MarketplaceStore({ loader: stubPort(), storage });
  const session = getPluginWebview("example.legacy");
  ok(session !== undefined, "legacy session running");
  strictEqual(session?.boundProjectId, undefined);
});
cleanup();

// ── I: open-project provider registry ──
console.log("I open-project provider registry:");
await attAsync("I1 provider value is read EXACTLY (trim only tests for blank, CR #132)", async () => {
  if (!openProjectMod) throw new Error("open-project module absent (guarded code not present)");
  openProjectMod.setOpenProjectIdProvider(() => "  projA  ");
  strictEqual(openProjectMod.currentOpenProjectId(), "  projA  ");
});
await attAsync("I2 throwing provider reads as undefined", async () => {
  if (!openProjectMod) throw new Error("open-project module absent (guarded code not present)");
  openProjectMod.setOpenProjectIdProvider(() => { throw new Error("boom"); });
  strictEqual(openProjectMod.currentOpenProjectId(), undefined);
});
await attAsync("I3 blank provider value reads as undefined", async () => {
  if (!openProjectMod) throw new Error("open-project module absent (guarded code not present)");
  openProjectMod.setOpenProjectIdProvider(() => "   ");
  strictEqual(openProjectMod.currentOpenProjectId(), undefined);
});
await attAsync("I4 cleared provider reads as undefined", async () => {
  if (!openProjectMod) throw new Error("open-project module absent (guarded code not present)");
  openProjectMod.setOpenProjectIdProvider(undefined);
  strictEqual(openProjectMod.currentOpenProjectId(), undefined);
});
cleanup();

// ── J: CR #132 round-2 (review 6386267463 on 6ec85441) ──
console.log("J round-2 payload / verdict / classification pins:");
await attAsync("J1 keyId is inside the signed payload", async () => {
  const a = needAtt();
  const m = await signedManifest();
  const p1 = a.attestationPayload(m, "e".repeat(64), "a".repeat(64));
  ok(p1.includes("\nkeyId=test-2026-1\n"), `keyId line in payload: ${p1.slice(0, 120)}`);
  const m2 = { ...m, publisherAttestation: { ...m.publisherAttestation!, keyId: "other-2027-1" } };
  const p2 = a.attestationPayload(m2, "e".repeat(64), "a".repeat(64));
  ok(p1 !== p2, "changing only keyId changes the signed bytes");
});
await attAsync("J2 malformed signed manifest (networkHosts null) -> failed verdict, no throw", async () => {
  const a = needAtt();
  cleanup();
  const m = await signedManifest({ networkHosts: ["example.com"] });
  const h = a.attestedHashes(ENTRY, []);
  (m as unknown as { networkHosts: unknown }).networkHosts = null;
  let v: ReturnType<AttMod["verifyPublisherAttestation"]> | undefined;
  let threw = false;
  try { v = a.verifyPublisherAttestation(m, h.entrySha256, h.analysesSha256, TEST_ROOT); } catch { threw = true; }
  ok(!threw, "verifier did not throw");
  ok(v !== undefined && v.ok === false, `failed verdict: ${JSON.stringify(v)}`);
});
await attAsync("J2b malformed signed manifest (permissions null) -> failed verdict, no throw", async () => {
  const a = needAtt();
  const m = await signedManifest();
  const h = a.attestedHashes(ENTRY, []);
  (m as unknown as { permissions: unknown }).permissions = null;
  let v: ReturnType<AttMod["verifyPublisherAttestation"]> | undefined;
  let threw = false;
  try { v = a.verifyPublisherAttestation(m, h.entrySha256, h.analysesSha256, TEST_ROOT); } catch { threw = true; }
  ok(!threw, "verifier did not throw");
  ok(v !== undefined && v.ok === false, `failed verdict: ${JSON.stringify(v)}`);
});
await attAsync("J3 unsigned package with 1e999 numeric max parses (no attestation hash)", async () => {
  cleanup();
  const pluginJson = `{"id":"example.widgets","name":"W","version":"1.0.0","apiVersion":"3.0","author":"T","license":"GPL-3.0-or-later","permissions":["read-table"],"entry":"entry.js","analyses":[{"id":"a1","label":"A","minColumns":1,"tableTypes":["column"],"compute":{"kind":"r","code":"c(p=1)"},"parameters":[{"key":"p","kind":"number","label":"P","default":0,"max":1e999}]}]}`;
  const files = new Map<string, string>([
    ["plugin.json", pluginJson],
    ["entry.js", ENTRY],
    ["README.md", "# fx\n"],
  ]);
  const r = parsePluginPackage(files as Map<string, string>, TEST_ROOT);
  ok("package" in r, "expected package");
  if ("errors" in r) ok(false, `errors: ${r.errors.join(" | ")}`);
});
await attAsync("J4 unsigned record re-verify passes un-canonicalisable analyses (no hash)", async () => {
  const a = needAtt();
  const m = baseManifest({ id: "example.widgets" });
  const v = a.verifyRecordAttestation(m, [{ x: Infinity }], ENTRY, undefined, TEST_ROOT);
  ok(v.ok === true && v.attested === false, `unsigned pass: ${JSON.stringify(v)}`);
});

console.log(`\ngate132-cr: ${passed} passed, ${failed} failed`);
if (failed > 0) { console.log(`failures: ${failures.join(" | ")}`); process.exit(1); }
