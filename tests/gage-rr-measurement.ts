/// <reference types="node" />
import assert from "node:assert/strict";
import { computeGageRrAnova, parseGageRrText } from "../src/stats/column/gage-rr-measurement";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Balanced Gage R&R ANOVA computes AIAG %StudyVar, ndc, tolerance & verdict", () => {
  const text = "part,operator,value\nP1,OpA,10.1\nP1,OpA,10.3\nP1,OpB,10.2\nP1,OpB,10.0\nP2,OpA,15.0\nP2,OpA,15.2\nP2,OpB,15.1\nP2,OpB,14.9\nP3,OpA,20.1\nP3,OpA,19.9\nP3,OpB,20.0\nP3,OpB,20.2";
  const p = parseGageRrText(text);
  assert.ok(p.ok);
  const r = computeGageRrAnova({ obs: p.obs, tolerance: 15 });
  assert.ok(r.ok);
  assert.equal(r.parts, 3);
  assert.equal(r.operators, 2);
  assert.equal(r.replicates, 2);
  assert.ok(r.pctStudyVarGrr < 10, `%StudyVar=${r.pctStudyVarGrr}`);
  assert.equal(r.verdict, "Acceptable (<10%)");
  assert.ok(r.ndc >= 5);
  assert.ok(r.pctToleranceGrr !== null && r.pctToleranceGrr < 10);
});

check("Rejects NaN label and unbalanced cell design", () => {
  assert.equal(parseGageRrText("NaN,OpA,10\nP1,OpA,10\nP1,OpB,10\nP1,OpB,10\nP2,OpA,15\nP2,OpA,15\nP2,OpB,15\nP2,OpB,15").ok, false);
  const unbal = computeGageRrAnova({
    obs: [
      { part: "P1", operator: "A", value: 1 }, { part: "P1", operator: "A", value: 2 },
      { part: "P1", operator: "B", value: 1 }, { part: "P1", operator: "B", value: 2 },
      { part: "P2", operator: "A", value: 3 }, { part: "P2", operator: "A", value: 4 },
      { part: "P2", operator: "B", value: 3 }, { part: "P2", operator: "B", value: 4 },
      { part: "P2", operator: "B", value: 5 },
    ],
  });
  assert.equal(unbal.ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
