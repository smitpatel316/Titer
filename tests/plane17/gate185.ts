// Lane I gate (Round 17): #185 updater-hardening failure matrix against
// the held branch (plane6/updater-hardening). Complements
// tests/plane6/updater-hardening.ts (feature pins) with the
// adversarial/gate matrix: corrupt + truncated downloads, checksum
// mismatch surfacing, slow-quit-armed swap, downgrade offers, malformed
// manifests, and the screenshot-prone dialog texts.
//
// Pin effectiveness: this file must PASS on the held head and FAIL on
// current main (which lacks per-arch selection, the signature gate,
// and the rollback watch). Lane B seams are feature-detected so main
// fails with named FAIL lines instead of a link-time crash; pure
// regression checks (downgrade quiet, slow quit) pass on both by
// design and are labelled as such.
//
// Run: node --import tsx tests/plane17/gate185.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- dynamic import feature-detects Lane B exports that are absent on main */
import { readFileSync } from "node:fs";
import { createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { checkForUpdates } from "../../src/updates";

const out = (s: string) => process.stdout.write(s + "\n");
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  },
});
const origErr = console.error;
console.error = () => {};

let pass = 0;
const failures: string[] = [];
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    pass++;
    out(`PASS ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    out(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
function ok(cond: boolean, what: string): void {
  if (!cond) throw new Error(what);
}
function eq(a: unknown, b: unknown, what = "value"): void {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
}

// Feature-detect the Lane B surface (absent on main).
const ch: any = await import("../../src/lib/channel").catch(() => ({}));
let rb: any = {};
try { rb = await import("../../src/lib/update-rollback"); } catch { rb = {}; }
const hasLaneB = typeof ch.assetForArch === "function" && typeof ch.verifyAssetSignature === "function";
function laneB(): void {
  if (!hasLaneB) throw new Error("Lane B surface missing (assetForArch/verifyAssetSignature) — absent on main by design");
}

const SHA = "a".repeat(64);
const asset = (over: Record<string, unknown> = {}) => ({ url: "https://titer.smitpatel.net/downloads/Titer-2.0.41.zip", sha256: SHA, size: 137190059, ...over });
const ARM = asset({ url: "https://titer.smitpatel.net/downloads/Titer-arm64.zip" });
const X64 = asset({ url: "https://titer.smitpatel.net/downloads/Titer-x64.zip" });

// ── G1 arch selection (Lane B) ────────────────────────────────────────
await check("gate185/arch: per-arch manifest never substitutes legacy or other arch", () => {
  laneB();
  const m = { version: "2.0.41", update: asset(), updateByArch: { arm64: ARM } };
  eq(ch.assetForArch(m, "x64"), null, "Intel client vs arm64-only manifest");
  eq(ch.assetForArch(m, "unknown"), null, "unknown arch vs per-arch manifest");
  eq(ch.assetForArch(m, "arm64")?.archLabel, "arm64");
  eq(ch.assetForArch({ version: "2.0.41", update: asset() }, "x64")?.archLabel, "legacy", "legacy fallback only without updateByArch");
  eq(ch.assetForArch({ version: "2.0.41" }, "arm64"), null, "no assets anywhere");
});
await check("gate185/arch: check URL carries known arch, omits unknown", () => {
  laneB();
  ok(ch.updateCheckUrl("2.0.41", "macos", "arm64").endsWith("&a=arm64"), "arm64 param");
  ok(!ch.updateCheckUrl("2.0.41", "macos", "unknown").includes("&a="), "unknown stays legacy shape");
});

// ── G2 signature verdicts (Lane B) ────────────────────────────────────
function nodeVerify() {
  return async (payload: string, sigB64: string, pubB64: string): Promise<boolean> => {
    const { verify } = await import("node:crypto");
    const key = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(pubB64, "base64")]), format: "der", type: "spki" });
    return verify(null, Buffer.from(payload), key, Buffer.from(sigB64, "base64"));
  };
}
await check("gate185/sig: refusing verdicts never allow install; compat/ok do", async () => {
  laneB();
  for (const v of ["absent-required", "present-no-key", "bad", "malformed", "unverifiable"]) eq(ch.signatureVerdictAllowsInstall(v), false, v);
  eq(ch.signatureVerdictAllowsInstall("ok"), true);
  eq(ch.signatureVerdictAllowsInstall("absent-compat"), true);
});
await check("gate185/sig: absent signature compat vs required; signed+no-key refuses", async () => {
  laneB();
  const sel = { asset: { ...ARM }, archLabel: "arm64" as const };
  const m = { version: "2.0.41", updateByArch: { arm64: ARM } };
  eq(await ch.verifyAssetSignature(m, sel), "absent-compat", "unsigned compat window");
  eq(await ch.verifyAssetSignature(m, sel, { requireSignature: true }), "absent-required");
  const signed = { asset: { ...ARM, signature: Buffer.alloc(64, 7).toString("base64") }, archLabel: "arm64" as const };
  eq(await ch.verifyAssetSignature(m, signed, { publicKeyB64: "" }), "present-no-key", "signed but no key configured must refuse loud");
  eq(await ch.verifyAssetSignature(m, { asset: { ...ARM, signature: "not!base64!" }, archLabel: "arm64" as const }), "malformed");
});
await check("gate185/sig: arch+size bound into payload (transplant/tamper = bad)", async () => {
  laneB();
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pubDer = (publicKey.export({ format: "der", type: "spki" }) as Buffer).subarray(-32).toString("base64");
  const m = { version: "2.0.41", updateByArch: { arm64: ARM, x64: X64 } };
  const selArm = { asset: { ...ARM }, archLabel: "arm64" as const };
  const sig = sign(null, Buffer.from(ch.canonicalAssetPayload(m, selArm)), privateKey).toString("base64");
  const opts = { publicKeyB64: pubDer, verify: nodeVerify() };
  eq(await ch.verifyAssetSignature(m, { asset: { ...ARM, signature: sig }, archLabel: "arm64" as const }, opts), "ok");
  eq(await ch.verifyAssetSignature(m, { asset: { ...X64, signature: sig }, archLabel: "x64" as const }, opts), "bad", "arm signature transplanted to x64 asset");
  eq(await ch.verifyAssetSignature(m, { asset: { ...ARM, signature: sig, size: ARM.size + 1 }, archLabel: "arm64" as const }, opts), "bad", "size flip breaks payload");
});
await check("gate185/sig: production pubkey pinned, compat window open", () => {
  laneB();
  ok(typeof ch.PUBLISHER_PUBLIC_KEY_B64 === "string" && ch.PUBLISHER_PUBLIC_KEY_B64.length >= 40, "pubkey pinned (Dec 16 ceremony)");
  eq(ch.REQUIRE_MANIFEST_SIGNATURE, false, "compat window documented open until live channel signs");
});

// ── flow harness (mock deps, mirrors plane6 pattern) ─────────────────
function flowDeps(over: Record<string, unknown> = {}) {
  const alerts: string[] = []; const offers: any[] = []; const manuals: string[] = []; const opened: string[] = [];
  const state = { downloads: 0, applies: 0, quits: 0 };
  const deps: any = {
    isNative: true, isMacOs: () => true,
    appVersion: async () => "2.0.40",
    fetchChannelManifest: async () => ({ version: "2.0.41", updateByArch: { arm64: ARM, x64: X64 } }),
    lastChannelFetchError: () => null,
    latestVersion: async () => "2.0.41",
    askToUpdate: async (v: string, _f: boolean, installable: boolean, manualReason?: string) => (offers.push({ version: v, installable, manualReason }), true),
    askToDownloadManually: async (v: string, d: string) => (manuals.push(`${v}: ${d}`), true),
    askToRetryUpdate: async () => false,
    downloadUpdate: async () => (state.downloads++, "/tmp/Titer-update.zip"),
    applyUpdate: async () => (state.applies++, "restarting"),
    openLink: (l: string) => void opened.push(l),
    alert: async (t: string, m: string) => void alerts.push(`${t}: ${m}`),
    quitApp: async () => void state.quits++,
    hostArch: async () => "arm64",
    ...over,
  };
  return { deps, alerts, offers, manuals, opened, state };
}

// ── G3 flow: arch + signature refusals ────────────────────────────────
await check("gate185/flow: Intel + arm64-only per-arch (+legacy present) -> manual, 0 downloads", async () => {
  laneB();
  const f = flowDeps({ fetchChannelManifest: async () => ({ version: "2.0.41", update: asset(), updateByArch: { arm64: ARM } }), hostArch: async () => "x64" });
  eq(await checkForUpdates(false, f.deps), true);
  eq(f.offers.length, 1); eq(f.offers[0].installable, false, "foreign-arch zip must not be installable");
  ok(f.offers[0].manualReason?.includes("processor"), `manualReason: ${f.offers[0].manualReason}`);
  eq(f.state.downloads, 0);
});
await check("gate185/flow: signed-bad (real pinned-key policy) -> no offer, loud, 0 downloads", async () => {
  laneB();
  const { privateKey } = generateKeyPairSync("ed25519"); // foreign key, not the pinned publisher
  const m: any = { version: "2.0.41", updateByArch: { arm64: ARM } };
  const sel = { asset: { ...ARM }, archLabel: "arm64" };
  m.updateByArch.arm64 = { ...ARM, signature: sign(null, Buffer.from(ch.canonicalAssetPayload(m, sel)), privateKey).toString("base64") };
  const f = flowDeps({ fetchChannelManifest: async () => m });
  eq(await checkForUpdates(false, f.deps), true);
  eq(f.offers, [], "unverifiable signature must never reach the offer dialog");
  eq(f.state.downloads, 0);
  ok(f.alerts.some((a) => a.startsWith("Update Not Verified") && a.includes("Nothing was installed")), `alerts: ${JSON.stringify(f.alerts)}`);
  eq(f.manuals.length, 1, "manual download offered by name");
});
await check("gate185/flow: matching arch + unsigned compat -> install proceeds", async () => {
  laneB();
  const f = flowDeps({});
  eq(await checkForUpdates(false, f.deps), true);
  eq(f.offers[0]?.installable, true); eq(f.state.downloads, 1); eq(f.state.applies, 1); eq(f.state.quits, 1);
});

// ── G4 corrupt/truncated/checksum download (regression + Lane B path) ─
for (const [label, msg] of [
  ["truncated", "download is 42000000 bytes, the manifest says 137190059"],
  ["checksum mismatch", "download's sha256 doesn't match the manifest"],
  ["corrupt zip", "curl failed: error reading from server"],
] as const) {
  await check(`gate185/download: ${label} -> loud failure, no apply, no quit`, async () => {
    const f = flowDeps({ downloadUpdate: async () => { throw new Error(msg); } });
    eq(await checkForUpdates(false, f.deps), true);
    eq(f.state.applies, 0, "failed download is never applied");
    eq(f.state.quits, 0, "failed download never quits into a half-install");
    ok(f.alerts.some((a) => a.startsWith("Couldn't Install")), `alerts: ${JSON.stringify(f.alerts)}`);
  });
}
await check("gate185/download: apply-stage refusal (stamp/hash/arch guard) -> no quit, manual offered", async () => {
  const f = flowDeps({ applyUpdate: async () => { throw new Error("update is stamped 2.0.40, not 2.0.41"); } });
  eq(await checkForUpdates(false, f.deps), true);
  eq(f.state.quits, 0);
  ok(f.alerts.some((a) => a.startsWith("Couldn't Install")), `alerts: ${JSON.stringify(f.alerts)}`);
  eq(f.manuals.length, 1);
});

// ── G5 downgrade (regression: passes on main too) ─────────────────────
await check("gate185/downgrade: older manifest -> quiet, no offer/download [regression]", async () => {
  laneB();
  const f = flowDeps({ appVersion: async () => "2.0.42", fetchChannelManifest: async () => ({ version: "2.0.41", updateByArch: { arm64: ARM } }) });
  eq(await checkForUpdates(false, f.deps), true);
  eq(f.offers, []); eq(f.state.downloads, 0);
  eq(ch.decideUpdate("2.0.41", { version: "2.0.41" }, true).kind, "quiet", "equal is quiet, never forced/downgrade");
  eq(ch.decideUpdate("2.0.42", { version: "2.0.41" }, true).kind, "quiet", "newer-than-channel is quiet, never a downgrade offer");
});

// ── G6 malformed manifest via fetch seam (Lane B entries) ────────────
await check("gate185/manifest: malformed per-arch entry / malformed signature -> null (loud)", async () => {
  laneB();
  store.clear();
  eq(await ch.fetchChannelManifest(async () => JSON.stringify({ version: "2.0.41", updateByArch: { arm64: { url: ARM.url, sha256: "zz", size: 5 } } })), null, "bad sha in per-arch entry rejects whole manifest");
  store.clear();
  eq(await ch.fetchChannelManifest(async () => JSON.stringify({ version: "2.0.41", updateByArch: { arm64: { ...ARM, signature: "AAAA" } } })), null, "short signature rejects whole manifest");
  store.clear();
  eq(await ch.fetchChannelManifest(async () => JSON.stringify({ version: "2.0.41", updateByArch: "nope" })), null, "non-object updateByArch rejects");
  store.clear();
  const good = await ch.fetchChannelManifest(async () => JSON.stringify({ version: "2.0.41", updateByArch: { arm64: ARM, riscv: { junk: true } } }));
  ok(good !== null, "unknown future arch keys tolerated");
});

// ── G7 slow-quit armed swap (regression) ──────────────────────────────
await check("gate185/swap: slow quit (600ms save dialog) never races/fails the staged swap [regression]", async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  const order: string[] = [];
  const f = flowDeps({
    applyUpdate: async () => (order.push("apply"), "restarting"),
    quitApp: async () => { order.push("quit:start"); await gate; order.push("quit:done"); },
  });
  let settled = false;
  const run = checkForUpdates(false, f.deps).then((v) => { settled = true; return v; });
  await new Promise((r) => setTimeout(r, 600));
  ok(!settled, "flow must stay parked in the slow quit");
  ok(!f.alerts.some((a) => a.startsWith("Couldn't Install")), "no failure alert while quit pending");
  release();
  eq(await run, true);
  eq(order.join(","), "apply,quit:start,quit:done");
});

// ── G8 rollback watch (Lane B) ────────────────────────────────────────
await check("gate185/rollback: crash-loop accept arms rollback without pre-deleting backup", async () => {
  if (typeof rb.watchUpdateRollbackOnLaunch !== "function") throw new Error("update-rollback module missing — absent on main");
  eq(rb.CRASH_LOOP_THRESHOLD, 3);
  const calls: string[] = [];
  const deps = {
    isNative: true,
    pendingState: async () => ({ pending: true, crashes: 3, backupPresent: true, version: "2.0.41" }),
    markCleanLaunch: async () => void calls.push("markClean"),
    discardPending: async () => void calls.push("discard"),
    askToRollback: async () => (calls.push("ask"), true),
    rollback: async () => (calls.push("rollback"), "restarting"),
    alert: async () => void calls.push("alert"),
    logError: () => {},
    quitApp: async () => void calls.push("quit"),
  };
  eq(await rb.watchUpdateRollbackOnLaunch(deps), "offer-rollback");
  eq(calls, ["ask", "rollback", "quit"], "accept arms helper then quits; backup deletion is the helper's job");
  ok(!calls.includes("markClean") && !calls.includes("discard"), "backup/markers untouched by offer path");
});
await check("gate185/rollback: below threshold confirms clean; missing backup discards markers loud", async () => {
  if (typeof rb.decideLaunchUpdate !== "function") throw new Error("update-rollback module missing — absent on main");
  const st = (o: object) => ({ pending: false, crashes: 0, backupPresent: false, version: null, ...o });
  eq(rb.decideLaunchUpdate(st({ pending: true, crashes: 2, backupPresent: true })), "confirm-clean");
  eq(rb.decideLaunchUpdate(st({ pending: true, crashes: 3, backupPresent: false })), "backup-missing");
});

// ── G9 screenshot-prone dialog texts (source pins) ───────────────────
await check("gate185/text: refusal + rollback dialogs state the truth (source pins)", () => {
  laneB();
  const updates = readFileSync(new URL("../../src/updates.ts", import.meta.url), "utf8");
  ok(updates.includes("Nothing was installed"), "signature refusal says nothing was installed");
  ok(updates.includes("can't be installed automatically"), "refusal names the consequence");
  const rbSrc = readFileSync(new URL("../../src/lib/update-rollback.ts", import.meta.url), "utf8");
  ok(rbSrc.includes("backup") && rbSrc.length > 500, "rollback watch present with backup semantics");
});

console.error = origErr;
out(`\ngate185: ${pass} passed, ${failures.length} failed`);
if (failures.length) { out(failures.join("\n")); process.exit(1); }
