/* global console, process */
// Coverage-diff report — seq 926 (gate RCA class A: changed surface
// with no pin touching it was a conscious-decision gap, not a gate).
//
//   node scripts/coverage-diff.mjs [baseRef] [headRef] [--strict]
//
// Lists src/** and src-tauri/src/** files changed between the refs
// (default HEAD~1..HEAD)
// that no test file references — by repo path, by module specifier
// (path without extension), or by basename stem. Report-only by
// default (exit 0): the drain log records unpinned surface so it is a
// decision, not an accident. --strict exits 1 when any exist.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Sweep 146: boundary-anchored mention — a plain substring let an
// unrelated mention vouch for a changed file ("my-graph.ts" pinned
// graph.ts, "src/lib/backup-session" pinned src/lib/backup.ts), so
// unpinned surface silently dropped out of the report. The needle
// must not be glued to a word character or hyphen on either side
// (slash-prefixed stem needles carry their own left boundary).
const WORDISH = /[A-Za-z0-9_-]/;
function mentions(haystack, needle, checkBefore = true) {
  let at = haystack.indexOf(needle);
  while (at !== -1) {
    const before = at > 0 ? haystack[at - 1] : "";
    const after = haystack[at + needle.length] ?? "";
    if ((!checkBefore || !WORDISH.test(before)) && !WORDISH.test(after)) return true;
    at = haystack.indexOf(needle, at + 1);
  }
  return false;
}

/** Changed src files with no test reference. Pure — unit-pinned. */
export function findUnpinned(changedFiles, testTexts) {
  const haystack = testTexts.join("\n");
  return changedFiles.filter((file) => {
    // Sweep 144: Rust surface counts too — src-tauri/src/** was
    // silently exempt, so a changed Rust file with no pin never
    // appeared in the report.
    if (!file.startsWith("src/") && !file.startsWith("src-tauri/src/")) return false;
    const stem = basename(file, extname(file));
    const modulePath = file.replace(/\.[^.]+$/, "");
    return !(
      mentions(haystack, file) ||
      mentions(haystack, modulePath) ||
      mentions(haystack, `/${stem}"`, false) ||
      mentions(haystack, `/${stem}'`, false) ||
      mentions(haystack, `${stem}.ts`) ||
      mentions(haystack, `${stem}.tsx`) ||
      mentions(haystack, `${stem}.rs`)
    );
  });
}

function collectTestTexts(dir) {
  const texts = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) texts.push(...collectTestTexts(path));
    else if (/\.(ts|tsx|rs|mjs)$/.test(entry)) {
      try { texts.push(readFileSync(path, "utf8")); } catch { /* unreadable: skip */ }
    }
  }
  return texts;
}

function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--strict");
  const strict = process.argv.includes("--strict");
  const [base = "HEAD~1", head = "HEAD"] = args;
  const changed = execFileSync("git", ["diff", "--name-only", `${base}..${head}`], { encoding: "utf8" })
    .split("\n").filter(Boolean);
  const unpinned = findUnpinned(changed, collectTestTexts("tests"));
  console.log(`coverage-diff ${base}..${head}: ${changed.length} changed file(s), ${unpinned.length} changed source file(s) with no test reference`);
  for (const file of unpinned) console.log(`  unpinned: ${file}`);
  if (strict && unpinned.length) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
