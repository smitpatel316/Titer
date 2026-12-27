import assert from "node:assert/strict";
import {
  computeLibraryMolarity,
  computePoolBalance,
  computeSequencingCoverage,
  parseStrictFinite,
} from "../src/lib/ngs-sequencing-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("library molarity computes exact stock nM, dilution volumes, and flags low stock", () => {
  const ok = computeLibraryMolarity({
    concNgPerUl: 13.2,
    fragmentBp: 400,
    targetNm: 4,
    targetVolUl: 25,
  });
  assert.ok(ok.ok);
  assert.ok(Math.abs(ok.stockNm - 50) < 1e-12);
  assert.equal(ok.feasible, true);
  assert.ok(ok.libraryVolUl !== null && Math.abs(ok.libraryVolUl - 2) < 1e-12);
  assert.ok(ok.bufferVolUl !== null && Math.abs(ok.bufferVolUl - 23) < 1e-12);

  const low = computeLibraryMolarity({
    concNgPerUl: 1.0,
    fragmentBp: 400,
    targetNm: 4,
    targetVolUl: 25,
  });
  assert.ok(low.ok);
  assert.equal(low.feasible, false);
  assert.equal(low.libraryVolUl, null);
});

check("coverage computes WGS raw yield, PE/SE clusters, and Lander-Waterman fraction", () => {
  const pe = computeSequencingCoverage({
    genomeMb: 3000,
    targetDepth: 30,
    readLengthBp: 150,
    pairedEnd: true,
    overheadPct: 10,
  });
  assert.ok(pe.ok);
  assert.ok(Math.abs(pe.effectiveGb - 90) < 1e-12);
  assert.ok(Math.abs(pe.rawGb - 100) < 1e-12);
  assert.ok(Math.abs(pe.clustersMillions - 1000 / 3) < 1e-10);

  const se = computeSequencingCoverage({
    genomeMb: 3000,
    targetDepth: 5,
    readLengthBp: 150,
    pairedEnd: false,
    overheadPct: 10,
  });
  assert.ok(se.ok);
  assert.equal(se.bpPerCluster, 150);
  assert.ok(Math.abs(se.coveredFraction - (1 - Math.exp(-5))) < 1e-12);
});

check("pool balance evaluates PhiX, sample pass/fail, and rejects invalid inputs", () => {
  const pass = computePoolBalance({
    totalClustersM: 400,
    phixPct: 5,
    nSamples: 20,
    minClustersPerSampleM: 15,
  });
  assert.ok(pass.ok);
  assert.ok(Math.abs(pass.clustersPerSampleM - 19) < 1e-12);
  assert.equal(pass.pass, true);

  const fail = computePoolBalance({
    totalClustersM: 400,
    phixPct: 5,
    nSamples: 30,
    minClustersPerSampleM: 15,
  });
  assert.ok(fail.ok);
  assert.ok(Math.abs(fail.clustersPerSampleM - 380 / 30) < 1e-12);
  assert.equal(fail.pass, false);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(parseStrictFinite("   "), null);
  assert.equal(
    computePoolBalance({ totalClustersM: 400, phixPct: 5, nSamples: 2.5, minClustersPerSampleM: 10 }).ok,
    false,
  );
  assert.equal(
    computeSequencingCoverage({ genomeMb: 100, targetDepth: 10, readLengthBp: 150, pairedEnd: true, overheadPct: 100 }).ok,
    false,
  );
  assert.equal(
    computeLibraryMolarity({ concNgPerUl: 0, fragmentBp: 400, targetNm: 4, targetVolUl: 25 }).ok,
    false,
  );
});

console.log(`ngs-sequencing-calc: ${passed} passed`);
