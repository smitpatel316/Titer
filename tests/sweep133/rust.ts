/// <reference types="node" />
// Sweep-133 Rust-lane pins: secure-delete verification, updater
// clean-vs-register atomicity, plugin-fetch multi-line
// Content-Encoding, chat-tools lockfile claim-by-rename, dialog-gate
// picker FIFO mint-under-lock (+ stale-comment fixes), and the
// flow_transform logicle/arcsinh mirrors of the TS sweep-133 fixes.
// The behaviour lives in Rust unit tests (cargo, at the drain gate);
// these source pins keep the guards and their cargo pins from being
// refactored away silently. Standalone:
//   node --import tsx tests/sweep133/rust.ts
import { ok } from "node:assert/strict";
import { readFileSync } from "node:fs";

let passed = 0;
function pin(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const src = (name: string): string =>
  readFileSync(new URL(`../../src-tauri/src/${name}`, import.meta.url), "utf8");
const sliceBetween = (text: string, start: string, end: string): string => {
  const from = text.indexOf(start);
  ok(from >= 0, `missing anchor: ${start}`);
  const to = text.indexOf(end, from + start.length);
  ok(to > from, `missing end anchor after ${start}: ${end}`);
  return text.slice(from, to);
};

// ── 1. Secure delete: refused delete / unverifiable delete is Err ────
pin("keychain_delete_both propagates refusals, NoEntry is gone", () => {
  const identity = src("identity.rs");
  ok(identity.includes(") -> Result<(), keyring::Error>"), "delete_both returns Result");
  ok(identity.includes("fold_keychain_delete"), "delete outcomes are folded, not swallowed");
  ok(
    identity.includes("keychain_delete_fold_treats_only_no_entry_as_gone"),
    "cargo pin for the fold exists",
  );
  ok(!identity.includes("let _ = entry.delete_credential();"), "no swallowed delete remains");
});
pin("plugin secure delete verifies the secret is gone before Ok", () => {
  const cloud = src("cloud.rs");
  const body = sliceBetween(cloud, "fn delete_after_existence_check", "pub fn plugin_secure_delete");
  ok(body.includes("delete()?;"), "a refused delete propagates");
  ok(body.includes("match load()?"), "the verification re-load propagates a refusal");
  ok(body.includes("still in the OS keychain"), "still-present is an error, not Ok(true)");
  ok(
    cloud.includes("secure_delete_reports_failure_when_delete_cannot_be_verified"),
    "cargo pin for unverifiable delete exists",
  );
  const ai = src("ai.rs");
  ok(ai.includes("hosted API key keychain delete refused"), "hosted-key delete logs a refusal");
});

// ── 2. Updater: in-flight lock held across check + removal ──────────
pin("clean_download_unless_armed holds both locks across the removal", () => {
  const updater = src("updater.rs");
  const body = sliceBetween(
    updater,
    "fn clean_download_unless_armed_with",
    "fn arm_update_helper_if_still_claimed",
  );
  const armedAt = body.indexOf("armed_update_lock()");
  const inFlightAt = body.indexOf("in_flight_downloads_lock()");
  const removeAt = body.indexOf("remove(download_dir)");
  const dropAt = body.indexOf("drop(in_flight)");
  ok(armedAt >= 0 && inFlightAt > armedAt, "claim lock, then in-flight lock (lock order)");
  ok(removeAt > inFlightAt, "removal runs while the in-flight lock is held");
  ok(dropAt > removeAt, "in-flight lock drops only after the removal");
  ok(
    updater.includes("clean_download_holds_the_in_flight_lock_across_removal"),
    "cargo pin for the held lock exists",
  );
});

// ── 3. Plugin fetch: every Content-Encoding field line is checked ───
pin("plugin fetch checks all Content-Encoding field lines", () => {
  const pluginFetch = src("plugin_fetch.rs");
  ok(
    pluginFetch.includes("get_all(reqwest::header::CONTENT_ENCODING)"),
    "get_all, not first-line get",
  );
  ok(
    !pluginFetch.includes("headers().get(reqwest::header::CONTENT_ENCODING)"),
    "the first-line-only check is gone",
  );
  ok(
    pluginFetch.includes("multiple_content_encoding_field_lines_are_all_checked"),
    "cargo pin for identity+gzip field lines exists",
  );
});

// ── 4. Chat-tools lockfile: claim-by-rename release/restore ─────────
pin("chat-tools lockfile Drop claims by rename, never read-compare-remove", () => {
  const tools = src("ai_chat_tools.rs");
  ok(tools.includes("fn release_chat_tools_lockfile"), "claim-by-rename release exists");
  ok(tools.includes("fn restore_chat_tools_lock_claim"), "restore waits out a third holder");
  ok(tools.includes("fn remove_chat_tools_lock_claim"), "claim files are cleaned on every path");
  const drop = sliceBetween(tools, "impl Drop for ChatToolsFileLock", "/// Parse a persisted record");
  ok(drop.includes("release_chat_tools_lockfile(&self.path, &self.token, false)"), "Drop claims first");
  ok(!drop.includes("read_to_string(&self.path)"), "the TOCTOU read-compare-remove is gone");
  ok(
    tools.includes("chat_tools_file_lock_drop_claims_by_rename_and_restores_a_foreign_lockfile"),
    "cargo pin for foreign-lockfile restore exists",
  );
  ok(
    tools.includes("chat_tools_lock_claim_restore_waits_out_a_third_holder"),
    "cargo pin for the steal-restore gap exists",
  );
});

// ── 5. Dialog gate: picker mint + presenter + enqueue under the lock ─
pin("enqueue_picker mints and enqueues atomically under the gate lock", () => {
  const gate = src("dialog_gate.rs");
  const body = sliceBetween(gate, "pub(crate) fn enqueue_picker", "pub(crate) fn forget_window");
  const lockAt = body.indexOf("let mut inner = self.lock();");
  const mintAt = body.indexOf("let id = self.fresh_id();");
  const factoryAt = body.indexOf("let present = make_presenter(id);");
  const queueAt = body.indexOf("inner.queue.push_back(Queued::Picker");
  ok(lockAt >= 0 && mintAt > lockAt, "id minted under the lock");
  ok(factoryAt > mintAt && queueAt > factoryAt, "presenter built and enqueued under the same hold");
  ok(
    gate.includes("enqueue_picker_mints_and_enqueues_atomically_under_the_lock"),
    "cargo pin for the FIFO inversion exists",
  );
});
pin("dialog-gate stale comments are fixed", () => {
  const gate = src("dialog_gate.rs");
  ok(!gate.includes("the\n    /// shared tail of it"), "begin() is not begin_wait's shared tail");
  ok(gate.includes("Test-only immediate form"), "begin() documented as test-only");
  ok(!gate.includes("The three tests above"), "the Round-16 header count is corrected");
  ok(gate.includes("The five tests"), "five survivor-race tests named");
});

// ── 6. Flow transform mirrors: logicle coeffs + arcsinh log domain ──
pin("logicle resolve finite-checks every solved coefficient", () => {
  const flow = src("flow_transform.rs");
  ok(flow.includes("!coeffs.c.is_finite()"), "c = ca·a overflow is refused, not just a");
  ok(flow.includes("every solved logicle coefficient positive/finite"), "refusal names coefficients");
  ok(
    flow.includes("sweep133_logicle_coefficient_overflow_rejected"),
    "cargo pin for T=1e308 W=0.35 M=0.7 exists",
  );
});
pin("arcsinh apply/invert evaluate in the log domain past overflow", () => {
  const flow = src("flow_transform.rs");
  ok(flow.includes("fn log_sinh"), "log(sinh) helper mirrors the TS form");
  ok(flow.includes("fn asinh_from_log_abs"), "asinh-from-log helper mirrors the TS form");
  ok(
    flow.includes("let ratio = x / t.t;") && flow.includes("let arg = ratio * sinh_m;"),
    "divide before multiplying (sweep135 named-ratio, sweep136 sinh_m factor)",
  );
  // Sweep 137: the gate275 form-following update left sinh_m itself
  // unpinned — a wrong factor definition, or losing the inverse /
  // log-domain legs, passed this source pin. Pin both definitions
  // (apply + invert) and the subnormal/log-domain routes by name.
  ok(
    flow.split("let sinh_m = (t.m * LN10).sinh();").length - 1 >= 2,
    "sinh_m is (M·ln10).sinh() in both apply and invert",
  );
  ok(flow.includes("let ratio = sinh_p / sinh_m;"), "inverse divides by the same sinh_m factor");
  ok(
    flow.includes("log_sinh_from_log_abs(delta.abs().ln()") && flow.includes("log_sinh_m_ln10(t.m)"),
    "subnormal inverse stays in the log domain (no quantised p)",
  );
  ok(!flow.includes("(x * (t.m * LN10).sinh()) / t.t"), "multiply-before-divide is gone");
  ok(flow.includes("pub fn invert_transform_value"), "the TS inverse is mirrored");
  ok(
    flow.includes("sweep133_arcsinh_log_domain_anchors_stay_finite"),
    "cargo pin for T=1e308 apply/invert anchors exists",
  );
});

console.log(`sweep133/rust: ${passed} pins passed`);
