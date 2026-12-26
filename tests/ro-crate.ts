/// <reference types="node" />
// D4-5 / D4-4b regression tests: deterministic provenance + FAIR RO-Crate 1.1 archive.
// Run: node --import tsx tests/ro-crate.ts
import { ok, strictEqual } from "node:assert/strict";
import JSZip from "jszip";
import {
  buildProjectProvenance,
  tableDataToCanonicalCsv,
  type ProvenanceProjectInput,
} from "../src/lib/provenance";
import {
  buildRoCrateArchive,
  inspectRoCrateArchive,
  RO_CRATE_CONTEXT,
  RO_CRATE_METADATA_FILE,
  safeArchiveSegment,
} from "../src/lib/ro-crate";
import type { ProjectNode } from "../src/store/types";

const SAMPLE_PROJECT: ProvenanceProjectInput = {
  filePath: "/lab/assay-2026.hlx",
  rootOrder: ["t1", "t2"],
  childOrder: { t1: ["a1", "g1"], t2: [] },
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Dose Response",
      parentId: null,
      tableType: "xy",
      data: {
        columns: ["Title", "Dose", "Response"],
        rows: [
          ["1", "0.1", "10.2"],
          ["2", "1", "45.8"],
          ["3", "10", "88.4"],
        ],
      },
    } as unknown as ProjectNode,
    t2: {
      id: "t2",
      type: "table",
      name: "../../etc/passwd",
      parentId: null,
      tableType: "column",
      data: {
        columns: ["Title", "Control", "Treated"],
        rows: [
          ["1", "5", "9"],
          ["2", "6", "10"],
        ],
      },
    } as unknown as ProjectNode,
    a1: {
      id: "a1",
      type: "analysis",
      name: "Unpaired t test",
      parentId: "t1",
      analysisType: "compare-two-groups",
      analysisParams: { paired: false, gaussian: true },
      cachedResult: { testType: "compare-two-groups", stats: [], groups: [], notes: "" },
    } as unknown as ProjectNode,
    g1: {
      id: "g1",
      type: "graph",
      name: "Summary Plot",
      parentId: "t1",
      graphType: "bar",
    } as unknown as ProjectNode,
  },
};

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
};

await check("tableDataToCanonicalCsv handles RFC 4180 quoting", () => {
  const csv = tableDataToCanonicalCsv({
    columns: ["Title", 'Note "A"'],
    rows: [["row,1", "line1\nline2"]],
  });
  strictEqual(csv, 'Title,"Note ""A"""\n"row,1","line1\nline2"\n');
});

await check("buildProjectProvenance is deterministic with injectable timestamp", async () => {
  const p1 = await buildProjectProvenance(SAMPLE_PROJECT, { generatedAt: "2026-12-25T00:00:00Z" });
  const p2 = await buildProjectProvenance(SAMPLE_PROJECT, { generatedAt: "2026-12-25T00:00:00Z" });
  strictEqual(JSON.stringify(p1), JSON.stringify(p2));
  strictEqual(p1.tables.length, 2);
  strictEqual(p1.analyses.length, 1);
  strictEqual(p1.graphs.length, 1);
  ok(/^[a-f0-9]{64}$/.test(p1.tables[0]!.sha256));
  ok(p1.engine.packages.length >= 10);
});

await check("buildRoCrateArchive produces valid RO-Crate 1.1 ZIP passing SHA-256 verification", async () => {
  const res = await buildRoCrateArchive(SAMPLE_PROJECT, {
    title: "Assay Archive",
    generatedAt: "2026-12-25T00:00:00Z",
    extraFiles: [
      { path: "scripts/run.R", content: "#!/usr/bin/env Rscript\nprint(1)\n", encodingFormat: "text/x-r" },
    ],
  });
  strictEqual(res.manifest["@context"], RO_CRATE_CONTEXT);
  ok(res.files.includes(RO_CRATE_METADATA_FILE));
  ok(res.files.includes("project.hlx"));
  ok(res.files.includes("provenance.json"));
  ok(res.files.includes("report.md"));
  ok(res.files.includes("scripts/run.R"));
  const inspection = await inspectRoCrateArchive(res.bytes);
  strictEqual(inspection.valid, true, inspection.errors.join("; "));
  strictEqual(inspection.contextOk, true);
  strictEqual(inspection.missingFiles.length, 0);
  strictEqual(inspection.mismatchedFiles.length, 0);
  ok(inspection.checkedFiles.length >= 6);
});

