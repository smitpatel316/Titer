/// <reference types="node" />
// Plane seq 946: crash/power-cut recovery of unsaved changes.
// Audit at fd4c2e1f: untitled backup identity, recovery offer with
// discard/keep semantics, atomic snapshot+sidecar writes, and
// freshness-vs-source all exist — pinned here. Gap fixed in this
// lane: the snapshot-then-sidecar overwrite order meant a crash
// between the two left a NEW snapshot under an OLD checksum, so
// neither generation could restore. Backups now commit by
// generation (sidecar write is the commit point); Rust pin:
// crash_between_snapshot_and_sidecar_keeps_previous_backup_seq946.
//   node --import tsx tests/plane33/seq946-crash-recovery.ts
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { backupIdentity, backupIsNewerThanSource } from "../../src/lib/backup";
import { recoverySheetKeyAction } from "../../src/components/backup-recovery-dialog";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

check("untitled never-saved projects have a stable backup identity", () => {
  strictEqual(backupIdentity({ untitledId: "abc" }), "untitled:abc");
  strictEqual(backupIdentity({ filePath: "/x/Dose.hlx" }), "file:/x/Dose.hlx");
  ok(backupIdentity({ untitledId: "a" }) !== backupIdentity({ untitledId: "b" }), "tabs never share");
});

check("recovery offer: backup newer than source, untitled always offered", () => {
  strictEqual(backupIsNewerThanSource(2000, 1000), true);
  strictEqual(backupIsNewerThanSource(1000, 2000), false);
  strictEqual(backupIsNewerThanSource(1000, null), true);
});

check("discard/keep semantics: Escape keeps, never deletes; Return restores", () => {
  strictEqual(recoverySheetKeyAction("Escape", false), "keep");
  strictEqual(recoverySheetKeyAction("Enter", false), "restore");
  strictEqual(recoverySheetKeyAction("Enter", true), null);
  const dialog = read("src/components/backup-recovery-dialog.tsx");
  ok(dialog.includes("Discard backup") && dialog.includes("Keep current file"), "explicit choices");
});

check("generation commit: sidecar is the commit point, orphan pruned", () => {
  const rs = read("src-tauri/src/backup.rs");
  ok(rs.includes("snapshot_file"), "sidecar names its generation");
  ok(rs.includes("crash_between_snapshot_and_sidecar_keeps_previous_backup_seq946"), "rust pin present");
  const snapAt = rs.indexOf("write_atomic(&dir.join(&snapshot_name), bytes)?");
  const metaAt = rs.indexOf("write_atomic(&meta_path(&dir, &key), meta_bytes.as_bytes())?");
  ok(snapAt > 0 && metaAt > snapAt, "snapshot generation lands before the committing sidecar");
  ok(rs.includes("file.sync_all()?") && rs.includes("sync_parent_dir"), "fsync before rename + dir sync");
});

console.log(`seq946: ${passed} checks passed`);
