// Batch 222 targeted pins: temperature-fahrenheit-celsius-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeTfcCelsius, computeTfcFahrenheit } from "../src/lib/temperature-fahrenheit-celsius-check-calc";
const a = computeTfcCelsius({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeTfcFahrenheit({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).celsius - (37.0)) < 1e-9 * Math.max(1, Math.abs(37.0)), String((a as any).celsius));
assert.ok(Math.abs((b as any).fahrenheit - (98.6)) < 1e-9 * Math.max(1, Math.abs(98.6)), String((b as any).fahrenheit));
assert.ok(!computeTfcCelsius({ fahrenheit: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeTfcCelsius({ fahrenheit: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeTfcCelsius({ fahrenheit: -500 } as never).ok, "invalid bound rejected");
assert.ok(!computeTfcFahrenheit({ celsius: -300 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   temperature-fahrenheit-celsius-check-calc tests passed");
