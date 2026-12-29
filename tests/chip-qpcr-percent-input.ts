import assert from "node:assert/strict";
import { computeChipQpcrPercentInput, parseChipText } from "../src/stats/column/chip-qpcr-percent-input";
const r = computeChipQpcrPercentInput({ sites: [{ ctIp: 28, ctInput: 30, ctIgg: 34 }] });
assert.ok(r.ok && Math.abs(r.meanPercentInput - 4) < 1e-9 && r.meanFoldOverIgg === 64);
const p = parseChipText("ctIp,ctInput,ctIgg\n28,30,34\n29,30,35");
assert.ok(p.ok && p.sites.length === 2);
assert.ok(!parseChipText("NaN,30,34").ok);
assert.ok(!computeChipQpcrPercentInput({ sites: [{ ctIp: 0, ctInput: 30 }] }).ok);
console.log("1/1 chip-qpcr-percent-input tests passed.");
