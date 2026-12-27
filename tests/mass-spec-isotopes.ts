import assert from "node:assert/strict";
import {
  computeEsiAdducts,
  computeIsotopePattern,
  parseMolecularFormula,
} from "../src/lib/mass-spec-isotopes";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("caffeine C8H10N4O2 computes exact monoisotopic mass and DBE=6", () => {
  const c = parseMolecularFormula("C8H10N4O2");
  assert.ok(c.ok);
  assert.ok(Math.abs(c.monoisotopicMass - 194.08037557) < 1e-6);
  assert.equal(c.dbe, 6);
});

check("ESI adducts compute exact [M+H]+ and [M-H]- shifts", () => {
  const c = parseMolecularFormula("C8H10N4O2");
  assert.ok(c.ok);
  const add = computeEsiAdducts(c.monoisotopicMass);
  assert.ok(add.ok);
  assert.ok(Math.abs(add.adducts[0].mz - (c.monoisotopicMass + 1.0072764666)) < 1e-9);
  assert.ok(Math.abs(add.adducts[5].mz - (c.monoisotopicMass - 1.0072764666)) < 1e-9);
});

check("chlorobenzene C6H5Cl shows ~32% M+2 isotope peak; rejects bad formulas", () => {
  const iso = computeIsotopePattern("C6H5Cl");
  assert.ok(iso.ok);
  assert.ok(iso.m2Pct > 31 && iso.m2Pct < 33);
  assert.ok(iso.m1Pct > 6 && iso.m1Pct < 7);

  assert.equal(parseMolecularFormula("").ok, false);
  assert.equal(parseMolecularFormula("C6H5Xx").ok, false);
  assert.equal(computeEsiAdducts(0).ok, false);
});

console.log(`mass-spec-isotopes: ${passed} passed`);
