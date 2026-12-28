/// <reference types="node" />
import assert from "node:assert/strict";
import { computeDetergentMicelle, computeLipidStockFilm, computeLiposomeLamellarity, parseLipidFilmText } from "../src/lib/membrane-lipid-cmc-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Detergent micelle CMC, liposome lamellarity, and thin-film lipid stock", () => {
  const d = computeDetergentMicelle({ preset: "DDM", totalConcMm: 2 });
  assert.ok(d.ok && Math.abs(d.freeMonomerMm - 0.17) < 1e-12 && d.micelleConcMm > 0 && d.dialyzable === false);
  const og = computeDetergentMicelle({ preset: "OG", totalConcMm: 10 });
  assert.ok(og.ok && og.micelleConcMm === 0 && og.dialyzable === true);

  const lip = computeLiposomeLamellarity({ diameterNm: 100, lipidConcMm: 1 });
  assert.ok(lip.ok && lip.lipidsPerVesicle > 50000 && lip.vesicleConcNm > 0);

  const p = parseLipidFilmText("name,molPct,mwDa,stockMgMl\nPOPC,70,760.1,25\nChol,30,386.7,10");
  assert.ok(p.ok);
  const f = computeLipidStockFilm({ totalUmol: 10, components: p.components });
  assert.ok(f.ok && f.items.length === 2 && f.totalMassMg > 0 && f.totalVolUl > 0);
  assert.equal(parseLipidFilmText("NaN,100,500,10").ok, false);
  assert.equal(computeLipidStockFilm({ totalUmol: 10, components: [{ name: "POPC", molPct: 80, mwDa: 760, stockMgMl: 25 }] }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
