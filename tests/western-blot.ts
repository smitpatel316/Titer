/// <reference types="node" />
// Roadmap D4-8 unit tests: Western blot normalization, bg subtraction, %CV warning, TableData.
import { deepStrictEqual, ok } from "node:assert/strict";
import { normalizeWesternBlot, type WesternLaneInput } from "../src/lib/western-blot-norm";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number, b: number, tol: number, label: string) => {
  ok(Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

const LANES: WesternLaneInput[] = [
  { lane: "L1", group: "Control", targetIntensity: 110, targetBg: 10, loadingIntensity: 105, loadingBg: 5 },
  { lane: "L2", group: "Treated", targetIntensity: 210, targetBg: 10, loadingIntensity: 105, loadingBg: 5 },
  { lane: "L3", group: "Treated", targetIntensity: 410, targetBg: 10, loadingIntensity: 205, loadingBg: 5 },
];

check("normalizes target/loading with background subtraction and emits Column TableData", () => {
  const res = normalizeWesternBlot(LANES, { controlGroup: "Control", subtractBackground: true });
  ok(!("error" in res));
  close(res.lanes[0]!.relativeFold, 1.0, 1e-12, "L1");
  close(res.lanes[1]!.relativeFold, 2.0, 1e-12, "L2");
  close(res.lanes[2]!.relativeFold, 2.0, 1e-12, "L3");
  deepStrictEqual(res.table.columns, ["Title", "Control", "Treated"]);
  ok(res.warnings.some((w) => w.includes("loading-control variability")));
});

check("refuses non-positive net loading and missing control group loudly", () => {
  ok("error" in normalizeWesternBlot(
    [{ lane: "Bad", group: "Control", targetIntensity: 100, loadingIntensity: 5, loadingBg: 10 }],
    { controlGroup: "Control", subtractBackground: true },
  ));
  ok("error" in normalizeWesternBlot(LANES, { controlGroup: "Missing" }));
});


check("sweep-176 B5/B7: NaN backgrounds and NaN maxCv refused; small fold survives export", () => {
  ok("error" in normalizeWesternBlot(
    [{ lane: "L1", group: "Control", targetIntensity: 100, targetBg: NaN, loadingIntensity: 100 }],
    { controlGroup: "Control" },
  ));
  ok("error" in normalizeWesternBlot(
    [{ lane: "L1", group: "Control", targetIntensity: 100, loadingIntensity: 100, loadingBg: NaN }],
    { controlGroup: "Control" },
  ));
  ok("error" in normalizeWesternBlot(LANES, { controlGroup: "Control", maxLoadingCvPct: NaN }));

  const res = normalizeWesternBlot(
    [
      { lane: "L1", group: "Control", targetIntensity: 100, loadingIntensity: 100 },
      { lane: "L2", group: "Treated", targetIntensity: 0.00004, loadingIntensity: 100 },
    ],
    { controlGroup: "Control" },
  );
  ok(!("error" in res));
  if ("error" in res) return;
  close(res.lanes[1]!.relativeFold, 4e-7, 1e-12, "tiny fold");
  const cell = res.table.rows[0]![2];
  ok(cell !== null && Number.parseFloat(cell) > 0, `table cell=${cell} must not zero out`);
});

console.log(`\n${checks}/${checks} checks passed.`);
