// TS coverage from the headless E2E suite (docs/headless-e2e.md).
//
// Input: coverage/raw/*.json written by tests/ui/fixtures.ts when
// TITER_COVERAGE=1 (Chromium JS coverage per Playwright test).
// Output: line coverage of src/** modules the suite actually served,
// mapped back through Vite's inline sourcemaps to original TS lines
// when present, plus an overall figure against every src line (files
// never served count as uncovered — that is the honest denominator
// and the hotspot list for the next coverage batch).
//
// Ratchet: tests/coverage-baseline.json records the floor. `--check`
// fails when either figure drops more than 0.5pp below baseline
// (run-to-run variance observed in CI: 28.38 vs 28.05); `--update-baseline` raises the floor to the
// current numbers and refuses to lower it; it requires --whole-suite
// attestation so subset/shard raw cannot raise the floor (C7).
import { existsSync, readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { baselineFloorsOk, canUpdateBaseline, canWriteBaseline, isValidSourceRef, resolveRawDir, unresolvedSrcEntries } from "./coverage-report-lib.mjs";

const root = process.cwd();
// --raw-dir: report on a merged shard raw dir (docs/gate.md).
const rawDirArg = process.argv.indexOf("--raw-dir");
const rawDir = resolveRawDir(root, rawDirArg >= 0 ? process.argv[rawDirArg + 1] : null);
const baselinePath = join(root, "tests", "coverage-baseline.json");
const check = process.argv.includes("--check");
const update = process.argv.includes("--update-baseline");
const wholeSuite = process.argv.includes("--whole-suite");
// Sweep 134: an unknown flag (a typo'd --check in CI) used to report
// and exit 0 — the ratchet silently never ran. Fail closed.
const seenArgs = new Set();
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (seenArgs.has(arg)) {
    console.error(`coverage: duplicate argument ${arg}`);
    process.exit(2);
  }
  seenArgs.add(arg);
  if (arg === "--raw-dir") {
    const value = process.argv[i + 1];
    if (!value || value.startsWith("--")) {
      console.error("coverage: --raw-dir needs a directory");
      process.exit(2);
    }
    i++; continue;
  }
  if (arg !== "--check" && arg !== "--update-baseline" && arg !== "--whole-suite") {
    console.error(`coverage: unknown argument ${arg} (expected --check, --update-baseline --whole-suite or --raw-dir <dir>)`);
    process.exit(2);
  }
}
// Sweep 171: --check + --update-baseline together always PASSed —
// update raised the floor to current first, then check compared
// current against itself. They are opposite operations; refuse.
if (check && update) {
  console.error("coverage: --check and --update-baseline are mutually exclusive — update raises the floor, check verifies against it; run one");
  process.exit(2);
}
if (!canUpdateBaseline({ update, wholeSuite })) {
  console.error("coverage: --update-baseline needs --whole-suite attestation (raw is the whole suite, " +
    "unsharded or all shards merged) — subset raw must not raise the floor");
  process.exit(2);
}
if (rawDirArg >= 0 && !process.argv[rawDirArg + 1]) {
  console.error("coverage: --raw-dir needs a directory");
  process.exit(2);
}
// A capped raw dir is truncated data: fail loud, never ratchet on it
// (tests/ui/coverage-raw.ts leaves this marker at the size cap).
if (existsSync(join(rawDir, "CAP_EXCEEDED"))) {
  console.error("coverage: raw cap was exceeded during collection — data truncated, run invalid. " +
    "Free disk / raise TITER_COVERAGE_RAW_CAP_MB and re-run; do not ratchet on this raw.");
  process.exit(2);
}

function srcFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) srcFiles(path, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(relative(root, path));
  }
  return out;
}

if (!existsSync(rawDir) || !statSync(rawDir).isDirectory() || readdirSync(rawDir).length === 0) {
  console.error("coverage: no raw data — run: npm run test:e2e:headless -- --coverage");
  process.exit(2);
}

