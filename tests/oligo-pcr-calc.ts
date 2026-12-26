import assert from "node:assert/strict";
import {
  analyzeOligo,
  computePcrMasterMix,
  convertNucleicAcid,
} from "../src/lib/oligo-pcr-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("converts dsDNA ng <-> pmol <-> copies accurately", () => {
  const fwd = convertNucleicAcid({ kind: "dsdna", length: 1000, massNg: 660 });
  assert.ok(!("error" in fwd));
  assert.ok(Math.abs(fwd.molesPmol - 1.0) < 1e-9);
  assert.ok(Math.abs(fwd.copies - 6.02214076e11) / 6.02214076e11 < 1e-9);

  const rev = convertNucleicAcid({ kind: "dsdna", length: 1000, molesPmol: 1.0 });
  assert.ok(!("error" in rev));
  assert.ok(Math.abs(rev.massNg - 660) < 1e-9);
});

check("analyzes primer GC%, MW, and Tm and rejects invalid bases", () => {
  const res = analyzeOligo("ATGC ATGC GCGC ATAT ATGC", 50);
  assert.ok(!("error" in res));
  assert.equal(res.length, 20);
  assert.ok(Math.abs(res.gcPct - 50) < 1e-9);
  assert.equal(res.method, "salt-adjusted");
  assert.ok(res.tmSaltAdjustedC > 40 && res.tmSaltAdjustedC < 75);

  const short = analyzeOligo("ATGCGCAT");
  assert.ok(!("error" in short));
  assert.equal(short.method, "wallace");
  assert.equal(short.tmBasicC, 24);

  assert.ok("error" in analyzeOligo("ATGX"));
});

check("scales PCR master mix with overage and refuses overflow volume", () => {
  const mix = computePcrMasterMix({
    reactions: 10,
    rxnVolumeUl: 25,
    overagePct: 10,
    components: [
      { name: "2x Mix", perRxnUl: 12.5 },
      { name: "Primers", perRxnUl: 2.0 },
    ],
  });
  assert.ok(!("error" in mix));
  assert.ok(Math.abs(mix.effectiveReactions - 11) < 1e-9);
  assert.ok(Math.abs(mix.waterPerRxnUl - 10.5) < 1e-9);
  assert.ok(Math.abs(mix.totalMasterMixUl - 275) < 1e-9);

  assert.ok(
    "error" in
      computePcrMasterMix({
        reactions: 10,
        rxnVolumeUl: 10,
        components: [{ name: "Mix", perRxnUl: 15 }],
      }),
  );
});


check("sweep-176 B12: ambiguous/fractional inputs refused; U labelled as dU assumption", () => {
  assert.ok(
    "error" in convertNucleicAcid({ kind: "dsdna", length: 1000, massNg: 660, molesPmol: 1 }),
  );
  assert.ok("error" in convertNucleicAcid({ kind: "dsdna", length: 1000.5, massNg: 660 }));
  assert.ok(
    "error" in
      computePcrMasterMix({
        reactions: 10.5,
        rxnVolumeUl: 25,
        components: [{ name: "Mix", perRxnUl: 12.5 }],
      }),
  );
  const withU = analyzeOligo("AUGCAUGCAUGCAUGCAUGC", 50);
  assert.ok(!("error" in withU));
  if ("error" in withU) return;
  assert.ok(withU.warnings.some((w) => w.includes("deoxyuridine")));
  const noU = analyzeOligo("ATGCATGCATGCATGCATGC", 50);
  assert.ok(!("error" in noU));
  if ("error" in noU) return;
  assert.equal(noU.warnings.length, 0);
});

console.log(`\n${passed}/4 checks passed.`);
