import assert from "node:assert/strict";
import { computePrimerTm } from "../src/lib/primer-tm-gc-calc";
let passed = 0;
const r = computePrimerTm({ sequence: "ATGGCTAGCTAGCTACGATCG" });
assert.equal(r.ok, true);
if (r.ok) {
  assert.equal(r.length, 21);
  assert.ok(r.gcPct > 50 && r.gcPct < 60);
  assert.ok(r.nnTm > 55 && r.nnTm < 72);
  assert.ok(r.wallaceTm > r.nnTm); // Wallace overestimates at this length
}
passed++;
const gcRich = computePrimerTm({ sequence: "GCGCGCGCGCGCGCGCGC" });
const atRich = computePrimerTm({ sequence: "ATATATATATATATATAT" });
assert.equal(gcRich.ok && atRich.ok, true);
if (gcRich.ok && atRich.ok) assert.ok(gcRich.nnTm > atRich.nnTm + 15);
const moreSalt = computePrimerTm({ sequence: "ATGGCTAGCTAGCTACGATCG", naMm: 500, mgMm: 0 });
assert.equal(moreSalt.ok, true);
if (r.ok && moreSalt.ok) assert.ok(moreSalt.nnTm > r.nnTm);
passed++;
assert.equal(computePrimerTm({ sequence: "ACGTXACGTACGT" }).ok, false);
assert.equal(computePrimerTm({ sequence: "ACG" }).ok, false);
assert.equal(computePrimerTm({ sequence: "ATGGCTAGCTAGCTACGATCG", naMm: 0, mgMm: 0 }).ok, false);
passed++;

// CodeRabbit #817: self-complementary symmetry correction and the
// basic estimate is labelled unadjusted.
const selfComp = computePrimerTm({ sequence: "GCGCGCGCGCGCGCGCGC", naMm: 50, mgMm: 0, primerNm: 250 });
assert.equal(selfComp.ok, true);
if (selfComp.ok) {
  assert.ok(Math.abs(selfComp.nnTm - 77.252) < 0.01, `${selfComp.nnTm}`);
  assert.ok(selfComp.tableData.rows.some((row) => row[0]?.includes("unadjusted")));
  assert.ok(!selfComp.tableData.rows.some((row) => row[0]?.includes("salt-adjusted")));
}
passed++;
console.log(`primer-tm-gc-calc: ${passed}/4 checks passed`);
