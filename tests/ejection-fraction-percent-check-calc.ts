// Batch 225 targeted pins: ejection-fraction-percent-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeEfpPercent, computeEfpStroke } from "../src/lib/ejection-fraction-percent-check-calc";
const a = computeEfpPercent({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeEfpStroke({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).ejectionFractionPercent - (50)) < 1e-9 * Math.max(1, Math.abs(50)), String((a as any).ejectionFractionPercent));
assert.ok(Math.abs((b as any).strokeVolumeMl - (60)) < 1e-9 * Math.max(1, Math.abs(60)), String((b as any).strokeVolumeMl));
assert.ok(!computeEfpPercent({ strokeVolumeMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeEfpPercent({ strokeVolumeMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeEfpPercent({ strokeVolumeMl: 130 } as never).ok, "invalid bound rejected");
assert.ok(!computeEfpStroke({ ejectionFractionPercent: 101 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeEfpPercent({ strokeVolumeMl: 0 }) as any).ejectionFractionPercent, 0, "zero stroke volume gives zero ejection fraction");
const nearCap = computeEfpPercent({ strokeVolumeMl: 9999.999, endDiastolicVolumeMl: 10000 }) as any; assert.ok(nearCap.ok && nearCap.tableData.rows[0][1] !== "100", "percent below 100 must not display as exactly 100");
assert.equal((a as any).tableData.rows[0][1], String(Number((50).toPrecision(15))), "sig-fig display pin");
console.log("ok   ejection-fraction-percent-check-calc tests passed");
