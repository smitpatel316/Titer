/// <reference types="node" />
// Roadmap D4-4b unit tests: buildProjectRScripts batch wrapper.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildProjectRScripts } from "../src/lib/r-script-batch";
import { R_VERSION, WEBR_VERSION } from "../src/stats/webr";
import type { AnalysisType } from "../src/stats/types";
import type { TableData } from "../src/store/types";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const TABLE: TableData = {
  columns: ["Title", "Control", "Treated"],
  rows: [
    ["1", "10", "18"],
    ["2", "12", "22"],
    ["3", "11", "20"],
  ],
};

check("builds supported scripts, deduplicates filenames, and exposes engine versions", () => {
  const bundle = buildProjectRScripts([
    {
      analysisId: "a1",
      analysisType: "descriptive-statistics",
      title: "Group Summary",
      tableName: "Pilot",
      data: TABLE,
    },
    {
      analysisId: "a2",
      analysisType: "compare-two-groups",
      title: "Group Summary",
      tableName: "Pilot",
      data: TABLE,
      params: { paired: false, gaussian: true, equalVariance: false, ratio: false, tails: "two-sided" },
    },
  ]);

  strictEqual(bundle.rVersion, R_VERSION);
  strictEqual(bundle.webrVersion, WEBR_VERSION);
  strictEqual(bundle.supportedCount, 2);
  strictEqual(bundle.refusedCount, 0);
  deepStrictEqual(
    bundle.entries.map((e) => e.filename),
    ["group-summary.R", "group-summary-2.R"],
  );
  ok(bundle.entries[0]!.result.supported);
  ok(bundle.entries[1]!.result.supported);
  ok(bundle.entries[0]!.result.script.startsWith("#!/usr/bin/env Rscript"));
});

check("surfaces explicit refusal reason for unsupported analysis types", () => {
  const bundle = buildProjectRScripts([
    {
      analysisId: "u1",
      analysisType: "definitely-unsupported-analysis" as AnalysisType,
      title: "Unsupported Test",
      data: TABLE,
    },
  ]);
  strictEqual(bundle.supportedCount, 0);
  strictEqual(bundle.refusedCount, 1);
  strictEqual(bundle.entries[0]!.result.supported, false);
  ok(bundle.entries[0]!.result.reason.length > 0);
});

check("sweep176 C5: initial analysis applies once, tab clicks are not reset", () => {
  const src = readFileSync("src/components/r-script-dialog.tsx", "utf8");
  ok(src.includes("appliedInitialRef"));
  ok(src.includes("appliedInitialRef.current !== initialKey"));
});

console.log(`\n${checks}/${checks} checks passed.`);
