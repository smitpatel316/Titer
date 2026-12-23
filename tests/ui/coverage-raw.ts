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
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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
    const st = statSync(p);
    total += st.isDirectory() ? dirBytes(p) : st.size;
  }
  return total;
}

let seq = 0;
let capped = false;

/** Write one test's coverage, deduped and capped. Returns bytes written. */
export function writeCoverageRaw(
  entries: CoverageEntry[],
  rawDir: string = join(process.cwd(), "coverage", "raw"),
  capBytes: number = rawCapBytes(),
): number {
  if (entries.length === 0 || capped) return 0;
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
    capped = true;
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
  writeFileSync(join(rawDir, `cov-${process.pid}-${seq++}.json`), payload);
  return incoming;
}
