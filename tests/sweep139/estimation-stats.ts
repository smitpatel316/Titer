/// <reference types="node" />
// Sweep 139 lane pins (estimation-stats): Hodges-Lehmann paired
// bootstrap pairing/label, Multiple Variables level groups refusing
// the bootstrap fallback, non-finite bootstrap replicates refusing
// loudly, and the eqScale wizard question + stale-answer gating.
// Run: node --import tsx tests/sweep139/estimation-stats.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import { estimationBootstrap } from "../../src/stats/estimation-bootstrap";
import type { Column } from "../../src/lib/dataset";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { addEstimationPlot } from "../../src/views/graphs/estimation-plot";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok   ${name}`);
}
const col = (name: string, values: number[]): Column => ({
  name,
  cells: values.map(String),
  byRow: [...values],
  values,
  rows: values.map((_, i) => i),
});
type Trace = { type?: string; mode?: string; name?: string; x?: number[]; y?: (number | null)[]; side?: string };
const notesOf = (fig: { layout: Record<string, unknown> }): string[] =>
  ((fig.layout.annotations as { text?: string }[] | undefined) ?? []).map((a) => a.text ?? "");

// Med: a paired Wilcoxon HL difference carried no `paired` flag, so the
// estimation bootstrap resampled the groups unpaired and labelled the
// mean-difference slot "Hodges-Lehmann difference".
test("paired HL difference carries paired; bootstrap slot is Mean of differences", () => {
  const v = { hl: 1, hlLo: 0, hlHi: 2 };
  const paired = compareTwoGroupsSpec.difference!(v, [], { paired: true, gaussian: false } as never);
  assert.equal(paired?.paired, true);
  const unpaired = compareTwoGroupsSpec.difference!(v, [], { paired: false, gaussian: false } as never);
  assert.equal(unpaired?.paired, undefined);

  const options = { ...newGraphOptions("estimation-plot"), estimationMethod: "percentile" as const, estimationReps: 500, estimationSeed: 940 };
  const columns = [col("Before", [10, 12, 11, 14, 13]), col("After", [9, 10, 12, 11, 12])];
  const fig = GRAPHS["estimation-plot"].build(columns, options, paintOf(options, 2));
  addEstimationPlot(
    fig,
    columns,
    {
      testType: "compare-two-groups",
      subtitle: "Wilcoxon matched-pairs signed rank test",
      stats: [],
      groups: [{ name: "Before" } as never, { name: "After" } as never],
      notes: "",
      difference: { mode: "difference", estimate: 1, low: 0, high: 2, label: "Hodges-Lehmann difference", paired: true },
    },
    paintOf(options, 2),
    options,
  );
  const diamond = (fig.data as Trace[]).find((t) => t.mode === "markers" && t.x?.[0] === 2);
  assert.equal(diamond?.name, "Mean of differences");
  assert.equal(diamond?.y?.[0], 1.2); // mean of paired differences, resampled as pairs
});

// Med: named groups that are not columns (Multiple Variables levels)
// fell back to bootstrapping the table's variables under the linked
// difference. Now it refuses loudly and the t/HL interval stands.
test("level groups refuse the bootstrap fallback; interval stands", () => {
  const options = { ...newGraphOptions("estimation-plot"), estimationMethod: "bca" as const };
  const columns = [col("Response", [10, 11, 12, 13]), col("Dose", [1, 1, 2, 2])];
  const fig = GRAPHS["estimation-plot"].build(columns, options, paintOf(options, 2));
  addEstimationPlot(
    fig,
    columns,
    {
      testType: "compare-two-groups",
      subtitle: "Unpaired t test",
      stats: [],
      groups: [{ name: "Control" } as never, { name: "Treated" } as never],
      notes: "",
      difference: { mode: "difference", estimate: -4, low: -6.1, high: -1.9, label: "Difference between means" },
    },
    paintOf(options, 2),
    options,
  );
  assert.ok(!(fig.data as Trace[]).some((t) => t.side === "positive"), "no half-violin from variables");
  const diamond = (fig.data as Trace[]).find((t) => t.mode === "markers" && t.x?.[0] === 2);
  assert.equal(diamond?.y?.[0], -4);
  assert.ok(notesOf(fig as never).some((n) => n.includes("could not be drawn")), "refusal named on figure");
  // CodeRabbit on #403: the retained interval may be Hodges-Lehmann,
  // not a t interval — the fallback note must say "linked test".
  assert.ok(
    notesOf(fig as never).some((n) => n.includes("95% CI from the linked test")),
    "fallback note names the linked test",
  );
  assert.ok(!notesOf(fig as never).some((n) => n.includes("CI from the t test")), "no t-test wording");
});

// Low: a ratio resample can exponentiate past double range while the
// estimate stays finite; Infinity/NaN must not leak into the result.
test("non-finite bootstrap replicates refuse; paired n=2 names the reason", () => {
  assert.throws(
    () => estimationBootstrap([1e308, 1, 1], [1e-308, 1, 1], { paired: true, statistic: "ratio", reps: 2000, seed: 940 }),
    /finite range/,
  );
  assert.throws(() => estimationBootstrap([2, 3], [1, 1], { paired: true }), /at least 3 pairs/);
});

// Med: eqScale was wired in finish/params-to-answers but no wizard
// question set it (standardized TOST unreachable, restored bounds
// mislabelled "tested scale"); compare finish also let stale
// response/groupBy/Bayes/TOST answers ride into params.
test("wizards ask eqScale and gate stale compare answers", () => {
  const column = read("src/views/analyses/wizards/column.ts");
  const shared = read("src/views/analyses/wizards/shared.ts");
  assert.ok(shared.includes('choice("eqScale"'), "two-groups tail asks eqScale");
  assert.ok(column.includes('choice("eqScale"'), "one-sample wizard asks eqScale");
  assert.ok(column.includes("!paired && a.response !== undefined"), "stale response gated");
  assert.ok(column.includes("!paired && a.groupBy !== undefined"), "stale groupBy gated");
  assert.ok(column.includes('gaussian && a.tost === "yes"'), "stale TOST gated on Gaussian");
  assert.ok(
    column.includes('gaussian && (paired || a.variance !== "unequal") && a.bayes === "yes"'),
    "stale Bayes gated to where the runner honours it",
  );
});

// CodeRabbit on #403: paired Cumming panels resample rows complete
// across every plotted group, so a third group with blanks shrinks
// the first panel below the linked pair's rows — the figure must say
// so instead of letting the panel silently disagree with the test.
test("paired multi-group panels disclose shared-rows restriction", () => {
  const options = { ...newGraphOptions("estimation-plot"), estimationMethod: "percentile" as const, estimationReps: 500, estimationSeed: 940 };
  const sparse: Column = {
    name: "C",
    cells: ["5", "6", "8", "", ""],
    byRow: [5, 6, 8, null, null] as never,
    values: [5, 6, 8],
    rows: [0, 1, 2],
  };
  const columns = [col("Before", [10, 12, 11, 14, 13]), col("After", [9, 10, 12, 11, 12]), sparse];
  const fig = GRAPHS["estimation-plot"].build(columns, options, paintOf(options, 3));
  addEstimationPlot(
    fig,
    columns,
    {
      testType: "compare-two-groups",
      subtitle: "Wilcoxon matched-pairs signed rank test",
      stats: [],
      groups: [{ name: "Before" } as never, { name: "After" } as never],
      notes: "",
      difference: { mode: "difference", estimate: 1, low: 0, high: 2, label: "Hodges-Lehmann difference", paired: true },
    },
    paintOf(options, 3),
    options,
  );
  assert.ok(
    notesOf(fig as never).some((n) => n.includes("3 rows complete across all 3 plotted groups (the linked pair alone has 5)")),
    "shared-rows restriction named on figure",
  );
});

console.log(`\nsweep139 estimation-stats: ${passed} passed`);