await check("hostile table names cannot path-traverse inside archive", async () => {
  strictEqual(safeArchiveSegment("../../etc/passwd").includes(".."), false);
  strictEqual(safeArchiveSegment("../../etc/passwd").includes("/"), false);
  const res = await buildRoCrateArchive(SAMPLE_PROJECT, { generatedAt: "2026-12-25T00:00:00Z" });
  for (const f of res.files) {
    strictEqual(f.includes(".."), false, `unexpected traversal in ${f}`);
    strictEqual(f.startsWith("/"), false, `unexpected leading slash in ${f}`);
  }
});

await check("inspectRoCrateArchive detects tampered table bytes", async () => {
  const res = await buildRoCrateArchive(SAMPLE_PROJECT, { generatedAt: "2026-12-25T00:00:00Z" });
  const zip = await JSZip.loadAsync(res.bytes);
  const csvPath = res.files.find((f) => f.startsWith("tables/"))!;
  const orig = await zip.file(csvPath)!.async("string");
  zip.file(csvPath, orig + "tampered,1,2\n");
  const tamperedBytes = await zip.generateAsync({ type: "uint8array" });
  const inspection = await inspectRoCrateArchive(tamperedBytes);
  strictEqual(inspection.valid, false);
  strictEqual(inspection.mismatchedFiles.length, 1);
  strictEqual(inspection.mismatchedFiles[0]!.path, csvPath);
});

await check("crate project.hlx carries scripts/layouts/folders/name/unknowns (sweep 176 D6)", async () => {
  const res = await buildRoCrateArchive(
    {
      ...SAMPLE_PROJECT,
      activeNodeId: "t1",
      projectName: "Assay 2026",
      scripts: [{ id: "s1", name: "Saved", text: "GoTo D 1", runOnOpen: false, runOnClose: false }],
      savedLayouts: [{ id: "l1", name: "Layout", style: { xLabel: "X", yLabel: "Y" } as never }],
      tableFolders: [{ id: "f1", name: "Folder", color: "blue" }],
      fileUnknowns: { futureFileField: 1 },
      projectUnknowns: { futureField: 42 },
    },
    { generatedAt: "2026-12-25T00:00:00Z" },
  );
  const zip = await JSZip.loadAsync(res.bytes);
  const hlx = JSON.parse(await zip.file("project.hlx")!.async("string")) as {
    futureFileField?: number;
    project: {
      activeNodeId: string | null;
      projectName?: string;
      scripts?: { name: string }[];
      savedLayouts?: { name: string }[];
      tableFolders?: { name: string }[];
      futureField?: number;
    };
  };
  strictEqual(hlx.futureFileField, 1, "file unknowns dropped from crate project.hlx");
  strictEqual(hlx.project.futureField, 42, "project unknowns dropped from crate project.hlx");
  strictEqual(hlx.project.projectName, "Assay 2026");
  strictEqual(hlx.project.scripts?.[0]?.name, "Saved", "saved scripts dropped from crate project.hlx");
  strictEqual(hlx.project.savedLayouts?.[0]?.name, "Layout", "saved layouts dropped from crate project.hlx");
  strictEqual(hlx.project.tableFolders?.[0]?.name, "Folder", "table folders dropped from crate project.hlx");
  strictEqual(hlx.project.activeNodeId, "t1");
  ok(!JSON.stringify(hlx).includes("/lab/assay-2026.hlx"), "source filePath must not leak into the archive");
});

console.log(`\n${passed}/${passed} checks passed.`);
