// Batch 224 targeted pins: minute-ventilation-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeMvnVentilation, computeMvnTidal } from "../src/lib/minute-ventilation-check-calc";
const a = computeMvnVentilation({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeMvnTidal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).minuteVentilationMlPerMinute - (6000)) < 1e-9 * Math.max(1, Math.abs(6000)), String((a as any).minuteVentilationMlPerMinute));
assert.ok(Math.abs((b as any).tidalVolumeMl - (500)) < 1e-9 * Math.max(1, Math.abs(500)), String((b as any).tidalVolumeMl));
assert.ok(!computeMvnVentilation({ tidalVolumeMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeMvnVentilation({ tidalVolumeMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.equal((computeMvnVentilation({ breathsPerMinute: 12.5 }) as any).minuteVentilationMlPerMinute, 6250, "fractional average breath rate allowed");
assert.ok(!computeMvnVentilation({ breathsPerMinute: -1 } as never).ok, "invalid bound rejected");
assert.ok(!computeMvnTidal({ breathsPerMinute: 0 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeMvnVentilation({ tidalVolumeMl: 0 }) as any).minuteVentilationMlPerMinute, 0, "zero tidal volume allowed");
assert.equal((computeMvnTidal({ minuteVentilationMlPerMinute: 0 }) as any).tidalVolumeMl, 0, "zero minute ventilation allowed");
console.log("ok   minute-ventilation-check-calc tests passed");
