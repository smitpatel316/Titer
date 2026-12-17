/// <reference types="node" />
// Sweep-134 updater/Rust-lane pins: translated-arch selection,
// flat-only wrong-arch offers, release-verify per-arch coverage,
// pre-registration window, rollback-claim wording, probation marker
// removal failures, Windows console duplicate-failure classification.
// Behaviour lives in Rust unit tests / the drain gate; these source
// pins keep the guards from being refactored away silently.
// Standalone: node --import tsx tests/sweep134/updater-rust.ts
import { ok } from "node:assert/strict";
import { readFileSync } from "node:fs";

let passed = 0;
function pin(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const read = (rel: string): string => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const updater = read("src-tauri/src/updater.rs");
const cli = read("src-tauri/src/cli.rs");
const updates = read("src/updates.ts");
const releaseVerify = read("src/lib/release-verify.ts");

pin("translated x86_64 selects arm64 (arch_label_for)", () => {
  ok(updater.includes("arch_label_for(std::env::consts::ARCH, running_translated())"));
  ok(updater.includes('"x86_64" if translated => "arm64"'));
  ok(updater.includes("arch_label_for_maps_translated_x86_64_to_arm64"), "cargo pin exists");
});

pin("flat-only wrong-arch manifest is not an installable offer", () => {
  ok(!updates.includes("const flatInstallable"), "existence-check offer removed");
  ok(!updates.includes("manifest.updateArm64 ?? manifest.updateX64"), "no other-arch existence guard");
  ok(updates.includes("selection?.asset ??"), "selection-first asset guard");
  ok(updates.includes("manifest.updateX64 !== undefined"), "both-flat fallback only");
});

pin("release-verify checks updateByArch entries and signature shape", () => {
  ok(releaseVerify.includes('checkAsset(issues, "updateByArch.arm64"'));
  ok(releaseVerify.includes('checkAsset(issues, "updateByArch.x64"'));
  ok(releaseVerify.includes("asset signature is malformed"));
});

pin("apply registers in-flight before the asset shape checks", () => {
  const registerAt = updater.indexOf("let _in_flight = register_in_flight_download(download_dir_early);");
  const isFileAt = updater.indexOf("if !asset.is_file()", registerAt);
  ok(registerAt >= 0 && isFileAt > registerAt, "registration precedes is_file/shape checks");
});

pin("rollback claim is worded as a rollback on both sides", () => {
  ok(updater.includes("armed_claim_refusal(helper_started, rollback)"));
  ok(updater.includes("armed_claim_refusal_words_rollback_as_rollback"), "cargo pin exists");
  ok(updates.includes('detail.includes("rollback is already under way")'));
  ok(updates.includes("Rollback Already Under Way"));
});

pin("probation marker removal failures propagate", () => {
  ok(updater.includes("remove_marker(&pending_marker_path(bundle))?;"));
  ok(updater.includes("remove_marker_propagates_failures_and_tolerates_missing"), "cargo pin exists");
  ok(!updater.includes("let _ = std::fs::remove_file(pending_marker_path(bundle));"));
});

pin("windows console: duplicate failure is not a missing stream", () => {
  ok(cli.includes("inherited_valid"));
  ok(cli.includes("let output_missing = !inherited_valid[1] || !inherited_valid[2];"));
  ok(!cli.includes("let output_missing = saved[1].is_none()"));
});

console.log(`sweep134 updater-rust: ${passed} pins passed`);
