// Migrated numeric cases (seq 931, Round 27 Lane E): the e2e/mcp
// cases_numeric.py pins (NUMERIC_CASES, 68 cases) ported to the
// mocked-bridge harness. Each case creates its fixture table through
// the production create-table job, runs its analysis through
// create-analysis + run-analysis jobs, and asserts the same _check_*
// pins (same tolerances) on the outcome the Mac suite reads via
// titer_read_results. Step/check data below was extracted from
// cases_numeric.py at base 03b88318 and reviewed case by case;
// bespoke asserts (field-level checks the _check_* family does not
// cover) are hand-ported inline and marked HAND-PORT.
// Pin-check: TITER_NUMERIC_PIN_CHECK=1 shifts every expectation
// +10% (mirrors NUMERIC_PIN_CHECK) — every case must fail under it.
import { expect, test } from "./fixtures";
import {
  checkOutcomes,
  expectClose,
  expectComputed,
  openHeadlessNumeric,
  runNumericSteps,
  type NumericCheck,
  type NumericStep,
  type NumericStepInput,
  coefOf,
  shifted,
  statValue,
  survGroupOf,
} from "../plane27/headless-harness";

test.beforeEach(async ({ page }) => {
  await openHeadlessNumeric(page);
});


// Fixtures for numeric-a (from cases_numeric.FIXTURES).

const FIXTURES: Record<string, NumericStepInput> = {"qa_col": {"fixture": "qa_col", "type": "column", "columns": ["Title", "A", "B", "C", "D"], "rows": [[null, "1", "2", "5", "1"], [null, "2", "4", "5", "2"], [null, "3", "6", "6", "3"], [null, "4", "8", "6", "4"], [null, "5", "10", "7", "5"], [null, null, null, null, "6"], [null, null, null, null, "7"], [null, null, null, null, "8"], [null, null, null, null, "9"], [null, null, null, null, "100"]]}, "qa_col_abc": {"fixture": "qa_col_abc", "type": "column", "columns": ["Title", "A", "B", "C"], "rows": [[null, "1", "2", "5"], [null, "2", "4", "5"], [null, "3", "6", "6"], [null, "4", "8", "6"], [null, "5", "10", "7"]]}, "qa_xy": {"fixture": "qa_xy", "type": "xy", "columns": ["Title", "X", "Y1", "Y2"], "rows": [[null, "1", "2", "1"], [null, "2", "4", "3"], [null, "3", "6", "2"], [null, "4", "8", "5"], [null, "5", "10", "4"]]}, "doseLog": {"fixture": "doseLog", "type": "xy", "columns": ["Title", "X", "Response"], "rows": [[null, "-3", "2.1"], [null, "-2.5", "3.4"], [null, "-2", "8.2"], [null, "-1.5", "19.5"], [null, "-1", "41.2"], [null, "-0.5", "68.9"], [null, "0", "86.1"], [null, "0.5", "94.2"], [null, "1", "97.8"], [null, "1.5", "99.1"]]}, "grouped": {"fixture": "grouped", "type": "grouped", "columns": ["Title", "A:Y1", "A:Y2", "A:Y3", "B:Y1", "B:Y2", "B:Y3", "C:Y1", "C:Y2", "C:Y3"], "rows": [["Day 1", "10", "11", "12", "14", "15", "13", "9", "10", "11"], ["Day 2", "12", "13", "14", "18", "19", "17", "10", null, "12"], ["Day 3", "15", "14", "16", "22", "24", "21", "11", "12", "13"], ["Day 4", "18", "19", "17", "27", "26", "28", "12", "14", "13"], ["Day 5", "20", "21", "22", "31", "30", "33", "13", "13", "15"]]}, "qa_chisq": {"fixture": "qa_chisq", "type": "contingency", "columns": ["Title", "X", "Y"], "rows": [["R1", "10", "20"], ["R2", "30", "40"]]}, "qa_multireg": {"fixture": "qa_multireg", "type": "multiple", "columns": ["Title", "Var1", "Var2", "Var3"], "rows": [[null, "1", "2", "3"], [null, "2", "1", "5"], [null, "3", "2", "7"], [null, "4", "1", "9"], [null, "5", "2", "11"], [null, "6", "1", "13"]]}, "multiple": {"fixture": "multiple", "type": "multiple", "columns": ["Title", "Weight", "Height", "Age", "Dose"], "rows": [[null, "70", "175", "34", "1"], [null, "82", "181", "45", "2"], [null, "65", "168", "29", "1"], [null, "90", "185", "51", "3"], [null, "75", "172", "38", "2"], [null, "58", "160", "25", "1"], [null, "88", "179", "48", "3"], [null, "72", "170", "41", "2"], [null, "95", "188", "55", "3"], [null, "68", null, "33", "1"]]}, "contingency2": {"fixture": "contingency2", "type": "contingency", "columns": ["Title", "Outcome A", "Outcome B"], "rows": [["Drug", "15", "5"], ["Placebo", "6", "14"]]}, "survival3": {"fixture": "survival3", "type": "survival", "columns": ["Title", "Days", "A", "B", "C"], "rows": [[null, "5", "1", null, null], [null, "8", "1", null, null], [null, "12", "1", null, null], [null, "15", "0", null, null], [null, "20", "1", null, null], [null, "22", "1", null, null], [null, "30", "0", null, null], [null, "31", "1", null, null], [null, "3", null, "1", null], [null, "4", null, "1", null], [null, "6", null, "1", null], [null, "7", null, "1", null], [null, "9", null, "0", null], [null, "10", null, "1", null], [null, "14", null, "1", null], [null, "18", null, "1", null], [null, "12", null, null, "1"], [null, "18", null, null, "0"], [null, "24", null, null, "1"], [null, "30", null, null, "0"], [null, "36", null, null, "1"], [null, "40", null, null, "0"], [null, "45", null, null, "0"], [null, "50", null, null, "1"]]}, "normality": {"fixture": "normality", "type": "column", "columns": ["Title", "A", "B"], "rows": [[null, "12.0", "6.5"], [null, "12.4", "1.3"], [null, "11.7", "5.1"], [null, "10.9", "7.1"], [null, "11.5", "8.0"], [null, "10.8", "2.5"], [null, "12.1", "5.3"], [null, "13.6", "3.7"], [null, "11.4", "4.2"], [null, "11.3", "15.5"], [null, "12.6", "4.2"], [null, "12.4", "7.2"], [null, "12.1", "13.7"], [null, "10.9", "4.9"], [null, "12.0", "6.8"], [null, "12.8", "8.0"], [null, "10.4", "7.7"], [null, "11.5", "3.1"], [null, "9.7", "7.8"], [null, "10.5", "19.1"], [null, "9.8", "2.5"], [null, "11.7", "13.5"], [null, "10.5", "8.0"], [null, "12.3", "4.7"], [null, "12.2", "30.0"]]}, "column": {"fixture": "column", "type": "column", "columns": ["Title", "Control", "Low", "High", "Sparse"], "rows": [[null, "12.1", "14.3", "18.2", "9"], [null, "11.4", "15.1", "19.9", null], [null, "13.2", "13.8", "17.5", "11"], [null, "12.8", "16.2", "21.3", null], [null, "10.9", "14.9", "18.8", "10.5"], [null, "12.5", "abc", "20.1", null], [null, "11.8", "15.5", null, "12"], [null, "30", "14.1", "19.4", null]], "excluded": ["2,3"]}, "twoGroups": {"fixture": "twoGroups", "type": "grouped", "columns": ["Title", "A:Y1", "A:Y2", "A:Y3", "B:Y1", "B:Y2", "B:Y3"], "rows": [["Gene 1", "10", "11", "12", "20", "22", "21"], ["Gene 2", "5", "6", "5.5", "5.2", "6.1", "5.8"], ["Gene 3", "8", "9", "8.5", "4", "4.5", "3.9"], ["Gene 4", "30", "28", "31", "33", null, "32"], ["Gene 5", "2", "2.2", "1.9", "6", "6.5", "7"]]}, "logistic": {"fixture": "logistic", "type": "xy", "columns": ["Title", "X", "Response"], "rows": [[null, "0", "0"], [null, "1", "0"], [null, "2", "0"], [null, "3", "0"], [null, "4", "1"], [null, "5", "0"], [null, "6", "1"], [null, "7", "1"], [null, "8", "1"], [null, "9", "1"]]}, "doseReps": {"fixture": "doseReps", "type": "xy", "columns": ["Title", "X", "R:Y1", "R:Y2", "R:Y3"], "rows": [["", "-3", "2.18", "2.04", null], ["", "-2.5", "3.54", "3.3", "4.0"], ["", "-2", "8.53", "7.95", "8.8"], ["", "-1.5", "20.28", "18.91", "20.1"], ["", "-1", "42.85", "39.96", null], ["", "-0.5", "71.66", "66.83", "69.5"], ["", "0", "89.54", "83.52", "86.7"], ["", "0.5", "97.97", "91.37", "94.8"], ["", "1", "101.71", "94.87", null], ["", "1.5", "103.06", "96.13", "99.7"], ["Sample 1", null, "48", "52", "51"], ["Sample 2", null, "11", "9.5", null]]}};

