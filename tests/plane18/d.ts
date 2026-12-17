/// <reference types="node" />
// Lane D (stats/tables/store/undo, dispatch-adjacent) pins, Round 18.
// Run: node --import tsx tests/plane18/d.ts
// FIX pins FAIL on origin/main (31fd7ca8), PASS on this head; CONTROL pins
// (already-fixed CLOSE-main rows + ordinary inputs) pass on both.
//
// Derivation: #216 backlog re-derived through addenda 2-8. The R17 OPEN-71
// bucket minus the 26 Atlas shared-checks rows and held Low#207 leaves the
// 44 rows never individually re-derived (derived by subtraction from the
// 417-table buckets; cross-checks the named Low#61/#240-242/#259/#266).
// Lane D owns from that pool: Low#25 (r-queue cancel during R boot),
// Low#61 (plugin broker liveness across payload walks), Low#193 (wizard
// term factors — CONTROL, fixed on main), Low#240/#241/#242 (batch
// analysis), Low#246 (dfMethod restore — CONTROL), Low#247 (guidance test
// strength; fixed in tests/plane2/guidance-workflows.ts itself), Low#259
// (search by displayed test label), Low#261 (checklist wording — CONTROL),
// Low#276 (competing-risks answersFromParams — CONTROL). The remaining
// pool rows are graphs/flow/ui/test-harness claims owned by sibling lanes.
import { ok, rejects } from "node:assert/strict";

import { batchResultsTableData, planBatchAnalysis } from "../../src/lib/batch-analysis";
import { readTable } from "../../src/lib/dataset";
import { searchProject as searchProjectModule } from "../../src/lib/project-search";
import { searchProject as searchAll } from "../../src/lib/search";
import { createEvalQueue } from "../../src/stats/r-queue";
import { EvalCancelledError } from "../../src/stats/webr";
import { CHECKLISTS } from "../../src/views/analyses/wizards/checklists";
import { answersFromParams } from "../../src/views/analyses/wizards/params-to-answers";
import { WIZARDS } from "../../src/views/analyses/wizards";
import type { AnalysisOutcome } from "../../src/stats/types";
import type { ProjectNode, TableData } from "../../src/store/types";

let passed = 0;
let failed = 0;
const check = (label: string, cond: boolean, detail?: string) => {
  try {
    ok(cond, detail ? `${label} (${detail})` : label);
    passed++;
    console.log(`ok - ${label}`);
  } catch (e) {
    failed++;
    console.log(`FAIL - ${label}: ${e instanceof Error ? e.message : String(e)}${detail ? ` [${detail}]` : ""}`);
  }
};
const runs: Promise<void>[] = [];
const run = (name: string, fn: () => void | Promise<void>) => {
  runs.push((async () => {
    try {
      await fn();
    } catch (e) {
      failed++;
      console.log(`FAIL - ${name} threw: ${e instanceof Error ? e.message : String(e)}`);
    }
  })());
};

const tableNode = (id: string, name: string, tableType: string, data: TableData): ProjectNode =>
  ({ id, type: "table", name, parentId: null, tableType, data }) as unknown as ProjectNode;

// --- FIX Low#240: batch node carries validator-canonical params ------------
run("Low240", () => {
  const nodes = {
    g1: tableNode("g1", "Grouped", "grouped", {
      columns: ["Title", "A", "B"],
      rows: [["r1", "1", "2"], ["r2", "3", "4"]],
    }),
  };
  let n = 0;
  const planned = planBatchAnalysis(
    { nodes, childOrder: {} }, "plot-function",
    { equation: "GAUSSIAN" } as Parameters<typeof planBatchAnalysis>[2],
    ["g1"], undefined, () => `analysis_pin${++n}`,
  );
  check("Low240: plot-function planned on grouped table", planned.report.created.length === 1,
    JSON.stringify(planned.report));
  const node = planned.nodes[planned.report.created[0]?.analysisId ?? ""];
  check("Low240: node params canonicalized to gaussian",
    (node?.analysisParams as { equation?: string } | undefined)?.equation === "gaussian",
    JSON.stringify(node?.analysisParams));
});

// --- FIX Low#241: minColumns 0 analyses accept an empty target -------------
run("Low241", () => {
  const nodes = {
    g1: tableNode("g1", "Empty grouped", "grouped", {
      columns: ["Title", "A", "B"],
      rows: [["r1", "", ""], ["r2", "", ""]],
    }),
  };
  let n = 0;
  const planned = planBatchAnalysis(
    { nodes, childOrder: {} }, "plot-function",
    { equation: "gaussian" } as Parameters<typeof planBatchAnalysis>[2],
    ["g1"], undefined, () => `analysis_pin${++n}`,
  );
  check("Low241: empty target created for minColumns:0 analysis",
    planned.report.created.length === 1 && planned.report.skipped.length === 0,
    JSON.stringify(planned.report));
  // CONTROL (both ways): a minColumns>0 analysis on the same empty table
  // is still skipped loudly.
  const skipped = planBatchAnalysis(
    { nodes, childOrder: {} }, "compare-two-groups",
    { sets: ["A", "B"] } as Parameters<typeof planBatchAnalysis>[2],
    ["g1"], undefined, () => `analysis_pin${++n}`,
  );
  check("Low241 control: minColumns>0 still skips empty table",
    skipped.report.created.length === 0 && skipped.report.skipped.length === 1,
    JSON.stringify(skipped.report));
});

