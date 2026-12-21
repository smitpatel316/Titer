/// <reference types="node" />
// Sweep 138 lane pins (ui-store): window 03b88318..98bc6fce.
// Run: node --import tsx tests/sweep138/ui-store.ts
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readTable } from "../../src/lib/dataset";
import type { TableData } from "../../src/store/types";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { membershipModel } from "../../src/views/graphs/venn-upset";
import { COLUMN_WIZARDS } from "../../src/views/analyses/wizards/column";
import { twoGroupsTail } from "../../src/views/analyses/wizards/shared";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}

// ── Figure drop: a confirmed replace must commit ─────────────────────
// The seq794 re-plan refused any plan that still needed confirm, but an
// unchanged occupied target re-plans to the same needsConfirm the user
// just approved — every confirmed replace drop silently failed.
await test("figure drop re-plan only refuses a different confirm", () => {
  const src = read("src/views/figures/figure-view.tsx");
  assert.ok(!src.includes("if (!plan || plan.needsConfirm) return false;"), "blanket needsConfirm refusal is gone");
  assert.ok(src.includes("plan.needsConfirm.title !== approved.title"), "re-plan compares against the approved confirm");
  assert.ok(src.includes("plan.needsConfirm.detail !== approved.detail"), "detail compared too");
});

// ── Check-in-R: saved CSV name + stale report ────────────────────────
// The script reads bundle.csvName literally; deriving the CSV path from
// the chosen script name saved a file the script never finds. A report
// also outlived the bundle it belonged to.
await test("check-in-R save writes the CSV under the name the script reads", () => {
  const src = read("src/views/analyses/checkin-r-panel.tsx");
  assert.ok(src.includes("checkInRCsvPath(path, bundle.csvName)"), "CSV path keeps bundle.csvName beside the script");
  assert.ok(!src.includes('path.replace(/\\.r$/i, ".csv")'), "script-name-derived CSV path is gone");
  assert.ok(src.includes("setReport(null)"), "report resets when the bundle changes");
  assert.ok(src.includes("bundleRef.current === mine"), "a late check cannot land on a newer bundle");
});

// ── Copy Methods: no false "Copied" ──────────────────────────────────
await test("copy-methods only claims success when a copy path worked", () => {
  const src = read("src/views/analyses/analysis-results-view.tsx");
  const clip = read("src/lib/clipboard-text.ts");
  assert.ok(clip.includes('const done = document.execCommand("copy")'), "execCommand result is read");
  assert.ok(clip.includes("return done"), "copy helper returns actual success");
  assert.ok(src.includes("if (await copyTextToClipboard(text)) setCopied(true)"), "Copied is gated on actual success");
});

// ── Venn/UpSet: >31 sets must not wrap the membership mask ───────────
await test("membershipModel counts set 33 as itself, not set 1", () => {
  const cols = ["Title", ...Array.from({ length: 33 }, (_, i) => `S${i + 1}`)];
  const row = ["e1", ...Array.from({ length: 33 }, (_, i) => (i === 32 ? "1" : "0"))];
  const row2 = ["e2", ...Array.from({ length: 33 }, (_, i) => (i === 0 || i === 32 ? "1" : "0"))];
  const table: TableData = { columns: cols, rows: [row, row2] };
  const model = membershipModel(readTable(table).numeric, "column");
  assert.equal(model.sets.length, 33);
  assert.equal(model.sets[0].size, 1, "only e2 is in S1 (1<<32 wrap counted e1 too)");
  assert.equal(model.sets[32].size, 2, "both rows are in S33");
  assert.deepEqual(
    model.regions.map((r) => r.setIdx),
    [[32], [0, 32]],
    "exact regions carry their member indices",
  );
});

// ── UpSet axis titles ────────────────────────────────────────────────
await test("upset titles: x enumerates intersections, y is their size", () => {
  const table: TableData = {
    columns: ["Title", "A:Y1", "B:Y1"],
    rows: [
      ["e1", "1", "0"],
      ["e2", "1", "1"],
      ["e3", "0", "1"],
    ],
    groups: 2,
    replicates: 1,
  };
  const ds = readTable(table);
  const options = newGraphOptions("upset");
  const fig = GRAPHS.upset.build(ds.numeric, options, paintOf(options, 2), ds.titles, ds.summary, "grouped");
  const layout = fig.layout as { xaxis: { title: { text: string } }; yaxis: { title: { text: string } } };
  assert.equal(layout.xaxis.title.text, "Intersection");
  assert.equal(layout.yaxis.title.text, "Intersection size");
});

// ── Wizard extras: stale Bayes/TOST answers ──────────────────────────
// Back/restore can leave bayes/tost = "yes" on a branch that never asks
// the choices; the r/bounds follow-ups surfaced orphaned and finish
// stored dormant params the runner would never honour.
const questionIds = (qs: readonly unknown[]) =>
  qs.filter((q): q is { id: string } => Boolean(q)).map((q) => q.id);

