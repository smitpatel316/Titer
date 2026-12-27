import assert from "node:assert/strict";
import {
  computeClonalScreening,
  computeEditingOutcomes,
  computeRnpComplex,
} from "../src/lib/crispr-editing-calc";

// Check 1: Diploid 60% KO / 20% HDR exact allelic outcomes
const out = computeEditingOutcomes({ indelPct: 60, hdrPct: 20, ploidy: 2 });
assert.equal(out.ok, true);
assert.ok(Math.abs(out.wtAllelePct - 20) < 1e-9);
assert.ok(Math.abs(out.homozygousKoPct - 36) < 1e-9);
assert.ok(Math.abs(out.atLeastOneHdrPct - 36) < 1e-9);
assert.ok(Math.abs(out.homozygousHdrPct - 4) < 1e-9);

// Check 2: RNP complex volumes exact
const rnp = computeRnpComplex({
  cas9Pmol: 20,
  sgrnaToCas9Ratio: 2,
  cas9StockUm: 20,
  sgrnaStockUm: 100,
  reactions: 4,
});
assert.equal(rnp.ok, true);
assert.ok(Math.abs(rnp.cas9VolUl - 1) < 1e-9);
assert.ok(Math.abs(rnp.sgrnaVolUl - 0.4) < 1e-9);
assert.ok(Math.abs(rnp.totalSgrnaVolUl - 1.6) < 1e-9);

// Check 3: Clonal screening exact formula & guards
const sc = computeClonalScreening({ targetClonePct: 10, confidencePct: 95 });
assert.equal(sc.ok, true);
assert.equal(sc.clonesRequired, Math.ceil(Math.log(0.05) / Math.log(0.9))); // 29

assert.equal(computeEditingOutcomes({ indelPct: 70, hdrPct: 40, ploidy: 2 }).ok, false);
assert.equal(computeClonalScreening({ targetClonePct: 0, confidencePct: 95 }).ok, false);
assert.equal(computeClonalScreening({ targetClonePct: 10, confidencePct: 100 }).ok, false);

console.log("crispr-editing-calc: 3/3 checks passed");
