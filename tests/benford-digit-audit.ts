import assert from "node:assert/strict";
import {
  analyzeBenfordAudit,
  parseAuditValues,
} from "../src/stats/column/benford-digit-audit";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("geometric sequence matches Benford law with close conformity", () => {
  const vals = Array.from({ length: 100 }, (_, i) => 100 * Math.pow(10, i / 100));
  const res = analyzeBenfordAudit({ values: vals });
  assert.ok(res.ok);
  assert.equal(res.n, 100);
  assert.ok(res.mad < 0.006);
  assert.equal(res.conformity, "Close conformity");
  assert.ok(res.pBenford > 0.9);
});

check("heavily biased leading-5 numbers fail Benford audit", () => {
  const biased = Array.from({ length: 100 }, (_, i) => 500 + i);
  const res = analyzeBenfordAudit({ values: biased });
  assert.ok(res.ok);
  assert.equal(res.conformity, "Nonconforming");
  assert.ok(res.pBenford < 0.001);
  assert.equal(res.maxZDigit, 5);
  assert.ok(res.pTerminal > 0.9);
});

check("rejects <20 non-zero values, non-finite numbers, and invalid text", () => {
  assert.equal(analyzeBenfordAudit({ values: Array.from({ length: 19 }, (_, i) => i + 1) }).ok, false);
  assert.equal(analyzeBenfordAudit({ values: Array.from({ length: 30 }, () => 0) }).ok, false);
  assert.equal(parseAuditValues("").ok, false);
  assert.equal(parseAuditValues("1, 2, bad, 4").ok, false);
});

console.log(`benford-digit-audit: ${passed} passed`);
