/// <reference types="node" />
// Sweep-137 updater/Rust-lane pins:
//  L1 plugin-host-view stale loadError cleared on reopen/success (source).
//  L2 release-verify: a forced offer (previous below minVersion) is an
//     offer, not a failed cut (logic).
//  L3 release-verify: release-notes/Intel links match exactly, not by
//     version prefix (v2.7.4 must not pass on a v2.7.40 tag) (logic).
//  L4 manifest verifier: half-present flat pair and swapped per-arch
//     naming FAIL even when every signature verifies (logic, spawned
//     like tests/sweep136/plugins.ts with an ephemeral key).
//  L5/L6 updater.rs parse parity (opaque unselected entries, explicit
//     nulls malformed, web-client version shape) — behaviour in the
//     Rust unit tests; needles pinned here.
//  L7 mac-gate: dirty tracked worktree stops the gate; an occupied
//     :1420 refuses the GUI leg instead of verdicting a foreign
//     frontend (source — shell gate, not runnable headless).
//  L8 sbs harness: run-name/display validation, fail-closed display
//     env on every failure, launch kills prior app + re-hashes the
//     staged binary, stop unsets DISPLAY/XAUTHORITY (source).
//  L9 marketplace update failure restore drops grants and never
//     overwrites a concurrently installed record (logic + source).
//  L10 signing-ceremony doc: legacy zip is single-arch, flat
//     signatures named, flat-pair/naming coverage stated (source).
// Standalone: node --import tsx tests/sweep137/updater-rust.ts
import { deepStrictEqual, ok } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ChannelManifest } from "../../src/lib/channel";
import { verifySiteCards, verifyUpdatePath } from "../../src/lib/release-verify";
import { MarketplaceStore, MARKETPLACE_INSTALLED_KEY } from "../../src/marketplace/store";
import { createMemoryStorage } from "../../src/marketplace/storage";
import type { PluginLoaderPort, PluginRecord } from "../../src/marketplace/loader-port";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string): string => readFileSync(resolve(root, rel), "utf8");

await pin("L1 loadError cleared on reopen and on successful load (source)", () => {
  const src = read("src/plugins/plugin-host-view.tsx");
  ok(
    (src.match(/setLoadError\(null\)/g) ?? []).length >= 2,
    "loadError reset both when the panel opens and when the store loads",
  );
  ok(
    src.indexOf("setLoadError(null)") < src.indexOf("getMarketplaceStore()"),
    "the reset precedes the retry it unblocks (seq 518)",
  );
});

await pin("L2 verifyUpdatePath: forced offer below minVersion passes", () => {
  const manifest = {
    version: "2.7.5",
    startup: {
      enabled: true,
      platforms: {
        mac: { latestVersion: "2.7.5", minVersion: "2.7.4" },
        linux: { latestVersion: "2.7.5", minVersion: "0.0.0" },
      },
    },
  } as unknown as ChannelManifest;
  deepStrictEqual(
    verifyUpdatePath(manifest, { version: "2.7.5", previousVersion: "2.7.3" }),
    [],
    "previous below the floor is forced to the cut, not unoffered",
  );
  deepStrictEqual(
    verifyUpdatePath(manifest, { version: "2.7.5", previousVersion: "2.7.4" }),
    [],
    "previous at the floor is offered optionally",
  );
});

await pin("L3 verifySiteCards: v2.7.40 notes tag does not vouch for v2.7.4", () => {
  const card = (label: string, file: string) =>
    `<article class="download-card"><h3>${label}</h3>` +
    `<a href="https://github.com/smitpatel316/Titer/releases/download/v2.7.4/${file}">Download</a></article>`;
  const html =
    `<section id="download"><p class="section-intro">Version 2.7.4 · ` +
    `<a href="https://github.com/smitpatel316/Titer/releases/tag/v2.7.40">Release notes</a></p>` +
    card("Mac", "Titer-2.7.4-aarch64.dmg") +
    card("Windows", "Titer-2.7.4-windows-x64.exe") +
    card("Linux", "Titer-2.7.4-linux.AppImage") +
    `</section>`;
  const issues = verifySiteCards(html, { version: "2.7.4" });
  ok(
    issues.some((i) => i.includes("release-notes link")),
    `prefix tag must be reported: ${JSON.stringify(issues)}`,
  );
  const exact = html.replace("/tag/v2.7.40", "/tag/v2.7.4");
  deepStrictEqual(verifySiteCards(exact, { version: "2.7.4" }), [], "exact tag passes");
});

