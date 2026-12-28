/// <reference types="node" />
import assert from "node:assert/strict";
import { computeNnDuplexThermo, computeOligoExtinction260, computeOwczarzySaltTm } from "../src/lib/oligo-duplex-gibbs-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("SantaLucia NN duplex ΔG37 < 0, palindrome detected, salt raises Tm", () => {
  const lowNa = computeNnDuplexThermo({ sequence: "ATGCGTACGCAT", naMm: 50 });
  const highNa = computeNnDuplexThermo({ sequence: "ATGCGTACGCAT", naMm: 500 });
  assert.ok(lowNa.ok && highNa.ok);
  assert.equal(lowNa.isSelfComplementary, true);
  assert.ok(lowNa.deltaG37 < 0);
  assert.ok(highNa.tmC > lowNa.tmC);

  const eco = computeNnDuplexThermo({ sequence: "GAATTC", naMm: 100 });
  assert.ok(eco.ok && eco.isSelfComplementary);
  assert.equal(computeNnDuplexThermo({ sequence: "ATGXCG" }).ok, false);
});

check("Owczarzy salt regimes and ssDNA extinction ε_260 exact check", () => {
  const mono = computeOwczarzySaltTm({ tm1MC: 65, gcFraction: 0.5, lengthBp: 20, naMm: 100, mgMm: 0 });
  const mixed = computeOwczarzySaltTm({ tm1MC: 65, gcFraction: 0.5, lengthBp: 20, naMm: 50, mgMm: 1.5 });
  const div = computeOwczarzySaltTm({ tm1MC: 65, gcFraction: 0.5, lengthBp: 20, naMm: 1, mgMm: 10 });
  assert.ok(mono.ok && mono.regime === "monovalent");
  assert.ok(mixed.ok && mixed.regime === "mixed");
  assert.ok(div.ok && div.regime === "divalent");

  const ext = computeOligoExtinction260({ sequence: "ACGT", a260: 1 });
  assert.ok(ext.ok);
  // DI(AC)+DI(CG)+DI(GT) - MONO(C) - MONO(G) = 21200+18000+20000 - 7400 - 11500 = 40300
  assert.equal(ext.eps260, 40300);
  assert.ok(ext.concUm > 20 && ext.concUm < 30);
});

console.log(`\n${passed}/${passed} checks passed.`);
