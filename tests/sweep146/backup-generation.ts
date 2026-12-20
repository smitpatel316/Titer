/// <reference types="node" />
// Sweep 146 (window fd4c2e1f..ce7d2c66, code-reading): the seq-946
// backup generation counter restarts at 0 per process, so a relaunch
// writing in the same millisecond as the previous committed generation
// reused its file name and overwrote the committed snapshot before the
// new sidecar landed — the torn pair seq 946 exists to prevent. The
// writer now skips generation names already on disk (Rust pin:
// generation_name_never_reuses_a_committed_snapshot_sweep146). Also:
// two cap-registry evidence strings were vacuous substrings ("cloud",
// "mcp") that any edit would keep passing; they now name the actual
// enforcing constants/events.
//   node --import tsx tests/sweep146/backup-generation.ts
import { ok } from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const backup = read("src-tauri/src/backup.rs");
const registry = read("src/lib/cap-registry.ts");

check("backup writer skips generation names already on disk", () => {
  ok(backup.includes("fn fresh_generation_name"), "fresh-name helper exists");
  ok(
    backup.includes("let snapshot_name = fresh_generation_name(&dir, &key, now, gen);"),
    "write_backup uses it",
  );
  ok(
    backup.includes("generation_name_never_reuses_a_committed_snapshot_sweep146"),
    "Rust pin present",
  );
});

check("cap-registry evidence names the enforcing code, not a vacuous substring", () => {
  ok(!registry.includes('evidence: "cloud"'), "cloud_box evidence is specific");
  ok(!registry.includes('evidence: "mcp"'), "mcp-dispatch evidence is specific");
  ok(registry.includes('evidence: "BROKER_PROBE_TIMEOUT_SECS"'), "broker timeout named");
  ok(registry.includes('evidence: "mcp-run-job"'), "dispatch event named");
});

console.log(`sweep146: ${passed} checks passed`);