test("num_q04_descriptive: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col"}}, {"run": {"table": 0, "analysis": "descriptive-statistics", "params": {}}}];
  const checks: NumericCheck[][] = [[{"kind": "group", "name": "A", "mean": 3, "sd": 1.581, "sem": 0.7071, "median": 3, "n": 5, "ciLow": 1.037, "ciHigh": 4.963, "rel": 0.002}, {"kind": "group", "name": "B", "mean": 6, "sd": 3.162, "sem": 1.414, "median": 6, "n": 5, "ciLow": 2.074, "ciHigh": 9.926, "rel": 0.002}, {"kind": "group", "name": "C", "mean": 5.8, "sd": 0.8367, "sem": 0.3742, "median": 6, "n": 5, "ciLow": 4.761, "ciHigh": 6.839, "rel": 0.002}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q05_student_t: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col"}}, {"run": {"table": 0, "analysis": "compare-two-groups", "params": {"paired": false, "gaussian": true, "equalVariance": true, "ratio": false, "tails": "two-sided"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "t", "value": -1.897, "rel": 0.002}, {"kind": "stat", "label": "df", "value": 8, "rel": 0.002}, {"kind": "p", "label": "P value", "value": 0.09435, "rel": 0.004}, {"kind": "stat", "label": "Mean difference", "value": -3, "rel": 0.002}, {"kind": "stat", "label": "95% CI lower", "value": -6.646, "rel": 0.002}, {"kind": "stat", "label": "95% CI upper", "value": 0.6461, "rel": 0.002}, {"kind": "stat", "label": "R squared", "value": 0.3103, "rel": 0.002}, {"kind": "stat", "label": "F (variance ratio)", "value": 4, "rel": 0.002}, {"kind": "stat", "label": "F DFn", "value": 4, "rel": 0.002}, {"kind": "stat", "label": "F DFd", "value": 4, "rel": 0.002}, {"kind": "p", "label": "F test P value", "value": 0.208, "rel": 0.004}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q06_welch_t: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col"}}, {"run": {"table": 0, "analysis": "compare-two-groups", "params": {"paired": false, "gaussian": true, "equalVariance": false, "ratio": false, "tails": "two-sided"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "t", "value": -1.897, "rel": 0.002}, {"kind": "stat", "label": "df", "value": 5.882, "rel": 0.002}, {"kind": "p", "label": "P value", "value": 0.1075, "rel": 0.004}, {"kind": "stat", "label": "Mean difference", "value": -3, "rel": 0.002}, {"kind": "stat", "label": "95% CI lower", "value": -6.888, "rel": 0.002}, {"kind": "stat", "label": "95% CI upper", "value": 0.8877, "rel": 0.002}, {"kind": "stat", "label": "R squared", "value": 0.3797, "rel": 0.002}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q07_mann_whitney: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col"}}, {"run": {"table": 0, "analysis": "compare-two-groups", "params": {"paired": false, "gaussian": false, "ratio": false, "tails": "two-sided"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Test statistic", "value": 5, "rel": 0.002}, {"kind": "p", "label": "P value", "value": 0.1429, "rel": 0.004}, {"kind": "stat", "label": "Sum of ranks (A)", "value": 20, "rel": 0.002}, {"kind": "stat", "label": "Sum of ranks (B)", "value": 35, "rel": 0.002}, {"kind": "stat", "label": "Median difference", "value": -3, "rel": 0.002}, {"kind": "stat", "label": "Hodges-Lehmann difference", "value": -3, "rel": 0.002}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q08_paired_t: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col"}}, {"run": {"table": 0, "analysis": "compare-two-groups", "params": {"paired": true, "gaussian": true, "ratio": false, "tails": "two-sided"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "t", "value": -4.243, "rel": 0.002}, {"kind": "stat", "label": "df", "value": 4, "rel": 0.002}, {"kind": "p", "label": "P value", "value": 0.01324, "rel": 0.004}, {"kind": "stat", "label": "Mean of differences", "value": -3, "rel": 0.002}, {"kind": "stat", "label": "95% CI lower", "value": -4.963, "rel": 0.002}, {"kind": "stat", "label": "95% CI upper", "value": -1.037, "rel": 0.002}, {"kind": "stat", "label": "R squared", "value": 0.8182, "rel": 0.002}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q09_wilcoxon: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col"}}, {"run": {"table": 0, "analysis": "compare-two-groups", "params": {"paired": true, "gaussian": false, "ratio": false, "tails": "two-sided"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Test statistic", "value": 0, "rel": 0.002}, {"kind": "p", "label": "P value", "value": 0.0625, "rel": 0.004}, {"kind": "stat", "label": "Median difference", "value": -3, "rel": 0.002}, {"kind": "stat", "label": "Hodges-Lehmann difference", "value": -3, "rel": 0.002}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q10_one_sample_t: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col"}}, {"run": {"table": 0, "analysis": "one-sample-t", "params": {"hypotheticalValue": 3, "tails": "two-sided", "gaussian": true}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "A \u2014 t", "value": 0, "rel": 0.002}, {"kind": "stat", "label": "A \u2014 df", "value": 4, "rel": 0.002}, {"kind": "p", "label": "A \u2014 P value", "value": 1, "rel": 0.004}, {"kind": "stat", "label": "A \u2014 Mean vs. hypothetical", "value": 0, "rel": 0.002}, {"kind": "stat", "label": "A \u2014 95% CI lower", "value": 1.037, "rel": 0.002}, {"kind": "stat", "label": "A \u2014 95% CI upper", "value": 4.963, "rel": 0.002}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q11_anova_eta2: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col_abc"}}, {"run": {"table": 0, "analysis": "anova", "params": {"posthoc": "none"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "F", "value": 3.197, "rel": 0.002}, {"kind": "stat", "label": "DFn", "value": 2, "rel": 0.002}, {"kind": "stat", "label": "DFd", "value": 12, "rel": 0.002}, {"kind": "p", "label": "P value", "value": 0.0771, "rel": 0.004}, {"kind": "stat", "label": "R squared (eta squared)", "value": 0.3476, "rel": 0.002}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q12_kruskal_wallis: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col_abc"}}, {"run": {"table": 0, "analysis": "kruskal-wallis", "params": {"posthoc": "none"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Kruskal-Wallis H", "value": 5.559, "rel": 0.002}, {"kind": "stat", "label": "df", "value": 2, "rel": 0.002}, {"kind": "p", "label": "P value", "value": 0.06206, "rel": 0.004}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q13_rm_anova: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col_abc"}}, {"run": {"table": 0, "analysis": "rm-anova", "params": {"posthoc": "none"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "F", "value": 9.483, "rel": 0.002}, {"kind": "stat", "label": "DFn", "value": 2, "rel": 0.002}, {"kind": "stat", "label": "DFd", "value": 8, "rel": 0.002}, {"kind": "p", "label": "P value", "value": 0.007746, "rel": 0.004}, {"kind": "stat", "label": "R squared (eta squared)", "value": 0.3476, "rel": 0.002}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q14_friedman: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col_abc"}}, {"run": {"table": 0, "analysis": "friedman", "params": {"posthoc": "none"}}}, {"table": {"fixture": "qa_col"}}, {"run": {"table": 1, "analysis": "friedman", "params": {"posthoc": "none"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Friedman statistic (Q)", "value": 7.895, "rel": 0.002}, {"kind": "stat", "label": "df", "value": 2, "rel": 0.002}, {"kind": "p", "label": "P value", "value": 0.01931, "rel": 0.004}], [{"kind": "stat", "label": "Friedman statistic (Q)", "value": 13.6364, "rel": 0.002}, {"kind": "stat", "label": "df", "value": 3, "rel": 0.002}, {"kind": "p", "label": "P value", "value": 0.00344433, "rel": 0.004}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q18_rout: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_col"}}, {"run": {"table": 0, "analysis": "outliers", "params": {"q": 1}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Total observations", "value": 25, "rel": 1e-06}, {"kind": "stat", "label": "Groups analyzed", "value": 4, "rel": 1e-06}, {"kind": "stat", "label": "Outliers detected", "value": 1, "rel": 1e-06}, {"kind": "stat", "label": "Outlier percentage (%)", "value": 4, "rel": 1e-06}, {"kind": "stat", "label": "Q parameter (%)", "value": 1, "rel": 1e-06}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_q18_rout):
  //   og = {o["group"]: o for o in r.get("outlierGroups", [])}
  //   assert og["D"]["outliers"] == _E(1), f"D outliers: {og['D']}"
  //   assert _close(og["D"]["robustMean"], 5.038, rel=2e-3), (
  //               f"D robust mean: {og['D']['robustMean']}")
  //   assert _close(og["A"]["robustMean"], 3, rel=2e-3)
  //   assert _close(og["B"]["robustMean"], 6, rel=2e-3)
  //   assert _close(og["C"]["robustMean"], 5.751, rel=2e-3)
  //   notes = r.get("notes", "")
  //   assert "D row 10 (value 100" in notes, f"ROUT notes missing D row 10: {notes!r}"
  const og = Object.fromEntries(((outcomes[0].outlierGroups ?? []) as Array<Record<string, unknown>>).map((o) => [String(o.group), o]));
  expect(og["D"]["outliers"]).toBe(shifted(1));
  expectClose(og["D"]["robustMean"], 5.038, "D robustMean", 2e-3);
  expectClose(og["A"]["robustMean"], 3, "A robustMean", 2e-3);
  expectClose(og["B"]["robustMean"], 6, "B robustMean", 2e-3);
  expectClose(og["C"]["robustMean"], 5.751, "C robustMean", 2e-3);
  expect(String(outcomes[0].notes ?? "")).toContain("D row 10 (value 100");
});

