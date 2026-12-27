import assert from "node:assert/strict";
import { computeDegreeOfLabeling, computeFret, computeMicroscopyResolution } from "../src/lib/spectroscopy-optics";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("FRET at r = R0 gives E = 0.5 and photobleach round-trips cleanly", () => {
  const d = computeFret({ mode: "distance", rNm: 4.9, r0Nm: 4.9 });
  assert.ok(!("error" in d));
  assert.ok(Math.abs(d.efficiency - 0.5) < 1e-12);
  assert.ok(Math.abs(d.efficiencyPct - 50) < 1e-10);

  const pb = computeFret({ mode: "photobleach", donorPre: 50, donorPost: 100, r0Nm: 4.9 });
  assert.ok(!("error" in pb));
  assert.ok(Math.abs(pb.efficiency - 0.5) < 1e-12);
  assert.ok(Math.abs(pb.distanceNm - 4.9) < 1e-10);
});

check("microscopy widefield vs confocal resolution and Nyquist sampling", () => {
  const wf = computeMicroscopyResolution({
    wavelengthNm: 520,
    na: 1.4,
    refractiveIndex: 1.515,
    modality: "widefield",
  });
  assert.ok(!("error" in wf));
  assert.ok(Math.abs(wf.abbeLateralNm - 520 / 2.8) < 1e-9);
  assert.ok(Math.abs(wf.rayleighLateralNm - (0.61 * 520) / 1.4) < 1e-9);
  assert.ok(Math.abs(wf.nyquistLateralNm - 520 / 5.6) < 1e-9);

  const cf = computeMicroscopyResolution({
    wavelengthNm: 520,
    na: 1.4,
    refractiveIndex: 1.515,
    modality: "confocal",
  });
  assert.ok(!("error" in cf));
  assert.ok(cf.rayleighLateralNm < wf.rayleighLateralNm);
  assert.ok(cf.nyquistLateralNm < wf.nyquistLateralNm);
  assert.ok(cf.nyquistAxialNm < wf.nyquistAxialNm);
});

check("DOL calculates exact IgG dye-to-protein ratio and assessment", () => {
  const res = computeDegreeOfLabeling({
    a280: 1.0,
    aDye: 1.0,
    proteinExtinctionM: 210000,
    dyeExtinctionM: 73000,
    cf280: 0.11,
    pathLengthCm: 1.0,
  });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.a280Corrected - 0.89) < 1e-12);
  const expectedDol = 1.0 / 73000 / (0.89 / 210000);
  assert.ok(Math.abs(res.dol - expectedDol) < 1e-9);
  assert.equal(res.assessment, "Optimal (2–6)");
});

check("optical and absorbance guards return structured errors", () => {
  assert.ok(
    "error" in
      computeMicroscopyResolution({
        wavelengthNm: 520,
        na: 1.52,
        refractiveIndex: 1.515,
        modality: "widefield",
      }),
  );
  assert.ok(
    "error" in
      computeDegreeOfLabeling({
        a280: 0.1,
        aDye: 2.0,
        proteinExtinctionM: 210000,
        dyeExtinctionM: 73000,
        cf280: 0.11,
      }),
  );
  assert.ok("error" in computeFret({ mode: "photobleach", donorPre: 120, donorPost: 100, r0Nm: 4.9 }));
});

check("sweep179 C12/C16: axial FWHM formula and modality guard", () => {
  const wf = computeMicroscopyResolution({ wavelengthNm: 520, na: 1.4, refractiveIndex: 1.515, modality: "widefield" });
  assert.ok(!("error" in wf));
  const expected = (0.88 * 520) / (1.515 - Math.sqrt(1.515 ** 2 - 1.4 ** 2));
  assert.ok(Math.abs(wf.axialResolutionNm - expected) < 1e-9);
  assert.ok(wf.axialResolutionNm > 450 && wf.axialResolutionNm < 530);
  assert.ok(
    "error" in
      computeMicroscopyResolution({ wavelengthNm: 520, na: 1.4, refractiveIndex: 1.515, modality: "STED" as never }),
  );
});

console.log(`spectroscopy-optics: ${passed} passed`);