// Covered lines per served module, unioned per entry (sweep 133).
// The old shape merged every entry's ranges into one list and took
// the innermost range per line: when one test covered a block and
// another did not, both innermost ranges tied on size and the
// winner was whichever entry was read first — coverage depended on
// raw-file order. Source variants of one path (HMR rebuilds, query
// variants) also shared the first-seen source, so later offsets
// mapped into the wrong text. Now: key by path+source, compute each
// entry's covered lines on its own, union the line sets.
const modules = new Map(); // path + "\0" + source -> { path, source, entries: ranges[][] }
// Deduplicated raw (tests/ui/coverage-raw.ts): sources live once in
// raw/sources/<hash>.json, entries carry sourceRef. Old inline-source
// entries still read, so merged raw across versions works.
const sourceBlobs = new Map();
function resolveSource(entry) {
  if (typeof entry.source === "string" && entry.source) return entry.source;
  if (!entry.sourceRef) return null;
  // Sweep 167 C6: never join an unvalidated ref into a path, and a
  // blob that is not a source string is unresolved, not a crash
  // (or a silently wrong denominator) downstream.
  if (!isValidSourceRef(entry.sourceRef)) return null;
  if (!sourceBlobs.has(entry.sourceRef)) {
    const blobPath = join(rawDir, "sources", `${entry.sourceRef}.json`);
    let blob = null;
    if (existsSync(blobPath)) {
      try {
        const parsed = JSON.parse(readFileSync(blobPath, "utf8"));
        blob = typeof parsed === "string" ? parsed : null;
      } catch { blob = null; }
    }
    sourceBlobs.set(entry.sourceRef, blob);
  }
  return sourceBlobs.get(entry.sourceRef);
}
const unresolved = [];
for (const file of readdirSync(rawDir)) {
  if (!file.endsWith(".json")) continue;
  let entries;
  try {
    entries = JSON.parse(readFileSync(join(rawDir, file), "utf8"));
  } catch {
    console.error(`coverage: raw file ${file} is not valid JSON — refusing to undercount`);
    process.exit(2);
  }
  if (!Array.isArray(entries)) {
    console.error(`coverage: raw file ${file} is not an entry array — refusing to undercount`);
    process.exit(2);
  }
  unresolved.push(...unresolvedSrcEntries(entries, resolveSource));
  for (const entry of entries) {
    const match = /\/src\/([^?]+)/.exec(entry.url ?? "");
    const source = resolveSource(entry);
    if (!match || !source) continue;
    const path = `src/${match[1]}`;
    if (!/\.(ts|tsx)$/.test(path)) continue;
    const key = `${path}\0${source}`;
    const mod = modules.get(key) ?? { path, source, entries: [] };
    const ranges = [];
    for (const fn of entry.functions ?? []) {
      for (const range of fn.ranges ?? []) {
        ranges.push([range.startOffset, range.endOffset, range.count]);
      }
    }
    mod.entries.push(ranges);
    modules.set(key, mod);
  }
}

if (unresolved.length > 0) {
  console.error(`coverage: ${unresolved.length} /src/ entr${unresolved.length === 1 ? "y" : "ies"} with unresolved source ` +
    `(missing sourceRef blob under ${join(rawDir, "sources")}) — refusing to undercount: ${unresolved.slice(0, 5).join(", ")}`);
  process.exit(2);
}

let SourceMapConsumer = null;
try {
  ({ SourceMapConsumer } = await import("source-map-js"));
} catch {
  // Generated-line fallback below; still a consistent ratchet metric.
}

const perVariant = new Map(); // path -> [{ coveredSet, total, mapped }]
for (const mod of modules.values()) {
  const path = mod.path;
  const lines = mod.source.split("\n");
  const lineStarts = [];
  let offset = 0;
  for (const line of lines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }
  // V8 block coverage: ranges nest (a function's outer range spans its
  // whole body). A line is covered only when the INNERMOST range
  // containing it executed — otherwise every served module reads 100%.
  const coveredGenLines = new Set();
  for (const entryRanges of mod.entries) {
    const ranges = [...entryRanges].sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim().length === 0) continue;
      const at = lineStarts[i] + (lines[i].length - lines[i].trimStart().length);
      let best = null;
      for (const range of ranges) {
        if (range[0] > at) break;
        if (range[1] > at && (best === null || range[1] - range[0] < best[1] - best[0])) best = range;
      }
      if (best && best[2] > 0) coveredGenLines.add(i + 1);
    }
  }
  const mapMatch = /sourceMappingURL=data:application\/json;base64,([A-Za-z0-9+/=]+)/.exec(mod.source);
  if (SourceMapConsumer && mapMatch) {
    try {
      const rawMap = JSON.parse(Buffer.from(mapMatch[1], "base64").toString("utf8"));
      const consumer = new SourceMapConsumer(rawMap);
      const mappedLines = new Set();
      const coveredOrigLines = new Set();
      consumer.eachMapping((m) => {
        if (m.originalLine == null) return;
        mappedLines.add(m.originalLine);
        if (coveredGenLines.has(m.generatedLine)) coveredOrigLines.add(m.originalLine);
      });
      if (mappedLines.size > 0) {
        const list = perVariant.get(path) ?? [];
        list.push({ coveredSet: coveredOrigLines, total: mappedLines.size, mapped: true });
        perVariant.set(path, list);
        continue;
      }
    } catch {
      // fall through to generated lines
    }
  }
  const total = lines.filter((l) => l.trim().length > 0).length;
  const list = perVariant.get(path) ?? [];
  list.push({ coveredSet: coveredGenLines, total, mapped: false });
  perVariant.set(path, list);
}

