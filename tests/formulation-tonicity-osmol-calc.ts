/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeExcipientOsmolality,
  computeFreezingPointTonicity,
  computeNaClEquivTonicity,
  parseExcipientsText,
} from "../src/lib/formulation-tonicity-osmol-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("NaCl E-value tonicity and freezing-point depression", () => {
  const nacl = computeNaClEquivTonicity({ drugMassG: 1.0, eValue: 0.2, volumeMl: 100 });
  assert.ok(nacl.ok && Math.abs(nacl.adjustingAgentG - 0.7) < 1e-9);

  const fp = computeFreezingPointTonicity({ drugPctW_V: 1.0, deltaTf1Pct: 0.12, adjustingDeltaTf1Pct: 0.58, volumeMl: 100 });
  assert.ok(fp.ok && Math.abs(fp.remainingDeltaTf - 0.4) < 1e-9);
});

check("multi-excipient osmolality classifies 0.9% NaCl as Isotonic", () => {
  const parsed = parseExcipientsText("Name,g/L,MW,i,phi\nNaCl,9.0,58.44,2,0.93");
  assert.ok(parsed.ok);
  const res = computeExcipientOsmolality({ excipients: parsed.excipients });
  assert.ok(res.ok);
  assert.equal(res.verdict, "Isotonic");
  assert.ok(res.totalMOsmL > 280 && res.totalMOsmL < 290);

  assert.ok(!parseExcipientsText("NaN,9,58,2").ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