test("num_q25_pearson: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_xy"}}, {"run": {"table": 0, "analysis": "correlation", "params": {"method": "pearson", "mode": "x-vs-every-y"}}}];
  const checks: NumericCheck[][] = [[]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_q25_pearson):
  //   cors = {c["variable"]: c for c in r.get("correlations", [])}
  //   assert _close(cors["Y1"]["r"], 1, rel=2e-3), f"Y1 r: {cors['Y1']}"
  //   assert cors["Y1"]["p"] < 0.0001, f"Y1 p: {cors['Y1']}"
  //   assert _close(cors["Y2"]["r"], 0.8, rel=2e-3), f"Y2 r: {cors['Y2']}"
  //   assert _close(cors["Y2"]["p"], 0.1041, rel=4e-3, abs_tol=1e-9), (
  //               f"Y2 p: {cors['Y2']}")
  const cors = Object.fromEntries(((outcomes[0].correlations ?? []) as Array<Record<string, unknown>>).map((c) => [String(c.variable), c]));
  expectClose(cors["Y1"]["r"], 1, "Y1 r", 2e-3);
  expect(Number(cors["Y1"]["p"])).toBeLessThan(0.0001);
  expectClose(cors["Y2"]["r"], 0.8, "Y2 r", 2e-3);
  expectClose(cors["Y2"]["p"], 0.1041, "Y2 p", 4e-3, 1e-9);
});

