/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeLigandEfficiency,
  computeLogDAtPh,
  computePhSolubility,
} from "../src/lib/lipophilicity-logd-pka-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("logD(pH) for acid, base, and zwitterion", () => {
  const acid = computeLogDAtPh({ logP: 3.2, pka: 5.4, ph: 7.4, ionClass: "acid" });
  assert.ok(acid.ok);
  assert.ok(Math.abs(acid.logD - (3.2 - Math.log10(1 + 100))) < 1e-9);

  const base = computeLogDAtPh({ logP: 3.0, pka: 7.4, ph: 7.4, ionClass: "base" });
  assert.ok(base.ok && Math.abs(base.logD - (3.0 - Math.log10(2))) < 1e-9);

  const zwit = computeLogDAtPh({ logP: 2.0, pka: 4.0, pkaBase: 9.0, ph: 6.5, ionClass: "zwitterion" });
  assert.ok(zwit.ok && zwit.logD < 0);

  const bad = computeLogDAtPh({ logP: 2, pka: 5, ph: 7, ionClass: "neutral" as "acid" });
  assert.ok(!bad.ok && bad.error.includes("ionClass"));
});

check("pH solubility and ligand efficiency metrics", () => {
  const sol = computePhSolubility({ s0UgMl: 10, pka: 5.4, ph: 7.4, ionClass: "acid" });
  assert.ok(sol.ok && Math.abs(sol.solubilityUgMl - 1010) < 1e-9);

  const le = computeLigandEfficiency({ ic50Nm: 100, heavyAtomCount: 25, cLogP: 2.5 });
  assert.ok(le.ok);
  assert.ok(Math.abs(le.pIc50 - 7) < 1e-9);
  assert.ok(Math.abs(le.le - (1.37 * 7) / 25) < 1e-9);
  assert.ok(Math.abs(le.lle - 4.5) < 1e-9);
});

console.log(`\n${passed}/${passed} checks passed.`);
