// Sweep 192 audit pins: Batches 120-123 + sweep189 drain (code-reading).
// Confirmed: MAPE overflow discarded the whole prediction result;
// Seahorse spare capacity could overflow via maximal-basalRespiration
// and a negative spare/maximal raised no warning; cleanroom counts under
// the first tabulated limit claimed exactly ISO 3 / ISO 5; normalized
// MI could display above 1 from float dust.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computePredictionErrorMetrics } from "../../src/stats/xy/prediction-error-metrics";
import { computeSeahorseOcr } from "../../src/stats/column/seahorse-ocr-bioenergetics";
import { computeIsoClass05, computeIsoClass5 } from "../../src/lib/cleanroom-iso-class-calc";
import { computeMutualInformation } from "../../src/stats/grouped/mutual-information-contingency";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("MAPE overflow nulls MAPE only, RMSE/MAE/bias survive", () => {
  const r = computePredictionErrorMetrics({ pairs: [
    { observed: 1e-308, predicted: 1e308 }, { observed: 2, predicted: 2 }] });
  assert.ok(r.ok, "result must not be discarded");
  assert.equal(r.mapePct, null);
  assert.ok(Number.isFinite(r.rmse) && Number.isFinite(r.mae));
});

check("Seahorse spare capacity finite at extreme phases; negative spare warns", () => {
  const r = computeSeahorseOcr({ phases: [0, 0, 1e308, 1e308] });
  assert.ok(r.ok && r.spareCapacity === 1e308);
  const neg = computeSeahorseOcr({ phases: [100, 50, 80, 10] });
  assert.ok(neg.ok && neg.spareCapacity === -20);
  assert.ok(JSON.stringify(neg.tableData.rows).includes("Warning"));
});

check("cleanroom under first limit is 'or cleaner', tabulated classes exact", () => {
  // Sweep190 lane C added the ISO 2 limit (4/m3 at >=0.5 um, the
  // first tabulated class there), superseding the ISO 3 start.
  const a = computeIsoClass05({ particlesPerM3: 0 });
  assert.ok(a.ok && a.band === "ISO 2 or cleaner" && a.isoClass === 2);
  const b = computeIsoClass5({ particlesPerM3: 0 });
  assert.ok(b.ok && b.band === "ISO 5 or cleaner");
  const c = computeIsoClass05({ particlesPerM3: 3520 });
  assert.ok(c.ok && c.band === "ISO 5");
});

check("normalized MI clamped to [0,1]; perfect dependence = 1", () => {
  const r = computeMutualInformation({ counts: [[50, 0], [0, 50]] });
  assert.ok(r.ok && r.normalizedMi <= 1 && r.normalizedMi > 0.999);
  const ind = computeMutualInformation({ counts: [[25, 25], [25, 25]] });
  assert.ok(ind.ok && ind.normalizedMi >= 0 && ind.miBits < 1e-9);
});

check("sweep192 chained; checks.ts has no caret-mangled escapes", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  assert.ok(pkg.scripts["test:sweep192"].includes("tests/sweep192/audit-fixes.ts"));
  assert.ok(pkg.scripts.test.includes("test:sweep192"), "sweep192 in npm test chain");
  const checks = readFileSync(new URL("../../tests/checks.ts", import.meta.url), "utf8");
  assert.ok(checks.includes('sweep192: "test:sweep192"'), "dirScripts knows sweep192");
  assert.ok(!/["']\^[@A-Z_[\\]/.test(checks), "no quoted caret spellings in checks.ts");
});

console.log(`${passed}/5 sweep192 checks passed.`);