test("num_q26_spearman: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_xy"}}, {"run": {"table": 0, "analysis": "correlation", "params": {"method": "spearman", "mode": "x-vs-every-y"}}}];
  const checks: NumericCheck[][] = [[]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_q26_spearman):
  //   cors = {c["variable"]: c for c in r.get("correlations", [])}
  //   assert _close(cors["Y1"]["r"], 1, rel=2e-3), f"Y1 rho: {cors['Y1']}"
  //   assert _close(cors["Y1"]["p"], 0.01667, rel=4e-3, abs_tol=1e-9), (
  //               f"Y1 p: {cors['Y1']}")
  //   assert _close(cors["Y2"]["r"], 0.8, rel=2e-3), f"Y2 rho: {cors['Y2']}"
  //   assert _close(cors["Y2"]["p"], 0.1333, rel=4e-3, abs_tol=1e-9), (
  //               f"Y2 p: {cors['Y2']}")
  const corsS = Object.fromEntries(((outcomes[0].correlations ?? []) as Array<Record<string, unknown>>).map((c) => [String(c.variable), c]));
  expectClose(corsS["Y1"]["r"], 1, "Y1 rho", 2e-3);
  expectClose(corsS["Y1"]["p"], 0.01667, "Y1 p", 4e-3, 1e-9);
  expectClose(corsS["Y2"]["r"], 0.8, "Y2 rho", 2e-3);
  expectClose(corsS["Y2"]["p"], 0.1333, "Y2 p", 4e-3, 1e-9);
});

