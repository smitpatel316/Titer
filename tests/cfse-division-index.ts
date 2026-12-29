import assert from "node:assert/strict";
import { computeCfseDivisionIndex, parseGenerationText } from "../src/stats/column/cfse-division-index";
const r = computeCfseDivisionIndex({ generations: [
  {generation:0,count:100},{generation:1,count:100},{generation:2,count:100}] });
assert.ok(r.ok && Math.abs(r.divisionIndex - 100/175) < 1e-12
  && r.proliferationIndex !== null && Math.abs(r.proliferationIndex - 100/75) < 1e-12
  && Math.abs(r.pctDivided - 100*75/175) < 1e-9);
const p = parseGenerationText("generation,count\n0,100\n1,100");
assert.ok(p.ok && p.generations.length === 2);
assert.ok(!parseGenerationText("NaN,100\n1,100").ok);
assert.ok(!computeCfseDivisionIndex({ generations: [{generation:0,count:0}] }).ok);
console.log("1/1 cfse-division-index tests passed.");
