// Pure helpers for scripts/coverage-report.mjs (sweep 163 C7),
// pinned behaviourally by tests/gate-speedup.ts.
import { resolve } from "node:path";

/** --raw-dir may be absolute (merged shard dir) or root-relative.
 *  join(root, "/abs") silently nested it under root; resolve() keeps
 *  absolute paths and resolves relative ones against root. */
export function resolveRawDir(root, arg) {
  return arg == null ? resolve(root, "coverage", "raw") : resolve(root, arg);
}

/** --update-baseline raises the served floor, so it needs an explicit
 *  whole-suite attestation: subset/shard raw must not raise it. */
export function canUpdateBaseline({ update, wholeSuite }) {
  return !update || wholeSuite === true;
}

/** /src/ entries whose source blob could not be resolved. Silently
 *  skipping them undercounts served coverage; the report fails loud.
 *  resolveSource(entry) returns the source string or null. */
export function unresolvedSrcEntries(entries, resolveSource) {
  const bad = [];
  for (const entry of entries) {
    const match = /\/src\/([^?]+)/.exec(entry.url ?? "");
    if (!match || !/\.(ts|tsx)$/.test(`src/${match[1]}`)) continue;
    if (!resolveSource(entry)) bad.push(entry.url);
  }
  return bad;
}
