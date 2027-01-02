// Sweep cycle 197 lane A pins (wiring / claims / sweep196 drain audit).
// UNRUN in-lane (code-reading only); drain chains this file into the
// existing test:sweep197 leg (package.json is drain-owned), then runs
// it plus the gate. Window ddfaca28..850099a0 (Batches 191-217, hub
// 716 -> 824). Registry = hub panels + dialog mounts = MCP cases =
// MCP examples held set-equal at 824 (441 panels + 383 dialogs);
// categories 249/220/172/129/54. Confirmed residue pinned below.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import { WHAT_S_NEW } from "../../src/lib/whats-new";
import { computeEmbWeightDose } from "../../src/lib/ethambutol-tb-pk-dosing-calc";
import { computeForbesAssoc } from "../../src/stats/column/forbes-assoc-index";
import { computeWilliamsBeta } from "../../src/stats/column/williams-beta-turn";
import { computeChordDistance } from "../../src/stats/column/chord-distance-calc";
import { computePiankaOverlap } from "../../src/stats/column/pianka-niche-overlap";
import { computeRenkonenSim } from "../../src/stats/column/renkonen-percent-sim";
import { computeSchoenerOverlap } from "../../src/stats/column/schoener-niche-overlap";
import { computeRuzickaSim } from "../../src/stats/column/ruzicka-sim-calc";
import { computeKvalsethEvenness } from "../../src/stats/column/kvalseth-evenness-calc";
import { computeMolinariEvenness } from "../../src/stats/column/molinari-evenness-calc";
import { computePattenEvenness } from "../../src/stats/column/patten-evenness-calc";
import { computeMorisitaHornOverlap } from "../../src/stats/column/morisita-horn-overlap";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

check("registry is 1032 unique tools (968 shipped + Batches 227-239 add 64); What's New 2.59.0 grows to 1032, history stays shipped", () => {
  assert.equal(WORKBENCH_TOOLS.length, 1032);
  assert.equal(new Set(WORKBENCH_TOOLS.map((t) => t.id)).size, 1032);
  assert.ok(WHAT_S_NEW[0].title.includes("grows to 1032 tools"), WHAT_S_NEW[0].title);
  assert.ok(WHAT_S_NEW[0].items[0].includes("hub of 1032 tools adds 64"));
  assert.ok(WHAT_S_NEW[1].title.includes("968 tools"), WHAT_S_NEW[1].title);
});

check("ethambutol weight dose is capped at 1600 mg", () => {
  const r = computeEmbWeightDose({ weightKg: 200, mgPerKg: 25 });
  assert.ok(r.ok);
  assert.equal(r.roundedMg, 1600);
  const mid = computeEmbWeightDose({ weightKg: 100, mgPerKg: 25 });
  assert.ok(mid.ok && mid.roundedMg === 1600);
});

check("clinical dialog selectors reach their engines", () => {
  const dal = src("src/components/dalbavancin-pk-dosing-dialog.tsx");
  assert.ok(dal.includes('data-testid="dal-hd"'));
  assert.ok(dal.includes("onHemodialysis: hd"));
  const ctz = src("src/components/ceftolozane-tazo-pkpd-dialog.tsx");
  assert.ok(ctz.includes('data-testid="ctz-ind"'));
  assert.ok(ctz.includes("indication: ind"));
  const tei = src("src/components/teicoplanin-trough-pk-dialog.tsx");
  assert.ok(tei.includes('data-testid="tei-ind"'));
  assert.ok(tei.includes("indication: ind"));
  const ice = src("src/components/ice-incidence-est-panel.tsx");
  assert.ok(ice.includes('data-testid="ice-nsamples"'));
  assert.ok(ice.includes('data-testid="ice-rinfreq"'));
  const jk1 = src("src/components/jackknife1-richness-est-panel.tsx");
  assert.ok(jk1.includes('data-testid="jk1-k"'));
  assert.ok(jk1.includes("nSamples: Number(k)"));
});

check("Forbes a=0 returns F=0 with n/a log enrichment, not a finite-guard error", () => {
  const r = computeForbesAssoc({ a: 0, b: 4, c: 4, d: 10 });
  assert.ok(r.ok);
  assert.equal(r.forbesF, 0);
  assert.equal(r.log2Enrich, null);
  assert.ok(JSON.stringify(r.tableData).includes("n/a"));
});

check("large arrays do not throw (Williams/Chord reduce, not spread)", () => {
  const big = Array(150_000).fill(1);
  const w = computeWilliamsBeta({ gamma: 150_000, siteAlphas: big });
  assert.ok(w.ok && Math.abs(w.betaMinus3 - (1 - 1 / 150_000)) < 1e-12);
  const c = computeChordDistance({ groupA: big, groupB: big });
  assert.ok(c.ok && Math.abs(c.chordDist) < 1e-12 && Math.abs(c.cosineSim - 1) < 1e-12);
});

check("proportion/evenness engines are scale-invariant at 1e308", () => {
  const huge = [1e308, 1e308];
  const p = computePiankaOverlap({ groupA: huge, groupB: huge });
  assert.ok(p.ok && Math.abs(p.overlapOjk - 1) < 1e-12);
  const r = computeRenkonenSim({ groupA: huge, groupB: huge });
  assert.ok(r.ok && Math.abs(r.percentSim - 100) < 1e-9);
  const s = computeSchoenerOverlap({ groupA: huge, groupB: huge });
  assert.ok(s.ok && Math.abs(s.overlapD - 1) < 1e-12);
  const z = computeRuzickaSim({ groupA: huge, groupB: huge });
  assert.ok(z.ok && Math.abs(z.similarity - 1) < 1e-12);
  const k = computeKvalsethEvenness({ abundances: huge });
  assert.ok(k.ok && Math.abs(k.eK - 1) < 1e-12);
  const m = computeMolinariEvenness({ abundances: huge });
  assert.ok(m.ok && Math.abs(m.g21 - 1) < 1e-12);
  const pa = computePattenEvenness({ counts: huge });
  assert.ok(pa.ok && Math.abs(pa.evenness - 1) < 1e-9);
});

check("Morisita-Horn fractional totals display unrounded", () => {
  const r = computeMorisitaHornOverlap({ sampleA: [0.4, 0.4], sampleB: [0.4, 0.4] });
  assert.ok(r.ok);
  assert.ok(JSON.stringify(r.tableData).includes("0.8 / 0.8"));
});

check("finite-result header covers Batches 128-217", () => {
  assert.ok(src("src/lib/finite-result.ts").includes("128-217"));
});

console.log(`sweep197 a-wiring: ${passed} checks passed`);
