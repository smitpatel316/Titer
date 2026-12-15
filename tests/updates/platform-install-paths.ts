/// <reference types="node" />
// Lane L5 pins (update/platform-install-paths): per-platform install paths
// and update-dialog accuracy.
//
// Facts this lane verified against the shipped 2.0.41 release assets:
// - macOS consumes the channel zip (Titer-<v>.zip, a ditto zip of the .app)
//   for in-place updates; the DMGs are the manual path. The shipped zip's
//   binary is arm64-only (Mach-O arm64, non-fat — checked by downloading
//   the public asset and running `lipo -info`).
// - Windows ships an unsigned NSIS exe (tauri.conf bundle targets include
//   "nsis"; no windows config, so Tauri's default per-user CurrentUser
//   install mode applies). There is no in-place update: the dialog's
//   Update Now opens the releases page.
// - Linux ships an AppImage. There is no in-place update either; a fresh
//   download is not executable until `chmod +x`, and FUSE absence is worked
//   around with --appimage-extract-and-run (README already says so).
//
// Pins:
// 1. Manual-update instructions are platform-specific. Pre-fix FAIL: the
//    one text served every platform ("replace Titer in your Applications
//    folder") — meaningless on Windows and Linux, and silent on the
//    SmartScreen (unsigned exe) and chmod +x (AppImage) steps those users
//    must perform by hand.
// 2. decideUpdate reads the WINDOWS platform block for a Windows caller.
//    Pre-fix FAIL: the decision took only an `isMac` boolean, so every
//    non-Mac caller (Windows included) was judged against the LINUX
//    block's latestVersion/minVersion. The live manifest today carries
//    only mac/linux blocks with mirroring values, so this bites the day
//    the blocks diverge (a Linux-only floor raise would force-quit
//    Windows users whose only path is a manual download).
// 3. PINNED (characterization, green on base and head): the decision
//    layer still has no architecture dimension — any Mac is offered the
//    single channel zip. Per-arch assets need a manifest-schema and
//    release-pipeline change (production channel files, out of this
//    lane). The bricking half is fixed in the shell instead: apply
//    refuses a bundle whose Mach-O lacks this Mac's architecture before
//    anything is swapped (Rust pin in src-tauri/src/updater.rs).
//
// Run: `node --import tsx tests/updates/platform-install-paths.ts`
import { ok, strictEqual, deepStrictEqual } from "node:assert/strict";
import { manualUpdateInstructions } from "../../src/native";
import { decideUpdate, latestManifestVersion, type ChannelManifest } from "../../src/lib/channel";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};

check("windows instructions name the exe installer and SmartScreen, not Applications", () => {
  const text = manualUpdateInstructions("windows");
  ok(text.includes(".exe"), text);
  ok(text.includes("SmartScreen"), text);
  ok(text.includes("Run anyway"), text);
  ok(!text.includes("Applications folder"), text);
});

check("linux instructions name the AppImage and chmod +x, not Applications", () => {
  const text = manualUpdateInstructions("linux");
  ok(text.includes("AppImage"), text);
  ok(text.includes("chmod +x"), text);
  ok(!text.includes("Applications folder"), text);
});

check("macos instructions keep the Applications folder replacement", () => {
  const text = manualUpdateInstructions("macos");
  ok(text.includes("Applications folder"), text);
  ok(!text.includes("SmartScreen"), text);
  ok(!text.includes("chmod +x"), text);
});

const divergent: ChannelManifest = {
  version: "3.0.0",
  update: {
    url: "https://titer.smitpatel.net/downloads/Titer-3.0.0.zip",
    sha256: "b04cbff806def5a34b2304ff2a5b6c5a76228366f7582be9959721d0e3af7875",
    size: 137190059,
  },
  startup: {
    schema: 1,
    enabled: true,
    platforms: {
      mac: { latestVersion: "3.0.0", minVersion: "0.0.0" },
      linux: { latestVersion: "3.0.0", minVersion: "2.9.0" },
      windows: { latestVersion: "3.1.0", minVersion: "0.0.0" },
    },
  },
};

check("decideUpdate judges a windows caller by the windows block, not linux", () => {
  // Linux floor is 2.9.0: a 2.0.0 Linux install is forced. The same
  // version on Windows (floor 0.0.0) is merely offered 3.1.0.
  deepStrictEqual(decideUpdate("2.0.0", divergent, false, "windows"), { kind: "optional", version: "3.1.0" });
  deepStrictEqual(decideUpdate("2.0.0", divergent, false, "linux"), { kind: "forced", version: "3.0.0" });
  deepStrictEqual(decideUpdate("2.0.0", divergent, true, "macos"), { kind: "optional", version: "3.0.0" });
});

check("latestManifestVersion selects per platform; legacy boolean calls keep linux/mac", () => {
  strictEqual(latestManifestVersion(divergent, false, "windows"), "3.1.0");
  strictEqual(latestManifestVersion(divergent, false, "linux"), "3.0.0");
  strictEqual(latestManifestVersion(divergent, true, "macos"), "3.0.0");
  // Compatibility: existing 2-arg/boolean callers (checks.ts pins,
  // release-verify) keep the pre-fix mac/linux behaviour.
  strictEqual(latestManifestVersion(divergent, false), "3.0.0");
  strictEqual(latestManifestVersion(divergent, true), "3.0.0");
  deepStrictEqual(decideUpdate("2.0.0", divergent, false), { kind: "forced", version: "3.0.0" });
});

check("PINNED: decision layer has no arch dimension (single zip offered to every Mac)", () => {
  // Characterization of the remaining L5 finding: with the single
  // arm64 zip as the only asset, an Intel Mac is still *offered* the
  // update; the shell-side arch guard (updater.rs) is what stops the
  // swap. Flip this pin when the manifest gains per-arch assets.
  deepStrictEqual(decideUpdate("2.0.32", divergent, true), { kind: "optional", version: "3.0.0" });
});

console.log(`platform-install-paths: ${passed} checks passed`);
