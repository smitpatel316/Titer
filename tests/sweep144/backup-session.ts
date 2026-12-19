/// <reference types="node" />
// Sweep 144 pins (backup/session): window 87ad73cb..fd4c2e1f.
// Behaviour is pinned by the Rust unit tests in backup.rs /
// session_gate.rs (corrupt-or-missing sidecar refuses unverified
// restore, truncated snapshot not offered, corrupt orphan sidecar
// pruned, refusal log capped); these pins guard the wiring.
// Run: node --import tsx tests/sweep144/backup-session.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
function test(name: string, fn: () => void) { fn(); passed++; console.log(`ok   ${name}`); }

test("read_backup refuses unverified bytes when the sidecar is corrupt/missing", () => {
  const backup = read("src-tauri/src/backup.rs");
  assert.ok(backup.includes("refusing to restore unverified data"));
  assert.ok(backup.includes("corrupt_or_missing_sidecar_refuses_unverified_restore_sweep144"));
});

test("truncated snapshot is not offered; corrupt orphan sidecar is pruned", () => {
  const backup = read("src-tauri/src/backup.rs");
  assert.ok(backup.includes("fn snapshot_size_matches"));
  assert.ok(backup.includes("truncated_snapshot_is_not_offered_sweep144"));
  assert.ok(backup.includes("corrupt_orphan_sidecar_is_pruned_sweep144"));
});

test("refusal log is capped", () => {
  const gate = read("src-tauri/src/session_gate.rs");
  assert.ok(gate.includes("REFUSAL_LOG_MAX_BYTES"));
  assert.ok(gate.includes("refusal_log_is_capped_sweep144"));
});

test("restore caller keeps a verification-refused backup (CodeRabbit #431)", () => {
  const doc = read("src/store/use-document.ts");
  const refusal = doc.indexOf('String(err).includes("kept for inspection")');
  assert.ok(refusal > 0, "refusal branch exists");
  const branch = doc.slice(refusal, doc.indexOf("return;", refusal));
  assert.ok(!branch.includes("backupDelete"), "refusal branch must not delete the backup");
  assert.ok(branch.includes("refusedBackupIdentities.current.add"), "identity protected from timer/close-path");
  const backup = read("src-tauri/src/backup.rs");
  assert.ok(backup.includes("snapshot_path_for(dir, key, Some(meta))"), "size check follows committed generation");
});

console.log(`sweep144 backup-session: ${passed} passed`);
