/// <reference types="node" />
// Round 16b Lane F pins (docs/pins round 2).
// Standalone: `node --import tsx tests/plane16b/f.ts`.
//
// Fixed here (FAIL on base 31fd7ca8, PASS on head):
//   N9        scripts/mac-gate.sh accumulated unbounded .prev-* proof
//             backups (CodeRabbit #258 review, Trivial/architecture).
//             Retention cap keeps the newest 3, prunes the rest,
//             best-effort (PRUNE_FAIL logs, never fails the leg).
//             The .prev-* creator (Low #6 preservation) is #258's;
//             this block composes after it and is a no-op until then.
//
// Behavioural CONTROLS (pass on base and head):
//   Low #88   importer notes the exact dropped-empty-row count
//             (production correct; checks.ts fixture patch is
//             Atlas-owned — refreshed text in
//             docs/atlas-patch-refresh-16b.md).
//   Atlas     the refresh doc carries the Low#18/Low#88/Low#91 patch
//             texts, the 26 shared-checks rows, and the
//             plane13–plane16b wiring sketch (plane13–15 verified
//             already wired on main).
import { ok, strictEqual } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { importTabularFile } from "../../src/lib/tabular-import";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel: string): string => readFileSync(join(root, rel), "utf8");

let passed = 0;
const failures: string[] = [];
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`${name}: ${msg}`);
    console.log(`not ok - ${name}: ${msg}`);
  }
}

// ── N9: mac-gate .prev-* retention cap ─────────────────────────────────
const retentionBlock = (): string => {
  const src = read("scripts/mac-gate.sh");
  const start = src.indexOf("# N9 retention");
  const end = src.indexOf("# F5:", start);
  ok(start > 0 && end > start, "N9 retention block markers must exist in mac-gate.sh");
  return src.slice(start, end);
};

interface Seed {
  name: string;
  mtimeSec: number;
  kind?: "file" | "dir" | "symlink";
}

