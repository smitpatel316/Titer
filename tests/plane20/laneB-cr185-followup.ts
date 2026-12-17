// Round 20 Lane B pins for the two CodeRabbit follow-ups on #185
// that were NOT marked addressed on head 1f053e57:
//  - main.tsx (discussion_r4952024806 thread): React 19 reports an
//    uncaught initial-render error via the root's onUncaughtError
//    instead of rethrowing it, even under flushSync — so the
//    flushSync-only gate could still resolve mount() after a failed
//    first render and let the rollback watcher confirm clean launch
//    over a tree that never committed (discarding the backup).
//    Pin: the root captures onUncaughtError and mount() rethrows it
//    after the flush and before resolving, so the watcher (started
//    only from mount().then) never confirms on a failed render.
//  - channel.ts Ventura thread: a signed asset reaches verification
//    even while REQUIRE_MANIFEST_SIGNATURE=false. macOS 13.3 WebKit
//    has no Ed25519 WebCrypto, so verification is unavailable there
//    — pinned SAFE direction only: an unavailable verifier yields
//    "unverifiable" (refuses install, offers manual download),
//    never "ok". The supported-verifier fallback itself is the
//    held flip-blocker (see REQUIRE pins: false in both layers
//    until the signed publish is verified live).
//
// Run: node --import tsx tests/plane20/laneB-cr185-followup.ts
// FAILS on base a5307ccc (no flushSync/onUncaughtError gate, no
// signature policy in channel.ts), PASSES on this head — proven
// both ways in detached worktrees at each SHA.
import { readFileSync } from "node:fs";
import {
  assetForArch,
  signatureVerdictAllowsInstall,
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

const SHA_A = "a".repeat(64);
const TEST_PUBKEY_B64 = "ENwNg4u4my2FEW1QbOpqBEyn30/8bVFEfi3ljSGWehU=";
const TEST_SIG_B64 =
  "8XojJDlXwlZZT3SE713a36CX+JzY61XYyTMZif2/Cleyqvmh//0E34c3FMlS93Ol8nXBwrKs7fM3NHWLssQJCQ==";
const manifestWith = (signature?: string): ChannelManifest =>
  JSON.parse(
    JSON.stringify({
      version: "2.0.41",
      updateByArch: {
        arm64: {
          url: "https://titer.smitpatel.net/downloads/Titer-2.0.41-arm64.zip",
          sha256: SHA_A,
          size: 137190059,
          ...(signature === undefined ? {} : { signature }),
        },
      },
    }),
  ) as ChannelManifest;

async function main(): Promise<void> {
  // React 19 root-error gate (source pins: a real render-failure
  // drive needs a webview; ordering pins prove mount() cannot
  // resolve — and so cannot start the watcher — after one).
  await check("mount: root onUncaughtError is captured during the initial flush", () => {
    const text = src("src/main.tsx");
    ok(text.includes("flushSync(() => {"), "flushSync gate missing");
    ok(text.includes("onUncaughtError: (error) =>"), "root onUncaughtError handler missing");
    ok(text.includes("initialRenderError ??= error;"), "uncaught render error is not captured");
  });
  await check("mount: a captured initial-render error rejects mount() before it resolves", () => {
    const text = src("src/main.tsx");
    const flushAt = text.indexOf("flushSync(() => {");
    const throwAt = text.indexOf("if (initialRenderError !== null)");
    const coldStartAt = text.indexOf("noteColdStartInteractive();");
    ok(flushAt >= 0 && throwAt > flushAt, "render-error rethrow is not after the flush");
    ok(coldStartAt > throwAt, "mount() can still resolve (cold-start note) after a failed render");
    ok(
      text.includes("throw initialRenderError instanceof Error"),
      "captured render error is not rethrown",
    );
  });
  await check("mount: rollback watcher starts only after mount() resolves", () => {
    const text = src("src/main.tsx");
    const thenAt = text.indexOf("void mount().then(() => {");
    const watchAt = text.indexOf("watchUpdateRollbackOnLaunch()");
    ok(thenAt >= 0 && watchAt > thenAt, "watcher is not gated on mount() resolution");
  });

  // Ventura safe direction (behavioral, injected verifier): when
  // WebCrypto Ed25519 is unavailable the verdict refuses install —
  // a signed asset is never waved through just because this
  // WebKit cannot check it.
  await check("sig: unavailable verifier (Ventura-class) refuses, never ok", async () => {
    const manifest = manifestWith(TEST_SIG_B64);
    const selection = assetForArch(manifest, "arm64");
    ok(selection !== null, "arm64 selection missing");
    const verdict = await verifyAssetSignature(manifest, selection!, {
      publicKeyB64: TEST_PUBKEY_B64,
      verify: () => Promise.reject(new Error("Ed25519 unsupported in this WebKit")),
    });
    eq(verdict, "unverifiable", "unavailable-verifier verdict");
    eq(signatureVerdictAllowsInstall(verdict), false, "unverifiable must refuse install");
  });
  await check("sig: unsigned asset still installs in the compat window (REQUIRE=false)", async () => {
    const manifest = manifestWith(undefined);
    const selection = assetForArch(manifest, "arm64");
    ok(selection !== null, "arm64 selection missing");
    const verdict = await verifyAssetSignature(manifest, selection!, {
      publicKeyB64: TEST_PUBKEY_B64,
    });
    eq(verdict, "absent-compat", "unsigned verdict in compat window");
    eq(signatureVerdictAllowsInstall(verdict), true, "compat window must remain installable");
  });

  // Flip gate, pinned both layers: REQUIRE stays false until the
  // signed publish ships the pinned key and verifies live.
  await check("sig: REQUIRE_MANIFEST_SIGNATURE is false in both layers", () => {
    ok(
      src("src/lib/channel.ts").includes("export const REQUIRE_MANIFEST_SIGNATURE = false;"),
      "TS REQUIRE_MANIFEST_SIGNATURE is not false",
    );
    ok(
      src("src-tauri/src/updater.rs").includes("const REQUIRE_MANIFEST_SIGNATURE: bool = false;"),
      "Rust REQUIRE_MANIFEST_SIGNATURE is not false",
    );
  });

  out(`\nplane20/laneB-cr185-followup: ${pass} passed, ${failures.length} failed`);
  if (failures.length > 0) process.exit(1);
}

void main();
