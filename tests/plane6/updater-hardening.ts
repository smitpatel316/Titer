// Lane B (Plane 6) pins: updater hardening — per-arch channel assets,
// clean-launch marker + crash-loop rollback, publisher signature check.
//
// Backward compatibility is pinned in BOTH directions:
// - Shipped (pre-Lane B) clients parse new-schema manifests: the old
//   validator replica below (version + legacy asset + startup only)
//   accepts a manifest carrying `updateByArch` and per-asset
//   `signature` fields and reads the same legacy asset as always.
// - This client parses legacy manifests (no per-arch block, no
//   signatures) through the legacy fallback, unsigned-compat verdict.
//
// Signature policy (decided, documented in src/lib/channel.ts):
// - signed + valid against the pinned key → installable offer;
// - signed + invalid / malformed → refused loud, manual download only;
// - signed + NO key configured (production today) → refused LOUD,
//   never silently skipped;
// - unsigned → compat window accepts (REQUIRE_MANIFEST_SIGNATURE is
//   false until the offline key ceremony); required mode refuses.
//
// Keys: the shared TEST vector below is a TEST-ONLY Ed25519 keypair
// generated for these pins (private key discarded; it signs nothing
// real). The ephemeral-keypair round-trip generates its key at test
// time. No production key material exists in this repo; the pinned
// production constant is empty until Smit's ceremony (see channel.ts).
// Production channel files are never touched: every manifest here is
// crafted and driven through mock seams only.
//
// Run: node --import tsx tests/plane6/updater-hardening.ts
import { createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import {
  PUBLISHER_PUBLIC_KEY_B64,
  REQUIRE_MANIFEST_SIGNATURE,
  assetForArch,
  canonicalAssetPayload,
  decideUpdate,
  fetchChannelManifest,
  signatureVerdictAllowsInstall,
  updateCheckUrl,
  verifyAssetSignature,
  type ArchLabel,
  type ChannelManifest,
} from "../../src/lib/channel";
import { checkForUpdates, type UpdateDeps } from "../../src/updates";
import {
  CRASH_LOOP_THRESHOLD,
  decideLaunchUpdate,
  watchUpdateRollbackOnLaunch,
  type UpdateRollbackDeps,
} from "../../src/lib/update-rollback";
import type { UpdatePendingState } from "../../src/native";

const out = (s: string) => process.stdout.write(s + "\n");
const origError = console.error;
console.error = () => {};
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  },
});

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
function eq(actual: unknown, expected: unknown, what = "value"): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what}: got ${a}, want ${e}`);
}
function ok(cond: boolean, what: string): void {
  if (!cond) throw new Error(what);
}

// ── fixtures ──────────────────────────────────────────────────────────
const SHA_A = "a".repeat(64);
const SHA_X = "b".repeat(64);
const SHA_L = "c".repeat(64);
const ASSET_ARM = { url: "https://titer.smitpatel.net/downloads/Titer-2.0.41-arm64.zip", sha256: SHA_A, size: 111 };
const ASSET_X64 = { url: "https://titer.smitpatel.net/downloads/Titer-2.0.41-x64.zip", sha256: SHA_X, size: 222 };
const ASSET_LEGACY = { url: "https://titer.smitpatel.net/downloads/Titer-2.0.41.zip", sha256: SHA_L, size: 333 };

// Shared TEST vector (see header). Payload is the canonical string for
// version 2.0.41 / arm64 / ASSET_ARM-shaped entry with size 137190059.
const TEST_PUBKEY_B64 = "ENwNg4u4my2FEW1QbOpqBEyn30/8bVFEfi3ljSGWehU=";
const TEST_SIG_B64 =
  "8XojJDlXwlZZT3SE713a36CX+JzY61XYyTMZif2/Cleyqvmh//0E34c3FMlS93Ol8nXBwrKs7fM3NHWLssQJCQ==";
const TEST_PAYLOAD =
  "TiterUpdate1\n2.0.41\narm64\nhttps://titer.smitpatel.net/downloads/Titer-2.0.41-arm64.zip\n" +
  SHA_A +
  "\n137190059";
const SIGNED_ARM = { ...ASSET_ARM, size: 137190059, signature: TEST_SIG_B64 };

function nodeVerify(payload: string, sigB64: string, pubB64: string): Promise<boolean> {
  const der = Buffer.concat([
    Buffer.from("302a300506032b6570032100", "hex"),
    Buffer.from(pubB64, "base64"),
  ]);
  const key = createPublicKey({ key: der, format: "der", type: "spki" });
  return Promise.resolve(verify(null, Buffer.from(payload), key, Buffer.from(sigB64, "base64")));
}

async function fetchCase(body: unknown): Promise<ChannelManifest | null> {
  store.clear();
  return fetchChannelManifest(async () => (typeof body === "string" ? body : JSON.stringify(body)));
}

const asManifest = (v: unknown): ChannelManifest => v as ChannelManifest;

// Replica of the SHIPPED (pre-Lane B) manifest validator: version +
// legacy asset shape + startup shape, unknown fields ignored. This is
// the compatibility surface shipped clients actually run; Lane B
// manifests must pass through it unchanged.
function oldIsManifest(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  if (typeof v.version !== "string" || !/^\d+(\.\d+)*([-.+].*)?$/.test(v.version)) return false;
  if (v.update !== undefined) {
    const u = v.update as Record<string, unknown> | null;
    if (!u || typeof u !== "object") return false;
    if (typeof u.url !== "string" || !u.url || typeof u.sha256 !== "string" || !/^[0-9a-fA-F]{64}$/.test(u.sha256)) return false;
    if (typeof u.size !== "number" || !Number.isSafeInteger(u.size) || u.size <= 0) return false;
  }
  return true;
}

async function main(): Promise<void> {
  // ── arch parameter in the fetch URL ─────────────────────────────────
  await check("url: known arch rides along; unknown/omitted stays legacy shape", () => {
    eq(updateCheckUrl("2.0.41", "macos", "arm64"), "https://titer.smitpatel.net/channel/version.json?v=2.0.41&p=macos&a=arm64");
    eq(updateCheckUrl("2.0.41", "macos", "x64"), "https://titer.smitpatel.net/channel/version.json?v=2.0.41&p=macos&a=x64");
    eq(updateCheckUrl("2.0.41", "macos", "unknown"), "https://titer.smitpatel.net/channel/version.json?v=2.0.41&p=macos");
    eq(updateCheckUrl("2.0.41", "macos"), "https://titer.smitpatel.net/channel/version.json?v=2.0.41&p=macos");
  });

  // ── per-arch selection ──────────────────────────────────────────────
  await check("select: per-arch manifest offers only the client's own arch", () => {
    const m: ChannelManifest = { version: "2.0.41", update: ASSET_LEGACY, updateByArch: { arm64: ASSET_ARM, x64: ASSET_X64 } };
    eq(assetForArch(m, "arm64"), { asset: ASSET_ARM, archLabel: "arm64" });
    eq(assetForArch(m, "x64"), { asset: ASSET_X64, archLabel: "x64" });
  });
  await check("select: per-arch manifest missing this arch -> null, legacy NEVER substituted", () => {
    const m: ChannelManifest = { version: "2.0.41", update: ASSET_LEGACY, updateByArch: { arm64: ASSET_ARM } };
    eq(assetForArch(m, "x64"), null);
    eq(assetForArch(m, "unknown"), null);
  });
  await check("select: legacy-only manifest falls back for every arch (shipped behaviour)", () => {
    const m: ChannelManifest = { version: "2.0.41", update: ASSET_LEGACY };
    for (const arch of ["arm64", "x64", "unknown"] as ArchLabel[]) {
      eq(assetForArch(m, arch), { asset: ASSET_LEGACY, archLabel: "legacy" }, arch);
    }
  });
  await check("select: no assets anywhere -> null", () => {
    eq(assetForArch({ version: "2.0.41" }, "arm64"), null);
    eq(assetForArch({ version: "2.0.41", updateByArch: {} }, "arm64"), null);
  });

  // ── backward compatibility, both directions ─────────────────────────
  await check("compat: shipped-client validator replica reads a Lane B manifest", () => {
    const laneB = {
      version: "2.0.41",
      update: { ...ASSET_LEGACY, signature: "AAAA" }, // malformed sig: old client ignores the field entirely
      updateByArch: { arm64: SIGNED_ARM, x64: ASSET_X64 },
      futureField: { anything: true },
    };
    ok(oldIsManifest(laneB), "old validator must accept the Lane B manifest");
    const read = laneB as unknown as ChannelManifest;
    eq(read.version, "2.0.41");
    eq(read.update?.url, ASSET_LEGACY.url);
    eq(read.update?.sha256, SHA_L);
  });
  await check("compat: this client reads legacy manifests and future unknown arch keys", async () => {
    const legacy = await fetchCase({ version: "2.0.41", update: ASSET_LEGACY });
    eq(legacy?.version, "2.0.41");
    eq(assetForArch(legacy!, "arm64")?.archLabel, "legacy");
    // Unknown future arch key with garbage value: tolerated, never selected.
    const future = await fetchCase({
      version: "2.0.41",
      updateByArch: { arm64: ASSET_ARM, ia64: "garbage-from-the-future" },
      someFutureBlock: [1, 2, 3],
    });
    eq(future?.version, "2.0.41");
    eq(assetForArch(future!, "arm64")?.asset.url, ASSET_ARM.url);
    eq(assetForArch(future!, "x64"), null);
  });
  await check("fetch: malformed per-arch entry or malformed signature -> null (loud)", async () => {
    eq(await fetchCase({ version: "2.0.41", updateByArch: { arm64: { ...ASSET_ARM, sha256: "zz" } } }), null);
    eq(await fetchCase({ version: "2.0.41", updateByArch: { arm64: { ...ASSET_ARM, signature: "AA==" } } }), null);
    eq(await fetchCase({ version: "2.0.41", updateByArch: "arm64" }), null);
    eq((await fetchCase({ version: "2.0.41", updateByArch: { arm64: SIGNED_ARM } }))?.version, "2.0.41");
  });

  // ── signature policy ────────────────────────────────────────────────
  await check("sig: canonical payload matches the shared TEST vector bytes", () => {
    const m: ChannelManifest = { version: "v2.0.41", updateByArch: { arm64: SIGNED_ARM } };
    const sel = assetForArch(m, "arm64")!;
    eq(canonicalAssetPayload(m, sel), TEST_PAYLOAD);
    // Uppercase sha256 in the wild canonicalizes to lowercase.
    const upper: ChannelManifest = { version: "2.0.41", updateByArch: { arm64: { ...SIGNED_ARM, sha256: SHA_A.toUpperCase() } } };
    eq(canonicalAssetPayload(upper, assetForArch(upper, "arm64")!), TEST_PAYLOAD);
  });
  await check("sig: signed-ok verifies (shared vector, node verifier)", async () => {
    const m: ChannelManifest = { version: "2.0.41", updateByArch: { arm64: SIGNED_ARM } };
    const sel = assetForArch(m, "arm64")!;
    eq(await verifyAssetSignature(m, sel, { publicKeyB64: TEST_PUBKEY_B64, verify: nodeVerify }), "ok");
  });
  await check("sig: default WebCrypto verifier never calls the valid vector bad", async () => {
    const m: ChannelManifest = { version: "2.0.41", updateByArch: { arm64: SIGNED_ARM } };
    const sel = assetForArch(m, "arm64")!;
    const v = await verifyAssetSignature(m, sel, { publicKeyB64: TEST_PUBKEY_B64 });
    // Node 26 WebCrypto supports Ed25519 → "ok". An engine without it
    // must say "unverifiable" (fail loud), never silently "ok"/"bad".
    ok(v === "ok" || v === "unverifiable", `default verifier verdict: ${v}`);
  });
  await check("sig: tampered payload (size flip) -> bad", async () => {
    const m: ChannelManifest = { version: "2.0.41", updateByArch: { arm64: { ...SIGNED_ARM, size: 137190058 } } };
    const sel = assetForArch(m, "arm64")!;
    eq(await verifyAssetSignature(m, sel, { publicKeyB64: TEST_PUBKEY_B64, verify: nodeVerify }), "bad");
  });
  await check("sig: wrong-arch signature transplant -> bad (arch is bound in payload)", async () => {
    const m: ChannelManifest = { version: "2.0.41", updateByArch: { x64: { ...SIGNED_ARM } } };
    const sel = assetForArch(m, "x64")!;
    eq(await verifyAssetSignature(m, sel, { publicKeyB64: TEST_PUBKEY_B64, verify: nodeVerify }), "bad");
  });
  await check("sig: production key pinned (Dec 16 ceremony); foreign signature -> bad, loud", async () => {
    eq(
      PUBLISHER_PUBLIC_KEY_B64,
      "QIg4pUjDLWfw2ZohSfZcNfZWeGUgLlEIGPw1CHJM9f0=",
      "production Ed25519 key pinned at the Dec 16, 2026 ceremony",
    );
    const m: ChannelManifest = { version: "2.0.41", updateByArch: { arm64: SIGNED_ARM } };
    const sel = assetForArch(m, "arm64")!;
    // SIGNED_ARM is signed by the TEST key, not the production key:
    // against the pinned production key it must read bad, never ok.
    eq(await verifyAssetSignature(m, sel, { verify: nodeVerify }), "bad");
    // The no-key-configured branch stays covered explicitly.
    eq(await verifyAssetSignature(m, sel, { publicKeyB64: "", verify: nodeVerify }), "present-no-key");
  });
  await check("sig: absent signature -> compat accepts, required refuses", async () => {
    eq(REQUIRE_MANIFEST_SIGNATURE, false, "compat window ships open until the ceremony");
    const m: ChannelManifest = { version: "2.0.41", update: ASSET_LEGACY };
    const sel = assetForArch(m, "arm64")!;
    eq(await verifyAssetSignature(m, sel), "absent-compat");
    eq(await verifyAssetSignature(m, sel, { requireSignature: true }), "absent-required");
    eq(await verifyAssetSignature(m, sel, { publicKeyB64: TEST_PUBKEY_B64, requireSignature: true }), "absent-required");
  });
  await check("sig: malformed signature / malformed key / throwing verifier", async () => {
    const badSig: ChannelManifest = { version: "2.0.41", update: { ...ASSET_LEGACY, signature: "AA==" } };
    eq(await verifyAssetSignature(badSig, assetForArch(badSig, "arm64")!, { publicKeyB64: TEST_PUBKEY_B64 }), "malformed");
    const m: ChannelManifest = { version: "2.0.41", updateByArch: { arm64: SIGNED_ARM } };
    const sel = assetForArch(m, "arm64")!;
    eq(await verifyAssetSignature(m, sel, { publicKeyB64: "AA==", verify: nodeVerify }), "unverifiable");
    eq(
      await verifyAssetSignature(m, sel, {
        publicKeyB64: TEST_PUBKEY_B64,
        verify: async () => {
          throw new Error("no subtle");
        },
      }),
      "unverifiable",
    );
  });
  await check("sig: ephemeral TEST keypair round-trip (sign + tamper)", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const pubB64 = (publicKey.export({ type: "spki", format: "der" }) as Buffer).subarray(-32).toString("base64");
    const draft: ChannelManifest = { version: "2.0.41", update: { ...ASSET_LEGACY, signature: "x" } };
    const draftSel = assetForArch(draft, "x64")!;
    const payload = canonicalAssetPayload(draft, draftSel);
    const sig = sign(null, Buffer.from(payload), privateKey).toString("base64");
    const signed: ChannelManifest = { version: "2.0.41", update: { ...ASSET_LEGACY, signature: sig } };
    eq(await verifyAssetSignature(signed, assetForArch(signed, "x64")!, { publicKeyB64: pubB64, verify: nodeVerify }), "ok");
    const tampered: ChannelManifest = { version: "2.0.41", update: { ...ASSET_LEGACY, sha256: SHA_A, signature: sig } };
    eq(await verifyAssetSignature(tampered, assetForArch(tampered, "x64")!, { publicKeyB64: pubB64, verify: nodeVerify }), "bad");
  });
  await check("sig: verdicts allow install only for ok / absent-compat", () => {
    eq(signatureVerdictAllowsInstall("ok"), true);
    eq(signatureVerdictAllowsInstall("absent-compat"), true);
    for (const v of ["absent-required", "present-no-key", "bad", "malformed", "unverifiable"] as const) {
      eq(signatureVerdictAllowsInstall(v), false, v);
    }
  });
  await check("decide: Lane B manifest still decides versions exactly as before", () => {
    const m: ChannelManifest = { version: "2.0.41", updateByArch: { arm64: ASSET_ARM } };
    eq(decideUpdate("2.0.40", m, true), { kind: "optional", version: "2.0.41" });
    eq(decideUpdate("2.0.41", m, true), { kind: "quiet" });
  });

  // ── update flow through mock deps ───────────────────────────────────
  function flowDeps(over: Partial<UpdateDeps>): {
    deps: UpdateDeps;
    alerts: string[];
    offers: Array<{ version: string; installable: boolean; manualReason?: string }>;
    manuals: string[];
    downloads: number;
    opened: string[];
  } {
    const alerts: string[] = [];
    const offers: Array<{ version: string; installable: boolean; manualReason?: string }> = [];
    const manuals: string[] = [];
    const opened: string[] = [];
    const state = { downloads: 0 };
    const deps: UpdateDeps = {
      isNative: true,
      isMacOs: () => true,
      appVersion: async () => "2.0.40",
      fetchChannelManifest: async () => ({ version: "2.0.41" }),
      lastChannelFetchError: () => null,
      latestVersion: async () => "2.0.41",
      askToUpdate: async (v, _f, installable, manualReason) => (offers.push({ version: v, installable, manualReason }), true),
      askToDownloadManually: async (v, detail) => (manuals.push(`${v}: ${detail}`), true),
      askToRetryUpdate: async () => false,
      downloadUpdate: async () => (state.downloads++, "/tmp/Titer-update.zip"),
      applyUpdate: async () => "restarting",
      openLink: (l) => void opened.push(l),
      alert: async (t, m) => void alerts.push(`${t}: ${m}`),
      quitApp: async () => {},
      ...over,
    };
    return { deps, alerts, offers, manuals, get downloads() { return state.downloads; }, opened };
  }

  await check("flow: per-arch manifest, Intel Mac, arm64-only -> manual offer, never in-place", async () => {
    const m: ChannelManifest = { version: "2.0.41", update: ASSET_LEGACY, updateByArch: { arm64: ASSET_ARM } };
    const f = flowDeps({ fetchChannelManifest: async () => m, hostArch: async () => "x64" });
    eq(await checkForUpdates(false, f.deps), true);
    eq(f.offers.length, 1, "one offer");
    eq(f.offers[0].installable, false, "Intel Mac must not get an installable offer for the arm64 zip");
    ok(!!f.offers[0].manualReason && f.offers[0].manualReason!.includes("processor"), `manualReason: ${f.offers[0].manualReason}`);
    eq(f.downloads, 0, "no download for a foreign-arch asset");
    eq(f.opened, ["releases"], "accepting opens the releases page (manual path)");
  });
  await check("flow: per-arch manifest, matching arch, unsigned compat -> in-place install", async () => {
    const m: ChannelManifest = { version: "2.0.41", updateByArch: { arm64: ASSET_ARM, x64: ASSET_X64 } };
    const f = flowDeps({ fetchChannelManifest: async () => m, hostArch: async () => "arm64" });
    eq(await checkForUpdates(false, f.deps), true);
    eq(f.offers[0].installable, true);
    eq(f.downloads, 1, "matching-arch asset downloads");
  });
  await check("flow: signed-bad -> no offer, loud alert, manual download offered by name", async () => {
    const m: ChannelManifest = { version: "2.0.41", updateByArch: { arm64: SIGNED_ARM } };
    const f = flowDeps({
      fetchChannelManifest: async () => m,
      hostArch: async () => "arm64",
      verifyAssetSignature: async () => "bad",
    });
    eq(await checkForUpdates(false, f.deps), true);
    eq(f.offers, [], "a bad signature must never reach the offer dialog");
    ok(f.alerts.some((a) => a.startsWith("Update Not Verified") && a.includes("Nothing was installed")), `alerts: ${JSON.stringify(f.alerts)}`);
    eq(f.manuals.length, 1, "manual download offered explicitly");
    eq(f.downloads, 0);
  });
  await check("flow: test-signed manifest + pinned production key -> refusal, real policy", async () => {
    const m: ChannelManifest = { version: "2.0.41", updateByArch: { arm64: SIGNED_ARM } };
    // No verifyAssetSignature override: the real pinned-key policy runs.
    // SIGNED_ARM carries the TEST key's signature, so the pinned
    // production key refuses it ("bad", or "unverifiable" where the
    // engine lacks Ed25519) — either way loud, no offer.
    const f = flowDeps({ fetchChannelManifest: async () => m, hostArch: async () => "arm64" });
    eq(await checkForUpdates(false, f.deps), true);
    eq(f.offers, []);
    ok(
      f.alerts.some(
        (a) =>
          a.startsWith("Update Not Verified") &&
          (a.includes("couldn't be verified") || a.includes("couldn't check") || a.includes("doesn't match the publisher key")),
      ),
      `alerts: ${JSON.stringify(f.alerts)}`,
    );
  });
  await check("flow: legacy manifest + old-style deps (no Lane B seams) behaves as shipped", async () => {
    const m: ChannelManifest = { version: "2.0.41", update: ASSET_LEGACY };
    const f = flowDeps({ fetchChannelManifest: async () => m });
    eq(await checkForUpdates(false, f.deps), true);
    eq(f.offers.length, 1);
    eq(f.offers[0].installable, true, "legacy asset stays installable for old-style callers");
    eq(f.downloads, 1);
  });
  await check("flow: forced + signature refusal -> manual offered, then quit (forced semantics)", async () => {
    const m = asManifest({
      version: "2.0.41",
      startup: { platforms: { mac: { latestVersion: "2.0.41", minVersion: "2.0.41" } } },
      updateByArch: { arm64: ASSET_ARM },
    });
    let quits = 0;
    const f = flowDeps({
      fetchChannelManifest: async () => m,
      hostArch: async () => "arm64",
      verifyAssetSignature: async () => "malformed",
      quitApp: async () => void quits++,
    });
    eq(await checkForUpdates(false, f.deps), true);
    eq(f.offers, []);
    eq(quits, 1, "forced update that cannot install quits after offering the manual path");
  });

  // ── clean-launch decision + watch ───────────────────────────────────
  const st = (over: Partial<UpdatePendingState>): UpdatePendingState => ({
    pending: false,
    crashes: 0,
    backupPresent: false,
    version: null,
    ...over,
  });
  await check("rollback decision matrix (threshold pinned)", () => {
    eq(CRASH_LOOP_THRESHOLD, 3);
    eq(decideLaunchUpdate(st({})), "none");
    eq(decideLaunchUpdate(st({ pending: true, crashes: 0, backupPresent: true })), "confirm-clean");
    eq(decideLaunchUpdate(st({ pending: true, crashes: 2, backupPresent: true })), "confirm-clean");
    eq(decideLaunchUpdate(st({ pending: true, crashes: 3, backupPresent: true })), "offer-rollback");
    eq(decideLaunchUpdate(st({ pending: true, crashes: 9, backupPresent: true })), "offer-rollback");
    // No backup: loud path even above threshold — nothing to roll back to.
    eq(decideLaunchUpdate(st({ pending: true, crashes: 9, backupPresent: false })), "backup-missing");
    eq(decideLaunchUpdate(st({ pending: true, crashes: 1, backupPresent: false })), "backup-missing");
  });

  function watchDeps(over: Partial<UpdateRollbackDeps>): { deps: UpdateRollbackDeps; calls: string[]; alerts: string[] } {
    const calls: string[] = [];
    const alerts: string[] = [];
    const deps: UpdateRollbackDeps = {
      isNative: true,
      pendingState: async () => st({ pending: true, crashes: 1, backupPresent: true, version: "2.0.41" }),
      markCleanLaunch: async () => void calls.push("markClean"),
      discardPending: async () => void calls.push("discard"),
      askToRollback: async () => (calls.push("ask"), false),
      rollback: async () => (calls.push("rollback"), "restarting"),
      quitApp: async () => void calls.push("quit"),
      alert: async (t, m) => void alerts.push(`${t}: ${m}`),
      logError: (m) => void calls.push(`log:${m}`),
      ...over,
    };
    return { deps, calls, alerts };
  }

  await check("watch: confirming launch marks clean exactly once, nothing else", async () => {
    const w = watchDeps({});
    eq(await watchUpdateRollbackOnLaunch(w.deps), "confirm-clean");
    eq(w.calls, ["markClean"]);
    eq(w.alerts, []);
  });
  await check("watch: no pending swap -> none, no shell side effects beyond the read", async () => {
    const w = watchDeps({ pendingState: async () => st({}) });
    eq(await watchUpdateRollbackOnLaunch(w.deps), "none");
    eq(w.calls, []);
  });
  await check("watch: crash loop + accept -> rollback armed, quit, backup NOT pre-deleted", async () => {
    const w = watchDeps({
      pendingState: async () => st({ pending: true, crashes: 3, backupPresent: true, version: "2.0.41" }),
      askToRollback: async (v, c) => {
        eq(v, "2.0.41");
        eq(c, 3);
        return true;
      },
    });
    eq(await watchUpdateRollbackOnLaunch(w.deps), "offer-rollback");
    eq(w.calls, ["rollback", "quit"], "rollback then quit; markClean must not delete the backup first");
  });
  await check("watch: crash loop + decline -> keep version, confirm (backup removed, as dialog said)", async () => {
    const w = watchDeps({
      pendingState: async () => st({ pending: true, crashes: 4, backupPresent: true, version: "2.0.41" }),
    });
    eq(await watchUpdateRollbackOnLaunch(w.deps), "offer-rollback");
    eq(w.calls, ["ask", "markClean"]);
  });
  await check("watch: backup missing -> loud alert, markers discarded, backup never touched by markClean", async () => {
    const w = watchDeps({
      pendingState: async () => st({ pending: true, crashes: 5, backupPresent: false, version: "2.0.41" }),
    });
    eq(await watchUpdateRollbackOnLaunch(w.deps), "backup-missing");
    eq(w.calls, ["discard"]);
    ok(w.alerts.some((a) => a.includes("backup is missing")), `alerts: ${JSON.stringify(w.alerts)}`);
  });
  await check("watch: rollback command fails -> loud alert, no quit, no confirm", async () => {
    const w = watchDeps({
      pendingState: async () => st({ pending: true, crashes: 3, backupPresent: true, version: "2.0.41" }),
      askToRollback: async () => true,
      rollback: async () => {
        throw new Error("backup missing on disk");
      },
    });
    eq(await watchUpdateRollbackOnLaunch(w.deps), "offer-rollback");
    eq(w.calls, []);
    ok(w.alerts.some((a) => a.startsWith("Couldn't Roll Back")), `alerts: ${JSON.stringify(w.alerts)}`);
  });
  await check("watch: state read fails -> unavailable, logged, startup unbroken", async () => {
    const w = watchDeps({
      pendingState: async () => {
        throw new Error("shell gone");
      },
    });
    eq(await watchUpdateRollbackOnLaunch(w.deps), "unavailable");
    ok(w.calls.some((c) => c.startsWith("log:")), `calls: ${JSON.stringify(w.calls)}`);
    ok(!w.calls.includes("markClean") && !w.calls.includes("rollback"), "no side effects after a failed read");
  });
  await check("watch: non-first window -> none, no state read (no stacked dialogs)", async () => {
    let reads = 0;
    const w = watchDeps({
      isFirstWindow: async () => false,
      pendingState: async () => (reads++, st({ pending: true, crashes: 9, backupPresent: true })),
    });
    eq(await watchUpdateRollbackOnLaunch(w.deps), "none");
    eq(reads, 0);
    eq(w.calls, []);
  });
  await check("watch: first-window check throws -> unavailable, logged, nothing touched", async () => {
    const w = watchDeps({
      isFirstWindow: async () => {
        throw new Error("shell gone");
      },
    });
    eq(await watchUpdateRollbackOnLaunch(w.deps), "unavailable");
    ok(w.calls.some((c) => c.startsWith("log:")), `calls: ${JSON.stringify(w.calls)}`);
  });
  await check("watch: non-native -> none without touching the shell", async () => {
    let reads = 0;
    const w = watchDeps({
      isNative: false,
      pendingState: async () => (reads++, st({ pending: true, crashes: 9, backupPresent: true })),
    });
    eq(await watchUpdateRollbackOnLaunch(w.deps), "none");
    eq(reads, 0);
  });

  console.error = origError;
  out(`\n${pass} passed, ${failures.length} failed`);
  if (failures.length > 0) process.exit(1);
}

void main();
