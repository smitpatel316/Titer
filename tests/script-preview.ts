/// <reference types="node" />
// A5-3 regression tests: pure dry-run preview engine for Titer/Prism scripts.
// Run: node --import tsx tests/script-preview.ts
import { ok, strictEqual } from "node:assert/strict";
import {
  formatScriptPreviewMarkdown,
  previewScriptExecution,
} from "../src/lib/script-preview";
import type { ScriptDoc } from "../src/lib/prism-script";
import type { ProjectNode } from "../src/store/types";

function makeDoc(): ScriptDoc {
  return {
    activeNodeId: "t1",
    rootOrder: ["t1"],
    childOrder: { t1: ["g1"] },
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "Plate 1",
        parentId: null,
        tableType: "column",
        data: {
          columns: ["Title", "Control", "Drug"],
          rows: [
            ["1", "10", "20"],
            ["2", "11", "22"],
          ],
        },
      } as unknown as ProjectNode,
      g1: {
        id: "g1",
        type: "graph",
        name: "Graph 1",
        parentId: "t1",
        graphType: "mean-error",
        options: { title: "Old Title" },
      } as unknown as ProjectNode,
    },
  };
}

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("valid script preview reports created/modified nodes & effects without mutating live doc", () => {
  const doc = makeDoc();
  const snapshot = JSON.stringify(doc);
  const script = [
    "GoTo D 1",
    "DuplicateDataTable",
    "GoTo G 1",
    'SetGraphTitle "Updated Plot"',
    'SetPath "/lab/out"',
    'ExportPNG "out.png"',
  ].join("\n");

  const preview = previewScriptExecution(doc, script);
  strictEqual(preview.ok, true, preview.errorMessage);
  strictEqual(preview.stopped, false);
  strictEqual(preview.created.length, 1);
  strictEqual(preview.modified.length, 1);
  strictEqual(preview.modified[0]!.id, "g1");
  strictEqual(preview.effects.length, 1);
  strictEqual(preview.effects[0]!.type, "export-graph");
  // Live doc untouched
  strictEqual(JSON.stringify(doc), snapshot);

  const md = formatScriptPreviewMarkdown(preview);
  ok(md.includes("## Created"));
  ok(md.includes("## Modified"));
  ok(md.includes("## Pending Effects"));
});

check("invalid script reports ok=false, exact errorLine, and zero mutations", () => {
  const doc = makeDoc();
  const snapshot = JSON.stringify(doc);
  const script = [
    "GoTo D 1",
    "TotallyInvalidCommand 123",
  ].join("\n");

  const preview = previewScriptExecution(doc, script);
  strictEqual(preview.ok, false);
  strictEqual(preview.stopped, true);
  strictEqual(preview.errorLine, 2);
  strictEqual(preview.created.length, 0);
  strictEqual(preview.modified.length, 0);
  strictEqual(preview.deleted.length, 0);
  strictEqual(preview.effects.length, 0);
  strictEqual(JSON.stringify(doc), snapshot);

  const md = formatScriptPreviewMarkdown(preview);
  ok(md.includes("Error"));
});

console.log(`\n${passed}/${passed} checks passed.`);
