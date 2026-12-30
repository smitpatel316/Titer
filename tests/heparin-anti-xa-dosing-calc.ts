import assert from "node:assert/strict";
import {
  computeLmwhEnoxaparinRenal,
  computeUfhAntiXaTitration,
  computeUfhBolusInfusion,
  parseStrictFinite,
} from "../src/lib/heparin-anti-xa-dosing-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("  "), null);
const st = computeUfhBolusInfusion({ weightKg: 70 });
assert.ok(st.ok && st.bolusUnits === 5600 && st.infusionUnitsHr === 1250);
const tit = computeUfhAntiXaTitration({ antiXaIUml: 0.25, currentRateUnitsHr: 1250, weightKg: 70 });
assert.ok(tit.ok && tit.newInfusionUnitsHr === 1400);
const lm = computeLmwhEnoxaparinRenal({ weightKg: 70, crclMlMin: 25 });
assert.ok(lm.ok && lm.doseMg === 70 && lm.interval.startsWith("q24h"));
assert.ok(!computeUfhBolusInfusion({ weightKg: 0 }).ok);
assert.ok(!computeLmwhEnoxaparinRenal({ weightKg: 70, crclMlMin: 0 }).ok);
console.log("1/1 heparin-anti-xa-dosing-calc tests passed.");
