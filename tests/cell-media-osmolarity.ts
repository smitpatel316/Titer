import assert from "node:assert/strict";
import {
  computeCryoMediaMix,
  computeIncubatorGas,
  computeSolutionOsmolarity,
} from "../src/lib/cell-media-osmolarity";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  
check("sweep179 D13: dissolved O2 temperature dependence; whole vials only", () => {
  const warm = computeIncubatorGas({ atmPressureMmHg: 760, tempC: 37, co2Pct: 5, o2Pct: 20.95 });
  const cool = computeIncubatorGas({ atmPressureMmHg: 760, tempC: 25, co2Pct: 5, o2Pct: 20.95 });
  assert.ok(!("error" in warm) && !("error" in cool));
  assert.ok(cool.dissolvedO2MicroMolar > warm.dissolvedO2MicroMolar);
  assert.ok(cool.table.rows.some((r) => r[0]!.includes("25°C")));

  assert.ok(
    "error" in computeCryoMediaMix({
      vialCount: 2.5, volumePerVialMl: 1, finalDmsoPct: 10, finalSerumPct: 20,
    }),
  );
});

console.log(`ok   ${name}`);
  passed++;
}

check("osmolarity computes exact 300 mOsm/L and classifies osmolarity bands (not tonicity)", () => {
  const iso = computeSolutionOsmolarity([
    { name: "NaCl", molarityM: 0.14, dissociationI: 2 },
    { name: "KCl", molarityM: 0.005, dissociationI: 2 },
    { name: "Glucose", molarityM: 0.01, dissociationI: 1 },
  ]);
  assert.ok(!("error" in iso));
  assert.ok(Math.abs(iso.totalMosmPerL - 300) < 1e-9);
  assert.ok(iso.tonicity.startsWith("Iso-osmolar"));

  const hypo = computeSolutionOsmolarity([{ name: "NaCl", molarityM: 0.05, dissociationI: 2 }]);
  assert.ok(!("error" in hypo) && hypo.tonicity.startsWith("Hypo-osmolar"));

  const hyper = computeSolutionOsmolarity([{ name: "NaCl", molarityM: 0.25, dissociationI: 2 }]);
  assert.ok(!("error" in hyper) && hyper.tonicity.startsWith("Hyper-osmolar"));
});

check("2x cryo freezing media computes exact volumes and refuses >100% solute concentrate", () => {
  const cryo = computeCryoMediaMix({
    vialCount: 10,
    volumePerVialMl: 1.0,
    overagePct: 0,
    finalDmsoPct: 10,
    finalSerumPct: 20,
    prepareAs2x: true,
  });
  assert.ok(!("error" in cryo));
  assert.ok(Math.abs(cryo.totalMixMl - 5.0) < 1e-9);
  assert.ok(Math.abs(cryo.dmsoMl - 1.0) < 1e-9);
  assert.ok(Math.abs(cryo.serumMl - 2.0) < 1e-9);
  assert.ok(Math.abs(cryo.baseMediaMl - 2.0) < 1e-9);

  assert.ok(
    "error" in
      computeCryoMediaMix({
        vialCount: 10,
        volumePerVialMl: 1,
        finalDmsoPct: 10,
        finalSerumPct: 50,
        prepareAs2x: true,
      }),
  );
});

check("incubator gas at 37°C computes Antoine pH2O and altitude effect", () => {
  const sea = computeIncubatorGas({ atmPressureMmHg: 760, tempC: 37, co2Pct: 5, o2Pct: 20.95 });
  assert.ok(!("error" in sea));
  assert.ok(Math.abs(sea.pH2OMmHg - 47.07) < 0.2);
  assert.ok(Math.abs(sea.pCo2MmHg - 35.65) < 0.1);
  assert.ok(Math.abs(sea.pO2MmHg - 149.36) < 0.2);

  const denver = computeIncubatorGas({ atmPressureMmHg: 630, tempC: 37, co2Pct: 5, o2Pct: 20.95 });
  assert.ok(!("error" in denver));
  assert.ok(denver.pO2MmHg < sea.pO2MmHg);
});

console.log(`cell-media-osmolarity: ${passed} passed`);
