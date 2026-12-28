/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computePeptideChargePi,
  computePeptideExtinction,
  computePeptideHydropathy,
} from "../src/lib/isoelectric-charge-peptide-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("charge & pI for acidic/basic peptides and standard 20-AA", () => {
  const all = computePeptideChargePi({ sequence: "acdefghiklmnpqrstvwy", ph: 7.4 });
  assert.ok(all.ok);
  assert.equal(all.length, 20);
  assert.ok(all.pi > 5 && all.pi < 8.5);

  const basic = computePeptideChargePi({ sequence: "KKKKK", ph: 7.4 });
  assert.ok(basic.ok);
  assert.ok(basic.netCharge > 4.5 && basic.pi > 10.5);
});

check("Pace 280 nm extinction coefficient with disulfides", () => {
  const res = computePeptideExtinction({ sequence: "AWCYC", cystines: 1, concMgMl: 2 });
  assert.ok(res.ok);
  assert.equal(res.epsilon280M, 5500 + 1490 + 125);
  assert.ok(res.expectedA280 !== null && Math.abs(res.expectedA280 - res.a280At1MgMl * 2) < 1e-12);

  const badSs = computePeptideExtinction({ sequence: "AWCYC", cystines: 2 });
  assert.ok(!badSs.ok && badSs.error.includes("cystines"));
});

check("Kyte-Doolittle hydropathy and strict IUPAC validation", () => {
  const hyd = computePeptideHydropathy({ sequence: "IIILLLAAA" });
  assert.ok(hyd.ok);
  assert.ok(hyd.gravy > 3.0);
  assert.ok(hyd.aliphaticIndex > 200);
  assert.equal(hyd.hydrophobicPct, 100);

  const bad = computePeptideChargePi({ sequence: "ACDEFX" });
  assert.ok(!bad.ok && bad.error.includes("X"));

  const empty = computePeptideHydropathy({ sequence: "   " });
  assert.ok(!empty.ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