// --- FIX Low#242: P values selected by the structured p marker -------------
run("Low242", () => {
  const report = {
    analysisType: "cox" as const,
    created: [{ tableId: "t1", tableName: "T", analysisId: "a1", analysisName: "Cox" }],
    skipped: [],
  };
  const outcome = {
    stats: [
      { label: "Wald test P", value: 0.04, p: true },
      { label: "P values entered", value: 3 },
      { label: "Score test P", value: Number.NaN, p: true },
      { label: "P value (likelihood ratio test)", value: 0.01, p: true },
    ],
  } as unknown as AnalysisOutcome;
  const data = batchResultsTableData(report, new Map([["a1", outcome]]));
  check("Low242: Wald/Score/LR P values by marker, NaN dropped, unmarked excluded",
    data.rows[0]?.[4] === "0.04, 0.01", JSON.stringify(data.rows[0]));
  // CONTROL: an ordinary marked P value still lands (both ways).
  const plain = batchResultsTableData(report, new Map([["a1",
    { stats: [{ label: "P value", value: 0.03, p: true }] } as unknown as AnalysisOutcome]]));
  check("Low242 control: ordinary marked P value collected", plain.rows[0]?.[4] === "0.03",
    JSON.stringify(plain.rows[0]));
});

// --- FIX Low#259: search finds a renamed analysis by its displayed label ---
run("Low259", () => {
  const node = {
    id: "a1", type: "analysis", name: "Untitled", parentId: "t1", analysisType: "anova",
  } as unknown as ProjectNode;
  const nodes = { a1: node };
  check("Low259: search.ts finds renamed anova by 'One-way ANOVA'",
    searchAll(nodes, ["a1"], "One-way ANOVA").some((h) => h.nodeId === "a1"));
  check("Low259: project-search.ts finds renamed anova by 'One-way ANOVA'",
    searchProjectModule(nodes, ["a1"], {}, "One-way ANOVA").some((m) => m.nodeId === "a1"));
  // CONTROL (both ways): the spaced raw id and the bare id still match.
  check("Low259: 'one way anova' (label spaced form) matches",
    searchAll(nodes, ["a1"], "one way anova").some((h) => h.nodeId === "a1"));
  check("Low259 control: bare 'anova' still matches",
    searchAll(nodes, ["a1"], "anova").some((h) => h.nodeId === "a1"));
  // EDGE: an unknown (plugin) id has no registry label; raw search survives.
  const pluginNode = {
    id: "a2", type: "analysis", name: "Untitled", parentId: "t1", pluginAnalysisId: "my-x-test",
  } as unknown as ProjectNode;
  check("Low259 edge: plugin analysis still found by raw id words",
    searchAll({ a2: pluginNode }, ["a2"], "my x test").some((h) => h.nodeId === "a2"));
});

// --- FIX Low#25: a cancel during the R boot skips the evaluation -----------
run("Low25", async () => {
  const queue = createEvalQueue();
  let evaluated = false;
  let release!: () => void;
  const boot = new Promise<void>((r) => { release = r; });
  const pending = queue.enqueue(async (signal: AbortSignal) => {
    await boot; // stands in for the startR() await: no watchdog entry yet
    if ((signal as AbortSignal | undefined)?.aborted) throw new EvalCancelledError();
    evaluated = true;
    return 1;
  }, 42);
  await new Promise((r) => setTimeout(r, 0)); // task is running, boot pending
  const verdict = queue.cancel([42]);
  check("Low25: cancel reports the running request", verdict.runningCancelled === true);
  release();
  await rejects(pending, EvalCancelledError);
  check("Low25: cancelled-during-boot request never evaluates", evaluated === false);
  // CONTROL: an uncancelled task still runs through the same queue.
  const ran = await queue.enqueue(async () => 7, 43);
  check("Low25 control: uncancelled task runs", ran === 7);
});

