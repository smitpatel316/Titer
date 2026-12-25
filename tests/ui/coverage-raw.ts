// Coverage raw writer (Dec 22 gate design): deduplicated + capped.
//
// The old shape wrote every test's full Chromium JS-coverage entries —
// including the complete `source` text of every served module — into
// one file per test. 410 tests x the same module graph = 19 GB of raw
// on the Mac, which crashed its disk to 384 MiB free. The source text
// is identical across tests (per module variant), so it is stored
// once per content hash under coverage/raw/sources/<hash>.json and
// per-test files carry only {url, sourceRef, functions}.
// scripts/coverage-report.mjs resolves sourceRef (and still reads the
// old inline-source shape, so merged raw from older shards works).
//
// Cap: TITER_COVERAGE_RAW_CAP_MB (default 2048). When the raw dir
// would exceed it, writing stops and a CAP_EXCEEDED marker is left;
// coverage-report fails loud on the marker instead of ratcheting on
// silently truncated data. A capped run is a failed coverage run,
// never a smaller-but-green one.
//
// The cap is SOFT under parallel workers (sweep 163 C8): each worker
// checks dir size then writes, so concurrent workers can overshoot
// by roughly workers x one test's incoming bytes before the marker
// lands. Keep disk headroom of at least that much beyond the cap
// (docs/gate.md). The marker check below stops later writes in every
// worker once any worker caps.
import { createHash, randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export interface CoverageEntry {
  url: string;
  source?: string;
  functions?: unknown[];
}

export const DEFAULT_RAW_CAP_MB = 2048;

export function rawCapBytes(env: NodeJS.ProcessEnv = process.env): number {
  const mb = Number(env.TITER_COVERAGE_RAW_CAP_MB);
  return (Number.isFinite(mb) && mb > 0 ? mb : DEFAULT_RAW_CAP_MB) * 1024 * 1024;
}

/** Content hash naming a deduplicated source blob. */
export function sourceRef(source: string): string {
  return createHash("sha256").update(source).digest("hex").slice(0, 32);
}

/** Strip inline sources into refs; returns the blobs to persist once. */
export function dedupeEntries(entries: CoverageEntry[]): {
  slim: Array<{ url: string; sourceRef?: string; functions?: unknown[] }>;
  blobs: Map<string, string>;
} {
  const blobs = new Map<string, string>();
  const slim = entries.map((e) => {
    if (!e.source) return { url: e.url, functions: e.functions };
    const ref = sourceRef(e.source);
    if (!blobs.has(ref)) blobs.set(ref, e.source);
    return { url: e.url, sourceRef: ref, functions: e.functions };
  });
  return { slim, blobs };
}

function dirBytes(dir: string): number {
  let total = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    // Sweep 167: lstat, never follow — a symlinked entry inside raw
    // must not make the cap walk (or count) a tree outside raw, and
    // a file another worker just removed is a race, not a failure.
    let st;
    try { st = lstatSync(p); } catch { continue; }
    total += st.isDirectory() ? dirBytes(p) : st.size;
  }
  return total;
}

let seq = 0;
// Per-directory, not module-global (C8): capping one raw dir must not
// silently disable writes to another (merged/second run in-process).
const cappedDirs = new Set<string>();

/** Write one test's coverage, deduped and capped. Returns bytes written. */
export function writeCoverageRaw(
  entries: CoverageEntry[],
  rawDir: string = join(process.cwd(), "coverage", "raw"),
  capBytes: number = rawCapBytes(),
): number {
  const dirKey = resolve(rawDir);
  if (entries.length === 0 || cappedDirs.has(dirKey)) return 0;
  if (existsSync(join(rawDir, "CAP_EXCEEDED"))) { cappedDirs.add(dirKey); return 0; }
  const { slim, blobs } = dedupeEntries(entries);
  const sourcesDir = join(rawDir, "sources");
  mkdirSync(sourcesDir, { recursive: true });
  // Only blobs not already on disk count against the cap.
  const newBlobs = [...blobs].filter(([ref]) => !existsSync(join(sourcesDir, `${ref}.json`)));
  const payload = JSON.stringify(slim);
  const incoming =
    Buffer.byteLength(payload) +
    newBlobs.reduce((n, [, s]) => n + Buffer.byteLength(JSON.stringify(s)), 0);
  if (dirBytes(rawDir) + incoming > capBytes) {
    cappedDirs.add(dirKey);
    writeFileSync(
      join(rawDir, "CAP_EXCEEDED"),
      `coverage raw cap ${capBytes} bytes exceeded; run is invalid, ratchet must not pass\n`,
    );
    console.error(
      `coverage: raw cap ${capBytes} bytes exceeded — stopping raw writes, ` +
        "coverage-report will fail this run (raise TITER_COVERAGE_RAW_CAP_MB or free disk)",
    );
    return 0;
  }
  for (const [ref, source] of newBlobs) {
    // Same content => same name => concurrent workers writing the
    // same blob write identical bytes; last writer wins harmlessly.
    writeFileSync(join(sourcesDir, `${ref}.json`), JSON.stringify(source));
  }
  // Unique across shard hosts too (CodeRabbit #513): pid+seq alone
  // collides when two hosts merge raw into one dir.
  const host = hostname().replace(/[^A-Za-z0-9_-]/g, "_");
  writeFileSync(join(rawDir, `cov-${host}-${process.pid}-${seq++}-${randomUUID().slice(0, 8)}.json`), payload);
  return incoming;
}
