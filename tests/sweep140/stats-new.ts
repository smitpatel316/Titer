/// <reference types="node" />
// Sweep 140 lane A pins (stats-new): ICC(2,k) pole, kappa numeric-code
// identity + XY text raters, GLM profile Inf crossing, plate extra-grid /
// fluorescence naming, checkin-r zero-column scaling, grouped wizard
// "and and", poisson quasi+profile stale answer.
// Run: node --import tsx tests/sweep140/stats-new.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeIcc } from "../../src/stats/column/icc";
import { runKappa } from "../../src/stats/column/kappa";
import { glmProfileStatements } from "../../src/stats/glm-profile";
import { applyPlateToRows } from "../../src/lib/plate-reader";
import { readTable, type Column } from "../../src/lib/dataset";
import { WIZARDS } from "../../src/views/analyses/wizards";
import { startR } from "../../src/stats/webr";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`ok   ${name}`);
    });
}

// Med: ICC(2,k)'s denominator MSB+(MSJ-MSE)/n crosses zero when the
// residual dwarfs the subject signal; the plug-in ratio reported 11.3
// with an inverted interval. The form is undefined there (blank), and
// short of the pole a lower bound crossing it is unbounded, not huge.
await test("ICC(2,k) pole is blank; crossed lower bound is null", () => {
  const pole = computeIcc([
    [10, -10], [-9, 9], [8, -8], [-7, 7], [6, -6],
    [-5, 5], [4, -4], [-3, 3], [2, -2], [1.1, -0.9],
  ]);
  assert.equal(pole.icc2k.icc, null);
  assert.equal(pole.icc2k.lo, null);
  assert.ok(pole.icc21.icc !== null && pole.icc21.icc < 0);
  const near = computeIcc(
    Array.from({ length: 10 }, (_, i) => {
      const m = -0.45 + 0.1 * i;
      const h = i % 2 === 0 ? 0.7 : -0.7;
      return [m + h, m - h];
    }),
  );
  assert.ok(near.icc2k.icc !== null && near.icc2k.icc < 0, JSON.stringify(near.icc2k));
  assert.equal(near.icc2k.lo, null);
  assert.ok(near.icc2k.hi !== null && near.icc2k.hi >= near.icc2k.icc);
});

// Low: a perfectly additive table at extreme magnitudes left a negative
// residual SS by subtraction, so MSE (and the F ratio) went negative.
await test("ICC mean squares never go negative by subtraction", () => {
  const s = computeIcc([
    [-134465864189.5203, -134465864188.95518, -134465864189.44156, -134465864189.83801, -134465864189.36586],
    [53431525829.96538, 53431525830.53049, 53431525830.04411, 53431525829.64767, 53431525830.11981],
    [-10922561188.666748, -10922561188.101633, -10922561188.588009, -10922561188.984455, -10922561188.512312],
    [603652734.3659348, 603652734.9310484, 603652734.4446723, 603652734.048226, 603652734.5203692],
    [89054.51207849281, 89055.07719208504, 89054.59081598735, 89054.19436961318, 89054.66651277471],
    [-0.5658523255747334, -0.000738733344693987, -0.48711483103986253, -0.8835612052080966, -0.41141804366991397],
    [0.6720599794091562, 1.2371735716391956, 0.7507974739440271, 0.35435109977579304, 0.8264942613139756],
    [878298.6985247296, 878299.2636383218, 878298.7772622241, 878298.3808158499, 878298.8529590114],
  ]);
  assert.ok(s.msError >= 0, `msError ${s.msError}`);
  assert.ok(s.msWithin >= 0, `msWithin ${s.msWithin}`);
  assert.ok(s.icc31.icc !== null && s.icc31.icc <= 1);
});

const ratingCol = (name: string, cells: string[]): Column => ({
  name,
  cells,
  byRow: cells.map((c) => (Number.isFinite(Number(c)) ? Number(c) : null)),
  values: cells.map(Number).filter(Number.isFinite),
  rows: cells.map((_, i) => i),
});

// Med: numeric rating codes were compared as text, so "1" vs "1.0" (the
// same scale formatted differently per rater) counted as disagreement
// in a category of its own — perfect agreement read as kappa 0.
// Numeric rating columns make runKappa call describe() for the group
// descriptives, which evaluates in R — boot the engine from the installed
// webR dist first (the bare startR() default "/webr/" only exists in the
// Tauri webview; in Node it dies with Cannot find module
// /webr/webr-worker.js). Same bootstrap as the other R-using suites.
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));

