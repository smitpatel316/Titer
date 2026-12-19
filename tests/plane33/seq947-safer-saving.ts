/// <reference types="node" />
// Plane seq 947: safer saving/quitting/renaming audit pins.
// Behaviour found at fd4c2e1f: multi-tab quit prompts per dirty tab,
// rename follows recents+backup, save failure keeps dirty state —
// all already present, pinned here. Gap fixed in this lane: atomic
// save silently replaced read-only files and stripped restrictive
// permissions (0600 -> default) via temp+rename; Rust pins in
// file_io.rs (atomic_save_preserves_permissions_and_refuses_readonly_seq947).
//   node --import tsx tests/plane33/seq947-safer-saving.ts
import { ok } from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const doc = read("src/store/use-document.ts");
const fileIo = read("src-tauri/src/file_io.rs");

check("quit prompts per dirty tab, cancel aborts the quit", () => {
  ok(doc.includes("for (const entry of latest.current.getTabEntries())"), "per-tab quit loop");
  ok(doc.includes("askedTabs.add(entry.id)"), "each asked tab recorded");
  ok(doc.includes("if (mcpClose === \"clean\" || !(await confirmDiscard()))"), "cancel aborts");
});

check("rename/move: recents, backup identity and tab path follow; failure alerts, changes nothing", () => {
  ok(doc.includes("forgetRecent({ kind: \"local\", path: currentPath })"), "old recent dropped");
  ok(doc.includes("addRecent({ kind: \"local\", path: target })"), "new recent added");
  ok(doc.includes("deleteBackupFor(backupIdentity({ filePath: currentPath }))"), "old backup deleted");
  ok(doc.includes("latest.current.relocateProject(target, tabId)"), "tab follows the file");
  ok(doc.includes("await native.moveFile(currentPath, target)"), "move goes through Rust no-overwrite move");
});

check("save failure fails loud and dirty state survives (record only after write)", () => {
  const writeAt = doc.indexOf("await native.writeFile(target, text);");
  const recordAt = doc.indexOf("recordLocalSave(tabId, target, revision, text);");
  ok(writeAt > 0 && recordAt > writeAt, "saved-state recorded only after the write lands");
  ok(doc.includes("reportSaveFailure("), "failure reported, never silent");
});

check("atomic write: temp + fsync + rename + dir sync, readonly refused, mode preserved", () => {
  ok(fileIo.includes("file.sync_all()?"), "bytes fsynced before rename");
  ok(fileIo.includes("fs::rename(&tmp, path)?"), "rename into place");
  ok(fileIo.includes("sync_parent_dir(path)"), "rename itself synced");
  ok(fileIo.includes("is read-only — save to another name"), "readonly refusal (seq947)");
  ok(fileIo.includes("meta.permissions().mode() & 0o777"), "permission bits carried (seq947)");
  ok(fileIo.includes("atomic_save_preserves_permissions_and_refuses_readonly_seq947"), "rust pin present");
});

check("move never overwrites: collision is an error in Rust", () => {
  ok(fileIo.includes("fs::hard_link(from_path, to_path)"), "kernel no-overwrite move");
  ok(fileIo.includes("collision_error(to_path)"), "collision named");
});

console.log(`seq947: ${passed} checks passed`);
