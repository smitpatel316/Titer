// Lane A (Round 19) pins for the CodeRabbit #185 review fixes that are
// drivable from TypeScript: canonical signature encoding (#8), the
// rollback watch's own first-window token (#10), and commit-gated
// clean-launch confirmation (#11), plus source pins for the shell-side
// halves the cargo tests drive directly (probation-record guard,
// rollback marker check + shared armed claim, test-only parser
// wrappers). Every check here FAILS on the pre-fix head (238191d9
// rebased) and passes on this rebased head — proven both ways in a
// detached worktree at the base SHA.
//
// Run: node --import tsx tests/plane19/laneA19-cr185.ts
import { readFileSync } from "node:fs";
import { createPublicKey, verify } from "node:crypto";
import {
  assetForArch,
  fetchChannelManifest,
  verifyAssetSignature,
  type ChannelManifest,
} from "../../src/lib/channel";

const out = (s: string) => process.stdout.write(s + "\n");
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
  if (actual !== expected) throw new Error(`${what}: got ${String(actual)}, want ${String(expected)}`);
}
function ok(cond: boolean, what: string): void {
  if (!cond) throw new Error(what);
}
const src = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

// Shared TEST vector (same test-only vector as plane6/gate185; the
// private half signs nothing real and is not in this repo).
const SHA_A = "a".repeat(64);
const TEST_PUBKEY_B64 = "ENwNg4u4my2FEW1QbOpqBEyn30/8bVFEfi3ljSGWehU=";
const TEST_SIG_B64 =
  "8XojJDlXwlZZT3SE713a36CX+JzY61XYyTMZif2/Cleyqvmh//0E34c3FMlS93Ol8nXBwrKs7fM3NHWLssQJCQ==";
const ASSET_ARM = {
  url: "https://titer.smitpatel.net/downloads/Titer-2.0.41-arm64.zip",
  sha256: SHA_A,
  size: 137190059,
};
function nodeVerify(payload: string, sigB64: string, pubB64: string): Promise<boolean> {
  const der = Buffer.concat([
    Buffer.from("302a300506032b6570032100", "hex"),
    Buffer.from(pubB64, "base64"),
  ]);
  const key = createPublicKey({ key: der, format: "der", type: "spki" });
  return Promise.resolve(verify(null, Buffer.from(payload), key, Buffer.from(sigB64, "base64")));
}
const manifestWith = (signature: string): ChannelManifest =>
  JSON.parse(
    JSON.stringify({ version: "2.0.41", updateByArch: { arm64: { ...ASSET_ARM, signature } } }),
  ) as ChannelManifest;

async function main(): Promise<void> {
  // #8 canonical padding: the same signed fixture verifies padded and
  // is malformed unpadded — in BOTH layers (the shell STANDARD decoder
  // has always refused unpadded; atob alone used to accept it here).
  await check("sig: canonical padded fixture verifies ok", async () => {
    const manifest = manifestWith(TEST_SIG_B64);
    const selection = assetForArch(manifest, "arm64");
    ok(selection !== null, "arm64 selection missing");
    const verdict = await verifyAssetSignature(manifest, selection!, {
      publicKeyB64: TEST_PUBKEY_B64,
      verify: nodeVerify,
    });
    eq(verdict, "ok", "padded verdict");
  });
  await check("sig: padding-stripped signature is malformed, not ok", async () => {
    const stripped = TEST_SIG_B64.replace(/==$/, "");
    const manifest = manifestWith(stripped);
    const selection = assetForArch(manifest, "arm64");
    ok(selection !== null, "arm64 selection missing");
    const verdict = await verifyAssetSignature(manifest, selection!, {
      publicKeyB64: TEST_PUBKEY_B64,
      verify: nodeVerify,
    });
    eq(verdict, "malformed", "unpadded verdict");
  });
  await check("sig: manifest carrying an unpadded signature is rejected loud", async () => {
    const stripped = TEST_SIG_B64.replace(/==$/, "");
    store.clear();
    const manifest = await fetchChannelManifest(async () =>
      JSON.stringify({ version: "2.0.41", updateByArch: { arm64: { ...ASSET_ARM, signature: stripped } } }),
    );
    eq(manifest, null, "unpadded-signature manifest");
    const padded = await fetchChannelManifest(async () =>
      JSON.stringify({ version: "2.0.41", updateByArch: { arm64: { ...ASSET_ARM, signature: TEST_SIG_B64 } } }),
    );
    ok(padded !== null, "padded-signature manifest must parse");
  });

  // #10 independent first-window token (source pins: the default deps
  // are not exported, and the token itself is shell state).
  await check("watch: rollback default uses its OWN first-window call", () => {
    const text = src("src/lib/update-rollback.ts");
    ok(text.includes("isFirstWindow: firstLaunchCheckForRollback"), "watcher default still shares the daily check's token");
    ok(!text.includes("isFirstWindow: firstLaunchCheck,"), "watcher default still binds firstLaunchCheck");
    ok(src("src/native.ts").includes('"first_launch_check_for_rollback"'), "native wrapper for the rollback token missing");
    const mainRs = src("src-tauri/src/main.rs");
    ok(mainRs.includes("fn first_launch_check_for_rollback"), "shell rollback token command missing");
    ok(mainRs.includes("first_launch_check_for_rollback,"), "shell rollback token not registered as a command");
  });

  // #11 commit gating (source pin: a real render-failure drive needs a
  // webview; the cargo/plane6 suites cover the watcher behavior).
  await check("mount: initial render is flushed before mount() resolves", () => {
    const text = src("src/main.tsx");
    ok(text.includes('import { flushSync } from "react-dom";'), "flushSync import missing");
    ok(text.includes("flushSync(() => {"), "render is not commit-gated by flushSync");
  });

  // Shell-side halves (cargo tests drive these behaviorally; these
  // pins keep the TS gate honest when cargo is not run).
  await check("shell: probation recorded before launch; rollback claim + marker check present", () => {
    const text = src("src-tauri/src/updater.rs");
    ok(text.includes("if ! rm -f {counter} || ! printf"), "swap helper does not guard the probation writes");
    ok(text.includes("if [ ! -f {marker} ]; then rm -rf {stage}; exit 0; fi"), "rollback helper has no cancelled-quit marker check");
    ok(text.includes("fn claim_armed_rollback"), "rollback does not claim the armed slot");
    ok(text.includes("#[cfg(test)]\nfn parse_channel_manifest(text"), "parser wrapper is not test-only");
  });

  out(`\nlaneA19/cr185: ${pass} passed, ${failures.length} failed`);
  if (failures.length > 0) process.exit(1);
}

void main();