test("num_q27_linreg_y1: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_xy"}}, {"run": {"table": 0, "analysis": "linear-regression", "params": {"y": "Y1", "forceOrigin": false}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Slope", "value": 2, "rel": 0.002}, {"kind": "stat", "label": "Slope 95% CI lower", "value": 2, "rel": 0.002}, {"kind": "stat", "label": "Slope 95% CI upper", "value": 2, "rel": 0.002}, {"kind": "stat", "label": "R squared", "value": 1, "rel": 0.002}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_q27_linreg_y1):
  //   assert abs(_stat(r, "Y-intercept")) < 1e-12, f"intercept: {_stat(r, 'Y-intercept')}"
  //   assert _stat(r, "P value (slope \u2260 0)") < 0.0001, (
  //               f"P: {_stat(r, 'P value (slope \u2260 0)')}")
  //   assert r.get("equation", "").startswith("Y = 2*X"), (
  //               f"equation: {r.get('equation')!r}")
  expect(Math.abs(Number(statValue(outcomes[0], "Y-intercept")))).toBeLessThan(1e-12);
  expect(Number(statValue(outcomes[0], "P value (slope \u2260 0)"))).toBeLessThan(0.0001);
  expect(String(outcomes[0].equation ?? "").startsWith("Y = 2*X")).toBe(true);
});

test("num_q28_linreg_y2: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_xy"}}, {"run": {"table": 0, "analysis": "linear-regression", "params": {"y": "Y2", "forceOrigin": false}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Slope", "value": 0.8, "rel": 0.002}, {"kind": "stat", "label": "Slope 95% CI lower", "value": -0.3024, "rel": 0.002}, {"kind": "stat", "label": "Slope 95% CI upper", "value": 1.902, "rel": 0.002}, {"kind": "stat", "label": "Y-intercept", "value": 0.6, "rel": 0.002}, {"kind": "stat", "label": "Intercept 95% CI lower", "value": -3.056, "rel": 0.002}, {"kind": "stat", "label": "Intercept 95% CI upper", "value": 4.256, "rel": 0.002}, {"kind": "stat", "label": "R squared", "value": 0.64, "rel": 0.002}, {"kind": "p", "label": "P value (slope \u2260 0)", "value": 0.1041, "rel": 0.004}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q29_auc: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_xy"}}, {"run": {"table": 0, "analysis": "area-under-curve", "params": {"baseline": 0}}}];
  const checks: NumericCheck[][] = [[]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_q29_auc):
  //   areas = {a["variable"]: a for a in r.get("areas", [])}
  //   assert _close(areas["Y1"]["area"], 24, rel=2e-3), f"Y1 area: {areas['Y1']}"
  //   assert _close(areas["Y2"]["area"], 12.5, rel=2e-3), f"Y2 area: {areas['Y2']}"
  const areas = Object.fromEntries(((outcomes[0].areas ?? []) as Array<Record<string, unknown>>).map((a) => [String(a.variable), a]));
  expectClose(areas["Y1"]["area"], 24, "Y1 area", 2e-3);
  expectClose(areas["Y2"]["area"], 12.5, "Y2 area", 2e-3);
});