// ── L4: verifier coverage/naming (ephemeral key, discarded) ──────────
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const EPHEMERAL_PUB_B64 = (publicKey.export({ format: "der", type: "spki" }) as Buffer)
  .subarray(-32)
  .toString("base64");
function signedAsset(label: "arm64" | "x64" | "legacy", name: string, shaChar: string, size: number) {
  const asset = {
    url: `https://titer.smitpatel.net/downloads/${name}`,
    sha256: shaChar.repeat(64),
    size,
  };
  const payload = ["TiterUpdate1", "9.9.9", label, asset.url, asset.sha256, String(size)].join("\n");
  return { ...asset, signature: sign(null, Buffer.from(payload, "utf8"), privateKey).toString("base64") };
}
const ARM = signedAsset("arm64", "Titer-9.9.9-arm64.zip", "a", 111);
const X64 = signedAsset("x64", "Titer-9.9.9-x64.zip", "b", 222);
const LEGACY = signedAsset("legacy", "Titer-9.9.9.zip", "c", 333);
const tmp = mkdtempSync(join(tmpdir(), "titer-sweep137-updater-"));
let fileSeq = 0;
function runVerifier(manifest: unknown): { status: number; out: string } {
  const path = join(tmp, `m${fileSeq++}.json`);
  writeFileSync(path, JSON.stringify(manifest, null, 1) + "\n");
  const r = spawnSync(
    process.execPath,
    [join(root, "scripts", "verify-manifest-signature.mjs"), path, "--pubkey-b64", EPHEMERAL_PUB_B64],
    { encoding: "utf8" },
  );
  return { status: r.status ?? -1, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

await pin("L4 verifier: half-present flat pair FAILs despite valid signatures", () => {
  const armOnly = runVerifier({ version: "9.9.9", update: LEGACY, updateArm64: ARM });
  deepStrictEqual(armOnly.status, 1, `arm-only flat pair must fail:\n${armOnly.out}`);
  ok(armOnly.out.includes("flat per-arch pair is incomplete"), "failure names the flat pair");
  const x64Only = runVerifier({ version: "9.9.9", update: LEGACY, updateX64: X64 });
  deepStrictEqual(x64Only.status, 1, `x64-only flat pair must fail:\n${x64Only.out}`);
  const complete = runVerifier({ version: "9.9.9", update: LEGACY, updateArm64: ARM, updateX64: X64 });
  deepStrictEqual(complete.status, 0, `complete flat pair passes:\n${complete.out}`);
});

await pin("L4 verifier: swapped per-arch naming FAILs despite valid signatures", () => {
  const swappedArm = signedAsset("arm64", "Titer-9.9.9-x64.zip", "a", 111);
  const swappedX64 = signedAsset("x64", "Titer-9.9.9.zip", "b", 222);
  const r = runVerifier({
    version: "9.9.9",
    update: LEGACY,
    updateByArch: { arm64: swappedArm, x64: swappedX64 },
  });
  deepStrictEqual(r.status, 1, `swapped entries must fail:\n${r.out}`);
  ok(r.out.includes("names an Intel (x64) asset"), "arm64 entry naming Intel is reported");
  ok(r.out.includes("does not name an x64 asset"), "x64 entry not naming x64 is reported");
  const script = read("scripts/verify-manifest-signature.mjs");
  ok(script.includes("../src/lib/channel.ts"), "header default channel.ts path is the real one");
  ok(!script.includes("../../src/lib/channel.ts"), "stale ../../ default path is gone");
});

await pin("L5/L6 updater.rs parse parity pins present (behaviour in cargo tests)", () => {
  const rs = read("src-tauri/src/updater.rs");
  ok(rs.includes("parse_ignores_malformed_unselected_flat_and_legacy_entries"), "opaque-entry cargo pin");
  ok(rs.includes("semver_shape_mirrors_the_web_client"), "version-shape cargo pin");
  ok(rs.includes("fn de_present"), "present-vs-null deserializer");
});

await pin("L7 mac-gate dirty-tree stop + occupied :1420 refusal (source)", () => {
  const sh = read("scripts/mac-gate.sh");
  ok(sh.includes("DIRTY WORKTREE (tracked modifications) — STOP"), "tracked modifications stop the gate");
  ok(sh.includes("git status --porcelain --untracked-files=no"), "untracked gate artifacts stay exempt");
  ok(sh.includes("VITE_PORT_1420_OCCUPIED"), "occupied dev port refuses the GUI leg");
  ok(
    sh.indexOf("VITE_PORT_1420_OCCUPIED") < sh.indexOf('"$WT/node_modules/.bin/vite"'),
    "occupancy is checked before starting vite",
  );
  ok(sh.includes('kill -0 "$VITE_PID"'), "our vite pid must be alive when :1420 answers");
  ok(sh.includes("SMIT_RESTARTED_DURING"), "installed app sampled during the proof wait, not just before/after");
});

await pin("L8 sbs harness validation + fail-closed env + launch guards (source)", () => {
  const sh = read("qa/side-by-side-v1/harness/run-linux-side-by-side.sh");
  ok(sh.includes("run name must be one plain segment"), "run-name path traversal refused");
  ok(sh.includes("display number must be numeric"), "display number validated");
  ok(
    (sh.match(/unset DISPLAY XAUTHORITY/g) ?? []).length >= 5,
    "every display-start failure and sbs_stop unset DISPLAY/XAUTHORITY",
  );
  ok(sh.includes("SBS_BINARY_SHA256"), "staged sha is recorded");
  ok(sh.includes("binary changed since staging"), "launch re-hashes against the staged sha");
  const launch = sh.slice(sh.indexOf("sbs_launch()"), sh.indexOf("sbs_screenshot()"));
  ok(
    launch.indexOf('kill "$SBS_APP_PID"') < launch.indexOf('"$SBS_BINARY" >'),
    "a prior app is killed before relaunching",
  );
  ok(launch.includes('kill -0 "$SBS_APP_PID"'), "an instantly-exiting app is reported, not launched");
});

await pin("L9 update failure restore drops grants, keeps concurrent install", async () => {
  const id = "example.update-restore";
  const record: PluginRecord = {
    manifest: {
      id, name: id, version: "1.0.0", apiVersion: "3.0", author: "Pin",
      license: "MIT", permissions: ["read-table"], entry: "entry.js",
    },
    analyses: [],
    status: "enabled",
    installedAt: "2026-01-01T00:00:00.000Z",
    grantedPermissions: ["read-table"],
    source: { kind: "folder", name: "fx" },
  } as PluginRecord;
  const loader: PluginLoaderPort = {
    loadPluginFromZip: async () => ({ errors: ["unused"] }),
    installPlugin: () => ({ errors: ["unused"] }),
    requestEnable: (r) => ({ ...r, status: "pending-review" as const }),
    confirmEnable: (r, granted) => ({ ...r, status: "enabled" as const, grantedPermissions: [...granted] }),
    disablePlugin: (r) => ({ ...r, status: "disabled" as const, grantedPermissions: [] }),
    rehydrateEnabledPlugin: (r) => r,
    pluginReviewLines: () => [],
  };
  const store = new MarketplaceStore({
    loader,
    storage: createMemoryStorage({ [MARKETPLACE_INSTALLED_KEY]: JSON.stringify([record]) }),
    fetchBytes: async () => new Uint8Array([1, 2, 3]),
    openProjectId: () => "projA",
  });
  const loaded = store.loadIndexFromText(JSON.stringify({
    formatVersion: 1,
    updatedAt: "2026-01-02T00:00:00.000Z",
    listings: [{
      id, name: id, version: "2.0.0", apiVersion: "3.0", author: "Pin", license: "MIT",
      downloadUrl: "https://example.com/panel.zip", sha256: "a".repeat(64),
      versions: [{
        version: "2.0.0", publishedAt: "2026-01-02T00:00:00.000Z", changelog: "x",
        downloadUrl: "https://example.com/panel.zip", sha256: "a".repeat(64),
      }],
    }],
  }));
  ok("index" in loaded, `index loads: ${JSON.stringify(loaded)}`);
  const result = await store.updatePlugin(id, { toVersion: "2.0.0" });
  ok("errors" in result, `hash-mismatched update fails: ${JSON.stringify(result)}`);
  const restored = store.getInstalled(id);
  deepStrictEqual(restored?.status, "disabled", "old record restored disabled");
  deepStrictEqual(restored?.grantedPermissions, [], "grants do not survive the disable/restore");
  const src = read("src/marketplace/store.ts");
  ok(
    src.includes("if (this.installed.get(id) === undefined) {"),
    "restore never overwrites a concurrently installed record",
  );
});

await pin("L10 ceremony doc matches code reality (source)", () => {
  const doc = read("docs/signing-ceremony.md");
  ok(!doc.includes("legacy universal"), "legacy zip is not called universal");
  ok(doc.includes("legacy single-arch"), "legacy zip named single-arch");
  ok(doc.includes("`updateArm64.signature`"), "flat signatures named in Phase 3");
  ok(doc.includes("flat per-arch pair"), "flat-pair coverage stated in Phase 4");
});

rmSync(tmp, { recursive: true, force: true });
console.log(`sweep137 updater-rust: ${passed} pins passed`);
