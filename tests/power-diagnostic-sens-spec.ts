import assert from "node:assert/strict";
import { computePowerDiagnosticSensSpec } from "../src/stats/column/power-diagnostic-sens-spec";

const r = computePowerDiagnosticSensSpec({ sens: 0.9, spec: 0.85, prevalence: 0.2, halfWidth: 0.05, alpha: 0.05 });
assert.ok(r.ok && r.nDiseased === 139 && r.nTotalSens === 695 && r.nRequired === 695 && r.limitingMetric === "Sensitivity");
assert.ok(!computePowerDiagnosticSensSpec({ sens: 1.1, spec: 0.85, prevalence: 0.2 }).ok);
assert.ok(!computePowerDiagnosticSensSpec({ sens: 0.9, spec: 0.85, prevalence: 0 }).ok);
console.log("1/1 power-diagnostic-sens-spec tests passed.");