test("num_q30_4pl_doselog: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "doseLog"}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"model": "sigmoidal-4pl-logx"}}}];
  const checks: NumericCheck[][] = [[{"kind": "fit", "label": "EC50", "value": 0.143886, "rel": 0.0001}, {"kind": "fit", "label": "Span", "value": 97.9639, "rel": 0.0001}, {"kind": "fit", "label": "R squared", "value": 0.999922, "rel": 0.0001}, {"kind": "fit", "label": "Sy.x", "value": 0.447473, "rel": 0.0001}, {"kind": "fit", "label": "Sum of squares", "value": 1.20139, "rel": 0.0001}, {"kind": "fit", "label": "Degrees of freedom", "value": 6, "rel": 1e-06}, {"kind": "fit", "label": "N", "value": 10, "rel": 1e-06}, {"kind": "coef", "term": "Bottom", "estimate": 1.27831, "p": 0.011671}, {"kind": "coef", "term": "Top", "estimate": 99.2422}, {"kind": "coef", "term": "LogEC50", "estimate": -0.841981}, {"kind": "coef", "term": "Hill slope", "estimate": 0.9769513568}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q36_twoway_grouped: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "grouped"}}, {"run": {"table": 0, "analysis": "two-way-anova", "params": {"design": "ordinary", "posthoc": "none", "posthocTarget": "groups"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Group F", "value": 337.357, "rel": 0.002}, {"kind": "stat", "label": "Group DFn", "value": 2, "rel": 0.002}, {"kind": "stat", "label": "Row F", "value": 120.804, "rel": 0.002}, {"kind": "stat", "label": "Row DFn", "value": 4, "rel": 0.002}, {"kind": "stat", "label": "Interaction F", "value": 17.6411, "rel": 0.002}, {"kind": "stat", "label": "Interaction DFn", "value": 8, "rel": 0.002}, {"kind": "stat", "label": "DFd (residual)", "value": 29, "rel": 0.002}, {"kind": "group", "name": "A", "mean": 15.6, "sd": 3.776, "sem": 0.9749, "median": 15, "n": 15, "rel": 0.002}, {"kind": "group", "name": "B", "mean": 22.53, "sd": 6.479, "sem": 1.673, "median": 22, "n": 15, "rel": 0.002}, {"kind": "group", "name": "C", "mean": 12, "sd": 1.664, "sem": 0.4447, "median": 12, "n": 14, "rel": 0.002}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_q36_twoway_grouped):
  //   assert _stat(r, "Group P value") < 0.0001
  //   assert _stat(r, "Row P value") < 0.0001
  //   assert _stat(r, "Interaction P value") < 0.0001
  expect(Number(statValue(outcomes[0], "Group P value"))).toBeLessThan(0.0001);
  expect(Number(statValue(outcomes[0], "Row P value"))).toBeLessThan(0.0001);
  expect(Number(statValue(outcomes[0], "Interaction P value"))).toBeLessThan(0.0001);
});

test("num_q64_chisq_yates: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_chisq"}}, {"run": {"table": 0, "analysis": "chi-square", "params": {}}}];
  const checks: NumericCheck[][] = [[{"kind": "p", "label": "P value (Fisher's exact test)", "value": 0.5045, "rel": 0.004}, {"kind": "stat", "label": "Odds ratio (conditional estimate)", "value": 0.6693, "rel": 0.002}, {"kind": "stat", "label": "Odds ratio 95% CI lower", "value": 0.242, "rel": 0.002}, {"kind": "stat", "label": "Odds ratio 95% CI upper", "value": 1.764, "rel": 0.002}, {"kind": "stat", "label": "Chi-square (for reference)", "value": 0.7937, "rel": 0.002}, {"kind": "stat", "label": "df", "value": 1, "rel": 1e-06}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_q64_chisq_yates):
  //   assert abs(_stat(r, "Chi-square (for reference)") - 0.4464) > 0.1, (
  //               "chi-square still shows the Yates-corrected 0.4464")
  //   assert "N = 100" in r.get("notes", ""), f"notes: {r.get('notes')!r}"
  expect(Math.abs(Number(statValue(outcomes[0], "Chi-square (for reference)")) - 0.4464)).toBeGreaterThan(0.1);
  expect(String(outcomes[0].notes ?? "")).toContain("N = 100");
});

test("num_q65_multireg: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "qa_multireg"}}, {"run": {"table": 0, "analysis": "multiple-regression", "params": {"dependent": "Var3", "predictors": ["Var1", "Var2"]}}}];
  const checks: NumericCheck[][] = [[{"kind": "coef", "term": "Intercept", "estimate": 1}, {"kind": "coef", "term": "Var1", "estimate": 2}, {"kind": "stat", "label": "R squared", "value": 1, "rel": 0.002}, {"kind": "stat", "label": "Adjusted R squared", "value": 1, "rel": 0.002}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_q65_multireg):
  //   c = _coef(r, "Var2")
  //   assert abs(c["estimate"]) < 1e-9, f"Var2 coef: {c['estimate']}"
  //   assert _stat(r, "F") > 1e25, f"multireg F: {_stat(r, 'F')}"
  //   assert _stat(r, "P value (model)") < 0.0001
  expect(Math.abs(Number(coefOf(outcomes[0], "Var2").estimate))).toBeLessThan(1e-9);
  expect(Number(statValue(outcomes[0], "F"))).toBeGreaterThan(1e25);
  expect(Number(statValue(outcomes[0], "P value (model)"))).toBeLessThan(0.0001);
});

test("num_q37_mv_descriptive: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "multiple"}}, {"run": {"table": 0, "analysis": "descriptive-statistics", "params": {}}}];
  const checks: NumericCheck[][] = [[{"kind": "group", "name": "Weight", "mean": 76.3, "sd": 12.0097, "sem": 3.79781, "median": 73.5, "n": 10, "ciLow": 67.7088, "ciHigh": 84.8912}, {"kind": "group", "name": "Height", "mean": 175.333, "sd": 8.86002, "n": 9}, {"kind": "group", "name": "Age", "mean": 39.9, "sd": 9.837, "n": 10}, {"kind": "group", "name": "Dose", "mean": 1.9, "sd": 0.875595, "n": 10}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q37_contingency: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "contingency2"}}, {"run": {"table": 0, "analysis": "chi-square", "params": {}}}];
  const checks: NumericCheck[][] = [[{"kind": "p", "label": "P value (Fisher's exact test)", "value": 0.0103867}, {"kind": "stat", "label": "Odds ratio (conditional estimate)", "value": 6.61472}, {"kind": "stat", "label": "Odds ratio 95% CI lower", "value": 1.45712}, {"kind": "stat", "label": "Odds ratio 95% CI upper", "value": 35.7378}, {"kind": "stat", "label": "Relative risk (Outcome A)", "value": 2.5}, {"kind": "stat", "label": "Relative risk 95% CI lower", "value": 1.22215}, {"kind": "stat", "label": "Relative risk 95% CI upper", "value": 5.11393}, {"kind": "stat", "label": "Phi", "value": 0.450564}, {"kind": "stat", "label": "Chi-square (for reference)", "value": 8.1203}, {"kind": "stat", "label": "df", "value": 1}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_q37_contingency):
  //   assert "N = 40" in r.get("notes", ""), f"notes: {r.get('notes')!r}"
  expect(String(outcomes[0].notes ?? "")).toContain("N = 40");
});

