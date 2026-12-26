/// <reference types="node" />
// Roadmap D4-5b unit tests: RO-Crate preview & verification summary helpers.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import type { ProvenanceProjectInput } from "../src/lib/provenance";
import { buildRoCrateArchive, inspectRoCrateArchive } from "../src/lib/ro-crate";
import {
  summarizeRoCrateInspection,
  summarizeRoCrateProject,
} from "../src/lib/ro-crate-summary";
import type { ProjectNode } from "../src/store/types";

let checks = 0;
let failures = 0;
const check = async (name: string, fn: () => Promise<void> | void) => {
  checks++;
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};

const PROJECT: ProvenanceProjectInput = {
  rootOrder: ["t1"],
  childOrder: { t1: ["a1", "g1"] },
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Dose Response",
      parentId: null,
      tableType: "xy",
      data: {
        columns: ["Title", "X", "Y"],
        rows: [
          ["1", "1", "10"],
          ["2", "10", "80"],
        ],
      },
    } as unknown as ProjectNode,
    a1: {
      id: "a1",
      type: "analysis",
      name: "Regression",
      parentId: "t1",
      analysisType: "linear-regression",
      analysisParams: {},
    } as unknown as ProjectNode,
    g1: {
      id: "g1",
      type: "graph",
      name: "Plot",
      parentId: "t1",
      graphType: "scatter",
    } as unknown as ProjectNode,
  },
};

await check("summarizeRoCrateProject counts nodes and predicts deterministic files", () => {
  const preview = summarizeRoCrateProject(PROJECT, ["scripts/README.txt"]);
  strictEqual(preview.tableCount, 1);
  strictEqual(preview.analysisCount, 1);
  strictEqual(preview.graphCount, 1);
  deepStrictEqual(preview.expectedFiles, [
    "ro-crate-metadata.json",
    "project.hlx",
    "provenance.json",
    "report.md",
    "tables/Dose_Response.csv",
    "scripts/README.txt",
  ]);
});

await check("summarizeRoCrateInspection reports valid on clean archive", async () => {
  const built = await buildRoCrateArchive(PROJECT, {
    title: "Clean Test",
    generatedAt: "2026-12-26T00:00:00.000Z",
    appVersion: "2.23.0",
  });
  const inspection = await inspectRoCrateArchive(built.bytes);
  const summary = summarizeRoCrateInspection(inspection);
  strictEqual(summary.overall, "valid");
  strictEqual(summary.errors.length, 0);
  ok(summary.rows.every((r) => r.status === "verified"));
});

await check("summarizeRoCrateInspection flags tampered byte and missing file", async () => {
  const built = await buildRoCrateArchive(PROJECT, {
    title: "Tampered Test",
    generatedAt: "2026-12-26T00:00:00.000Z",
    appVersion: "2.23.0",
  });
  const zip = await JSZip.loadAsync(built.bytes);
  zip.file("report.md", "tampered content!");
  zip.remove("tables/Dose_Response.csv");
  const badBytes = await zip.generateAsync({ type: "uint8array" });

  const inspection = await inspectRoCrateArchive(badBytes);
  const summary = summarizeRoCrateInspection(inspection);
  strictEqual(summary.overall, "invalid");
  strictEqual(summary.rows.find((r) => r.path === "report.md")?.status, "tampered");
  strictEqual(summary.rows.find((r) => r.path === "tables/Dose_Response.csv")?.status, "missing");
});

await check("sweep176 C6: verify errors surface, stale inspection clears, build downloads without host handler", () => {
  const src = readFileSync("src/components/ro-crate-dialog.tsx", "utf8");
  ok(src.includes('data-testid="ro-crate-verify-error"'));
  ok(src.includes("setInspection(null)"));
  ok(src.includes('a.download = "ro-crate.zip"'));
});

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
