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

/** A sourceRef is the 32-hex content hash coverage-raw.ts writes
 *  (sweep 167 C6). Anything else — "../" traversal above all — must
 *  never be joined into a blob path: a crafted raw entry could
 *  otherwise make the report read arbitrary .json outside raw. */
export function isValidSourceRef(ref) {
  return typeof ref === "string" && /^[0-9a-f]{32}$/.test(ref);
}

/** Ratchet floors must both exist, be finite, and be percentages
 *  (sweep 167 C5; bounds sweep 171). The old check `continue`d
 *  past a missing floor, so a baseline of {} (or a typo'd key)
 *  PASSed the ratchet checking nothing; an unbounded floor
 *  (-1 always PASSes, 101 can never PASS) is the same class. */
/** Sweep 173 D12: --update-baseline must refuse to write a floor
 *  --check would reject (baselineFloorsOk: finite, >0, <=100). A
 *  0% figure (empty/broken raw) used to write floor 0, bricking the
 *  ratchet until hand-edited. */
export function canWriteBaseline(current) {
  return baselineFloorsOk({ ts: current });
}

export function baselineFloorsOk(baseline) {
  return ["servedLinePct", "overallLinePct"].every((key) => {
    const v = baseline?.ts?.[key];
    return Number.isFinite(v) && v > 0 && v <= 100;
  });
}
