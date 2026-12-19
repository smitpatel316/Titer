/// <reference types="node" />
// Plane32 lane A (seq 764 + 788): wiring pins for the Rust fixes.
// Behaviour is pinned by the Rust unit tests in backup.rs /
// session_gate.rs (bit-flip refusal, corrupt-sidecar prune survival,
// legacy sidecar restore, refusal-log append); these pins fail on the
// pre-fix tree and guard the call sites a Rust unit test cannot see:
// main setup must write the refusal log BEFORE exit(3), and the
// backup sidecar must carry checksum+length written at backup time.
//
//   node --import tsx tests/plane32/backup-session-gate.ts
import { ok } from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const backup = read("src-tauri/src/backup.rs");
const gate = read("src-tauri/src/session_gate.rs");
const main = read("src-tauri/src/main.rs");

const checks: [string, () => void][] = [];
const check = (name: string, fn: () => void) => checks.push([name, fn]);

check("seq764: sidecar carries checksum+length, legacy sidecars default", () => {
  ok(backup.includes("checksum: Option<String>"), "checksum field");
  ok(backup.includes("size_bytes: Option<u64>"), "length field");
  ok(backup.includes("#[serde(default"), "legacy sidecars still parse");
  ok(backup.includes("checksum: Some(snapshot_checksum(bytes))"), "written at backup time");
});

check("seq764: read verifies and corrupt sidecar is never pruned", () => {
  ok(backup.includes("verify_snapshot(&meta, &bytes)?"), "restore path verifies");
  ok(!backup.includes(".unwrap_or(true)"), "corrupt sidecar must not read as stale"); // dot: the fix comment names the old call
  ok(backup.includes("bit_flipped_snapshot_is_refused_and_kept_seq764"), "rust pin present");
  ok(backup.includes("corrupt_sidecar_pair_survives_prune_seq764"), "rust pin present");
});

check("seq788: refusal log written in app data before exit(3), names only", () => {
  ok(gate.includes("session-gate.log"), "dated log file in app data");
  const logAt = main.indexOf("write_refusal_log");
  const exitAt = main.indexOf("app.handle().exit(3)");
  ok(logAt > 0 && exitAt > logAt, "log write precedes exit(3) in main setup");
  // Sweep 144: the old assertion was vacuous (the "never values"
  // comment made the right side always true). Pin the mechanism: the
  // log line takes marker NAMES, and no env value is read for logging.
  ok(gate.includes("ssh_markers_present: &[&str]"), "log takes marker names only");
  ok(!gate.includes('env::var("SSH_'), "marker values are never read for the log");
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.error(`FAIL - ${name}: ${(e as Error).message}`); }
}
if (failed) process.exit(1);
console.log(`plane32 backup-session-gate: ${checks.length} checks passed`);
