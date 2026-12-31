// Sweep197 Lane C pins (batches 198-204). UNRUN at authoring time.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeMountfordSim } from "../../src/stats/column/mountford-sim-calc";
import { computeRaoQ } from "../../src/stats/column/rao-quadratic-entropy";
import { computeGowerDist } from "../../src/stats/column/gowers-distance-calc";
import { computeCycWeightDose } from "../../src/lib/cycloserine-pk-dosing-calc";
import { computeTrzWeightDose } from "../../src/lib/terizidone-pk-dosing-calc";
import { computeEthWeightDose, computeEthTabCount } from "../../src/lib/ethionamide-pk-dosing-calc";
import { computeProWeightDose, computeProTabCourse } from "../../src/lib/prothionamide-pk-dosing-calc";
import { computePasPacketDose, computePasTshGiGate } from "../../src/lib/pas-tb-pk-dosing-calc";
import { computeCapSafetyGate } from "../../src/lib/capreomycin-pk-dosing-calc";

// Mountford subset/identical = ln(2), not +Infinity / bracket failure.
for (const inp of [{ a: 5, b: 10, j: 5 }, { a: 10, b: 5, j: 5 }, { a: 5, b: 5, j: 5 }]) {
  const r = computeMountfordSim(inp);
  assert.ok(r.ok && Math.abs(r.mountfordI - Math.LN2) < 1e-12, JSON.stringify(inp));
}
// Mountford overflow: huge counts rejected, not fabricated ~5e-7.
assert.equal(computeMountfordSim({ a: 1e308, b: 1e308, j: 1 }).ok, false);

// Rao: nonzero diagonal rejected (was Q inflated by self-distance).
assert.equal(computeRaoQ({ abundances: [50, 50], distances: [[5, 1], [1, 5]] }).ok, false);
const rao = computeRaoQ({ abundances: [50, 50], distances: [[0, 1], [1, 0]] });
assert.ok(rao.ok && Math.abs(rao.raoQ - 0.5) < 1e-12);

// Gower: overflow diff must not bypass range check (was dist=1 ok).
assert.equal(computeGowerDist({ groupA: [1e308], groupB: [-1e308], ranges: [Number.MAX_VALUE] }).ok, false);

// Whole-unit rounding disclosed + warned when outside stated range.
const eth = computeEthWeightDose({ weightKg: 20, mgPerKg: 15 }); // target 300, 1 tab=250=12.5mg/kg
assert.ok(eth.ok && eth.dailyMg === 300 && eth.roundedMg === 250 && eth.roundedWarning !== null);
const pro = computeProWeightDose({ weightKg: 20, mgPerKg: 15 });
assert.ok(pro.ok && pro.roundedMg === 250 && pro.roundedWarning !== null);
const cyc = computeCycWeightDose({ weightKg: 20, mgPerKg: 10 }); // target 200, 1 cap=250=12.5 in range
assert.ok(cyc.ok && cyc.roundedMg === 250 && cyc.roundedWarning === null);
const trz = computeTrzWeightDose({ weightKg: 60, mgPerKg: 12.5 });
assert.ok(trz.ok && trz.roundedMg === 750 && trz.roundedWarning === null);
const pas40 = computePasPacketDose({ weightKg: 40 }); // target 6g, 2 packets=8g
assert.ok(pas40.ok && pas40.dailyG === 6 && pas40.roundedG === 8);
const pas60 = computePasPacketDose({ weightKg: 60 }); // target 9g, 2 packets=8g
assert.ok(pas60.ok && pas60.dailyG === 9 && pas60.roundedG === 8);

// Supply counts whole tablets per day at the finalized nearest-
// 250mg dose, matching Weight Dose tabs250 (300mg target -> 1 tab
// = 250mg/day -> 180 supply; was fractional 216, then ceil 360
// which disagreed with the displayed regimen).
const supply = computeEthTabCount({ dailyMg: 300, days: 180 });
assert.ok(supply.ok && supply.totalTabs === 180);
const supply525 = computeEthTabCount({ dailyMg: 525, days: 180 });
assert.ok(supply525.ok && supply525.totalTabs === 360); // Tabs=2/day, not ceil 540
const supplyPro = computeProTabCourse({ dailyMg: 750, days: 180 });
assert.ok(supplyPro.ok && supplyPro.totalTabs === 540);

// Safety-gate second variables reachable in dialogs (source pins) and
// the gate logic itself holds at the previously-unreachable triggers.
const pasGate = computePasTshGiGate({ tshMiul: 2.5, giGrade: 3 });
assert.ok(pasGate.ok && pasGate.status.startsWith("HOLD"));
const capGate = computeCapSafetyGate({ potassiumMeqL: 4.0, auditoryShiftDb: 25 });
assert.ok(capGate.ok && capGate.status.startsWith("HOLD"));
const dialogPins: Array<[string, string]> = [
  ["src/components/pas-tb-pk-dosing-dialog.tsx", 'data-testid="pas-gi"'],
  ["src/components/capreomycin-pk-dosing-dialog.tsx", 'data-testid="cap-aud"'],
  ["src/components/ethionamide-pk-dosing-dialog.tsx", 'data-testid="eth-tsh"'],
  ["src/components/prothionamide-pk-dosing-dialog.tsx", 'data-testid="pro-tsh"'],
  ["src/components/cycloserine-pk-dosing-dialog.tsx", 'data-testid="cyc-mgkg"'],
  ["src/components/terizidone-pk-dosing-dialog.tsx", 'data-testid="trz-mgkg"'],
  ["src/components/ethionamide-pk-dosing-dialog.tsx", 'data-testid="eth-mgkg"'],
  ["src/components/ethionamide-pk-dosing-dialog.tsx", 'data-testid="eth-dmg"'],
  ["src/components/prothionamide-pk-dosing-dialog.tsx", 'data-testid="pro-dmg"'],
  ["src/components/glc-seq-5hmc-dialog.tsx", 'data-testid="glc-tot"'],
  ["src/components/bis-seq-methyl-qc-dialog.tsx", 'data-testid="bis-tot"'],
  ["src/components/smf-seq-footprint-dialog.tsx", 'data-testid="smf-tot"'],
  ["src/components/dnam-mod-enrichment-dialog.tsx", 'data-testid="dnm-inp"'],
  ["src/components/dip-seq-5hmc-dialog.tsx", 'data-testid="dip-inp"'],
  ["src/components/chip-exo-peak-dialog.tsx", 'data-testid="exo-bg"'],
  ["src/components/damid-seq-enrich-dialog.tsx", 'data-testid="dam-ctrl"'],
  ["src/components/glc-seq-5hmc-dialog.tsx", 'data-testid="glc-ov"'],
  ["src/components/damid-seq-enrich-dialog.tsx", 'data-testid="dam-ov"'],
];
for (const [file, needle] of dialogPins) {
  assert.ok(readFileSync(file, "utf8").includes(needle), `${file} missing ${needle}`);
}
console.log("ok   sweep197 c198-204 pins passed");