// --- FIX Low#61: payload walks cannot smuggle a torn-down session through --
run("Low61", async () => {
  const plugins = await import("../../src/plugins/index");
  const hello = () => {
    plugins.clearPluginRegistry();
    plugins.teardownAllPluginWebviews();
    const registered = plugins.registerHelloPlugin();
    if ("errors" in registered) throw new Error(`hello plugin: ${registered.errors.join("; ")}`);
    const launched = plugins.launchPluginWebview(registered.record, { source: "// hello" });
    if (!("session" in launched)) throw new Error("hello launch failed");
    return launched.session;
  };
  // Argument getter tears the session down during the sizing walk.
  {
    const session = hello();
    let hostCalls = 0;
    const args: Record<string, unknown> = {};
    Object.defineProperty(args, "table", {
      enumerable: true,
      get() {
        plugins.teardownPluginWebview(session.pluginId);
        return "t1";
      },
    });
    await rejects(
      plugins.interceptPluginCall(session, "titer.readTable", args, async () => { hostCalls++; return {}; }),
      /torn down/,
    );
    check("Low61: arg-getter teardown starts no host work", hostCalls === 0, `hostCalls=${hostCalls}`);
  }
  // Result getter tears the session down during the result sizing walk.
  {
    const session = hello();
    const result: Record<string, unknown> = {};
    Object.defineProperty(result, "ok", {
      enumerable: true,
      get() {
        plugins.teardownPluginWebview(session.pluginId);
        return true;
      },
    });
    await rejects(
      plugins.interceptPluginCall(session, "titer.readTable", {}, async () => result),
      /torn down/,
    );
    check("Low61: result-getter teardown records no success", session.calls === 0,
      `calls=${session.calls}`);
  }
  // CONTROL: a plain granted call still reaches the host and counts.
  {
    const session = hello();
    const out = await plugins.interceptPluginCall(session, "titer.readTable", { table: "t1" },
      async () => ({ ok: true }));
    check("Low61 control: ordinary granted call succeeds",
      (out as { ok?: boolean })?.ok === true && session.calls === 1);
    plugins.teardownAllPluginWebviews();
    plugins.clearPluginRegistry();
  }
});

// --- CONTROL Low#193: term factors resolve without splitting names --------
// Already fixed on main (subset resolution in wizards/multiple.ts): a factor
// named "Treatment:Type" keeps its Dunnett control question.
run("Low193 control", () => {
  const data: TableData = {
    columns: ["Title", "Y", "Treatment:Type"],
    rows: [["r1", "1", "A"], ["r2", "2", "A"], ["r3", "3", "B"], ["r4", "4", "B"]],
  };
  const wizard = WIZARDS["multifactor-anova"];
  const questions = wizard?.questions(
    { response: "Y", factors: ["Treatment:Type"], posthoc: "dunnett", posthocTerm: "Treatment:Type" },
    readTable(data),
  ) ?? [];
  const control = questions.find((q) => q !== false && q.id === "control");
  check("Low193 control: colon-named factor keeps the control question",
    control !== undefined && control !== false && control.kind !== undefined
      && JSON.stringify((control as { options?: unknown }).options).includes("A"),
    JSON.stringify(questions.map((q) => (q === false ? false : q.id))));
});

// --- CONTROL Low#246: saved mixed analysis without dfMethod restores KR ----
run("Low246 control", () => {
  const data = readTable({
    columns: ["Title", "A", "B"],
    rows: [["r1", "1", "2"], ["r2", "3", "4"]],
  });
  const answers = answersFromParams("rm-anova", { mixed: true, sets: ["A", "B"] }, data, "column");
  check("Low246 control: missing dfMethod restores kenward-roger",
    answers?.dfMethod === "kenward-roger", JSON.stringify(answers));
});

// --- CONTROL Low#261: checklist describes a one-unit increase --------------
run("Low261 control", () => {
  const items = CHECKLISTS["multiple-logistic-regression"]?.items ?? [];
  const text = items.map((i) => `${i.assumption} ${i.ifNot}`).join("\n");
  check("Low261 control: no 'doubling' predictor claim",
    !/doubl/i.test(text) && /by one unit/.test(text));
});

// --- CONTROL Low#276: competing-risks answers restore from stored params ---
run("Low276 control", () => {
  const data = readTable({
    columns: ["Title", "Time", "Event", "G"],
    rows: [["r1", "1", "1", "A"], ["r2", "2", "0", "B"]],
  });
  const grouped = answersFromParams("competing-risks",
    { time: "Time", status: "Event", groupBy: "G" }, data, "xy");
  check("Low276 control: grouped restore keeps time/status/groupBy",
    grouped?.time === "Time" && grouped?.status === "Event" && grouped?.groupBy === "G",
    JSON.stringify(grouped));
  const ungrouped = answersFromParams("competing-risks",
    { time: "Time", status: "Event" }, data, "xy");
  check("Low276 control: ungrouped restore omits groupBy",
    ungrouped?.time === "Time" && !("groupBy" in (ungrouped ?? {})),
    JSON.stringify(ungrouped));
});

// --- EDGE hunts (empty / duplicate inputs in the touched planner) ----------
run("edge", () => {
  const nodes = {
    t1: tableNode("t1", "T", "column", {
      columns: ["Title", "A", "B"],
      rows: [["r1", "1", "2"]],
    }),
  };
  const params = { sets: ["A", "B"] } as Parameters<typeof planBatchAnalysis>[2];
  const none = planBatchAnalysis({ nodes, childOrder: {} }, "compare-two-groups", params, []);
  check("edge: no targets plans nothing, throws nothing",
    none.report.created.length === 0 && none.firstCreatedId === null);
  const dup = planBatchAnalysis({ nodes, childOrder: {} }, "compare-two-groups", params, ["t1", "t1"]);
  check("edge: duplicate target ids create one analysis", dup.report.created.length === 1,
    JSON.stringify(dup.report));
});

await Promise.all(runs);
console.log(`\nplane18/d: ${passed} passed, ${failed} failed`);
if (failed > 0 || passed === 0) process.exit(1);
