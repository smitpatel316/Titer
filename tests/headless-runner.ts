/// <reference types="node" />
// A5-4 regression tests: headless workflow engine & standalone Node CLI.
// Run: node --import tsx tests/headless-runner.ts
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ok, strictEqual } from "node:assert/strict";
import { runHeadlessWorkflow } from "../src/lib/headless-runner";
import { serializeProjectFile } from "../src/lib/project-file";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const BASE_PROJECT = serializeProjectFile({
  activeNodeId: "t1",
  rootOrder: ["t1"],
  childOrder: { t1: [] },
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Assay",
      parentId: null,
      tableType: "column",
      data: { columns: ["Title", "Ctrl", "Drug"], rows: [["1", "10", "20"]] },
    },
  },
});

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("CSV injection + valid Prism script produces updated .hlx, report, and effects", () => {
  const res = runHeadlessWorkflow({
    projectJson: BASE_PROJECT,
    dataCsv: "Title,Ctrl,Drug\n1,12,34\n2,14,36\n",
    scriptText: [
      "GoTo D 1",
      "DuplicateDataTable",
      'SetProjectName "Automated Assay"',
      'SetPath "/lab/out"',
      'ExportTable "plate.csv"',
    ].join("\n"),
  });
  strictEqual(res.ok, true, res.ok ? undefined : res.error);
  if (!res.ok) return;
  strictEqual(res.summary.tables, 2);
  strictEqual(res.summary.effectsCount, 1);
  ok(res.reportMarkdown.includes("# Automated Assay"));
  ok(res.projectJson.includes("34"));
});

check("invalid JSON and failing script fail loudly with ok=false", () => {
  const badJson = runHeadlessWorkflow({ projectJson: "{broken" });
  strictEqual(badJson.ok, false);

  const badScript = runHeadlessWorkflow({
    projectJson: BASE_PROJECT,
    scriptText: "NoSuchCommand 123",
  });
  strictEqual(badScript.ok, false);
  ok(badScript.log.length >= 1);
});

check("CLI scripts/headless-runner.ts writes project.hlx, report.md, and results.json", () => {
  const dir = mkdtempSync(join(tmpdir(), "titer-headless-"));
  try {
    const inProj = join(dir, "in.hlx");
    const inCsv = join(dir, "data.csv");
    const inScript = join(dir, "run.txt");
    const outDir = join(dir, "out");
    writeFileSync(inProj, BASE_PROJECT, "utf8");
    writeFileSync(inCsv, "Title,Ctrl,Drug\n1,5,15\n2,6,18\n", "utf8");
    writeFileSync(inScript, 'GoTo D 1\nDuplicateDataTable\nSetProjectName "CLI Batch"\n', "utf8");

    execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        join(ROOT, "scripts/headless-runner.ts"),
        "--project",
        inProj,
        "--data",
        inCsv,
        "--script",
        inScript,
        "--out",
        outDir,
      ],
      { cwd: ROOT, stdio: "pipe" },
    );

    ok(existsSync(join(outDir, "project.hlx")));
    ok(existsSync(join(outDir, "report.md")));
    ok(existsSync(join(outDir, "results.json")));
    const meta = JSON.parse(readFileSync(join(outDir, "results.json"), "utf8")) as {
      summary: { tables: number };
    };
    strictEqual(meta.summary.tables, 2);
    ok(readFileSync(join(outDir, "report.md"), "utf8").includes("# CLI Batch"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

check("full payload carried through and effects warn loudly (sweep 175 C4)", () => {
  const rich = serializeProjectFile({
    activeNodeId: "t1",
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    projectName: "Rich",
    scripts: [{ id: "s1", name: "Saved", text: "GoTo D 1", runOnOpen: false, runOnClose: false }],
    tableFolders: [{ id: "f1", name: "Folder", color: "blue" }],
    projectUnknowns: { futureField: 42 },
    nodes: {
      t1: {
        id: "t1", type: "table", name: "Assay", parentId: null, tableType: "column",
        folderId: "f1",
        data: { columns: ["Title", "Ctrl"], rows: [["1", "10"]] },
      },
    },
  });
  const res = runHeadlessWorkflow({
    projectJson: rich,
    scriptText: 'GoTo D 1\nSetPath "/lab/out"\nExportTable "plate.csv"',
  });
  strictEqual(res.ok, true, res.ok ? undefined : res.error);
  if (!res.ok) return;
  ok(res.projectJson.includes('"Saved"'), "saved scripts dropped");
  ok(res.projectJson.includes('"Folder"'), "table folders dropped");
  ok(res.projectJson.includes("futureField"), "unknown keys dropped");
  strictEqual(res.warnings.length, 1);
  ok(res.warnings[0]!.includes("not executed in headless mode"));
  ok(res.log.some((l) => l.startsWith("WARNING:")));
});

check("ragged CSV widens with generated headers; interior blank rows keep position (sweep 176 D13)", () => {
  const res = runHeadlessWorkflow({
    projectJson: BASE_PROJECT,
    dataCsv: "Title,Ctrl\n1,10,extra\n\n2,20,more\n",
  });
  strictEqual(res.ok, true, res.ok ? undefined : res.error);
  if (!res.ok) return;
  const project = JSON.parse(res.projectJson) as {
    project: { nodes: { t1: { data: { columns: string[]; rows: (string | null)[][] } } } };
  };
  const data = project.project.nodes.t1.data;
  strictEqual(data.columns.length, 3);
  strictEqual(data.columns[2], "Column 3");
  strictEqual(data.rows.length, 3, "interior blank row must not shift later rows");
  strictEqual(data.rows[0]![2], "extra", "cells wider than the header must not be dropped");
  strictEqual(data.rows[1]![0], null);
  strictEqual(data.rows[2]![2], "more");
});

check("CLI --strict exits 2 on unexecuted-effect warnings, outputs still written (sweep 176 D13)", () => {
  const dir = mkdtempSync(join(tmpdir(), "titer-headless-strict-"));
  try {
    const inProj = join(dir, "in.hlx");
    const inScript = join(dir, "run.txt");
    const outDir = join(dir, "out");
    writeFileSync(inProj, BASE_PROJECT, "utf8");
    writeFileSync(inScript, 'GoTo D 1\nSetPath "/lab/out"\nExportTable "plate.csv"\n', "utf8");
    const run = (extra: string[]) =>
      spawnSync(
        process.execPath,
        ["--import", "tsx", join(ROOT, "scripts/headless-runner.ts"), "--project", inProj, "--script", inScript, "--out", outDir, ...extra],
        { cwd: ROOT, encoding: "utf8" },
      );
    strictEqual(run([]).status, 0, "without --strict, warnings still exit 0");
    const strict = run(["--strict"]);
    strictEqual(strict.status, 2, `with --strict, warnings exit 2: ${strict.stderr}`);
    ok(existsSync(join(outDir, "project.hlx")), "outputs are still written under --strict");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`\n${passed}/${passed} checks passed.`);
