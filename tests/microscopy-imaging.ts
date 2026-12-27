import assert from "node:assert/strict";
import {
  computeCameraSampling,
  computeImageSnr,
  computeOpticalResolution,
  parseStrictFinite,
} from "../src/lib/microscopy-imaging";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("GFP oil immersion widefield vs confocal resolution and NA > n guard", () => {
  const wf = computeOpticalResolution({
    modality: "widefield",
    wavelengthNm: 520,
    na: 1.4,
    refractiveIndex: 1.515,
  });
  const cf = computeOpticalResolution({
    modality: "confocal",
    wavelengthNm: 520,
    na: 1.4,
    refractiveIndex: 1.515,
  });
  assert.ok(wf.ok && cf.ok);
  assert.ok(Math.abs(wf.abbeXyNm - 520 / 2.8) < 1e-10);
  assert.ok(Math.abs(wf.rayleighXyNm - (0.61 * 520) / 1.4) < 1e-10);
  assert.ok(Math.abs(wf.axialZNm - (2 * 520 * 1.515) / (1.4 * 1.4)) < 1e-10);
  assert.ok(cf.abbeXyNm < wf.abbeXyNm && cf.axialZNm < wf.axialZNm);

  assert.equal(
    computeOpticalResolution({ modality: "widefield", wavelengthNm: 520, na: 1.4, refractiveIndex: 1.0 }).ok,
    false,
  );
});

check("sCMOS Nyquist sampling flags 60x undersampled and 100x optimal", () => {
  const c60 = computeCameraSampling({
    cameraPixelUm: 6.5,
    objectiveMag: 60,
    tubeLensFactor: 1.0,
    sensorWidthPx: 2048,
    sensorHeightPx: 2048,
    targetNyquistNm: 93,
  });
  const c100 = computeCameraSampling({
    cameraPixelUm: 6.5,
    objectiveMag: 100,
    tubeLensFactor: 1.0,
    sensorWidthPx: 2048,
    sensorHeightPx: 2048,
    targetNyquistNm: 93,
  });
  assert.ok(c60.ok && c100.ok);
  assert.ok(Math.abs(c60.effectivePixelNm - 6500 / 60) < 1e-10);
  assert.equal(c60.status, "Undersampled");
  assert.equal(c100.status, "Optimal Nyquist");
});

check("photon SNR matches exact shot+dark+read noise and rejects blank/bad inputs", () => {
  const snr = computeImageSnr({
    signalPhotons: 400,
    backgroundPhotons: 20,
    quantumEfficiency: 0.82,
    readNoiseE: 1.6,
    darkCurrentEPerSec: 0.05,
    exposureSec: 0.1,
  });
  assert.ok(snr.ok);
  assert.ok(Math.abs(snr.snr - 17.609) < 0.01);
  assert.equal(snr.roseCriterionMet, true);

  const dim = computeImageSnr({
    signalPhotons: 15,
    backgroundPhotons: 20,
    quantumEfficiency: 0.82,
    readNoiseE: 1.6,
    darkCurrentEPerSec: 0.05,
    exposureSec: 0.1,
  });
  assert.ok(dim.ok);
  assert.equal(dim.roseCriterionMet, false);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(computeImageSnr({ signalPhotons: 10, backgroundPhotons: 0, quantumEfficiency: 1.5, readNoiseE: 1, darkCurrentEPerSec: 0, exposureSec: 1 }).ok, false);
});

console.log(`microscopy-imaging: ${passed} passed`);