// Merge source variants of one path: union the covered line sets
// (mapped variants win — their lines are original TS lines), total
// is the largest variant's denominator.
const perFile = new Map(); // path -> { covered, total, mapped }
for (const [path, variants] of perVariant) {
  const mapped = variants.filter((v) => v.mapped);
  const pool = mapped.length > 0 ? mapped : variants;
  const coveredSet = new Set();
  for (const v of pool) for (const line of v.coveredSet) coveredSet.add(line);
  const total = Math.max(...pool.map((v) => v.total));
  perFile.set(path, {
    // Sweep 134: variant line sets union across shifted sources, so
    // the union can exceed the largest variant's denominator (>100%).
    covered: Math.min(coveredSet.size, total),
    total,
    mapped: mapped.length > 0,
  });
}

const allSrc = srcFiles(join(root, "src"));
let servedCovered = 0, servedTotal = 0, allLines = 0;
const hotspots = [];
for (const path of allSrc) {
  const lineCount = readFileSync(join(root, path), "utf8").split("\n").filter((l) => l.trim().length > 0).length;
  allLines += lineCount;
  const cov = perFile.get(path);
  if (cov) {
    servedCovered += cov.covered;
    servedTotal += cov.total;
    hotspots.push({ path, uncovered: cov.total - cov.covered, pct: cov.total ? (100 * cov.covered) / cov.total : 100 });
  } else {
    hotspots.push({ path, uncovered: lineCount, pct: 0, neverServed: true });
  }
}
const servedPct = servedTotal ? (100 * servedCovered) / servedTotal : 0;
const overallPct = allLines ? (100 * servedCovered) / allLines : 0;
const mappedCount = [...perFile.values()].filter((v) => v.mapped).length;

console.log(`TS coverage (headless E2E, Chromium JS coverage${mappedCount ? `, ${mappedCount}/${perFile.size} modules sourcemap-mapped` : ""}):`);
console.log(`  served modules: ${perFile.size}/${allSrc.length} src files, line coverage ${servedPct.toFixed(2)}% (${servedCovered}/${servedTotal})`);
console.log(`  overall vs all src lines: ${overallPct.toFixed(2)}% (${servedCovered}/${allLines})`);
console.log("  top uncovered hotspots:");
for (const h of hotspots.sort((a, b) => b.uncovered - a.uncovered).slice(0, 15)) {
  console.log(`    ${h.path} — ${h.uncovered} uncovered lines (${h.pct.toFixed(1)}%${h.neverServed ? ", never served" : ""})`);
}

const current = {
  ts: { servedLinePct: Number(servedPct.toFixed(2)), overallLinePct: Number(overallPct.toFixed(2)) },
};
if (update) {
  // Sweep 173 D12: never write a floor --check rejects (0 / non-finite).
  if (!canWriteBaseline(current.ts)) {
    console.error(`coverage ratchet: refusing to write baseline ${JSON.stringify(current.ts)} — ` +
      "a floor must be finite, > 0 and <= 100 (the same rule --check enforces); " +
      "the raw data is empty or broken, re-run the whole suite");
    process.exit(1);
  }
  const prev = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, "utf8")) : {};
  for (const key of ["servedLinePct", "overallLinePct"]) {
    if (prev.ts?.[key] != null && current.ts[key] < prev.ts[key]) {
      console.error(`coverage ratchet: refusing to lower ${key} ${prev.ts[key]} -> ${current.ts[key]}`);
      process.exit(1);
    }
  }
  const next = { ...prev, ts: { ...(prev.ts ?? {}), ...current.ts }, updated: new Date().toISOString().slice(0, 10) };
  writeFileSync(baselinePath, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`coverage baseline raised: ${JSON.stringify(next.ts)}`);
}
if (check) {
  if (!existsSync(baselinePath)) {
    console.error("coverage ratchet: no baseline — run with --update-baseline first");
    process.exit(1);
  }
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  if (!baselineFloorsOk(baseline)) {
    console.error("coverage ratchet FAIL: baseline is missing a finite servedLinePct/overallLinePct floor — refusing to PASS checking nothing");
    process.exit(1);
  }
  let failed = false;
  for (const key of ["servedLinePct", "overallLinePct"]) {
    const floor = baseline.ts?.[key];
    if (floor == null) continue;
    if (current.ts[key] < floor - 0.5) {
      console.error(`coverage ratchet FAIL: ${key} ${current.ts[key]}% < baseline ${floor}%`);
      failed = true;
    } else {
      console.log(`coverage ratchet ok: ${key} ${current.ts[key]}% >= baseline ${floor}% (-0.5pp run variance)`);
    }
  }
  if (failed) process.exit(1);
}
