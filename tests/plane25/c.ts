/// <reference types="node" />
// Lane C pins, Round 25 (Rust compile proof + spillover shapes beyond #345).
// Run: node --import tsx tests/plane25/c.ts
//
// Base origin/main 312730da (2.7.3). #345 (frozen, plane24/e-flowcomp3)
// adds `canonical_spill_key` + lone-variant canonicalisation in
// src-tauri/src/flow.rs but its cargo CI leg never executed; this lane
// carries the same helper plus the beyond-#345 shapes (duplicate
// variants collapsing to the last value, every bare SPILL variant
// handled) with in-crate Rust pins. The Rust behaviour itself is not
// JS-observable (the headless mock uppercases TEXT keys — documented
// divergence in #345), so this file pins the two JS-observable halves:
// the spillover VALUE parser + compensation arithmetic (CONTROL: pass
// on base and head), and source-shape guards mirroring the Rust pins
// (FAIL on base, PASS on head; the duplicate-collapse guards also
// FAIL on #345 by inspection — its diff has no dedupe/bare-all rule).
import { ok } from "node:assert/strict";
import { readFileSync } from "node:fs";

import { compensateColumns, parseSpilloverKeyword } from "../../src/flow/compensation";

let pass = 0;
let fail = 0;
const check = (label: string, cond: boolean, detail?: string) => {
  try {
    ok(cond, detail ? `${label} (${detail})` : label);
    pass++;
    console.log(`ok - ${label}`);
  } catch (e) {
    fail++;
    console.log(`FAIL - ${label}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const near = (got: number, want: number, tol: number) => Math.abs(got - want) < tol;
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

// --- CONTROL: src compensation vs independent 2x2 adjugate inverse -----
// SPILL = [[1, 0.22], [0.05, 1]]; det = 1 - 0.22*0.05 = 0.989 exactly.
// Inverse = 1/det * [[1, -0.22], [-0.05, 1]] (adjugate, transposed use:
// comp_j = sum_i obs_i * inv[i][j], mirroring true = obs x SPILL^-1
// with obs_j = sum_i truth_i * SPILL[i][j]).
{
  const FLUORS = ["BV421-A", "PE-Cy7-A"];
  const PARAMS = ["FSC-A", "SSC-A", ...FLUORS];
  const SPILL = [
    [1.0, 0.22],
    [0.05, 1.0],
  ];
  const det = SPILL[0][0] * SPILL[1][1] - SPILL[0][1] * SPILL[1][0];
  check("oracle det is 0.989", near(det, 0.989, 1e-12), `det=${det}`);
  const inv = [
    [SPILL[1][1] / det, -SPILL[0][1] / det],
    [-SPILL[1][0] / det, SPILL[0][0] / det],
  ];
  const truth: [number, number][] = [
    [9000, 4000],
    [200, 15000],
  ];
  const obs = truth.map(([t0, t1]) => [
    t0 * SPILL[0][0] + t1 * SPILL[1][0],
    t0 * SPILL[0][1] + t1 * SPILL[1][1],
  ]);
  // Hand-spilled rows: [9200, 5980] and [950, 15044].
  check("hand-spilled row 0", obs[0][0] === 9200 && obs[0][1] === 5980, JSON.stringify(obs[0]));
  check("hand-spilled row 1", obs[1][0] === 950 && obs[1][1] === 15044, JSON.stringify(obs[1]));
  const cols = PARAMS.map((name) => {
    if (name === "FSC-A") return Float32Array.from([50000, 50001]);
    if (name === "SSC-A") return Float32Array.from([20000, 20001]);
    const fi = FLUORS.indexOf(name);
    return Float32Array.from(obs.map((o) => o[fi]));
  });
  const out = compensateColumns(cols, PARAMS, FLUORS, SPILL);
  truth.forEach(([w0, w1], r) => {
    const got0 = obs[r][0] * inv[0][0] + obs[r][1] * inv[1][0];
    const got1 = obs[r][0] * inv[0][1] + obs[r][1] * inv[1][1];
    check(`oracle row ${r} fluor 0 self-consistent`, near(got0, w0, 1e-6), `got ${got0} want ${w0}`);
    check(`oracle row ${r} fluor 1 self-consistent`, near(got1, w1, 1e-6), `got ${got1} want ${w1}`);
    check(`compensateColumns row ${r} fluor 0 vs truth`, near(out[2][r], w0, 1e-3), `got ${out[2][r]} want ${w0}`);
    check(`compensateColumns row ${r} fluor 1 vs truth`, near(out[3][r], w1, 1e-3), `got ${out[3][r]} want ${w1}`);
  });
}

// --- CONTROL: keyword VALUE parser (base + head) ------------------------
{
  const padded = parseSpilloverKeyword(" 2 , bv421-a , pe-cy7-a , 1 , 0.22 , 0.05 , 1 ");
  check(
    "parser: padded fields trimmed, fluor case preserved",
    JSON.stringify(padded.fluorochromes) === JSON.stringify(["bv421-a", "pe-cy7-a"]) &&
      padded.matrix[0][1] === 0.22 &&
      padded.matrix[1][0] === 0.05,
    JSON.stringify(padded),
  );
  let msg = "";
  try {
    parseSpilloverKeyword("1.5,BV421-A,1");
  } catch (e) {
    msg = e instanceof Error ? e.message : String(e);
  }
  check("parser refuses fractional size by name", msg.includes("must start with its size"), msg);
  msg = "";
  try {
    parseSpilloverKeyword("2,BV421-A,PE-Cy7-A,1,0");
  } catch (e) {
    msg = e instanceof Error ? e.message : String(e);
  }
  check("parser refuses short field list by name", msg.includes("comma-separated fields"), msg);
}

// --- FAIL-base source pins: Rust canonicalisation shipped ---------------
// Mirrors the in-crate Rust tests (spillover_* in flow.rs). Absent on
// base 312730da; the first two also present on #345 (CONTROL there),
// the dedupe/bare-all guards are this lane's beyond-#345 markers.
{
  const flow = read("../../src-tauri/src/flow.rs");
  check("flow.rs carries canonical_spill_key", flow.includes("fn canonical_spill_key"));
  check(
    "flow.rs records spillover canonicalisation",
    flow.includes("Canonicalised spillover keyword spelling(s)"),
  );
  check(
    "flow.rs collapses duplicate spillover variants naming conflicts (beyond #345)",
    flow.includes("with conflicting values — kept the last occurrence"),
  );
  check(
    "flow.rs handles every bare SPILL variant (beyond #345)",
    flow.includes("Dropped duplicate bare SPILL variant(s)"),
  );
  check(
    "flow.rs ships the duplicate-collapse Rust pin",
    flow.includes("fn spillover_duplicate_variants_collapse_to_last"),
  );
}

console.log(`\nplane25/c: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
