/// <reference types="node" />
import assert from "node:assert/strict";
import { computeR1Reversible, computeR2TdiMbi, computeR3Induction } from "../src/lib/drug-interaction-ddi-static-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("ICH M12 static DDI R1, R1,gut, R2 (TDI) and R3 (induction) risk flags", () => {
  const r1 = computeR1Reversible({ iMaxUM: 0.2, kiUM: 5, iGutUM: 100 });
  assert.ok(r1.ok && Math.abs(r1.r1 - 1.04) < 1e-12 && r1.flagSystemic === true && r1.flagGut === true);
  const r2 = computeR2TdiMbi({ kInactPerMin: 0.01, kI_uM: 5, iMaxUM: 0.2 });
  assert.ok(r2.ok && r2.r2 > 1.25 && r2.flagged === true);
  const r3 = computeR3Induction({ eMaxFold: 10, ec50uM: 5, iMaxUM: 0.2 });
  assert.ok(r3.ok && r3.r3 <= 0.8 && r3.flagged === true);
  assert.equal(computeR1Reversible({ iMaxUM: 1, kiUM: 0 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