await test("twoGroupsTail hides orphan Bayes/TOST follow-ups", () => {
  const stale = { paired: "unpaired", gaussian: "no", tails: "two-sided", bayes: "yes", tost: "yes" };
  const ids = questionIds(twoGroupsTail(stale as never, "A", "B", false, true));
  for (const id of ["bayes", "bayesR", "tost", "eqLower", "eqUpper", "eqAlpha"])
    assert.ok(!ids.includes(id), `non-Gaussian branch asks no ${id}`);
  const welch = { paired: "unpaired", gaussian: "yes", variance: "unequal", tails: "two-sided", bayes: "yes" };
  const welchIds = questionIds(twoGroupsTail(welch as never, "A", "B", false, true));
  assert.ok(!welchIds.includes("bayesR"), "Welch branch asks no orphan bayesR");
  const multiple = { paired: "unpaired", gaussian: "yes", variance: "equal", tails: "two-sided", bayes: "yes", tost: "yes" };
  const multipleIds = questionIds(twoGroupsTail(multiple as never, "A", "B", false, false));
  for (const id of ["bayesR", "eqLower"]) assert.ok(!multipleIds.includes(id), `multiple cascade asks no ${id}`);
  const live = { paired: "unpaired", gaussian: "yes", variance: "equal", tails: "two-sided", bayes: "yes", tost: "yes" };
  const liveIds = questionIds(twoGroupsTail(live as never, "A", "B", false, true));
  for (const id of ["bayes", "bayesR", "tost", "eqLower", "eqUpper", "eqAlpha"])
    assert.ok(liveIds.includes(id), `Gaussian equal-variance branch still asks ${id}`);
});

await test("one-sample wizard hides orphan Bayes/TOST follow-ups", () => {
  const table = readTable({ columns: ["Title", "A"], rows: [["e1", "1"]] });
  const wizard = COLUMN_WIZARDS["one-sample-t"]!;
  const stale = { gaussian: "no", tails: "two-sided", bayes: "yes", tost: "yes" };
  const ids = questionIds(wizard.questions(stale as never, table as never, "column" as never));
  for (const id of ["bayes", "bayesR", "tost", "eqLower", "eqUpper", "eqAlpha"])
    assert.ok(!ids.includes(id), `non-Gaussian one-sample asks no ${id}`);
});

await test("compare-two-groups finish drops stale Bayes/TOST params", () => {
  const table = readTable({
    columns: ["Title", "A", "B"],
    rows: [
      ["e1", "1", "2"],
      ["e2", "3", "4"],
    ],
  });
  const wizard = COLUMN_WIZARDS["compare-two-groups"]!;
  const stale = {
    paired: "unpaired",
    gaussian: "no",
    tails: "two-sided",
    bayes: "yes",
    bayesR: 1,
    tost: "yes",
    eqLower: -1,
    eqUpper: 1,
    eqAlpha: 0.05,
  };
  const params = wizard.finish(stale as never, table as never, "column" as never).params as Record<string, unknown>;
  assert.equal(params.bayesFactor, undefined, "rank test stores no dormant Bayes factor");
  assert.equal(params.equivalenceLower, undefined, "rank test stores no dormant TOST bounds");
  const welch = { ...stale, gaussian: "yes", variance: "unequal", tost: "no" };
  const welchParams = wizard.finish(welch as never, table as never, "column" as never).params as Record<string, unknown>;
  assert.equal(welchParams.bayesFactor, undefined, "Welch stores no dormant Bayes factor");
  const live = { ...stale, gaussian: "yes", variance: "equal" };
  const liveParams = wizard.finish(live as never, table as never, "column" as never).params as Record<string, unknown>;
  assert.equal(liveParams.bayesFactor, true, "Student branch keeps the Bayes opt-in");
  assert.equal(liveParams.equivalenceLower, -1, "Gaussian branch keeps the TOST opt-in");
});

// ── Graph registry count ─────────────────────────────────────────────
await test("graph registry holds 69 kinds, radar + venn + upset included", () => {
  assert.equal(Object.keys(GRAPHS).length, 69);
  assert.ok(GRAPHS.venn && GRAPHS.upset, "set diagrams registered");
});

// ── Wiring: test:sweep138 (test-infra lane owns the wiring) ──────────
await test("test:sweep138 wiring references all five lanes", () => {
  const lanes = ["stats-formulas", "prism-converter", "flow-rust", "ui-store", "test-infra"];
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  assert.equal(
    pkg.scripts["test:sweep138"],
    lanes.map((lane) => `node --import tsx tests/sweep138/${lane}.ts`).join(" && "),
    "test:sweep138 runs the sweep138 lane pins",
  );
  assert.ok(pkg.scripts.test.includes("npm run test:sweep138"), "npm test chains sweep138");
  assert.ok(
    read("scripts/scoped-gate.mjs").includes('["sweep138", [npm, "run", "test:sweep138"]]'),
    "scoped gate offers sweep138 leg",
  );
  assert.ok(read("tests/checks.ts").includes('sweep138: "test:sweep138"'), "dirScripts knows sweep138");
  assert.ok(existsSync(resolve(root, "tests/sweep138/ui-store.ts")), "this pin file exists");
});

console.log(`\nsweep138 ui-store: ${passed} passed`);