test("num_q37_survival: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "survival3"}}, {"run": {"table": 0, "analysis": "survival", "params": {"curveTest": "logrank", "correction": "holm"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Chi-square", "value": 15.9483}, {"kind": "stat", "label": "df", "value": 2}, {"kind": "p", "label": "P value", "value": 0.000344254}, {"kind": "comp", "g1": "A", "g2": "B", "diff": 0.341804, "p": 0.0482061}, {"kind": "comp", "g1": "A", "g2": "C", "diff": 3.48812, "p": 0.0482061}, {"kind": "comp", "g1": "B", "g2": "C", "diff": 5.65441, "p": 0.00164466}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_q37_survival):
  //   g = _surv_group(r, "A")
  //   assert (g["subjects"], g["events"], g["median"]) == (8, 6, 20), f"A: {g}"
  //   g = _surv_group(r, "B")
  //   assert (g["subjects"], g["events"], g["median"]) == (8, 7, 8.5), f"B: {g}"
  //   g = _surv_group(r, "C")
  //   assert (g["subjects"], g["events"], g["median"]) == (8, 4, 50), f"C: {g}"
  expect([survGroupOf(outcomes[0], "A").subjects, survGroupOf(outcomes[0], "A").events, survGroupOf(outcomes[0], "A").median]).toEqual([8, 6, 20]);
  expect([survGroupOf(outcomes[0], "B").subjects, survGroupOf(outcomes[0], "B").events, survGroupOf(outcomes[0], "B").median]).toEqual([8, 7, 8.5]);
  expect([survGroupOf(outcomes[0], "C").subjects, survGroupOf(outcomes[0], "C").events, survGroupOf(outcomes[0], "C").median]).toEqual([8, 4, 50]);
});

test("num_q37_corr_matrix: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "multiple"}}, {"run": {"table": 0, "analysis": "correlation-matrix", "params": {"method": "pearson"}}}];
  const checks: NumericCheck[][] = [[]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
  // HAND-PORT (bespoke asserts from cases_numeric.py num_q37_corr_matrix):
  //   m = r["matrix"]
  //   assert m["variables"] == ["Weight", "Height", "Age", "Dose"], m["variables"]
  //   assert _close(m["r"][0][1], 0.956009), f"Weight-Height r: {m['r'][0][1]}"
  //   assert _close(m["r"][0][2], 0.984052), f"Weight-Age r: {m['r'][0][2]}"
  //   assert _close(m["r"][1][2], 0.932009), f"Height-Age r: {m['r'][1][2]}"
  //   assert _close(m["r"][0][3], 0.933001), f"Weight-Dose r: {m['r'][0][3]}"
  //   assert _close(m["p"][0][1], 5.63107e-05, rel=1e-3, abs_tol=1e-9)
  //   assert _close(m["p"][0][2], 2.77637e-07, rel=1e-3, abs_tol=1e-9)
  const matrix = outcomes[0].matrix as { variables: string[]; r: number[][]; p: number[][] };
  expect(matrix.variables).toEqual(["Weight", "Height", "Age", "Dose"]);
  expectClose(matrix.r[0][1], 0.956009, "Weight-Height r");
  expectClose(matrix.r[0][2], 0.984052, "Weight-Age r");
  expectClose(matrix.r[1][2], 0.932009, "Height-Age r");
  expectClose(matrix.r[0][3], 0.933001, "Weight-Dose r");
  expectClose(matrix.p[0][1], 5.63107e-5, "Weight-Height p", 1e-3, 1e-9);
  expectClose(matrix.p[0][2], 2.77637e-7, "Weight-Age p", 1e-3, 1e-9);
});

