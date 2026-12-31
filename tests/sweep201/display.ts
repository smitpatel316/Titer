// Sweep 201 pins (Batch 219 display): small nonzero values are
// not display-zeroed in exported tables; waist band label has no
// 0.59-0.6 gap; half-life time at 100% is +0. UNRUN at sweep time.
import assert from "node:assert/strict";
import { computeHldRemaining, computeHldTime } from "../../src/lib/half-life-decay-check-calc";
import { computeLdvTarget } from "../../src/lib/loading-dose-vd-check-calc";
import { computeMdrTarget } from "../../src/lib/maintenance-dose-rate-check-calc";
import { computePswGrams } from "../../src/lib/percent-solution-wv-check-calc";
import { computeWhtRatio } from "../../src/lib/waist-height-ratio-check-calc";
import { computeDrpDrops } from "../../src/lib/drop-factor-check-calc";

const hld = computeHldRemaining({ initialAmount: 100, halfLifeHours: 1, elapsedHours: 40 });
assert.ok(hld.ok && !JSON.stringify(hld.tableData).includes('"0.0000"') && !JSON.stringify(hld.tableData).includes('"0.00000"'), "tiny remaining not display-zeroed");
const t = computeHldTime({ halfLifeHours: 6, targetFractionPct: 100 });
assert.ok(t.ok && Object.is(t.hours, 0), "time to 100% is +0, not -0");
const ldv = computeLdvTarget({ loadingDoseMg: 1, vdL: 1000000 });
assert.ok(ldv.ok && JSON.stringify(ldv.tableData).includes("0.000001"), "tiny target concentration shown");
const mdr = computeMdrTarget({ rateMgH: 1, clearanceLh: 1000000 });
assert.ok(mdr.ok && JSON.stringify(mdr.tableData).includes("0.000001"), "tiny Css shown");
const psw = computePswGrams({ percentWv: 0.001, volumeMl: 1 });
assert.ok(psw.ok && JSON.stringify(psw.tableData).includes("0.00001"), "tiny solute grams shown");
const wht = computeWhtRatio({ waistCm: 104.125, heightCm: 175 });
assert.ok(wht.ok && /0\.5 to <0\.6/.test(wht.band), "waist band label covers 0.595");
const drp = computeDrpDrops({ volumeMl: 500, hours: 4, dropFactor: 20 });
assert.ok(drp.ok && JSON.stringify(drp.tableData).includes("rounded"), "whole-drop rate shown alongside exact");
console.log("sweep201 display pins ok");