await test("kappa treats 1 and 1.0 as the same numeric category", async () => {
  const out = await runKappa([
    ratingCol("R1", ["1", "1", "2", "2"]),
    ratingCol("R2", ["1.0", "1.0", "2.0", "2.0"]),
  ]);
  assert.ok(!("error" in out), JSON.stringify(out));
  const kappa = out.stats.find((s) => s.label === "Cohen's kappa")?.value;
  assert.equal(kappa, 1);
});

// Med: on an XY table the kappa wizard offered yNames (sets holding
// numbers), so text rating columns were never offered at all.
await test("kappa wizard on XY offers text Y rating columns, not X", () => {
  const dataset = readTable({
    columns: ["Title", "X", "Rater1", "Rater2"],
    rows: [["", "1", "A", "A"], ["", "2", "B", "A"], ["", "3", "B", "B"]],
  });
  const questions = (
    WIZARDS.kappa!.questions as (...args: never[]) => { options?: string[] }[]
  )({} as never, dataset as never, "xy" as never);
  assert.deepEqual(questions[0]?.options, ["Rater1", "Rater2"]);
});

// Med: a constrained glm refit that fails/non-converges past the profile
// bound answers Inf; the walk treated that as "not crossed", doubled
// outward and reported the bound unbounded. Inf is the crossing.
await test("GLM profile walk treats Inf deviance as crossed", () => {
  const r = glmProfileStatements("binomial()", [2]);
  assert.ok(r.includes("is.na(gv)||gv>=0"), r);
  assert.ok(!r.includes("is.finite(gv)&&gv>=0"), r);
  assert.ok(r.includes("g0<-tryCatch(g(bj)"), r);
});

// Low: a second plate grid immediately after the first (no blank line)
// was missed by the extra-grid count; a fluorescence excitation
// wavelength named the value column "Absorbance".
await test("plate: adjacent second grid counted; fluorescence not absorbance", () => {
  const grid = [
    ["", "1", "2", "3", "4"],
    ["A", "0.1", "0.2", "0.3", "0.4"],
    ["B", "0.1", "0.2", "0.3", "0.4"],
    ["C", "0.1", "0.2", "0.3", "0.4"],
  ];
  const two = applyPlateToRows([...grid, ...grid]);
  assert.equal(two.detection.extraGrids, 1);
  assert.ok(two.notes.some((n) => n.includes("1 more plate grid")), two.notes.join(" | "));
  const fluor = applyPlateToRows([
    ["Fluorescence read"],
    ["Excitation wavelength: 485 nm"],
    ...grid,
  ]);
  assert.deepEqual(fluor.rows[0], ["Well", "Value"]);
});

// Med: checkin-r Pearson scaling divided by max(abs(a)) with no floor,
// so a constant-zero column became NaN and cor.test errored, killing
// the exported script instead of answering NA for that pair.
await test("checkin-r Pearson scaling floors the divisor", () => {
  const src = read("src/lib/checkin-r.ts");
  assert.ok(src.includes("max(abs(a_${i}_${j}), .Machine$double.xmin)"), "a divisor floor");
  assert.ok(src.includes("max(abs(b_${i}_${j}), .Machine$double.xmin)"), "b divisor floor");
});

// Low: the three-way wizard's capped level list read "… and and 2 more".
await test("grouped wizard capped list has one 'and'", () => {
  const src = read("src/views/analyses/wizards/grouped.ts");
  assert.ok(!src.includes("`and ${list.length - FACTOR_LIST_CAP} more`"), src.slice(0, 200));
});

// Low: poisson wizard let a stale profile answer ride along after
// switching quasi-Poisson on, so the run refused itself.
await test("poisson wizard drops profile under quasi-Poisson", () => {
  const finish = WIZARDS["poisson-regression"]!.finish as unknown as (
    a: never,
  ) => { params: Record<string, unknown> };
  const out = finish({
    dependent: "Y",
    predictors: ["X"],
    quasi: "yes",
    ciMethod: "profile",
  } as never);
  assert.equal(out.params.quasi, true);
  assert.equal(out.params.ciMethod, undefined);
});

console.log(`\nsweep140/stats-new: ${passed} passed`);
// webR's worker keeps the event loop alive past the last assertion.
process.exit(0);
