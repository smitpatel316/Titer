/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBlandAltmanReplicates, parseReplicatePairsText } from "../src/stats/column/bland-altman-replicates";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Bland-Altman (2007) replicates ANOVA computes bias, variance components, LoA & RC", () => {
  const p = parseReplicatePairsText("subject,methodA,methodB\nS1,10.2,10.0\nS1,10.4,10.1\nS2,15.1,14.8\nS2,15.3,15.0\nS3,20.0,19.7\nS3,20.2,19.8\nS4,25.4,25.0\nS4,25.1,24.9");
  assert.ok(p.ok);
  const r = computeBlandAltmanReplicates({ rows: p.rows });
  assert.ok(r.ok);
  assert.equal(r.nSubjects, 4);
  assert.equal(r.nObs, 8);
  assert.ok(r.bias > 0.2 && r.bias < 0.4);
  assert.ok(r.loaLo < r.bias && r.bias < r.loaHi);
  assert.ok(r.rcWithin > 0);
});

check("Rejects NaN subject label and zero within-subject df", () => {
  assert.equal(parseReplicatePairsText("NaN,1,1\nS2,2,2\nS3,3,3\nS4,4,4").ok, false);
  const noRep = computeBlandAltmanReplicates({
    rows: [
      { subject: "S1", methodA: 1, methodB: 1 },
      { subject: "S2", methodA: 2, methodB: 2 },
      { subject: "S3", methodA: 3, methodB: 3 },
      { subject: "S4", methodA: 4, methodB: 4 },
    ],
  });
  assert.equal(noRep.ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
