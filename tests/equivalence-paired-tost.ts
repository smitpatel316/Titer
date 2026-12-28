/// <reference types="node" />
import assert from "node:assert/strict";
import { computePairedTost, parsePairedTostText } from "../src/stats/column/equivalence-paired-tost";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Paired TOST (ratio and difference scales) detects equivalence & rejects bad scale", () => {
  const p = parsePairedTostText("ref,test\n10.0,10.2\n12.0,11.9\n15.0,15.3\n18.0,17.8\n20.0,20.2\n14.0,14.1");
  assert.ok(p.ok);
  const r = computePairedTost({ pairs: p.pairs, scale: "ratio" });
  const d = computePairedTost({ pairs: p.pairs, scale: "difference" });
  assert.ok(r.ok && r.equivalent === true && r.ci90Lo > 0.8 && r.ci90Hi < 1.25);
  assert.ok(d.ok && d.equivalent === true && d.pTost < 0.05);
  const bad = computePairedTost({ pairs: p.pairs, scale: "bogus" });
  assert.ok(!bad.ok && bad.error.includes("scale must be one of"));
});

console.log(`\n${passed}/${passed} checks passed.`);