const BASE_TIME = 1767225600; // 2026-01-01T00:00:00Z
const runRetention = (
  seeds: Seed[],
  opts: { spacePath?: boolean } = {},
): { stdout: string; names: string[]; liveBackup: string | null; symlinkTargetsIntact: boolean } => {
  const block = retentionBlock();
  const dir = mkdtempSync(join(tmpdir(), "gate-retention-"));
  try {
    const wt = opts.spacePath ? join(dir, "wt dir") : dir;
    mkdirSync(wt, { recursive: true });
    const backup = join(wt, "mac-dmg-proof-discovery-backup.json");
    writeFileSync(backup, "LIVE-BACKUP");
    for (const s of seeds) {
      const p = join(wt, s.name);
      if (s.kind === "dir") {
        mkdirSync(p);
      } else if (s.kind === "symlink") {
        const target = join(dir, `target-${s.name}`);
        writeFileSync(target, "OUTSIDE-TARGET");
        symlinkSync(target, p);
      } else {
        writeFileSync(p, `ARCHIVE-${s.name}`);
      }
      const at = new Date(s.mtimeSec * 1000);
      utimesSync(p, at, at);
    }
    const script = [`PROOF_BACKUP=${JSON.stringify(backup)}`, block, `echo "RETENTION-DONE"`].join("\n");
    const harness = join(dir, "harness.sh");
    writeFileSync(harness, script);
    const stdout = execFileSync("bash", [harness], { encoding: "utf8" });
    // Symlink targets live in this temp dir: capture their bytes before
    // the finally-cleanup so the caller can prove pruning (or keeping)
    // never harmed the target behind an archived link.
    const symlinkTargetsIntact = seeds
      .filter((s) => s.kind === "symlink")
      .every((s) => {
        const target = join(dir, `target-${s.name}`);
        return existsSync(target) && readFileSync(target, "utf8") === "OUTSIDE-TARGET";
      });
    return {
      stdout,
      names: readdirSync(wt).filter((f) => f !== "harness.sh").sort(),
      liveBackup: existsSync(backup) ? readFileSync(backup, "utf8") : null,
      symlinkTargetsIntact,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const prev = (n: number): string => `mac-dmg-proof-discovery-backup.json.prev-2026010${n}000000`;

await check("N9: bash -n clean and block carries keep=3 + PRUNED/PRUNE_FAIL logging", () => {
  execFileSync("bash", ["-n", join(root, "scripts/mac-gate.sh")]);
  const block = retentionBlock();
  ok(block.includes("PROOF_BACKUP_PREV_KEEP=3"), "keep cap must be exactly 3");
  ok(block.includes("DMG_PROOF_BACKUP_PRUNED"), "prune success must be logged");
  ok(block.includes("DMG_PROOF_BACKUP_PRUNE_FAIL"), "prune failure must be logged, not silent");
});

await check("N9: five archives prune to the newest three; live backup untouched", () => {
  const seeds: Seed[] = [1, 2, 3, 4, 5].map((n) => ({ name: prev(n), mtimeSec: BASE_TIME + n * 3600 }));
  const { stdout, names, liveBackup } = runRetention(seeds);
  strictEqual(liveBackup, "LIVE-BACKUP", "live backup must survive retention verbatim");
  ok(names.includes("mac-dmg-proof-discovery-backup.json"), "live backup file must remain");
  for (const n of [3, 4, 5]) ok(names.includes(prev(n)), `newest archive ${prev(n)} must be kept`);
  for (const n of [1, 2]) ok(!names.includes(prev(n)), `oldest archive ${prev(n)} must be pruned`);
  strictEqual((stdout.match(/DMG_PROOF_BACKUP_PRUNED/g) ?? []).length, 2, "exactly two prunes logged");
  ok(stdout.includes("RETENTION-DONE"), "block must complete without aborting the leg");
});

await check("N9: exactly three archives is the no-op boundary (nothing pruned)", () => {
  const seeds: Seed[] = [1, 2, 3].map((n) => ({ name: prev(n), mtimeSec: BASE_TIME + n * 3600 }));
  const { stdout, names } = runRetention(seeds);
  for (const n of [1, 2, 3]) ok(names.includes(prev(n)), `archive ${prev(n)} must be kept at the boundary`);
  ok(!stdout.includes("DMG_PROOF_BACKUP_PRUNED"), "nothing may be pruned at exactly the cap");
});

await check("N9: zero archives is a no-op (pre-preservation-merge state)", () => {
  const { stdout, names, liveBackup } = runRetention([]);
  strictEqual(liveBackup, "LIVE-BACKUP");
  deepStrictEqualNames(names, ["mac-dmg-proof-discovery-backup.json"]);
  ok(!stdout.includes("PRUNED") && !stdout.includes("PRUNE_FAIL"), "no prune chatter with no archives");
});

await check("N9: decoys outside the .prev-* pattern are never touched", () => {
  const seeds: Seed[] = [
    { name: prev(1), mtimeSec: BASE_TIME + 3600 },
    { name: prev(2), mtimeSec: BASE_TIME + 2 * 3600 },
    { name: prev(3), mtimeSec: BASE_TIME + 3 * 3600 },
    { name: prev(4), mtimeSec: BASE_TIME + 4 * 3600 },
    { name: "unrelated.prev-19990101000000", mtimeSec: BASE_TIME },
    { name: "mac-dmg-proof-discovery-backup.json.bak", mtimeSec: BASE_TIME },
  ];
  const { names } = runRetention(seeds);
  ok(!names.includes(prev(1)), "oldest matching archive must be pruned");
  ok(names.includes("unrelated.prev-19990101000000"), "foreign .prev-* file must survive");
  ok(names.includes("mac-dmg-proof-discovery-backup.json.bak"), "non-.prev sibling must survive");
});

await check("N9: hostile entries — directory archive refused (non-regular), symlink target never harmed", () => {
  const dirName = "mac-dmg-proof-discovery-backup.json.prev-20260101000000";
  const linkName = "mac-dmg-proof-discovery-backup.json.prev-20260102000000";
  const seeds: Seed[] = [
    { name: dirName, mtimeSec: BASE_TIME, kind: "dir" },
    { name: linkName, mtimeSec: BASE_TIME + 3600, kind: "symlink" },
    { name: prev(3), mtimeSec: BASE_TIME + 2 * 3600 },
    { name: prev(4), mtimeSec: BASE_TIME + 3 * 3600 },
    { name: prev(5), mtimeSec: BASE_TIME + 4 * 3600 },
  ];
  const { stdout, names, symlinkTargetsIntact } = runRetention(seeds);
  ok(names.includes(dirName), "directory masquerading as an archive must survive rm -f");
  ok(!stdout.includes(`DMG_PROOF_BACKUP_PRUNED`) || !stdout.split("\n").some((l) => l.includes("PRUNED") && l.includes(dirName)), "directory archive must never be pruned (sweep133 non-regular refuse)");
  ok(symlinkTargetsIntact, "the file behind a symlinked archive must survive retention byte-for-byte");
  ok(stdout.includes("RETENTION-DONE"), "block must complete despite the hostile entries");
});

await check("N9: worktree path containing a space prunes correctly", () => {
  const seeds: Seed[] = [1, 2, 3, 4].map((n) => ({ name: prev(n), mtimeSec: BASE_TIME + n * 3600 }));
  const { names, liveBackup } = runRetention(seeds, { spacePath: true });
  strictEqual(liveBackup, "LIVE-BACKUP");
  ok(!names.includes(prev(1)), "oldest archive under a spaced path must be pruned");
  for (const n of [2, 3, 4]) ok(names.includes(prev(n)), `archive ${prev(n)} must be kept`);
});

function deepStrictEqualNames(actual: string[], expected: string[]): void {
  strictEqual(JSON.stringify(actual), JSON.stringify(expected), `names ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
}

// ── Controls ───────────────────────────────────────────────────────────
await check("Low88 control: importer notes exact dropped-empty-row counts (1 interior, 2 trailing)", async () => {
  const blank = await importTabularFile("x.csv", "Title,A\nr1,1\n\nr3,3\n");
  ok(blank.notes.some((n) => n.includes("1 empty row was skipped.")), `one-empty-row note missing: ${JSON.stringify(blank.notes)}`);
  const trailing = await importTabularFile("x.csv", "Title,A\nr1,1\n\n\n");
  ok(trailing.notes.some((n) => n.includes("2 empty rows were skipped.")), `two-empty-row note missing: ${JSON.stringify(trailing.notes)}`);
});

await check("Atlas refresh doc: Low#18/Low#88/Low#91 patches, 26 rows, plane16b wiring sketch present", () => {
  const doc = read("docs/atlas-patch-refresh-16b.md");
  ok(doc.includes("qa/prism-11/seq701/SHA256SUMS.txt eol=lf"), "Low#18 eol patch text must be present");
  ok(doc.includes("1 empty row was skipped.") && doc.includes("2 empty rows were skipped."), "Low#88 patch text must be present");
  ok(doc.includes("<si><t>Beta</t></si><si><t>Two</t></si>"), "Low#91 fixture patch text must be present");
  for (const row of ["Low#9", "Low#95", "Low#110", "Low#301"]) ok(doc.includes(row), `${row} must be listed among the 26 rows`);
  ok(doc.includes('"test:plane16b"') && doc.includes("plane16b: \"test:plane16b\""), "plane16b wiring sketch must be present");
  ok(doc.includes("test:plane13") && doc.includes("fully wired"), "plane13 verified-wired state must be recorded");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
