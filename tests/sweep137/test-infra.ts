/// <reference types="node" />
// Sweep-137 lane pins (test-infra): boolean-arity resolver refusals
// (logic, direct import — the Round 25 stats.ts fix had no pin
// anywhere), comp4 (a2) asserted header edges + %Parent chain,
// comp svgHas30 text-node tightening, comp2 header-named median
// cell, comp3 empty/hex-cell malformed winners, mock $FIL/$CYT
// trim + stem fallback / missing-$PnN refusal / escaped-delimiter
// tokenising / $PnB-$PnR reporting, and the sweep136 batch pins
// listing comp4. Source pins where the surface is the headless
// spec/mock (not importable piecemeal from node).
// Standalone: node --import tsx tests/sweep137/test-infra.ts
import { ok, strictEqual, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolvePopulationIndices } from "../../src/flow/stats";
import type { FlowPopulationRef } from "../../src/flow/sample";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

// ── Boolean arity: every bad shape refuses by name (logic) ──────────
await pin("resolver refuses NOT/AND/OR bad arity, duplicate and unknown operands", () => {
  const columns = [new Float32Array([2000, 2000, 100, 100]), new Float32Array([2000, 100, 2000, 100])];
  const paramNames = ["FITC-A", "PE-A"];
  const base: FlowPopulationRef[] = [
    { id: "all", name: "All events", parentId: null },
    { id: "fitc", name: "FITC+", parentId: "all", predicate: { kind: "range", param: "FITC-A", min: 1000 } },
    { id: "pe", name: "PE+", parentId: "all", predicate: { kind: "range", param: "PE-A", min: 1000 } },
  ];
  const attempt = (op: "and" | "or" | "not", populationIds: string[]) => () =>
    resolvePopulationIndices(columns, paramNames, [
      ...base,
      { id: "bad", name: "BAD", parentId: "all", predicate: { kind: "boolean", op, populationIds } },
    ]);
  throws(attempt("not", []), /uses NOT over 0 populations — NOT takes exactly one/);
  throws(attempt("not", ["fitc", "pe"]), /uses NOT over 2 populations — NOT takes exactly one/);
  throws(attempt("and", ["fitc"]), /uses AND over 1 populations — AND \/ OR need at least two/);
  throws(attempt("or", []), /uses OR over 0 populations — AND \/ OR need at least two/);
  throws(attempt("and", ["fitc", "fitc"]), /repeats a boolean operand/);
  throws(attempt("and", ["fitc", "nope"]), /references unknown population "nope"/);
  // Controls: valid NOT/AND resolve to exact counts.
  strictEqual(attempt("not", ["pe"])().get("bad")!.length, 2);
  strictEqual(attempt("and", ["fitc", "pe"])().get("bad")!.length, 1);
});

// ── Mock mirrors production header reading (source) ─────────────────
await pin("mock: $FIL/$CYT trim, stem fallback, missing $PnN, escaped delim, $PnB/$PnR", () => {
  const mock = read("../ui/tauri-internals-mock.ts");
  ok(mock.includes('kw.get("$FIL")?.trim()'), "mock trims $FIL");
  ok(mock.includes('kw.get("$CYT")?.trim() || null'), "mock trims $CYT, empty is null");
  ok(mock.includes("sample.name || stem"), "empty/absent $FIL falls back to the file stem");
  ok(mock.includes("is missing $P${i}N"), "missing $PnN refuses naming it, no fabricated P{i}");
  ok(mock.includes("escapeParts"), "TEXT tokenising is delimiter-escape aware");
  ok(mock.includes("paramBits") && mock.includes("paramRanges"), "summary bits/range read from $PnB/$PnR");
  ok(!mock.includes("bits: 32, range: 262144"), "no hardcoded bits/range in the summary");
  ok(mock.includes("decimal.test(c)"), "empty/hex spillover cells are malformed, not 0/1");
});

// ── Comp specs: asserted outcomes, non-vacuous oracles (source) ─────
await pin("comp4 (a2) asserts header edges; chain multiplies returned %Parent", () => {
  const comp4 = read("../ui/headless-flow-comp4.spec.ts");
  ok(!comp4.includes("NO outcome assertion"), "comp4 no-outcome probe must not come back");
  for (const id of ["d-padded-pn", "d-missing-pn6", "d-missing-fil", "d-padded-fil", "d-empty-fil", "d-delim-fil"]) {
    ok(comp4.includes(id), `comp4 (a2) must case ${id}`);
  }
  ok(comp4.includes('result.freq["QUAD+"][1] / 100'), "comp4 chain uses returned %Parent values");
  ok(
    !comp4.includes('result.freq["QUAD+"][0] / result.freq["FITC+PE+APC+"][0]'),
    "comp4 chain must not multiply count ratios",
  );
  ok(comp4.includes("boolean-arity resolver refusals"), "comp4 pins the arity refusals in E2E");
});
await pin("comp svgHas30 is a text node; comp2 median cell by header; comp3 malformed cells", () => {
  const comp = read("../ui/headless-flow-comp.spec.ts");
  ok(comp.includes('svgHas30: svg.includes(">30<")'), "svgHas30 checks the rendered text node");
  ok(!comp.includes('|| svg.includes("30")'), "svgHas30 must not match bare coordinate substrings");
  const comp2 = read("../ui/headless-flow-comp2.spec.ts");
  ok(comp2.includes('table.columns.indexOf("FITC-A median")'), "comp2 median cell found by header name");
  ok(!comp2.includes("rows[4][31]"), "comp2 must not hard-code the median column index");
  const comp3 = read("../ui/headless-flow-comp3.spec.ts");
  ok(comp3.includes("u-empty-cell-winner"), "comp3 cases the empty-cell malformed winner");
  ok(comp3.includes("u-hex-cell-winner"), "comp3 cases the hex-cell malformed winner");
});

// ── Batch pins list comp4 (source) ──────────────────────────────────
await pin("sweep136 batch pins list comp4 alongside comp/comp2/comp3", () => {
  for (const rel of ["../sweep136/flow.ts", "../sweep136/ui.ts"]) {
    ok(
      read(rel).includes('"tests/ui/headless-flow-comp4.spec.ts"'),
      `${rel} batch pin must list comp4`,
    );
  }
  const runner = read("../../scripts/run-headless-e2e.mjs");
  ok(runner.includes('"tests/ui/headless-flow-comp4.spec.ts"'), "comp4 is in the default batch");
});

console.log(`sweep137/test-infra: ${passed} pins passed`);
