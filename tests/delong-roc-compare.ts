import assert from "node:assert/strict";
import { compareRocDeLong, parseRocPairRows, type RocPairRow } from "../src/stats/column/delong-roc-compare";

// Check 1: Strongly superior marker A vs noisy marker B
const rows: RocPairRow[] = [
  { label: 0, scoreA: 0.12, scoreB: 0.62 }, { label: 0, scoreA: 0.18, scoreB: 0.35 },
  { label: 0, scoreA: 0.25, scoreB: 0.71 }, { label: 0, scoreA: 0.21, scoreB: 0.44 },
  { label: 0, scoreA: 0.30, scoreB: 0.58 }, { label: 0, scoreA: 0.15, scoreB: 0.29 },
  { label: 0, scoreA: 0.28, scoreB: 0.66 }, { label: 0, scoreA: 0.22, scoreB: 0.41 },
  { label: 1, scoreA: 0.82, scoreB: 0.55 }, { label: 1, scoreA: 0.76, scoreB: 0.42 },
  { label: 1, scoreA: 0.91, scoreB: 0.63 }, { label: 1, scoreA: 0.85, scoreB: 0.38 },
  { label: 1, scoreA: 0.79, scoreB: 0.51 }, { label: 1, scoreA: 0.88, scoreB: 0.47 },
  { label: 1, scoreA: 0.93, scoreB: 0.69 }, { label: 1, scoreA: 0.74, scoreB: 0.45 },
];
const r1 = compareRocDeLong(rows);
assert.equal(r1.ok, true);
assert.ok(r1.aucA > 0.9);
assert.ok(r1.diff > 0.25);
assert.ok(r1.pValue < 0.05);

// Check 2: Identical markers give exact zero diff, zero SE, p=1
const rSame = compareRocDeLong(rows.map((r) => ({ ...r, scoreB: r.scoreA })));
assert.equal(rSame.ok, true);
assert.equal(rSame.diff, 0);
assert.equal(rSame.seDiff, 0);
assert.equal(rSame.pValue, 1);

// Check 3: Validation guards
assert.equal(compareRocDeLong(rows.slice(0, 6)).ok, false);
assert.equal(parseRocPairRows("2, 0.5, 0.6").ok, false);
assert.equal(compareRocDeLong(rows.map((r) => ({ ...r, label: 1 }))).ok, false);

console.log("delong-roc-compare: 3/3 checks passed");
