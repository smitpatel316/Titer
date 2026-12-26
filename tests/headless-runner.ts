/// <reference types="node" />
// A5-4 regression tests: headless workflow engine & standalone Node CLI.
// Run: node --import tsx tests/headless-runner.ts
import { execFileSync } from "node:child_process";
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

console.log(`\n${passed}/${passed} checks passed.`);
