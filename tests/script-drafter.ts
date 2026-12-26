/// <reference types="node" />
// A5-3b regression tests: deterministic workflow-to-script drafter + live dry-run preview.
// Run: node --import tsx tests/script-drafter.ts
import { ok, strictEqual } from "node:assert/strict";
import {
  draftScriptFromPrompt,
  draftScriptFromTemplate,
  SCRIPT_WORKFLOW_TEMPLATES,
} from "../src/lib/script-draft";
import { previewScriptExecution } from "../src/lib/script-preview";
import type { ScriptDoc } from "../src/lib/prism-script";
import { DEFAULT_GRAPH_OPTIONS, type ProjectNode } from "../src/store/types";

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
        data: { columns: ["Title", "Ctrl", "Drug"], rows: [["1", "10", "20"], ["2", "11", "22"]] },
      },
      g1: {
        id: "g1",
        type: "graph",
        name: "Graph 1",
        parentId: "t1",
        graphType: "mean-error",
        graphOptions: { ...DEFAULT_GRAPH_OPTIONS, title: "Old Title" },
      } as ProjectNode,
    },
  };
}

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("all 4 workflow templates dry-run cleanly without mutating doc", () => {
  const doc = makeDoc();
  const snap = JSON.stringify(doc);
  const files = { "plate.csv": "Title,Ctrl,Drug\n1,5,15\n2,6,18\n" };
  for (const meta of SCRIPT_WORKFLOW_TEMPLATES) {
    const script = draftScriptFromTemplate(meta.id);
    const preview = previewScriptExecution(doc, script, files);
    strictEqual(preview.ok, true, `${meta.id}: ${preview.errorMessage ?? ""}`);
    strictEqual(preview.previewDoc !== null, true);
  }
  strictEqual(JSON.stringify(doc), snap, "preview must never mutate live doc");
});

check("draftScriptFromPrompt selects graph export and duplicate-export workflows", () => {
  const doc = makeDoc();
  const gScript = draftScriptFromPrompt('Retitle graph to "Dose Curve" and export PDF', doc);
  ok(gScript.includes('SetGraphTitle "Dose Curve"'));
  const gPreview = previewScriptExecution(doc, gScript);
  strictEqual(gPreview.ok, true, gPreview.errorMessage);
  ok(gPreview.modified.length >= 1);
  ok(gPreview.effects.length >= 2);

  const dScript = draftScriptFromPrompt("Duplicate table and export", doc);
  const dPreview = previewScriptExecution(doc, dScript);
  strictEqual(dPreview.ok, true, dPreview.errorMessage);
  ok(dPreview.created.length === 1);
});

check("invalid script reports ok=false, errorLine, and previewDoc=null", () => {
  const preview = previewScriptExecution(makeDoc(), "GoTo D 1\nBogusCommand 42");
  strictEqual(preview.ok, false);
  strictEqual(preview.errorLine, 2);
  strictEqual(preview.previewDoc, null);
});

console.log(`\n${passed}/${passed} checks passed.`);