test("num_q15_shapiro: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "normality"}}, {"run": {"table": 0, "analysis": "shapiro-wilk", "params": {"test": "shapiro-wilk"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "A \u2014 W", "value": 0.977315}, {"kind": "p", "label": "A \u2014 P value", "value": 0.827254}, {"kind": "stat", "label": "B \u2014 W", "value": 0.778984}, {"kind": "p", "label": "B \u2014 P value", "value": 0.000103471}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q41_tukey: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "column"}}, {"run": {"table": 0, "analysis": "anova", "params": {"posthoc": "tukey"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "F", "value": 4.85788}, {"kind": "stat", "label": "DFn", "value": 3}, {"kind": "stat", "label": "DFd", "value": 21}, {"kind": "p", "label": "P value", "value": 0.0101359}, {"kind": "comp", "g1": "Control", "g2": "Low", "diff": -0.505357, "p": 0.99374}, {"kind": "comp", "g1": "Control", "g2": "High", "diff": -5.27917, "p": 0.0745742}, {"kind": "comp", "g1": "High", "g2": "Sparse", "diff": 8.99167, "p": 0.00685542}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q41_bonferroni: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "column"}}, {"run": {"table": 0, "analysis": "anova", "params": {"posthoc": "bonferroni"}}}];
  const checks: NumericCheck[][] = [[{"kind": "comp", "g1": "High", "g2": "Sparse", "diff": 8.99167, "p": 0.00813688}, {"kind": "comp", "g1": "Control", "g2": "Low", "diff": -0.505357, "p": 1}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q41_dunn: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "column"}}, {"run": {"table": 0, "analysis": "kruskal-wallis", "params": {"posthoc": "dunn"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Kruskal-Wallis H", "value": 16.8669}, {"kind": "stat", "label": "df", "value": 3}, {"kind": "p", "label": "P value", "value": 0.000752705}, {"kind": "comp", "g1": "High", "g2": "Sparse", "diff": 8.99167, "p": 0.000907929}, {"kind": "comp", "g1": "Control", "g2": "High", "diff": -5.27917, "p": 0.01687}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q41_rm_twoway: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "grouped"}}, {"run": {"table": 0, "analysis": "two-way-anova", "params": {"design": "repeated-measures", "posthoc": "sidak", "posthocTarget": "groups", "sphericity": false}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Group F", "value": 152.4}, {"kind": "stat", "label": "Group DFn", "value": 2}, {"kind": "p", "label": "Group P value", "value": 3.30921e-05}, {"kind": "stat", "label": "Row F", "value": 146.84}, {"kind": "stat", "label": "Row DFn", "value": 1.57892}, {"kind": "stat", "label": "Row DFd", "value": 7.89459}, {"kind": "p", "label": "Row P value", "value": 8.82942e-07}, {"kind": "stat", "label": "Interaction F", "value": 16.9039}, {"kind": "stat", "label": "Interaction DFn", "value": 3.15784}, {"kind": "p", "label": "Interaction P value", "value": 0.000796393}, {"kind": "stat", "label": "Geisser-Greenhouse epsilon", "value": 0.39473}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q41_scheirer_ray_hare: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "grouped"}}, {"run": {"table": 0, "analysis": "two-way-anova", "params": {"design": "nonparametric", "posthoc": "none", "posthocTarget": "groups"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Group H", "value": 22.7207}, {"kind": "stat", "label": "Group DFn", "value": 2}, {"kind": "p", "label": "Group P value", "value": 1.16486e-05}, {"kind": "stat", "label": "Row H", "value": 16.9987}, {"kind": "stat", "label": "Row DFn", "value": 4}, {"kind": "p", "label": "Row P value", "value": 0.00193405}, {"kind": "stat", "label": "Interaction H", "value": 1.14606}, {"kind": "stat", "label": "Interaction DFn", "value": 8}, {"kind": "p", "label": "Interaction P value", "value": 0.997147}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_q41_multiple_t: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "twoGroups"}}, {"run": {"table": 0, "analysis": "multiple-t-tests", "params": {"paired": false, "gaussian": true, "pooledSd": false, "correction": "holm"}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Rows compared", "value": 5}, {"kind": "stat", "label": "Significant rows (P < 0.05)", "value": 3}, {"kind": "comp", "g1": "Gene 1", "g2": "", "diff": -10, "p": 0.00127608}, {"kind": "comp", "g1": "Gene 2", "g2": "", "diff": -0.2, "p": 0.636613}, {"kind": "comp", "g1": "Gene 3", "g2": "", "diff": 4.36667, "p": 0.00215667}, {"kind": "comp", "g1": "Gene 4", "g2": "", "diff": -2.83333, "p": 0.142003}, {"kind": "comp", "g1": "Gene 5", "g2": "", "diff": -4.46667, "p": 0.00650689}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t15_logistic: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "logistic"}}, {"run": {"table": 0, "analysis": "simple-logistic-regression", "params": {}}}];
  const checks: NumericCheck[][] = [[{"kind": "stat", "label": "Odds ratio (per 1 unit X)", "value": 3.67531}, {"kind": "stat", "label": "Odds ratio 95% CI lower", "value": 0.708413}, {"kind": "stat", "label": "Odds ratio 95% CI upper", "value": 19.0679}, {"kind": "stat", "label": "Slope 95% CI lower", "value": -0.344728}, {"kind": "stat", "label": "Slope 95% CI upper", "value": 2.948}, {"kind": "stat", "label": "Null deviance", "value": 13.8629}, {"kind": "stat", "label": "Null deviance DF", "value": 9}, {"kind": "stat", "label": "Residual deviance", "value": 5.01802}, {"kind": "stat", "label": "Residual deviance DF", "value": 8}, {"kind": "stat", "label": "McFadden pseudo-R\u00b2", "value": 0.638027}, {"kind": "stat", "label": "AIC", "value": 9.01802}, {"kind": "stat", "label": "N", "value": 10}, {"kind": "coef", "term": "Intercept", "estimate": -5.85737}, {"kind": "coef", "term": "X", "estimate": 1.30164, "p": 0.121237}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});

test("num_t16_interpolate: migrated numeric pin (seq931)", async ({ page }) => {
  const steps: NumericStep[] = [{"table": {"fixture": "doseReps"}}, {"run": {"table": 0, "analysis": "nonlinear-regression", "params": {"model": "sigmoidal-4pl-logx", "interpolate": true}}}];
  const checks: NumericCheck[][] = [[{"kind": "fit", "label": "EC50", "value": 0.143174}, {"kind": "fit", "label": "Span", "value": 98.4007}, {"kind": "fit", "label": "R squared", "value": 0.997425}, {"kind": "fit", "label": "Sy.x", "value": 2.17316}, {"kind": "fit", "label": "Sum of squares", "value": 108.62}, {"kind": "fit", "label": "Degrees of freedom", "value": 23}, {"kind": "fit", "label": "N", "value": 27}, {"kind": "interp", "label": "Sample 1", "y": 50.3333, "x": -0.848378, "conc": 0.141782, "low": -0.883946, "high": -0.813258}, {"kind": "interp", "label": "Sample 2", "y": 10.25, "x": -1.87393, "conc": 0.0133682, "low": -1.95761, "high": -1.79631}]];
  const outcomes = await runNumericSteps(page, steps, FIXTURES);
  expectComputed(outcomes);
  checkOutcomes(outcomes, checks);
});
