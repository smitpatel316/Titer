/// <reference types="node" />
// Sweep 146 pins (backup/save/session, Rust lane): window
// fd4c2e1f..ce7d2c66, excluding the generation-collision fix already
// in PR #441. Behaviour is pinned by the Rust unit tests in
// backup.rs; these pins guard the wiring and fail on ce7d2c66.
// NOTE: test:sweep146 wiring is owned by the test-infra lane — this
// file is not yet wired into package.json/scoped-gate.
// Run: node --import tsx tests/sweep146/backup-rust.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
function test(name: string, fn: () => void) { fn(); passed++; console.log(`ok   ${name}`); }

test("corrupt-sidecar pair is pruned after retention, not kept forever", () => {
  const backup = read("src-tauri/src/backup.rs");
  assert.ok(backup.includes("corrupt_sidecar_pair_pruned_after_retention_sweep146"));
  assert.ok(backup.includes("newest_snapshot_ms"), "corrupt pair ages by snapshot mtime");
});

test("stale/status cleanup removes orphan generations, not just the referenced one", () => {
  const backup = read("src-tauri/src/backup.rs");
  assert.ok(backup.includes("fn remove_all_snapshots"));
  assert.ok(backup.includes("stale_status_removes_orphan_generations_sweep146"));
});

test("sidecar commit failure removes the orphan generation", () => {
  const backup = read("src-tauri/src/backup.rs");
  assert.ok(backup.includes("sidecar_commit_failure_removes_orphan_generation_sweep146"));
});

test("refusal log check-truncate-append holds the file lock", () => {
  const gate = read("src-tauri/src/session_gate.rs");
  const at = gate.indexOf("pub fn write_refusal_log");
  const seg = gate.slice(at, gate.indexOf("ssh_markers_present_live", at));
  assert.ok(seg.includes("f.try_lock()"), "lock held across cap check and truncation");
  assert.ok(seg.indexOf("f.try_lock()") < seg.indexOf("f.set_len(0)"), "lock before truncation");
});

test("atomic save chmods the temp before fsync so the preserved mode is durable", () => {
  const fileIo = read("src-tauri/src/file_io.rs");
  const at = fileIo.indexOf("pub(crate) fn write_atomically");
  const seg = fileIo.slice(at, fileIo.indexOf("ATOMIC_WRITE_COUNTER", at));
  assert.ok(seg.indexOf("set_permissions(&tmp") > 0, "mode carried onto temp");
  assert.ok(
    seg.indexOf("set_permissions(&tmp") < seg.indexOf("file.sync_all()?"),
    "chmod precedes fsync",
  );
});

console.log(`sweep146 backup-rust: ${passed} passed`);
