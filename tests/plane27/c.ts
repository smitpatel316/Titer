/// <reference types="node" />
// Lane C pins, Round 27 — seq 945: Prism import summary/loss report + batch
// directory CLI (`.pzfx`/`.prism` → `.hlx`).
// Run: node --import tsx tests/plane27/c.ts
//
// Base origin/main 03b88318 (2.7.5). On base this file FAILs: the loss-report
// module does not exist, the CLI has no `.pzfx` input and no `--batch` mode.
// On head every check passes. Fixtures are synthetic and seeded
// (deterministic UIDs from converter/tests/build-prism; a hand-written
// `.pzfx` string), never copied corpus files. Expected reports are pinned
// exactly; transferred items are ALSO asserted present in the `.hlx`
// output objects, not just in the report text.
import { deepStrictEqual, ok } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { convertPrism } from "../../src/lib/prism";
import { parsePzfx } from "../../src/lib/pzfx";
import { parseProjectText } from "../../src/lib/project-file";
import { buildPrism } from "../../converter/tests/build-prism";
import {
  failedLossReport,
  formatBatchReportText,
  formatFileLossReport,
  prismLossReport,
  pzfxLossReport,
  skippedLossReport,
  summarizeBatch,
  writeLossReport,
} from "../../converter/src/loss-report";

let pass = 0;
let fail = 0;
const check = (label: string, cond: boolean, detail?: string) => {
  try {
    ok(cond, detail ? `${label} (${detail})` : label);
    pass++;
    console.log(`ok - ${label}`);
  } catch (e) {
    fail++;
    console.log(`FAIL - ${label}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const eq = (label: string, got: unknown, want: unknown) => {
  try {
    deepStrictEqual(got, want);
    pass++;
    console.log(`ok - ${label}`);
  } catch (e) {
    fail++;
    console.log(`FAIL - ${label}: ${e instanceof Error ? e.message : String(e)}`);
  }
};

// ── Seeded synthetic fixtures ──────────────────────────────────────────────
const prismGood = () =>
  buildPrism({
    tables: [
      {
        sheetTitle: "Measured values",
        format: "column",
        dataFormat: "y_replicates",
        sets: [{ title: "Control", replicates: [1] }],
        csv: [["1.5"], ["2"]],
      },
    ],
    analyses: [{ title: "One-way ANOVA", analysisClass: "ONE_WAY_ANOVA" }],
    graphs: ["A0000099"],
    layouts: ["A0000098"],
  });

const prismFit = () =>
  buildPrism({
    tables: [
      {
        sheetTitle: "Data",
        format: "xy",
        dataFormat: "y_replicates",
        x: { title: "X", replicates: [1] },
        sets: [{ uid: "DATASET-CONTROL", title: "Control", replicates: [1, 2] }],
        csv: [
          ["0", "1", "2"],
          ["1", "3", "4"],
        ],
      },
    ],
    analyses: [
      {
        title: "Fit",
        analysisClass: "NONLINEAR_REGRESSION",
        params: {
          analysisClass: "NONLINEAR_REGRESSION",
          content: { model: { equation: { name: "Sigmoidal, 4PL, X is concentration" } } },
        },
        inputDataSets: [{ uid: "DATASET-CONTROL", title: "Control" }],
      },
    ],
  });

const PZFX_TEXT = `<?xml version="1.0" encoding="UTF-8"?><GraphPadPrismFile PrismXMLVersion="5.00">
<Info ID="Info0"><Title>Project info 1</Title><Notes>seeded notes</Notes><Constant><Name>Experiment</Name><Value>seq945</Value></Constant></Info>
<Table ID="Table0" XFormat="none" TableType="OneWay"><Title>Data 1</Title>
<YColumn Width="89" Decimals="0" Subcolumns="1"><Title>Aa</Title><Subcolumn><d>1.</d><d>2.</d></Subcolumn></YColumn>
<YColumn Width="89" Decimals="0" Subcolumns="1"><Title>Bb</Title><Subcolumn><d>100.</d><d>90.</d></Subcolumn></YColumn>
</Table>
<Template dt:dt="bin.base64" xmlns:dt="urn:schemas-microsoft-com:datatypes">SEEDBLOB</Template>
</GraphPadPrismFile>`;

const TEMPLATE_WARNING = {
  severity: "warning" as const,
  message:
    "This file carries Prism analyses, graphs or layouts in its compressed <Template> (8 characters), which Titer does not read — they were not transferred; only its tables and info sheets were imported. Re-create them from the tables.",
};

// ── A. `.prism` loss report, pinned exactly ────────────────────────────────
{
  const { project, report } = await convertPrism(await prismGood(), "good.prism");
  eq("A1 prism loss report exact", prismLossReport(report, "good.prism", "good.hlx"), {
    source: "good.prism",
    format: ".prism",
    status: "converted",
    output: "good.hlx",
    transferred: ["table “Measured values”"],
    regenerated: [],
    dropped: [
      "graph “graph sheet A0000099” not transferred — Prism stores graphs in an undocumented binary blob; re-create in Titer",
      "layout “layout sheet A0000098” not transferred — Regenerate graphs… can rebuild it as a figure when its graphs regenerate",
      "not transferred: One-way ANOVA (ONE_WAY_ANOVA — no input datasets in the archive)",
    ],
    warnings: [],
  });
  // Round-trip: the transferred table is really in the project, rows intact.
  const table = Object.values(project.nodes).find((n) => n.type === "table");
  check("A2 transferred table present in project", table?.name === "Measured values", table?.name);
  eq("A3 transferred rows intact", table?.data?.rows, [
    [null, "1.5"],
    [null, "2"],
  ]);
}

// ── B. Transferred analysis lands in `regenerated` (recomputed) ───────────
{
  const { project, report } = await convertPrism(await prismFit(), "fit.prism");
  eq("B1 fit loss report exact", prismLossReport(report, "fit.prism", "fit.hlx"), {
    source: "fit.prism",
    format: ".prism",
    status: "converted",
    output: "fit.hlx",
    transferred: ["table “Data”", "analysis “Fit (Control)”"],
    regenerated: ["analysis “Fit (Control)” results recomputed from its table on open"],
    dropped: [],
    warnings: [],
  });
  const names = Object.values(project.nodes).map((n) => n.name);
  check("B2 analysis node present", names.includes("Fit (Control)"), names.join(","));
}

// ── C. `.pzfx` loss report, pinned exactly ─────────────────────────────────
{
  const imported = parsePzfx(PZFX_TEXT);
  eq("C1 pzfx loss report exact", pzfxLossReport(imported, "good2.pzfx", "good2.hlx"), {
    source: "good2.pzfx",
    format: ".pzfx",
    status: "converted",
    output: "good2.hlx",
    transferred: ["table “Data 1”", "info sheet “Project info 1”"],
    regenerated: [],
    dropped: [
      "analyses, graphs and layouts in the compressed <Template> (8 characters) not transferred — re-create them from the tables",
    ],
    warnings: [TEMPLATE_WARNING],
  });
  const table = Object.values(imported.project.nodes).find((n) => n.type === "table");
  eq("C2 pzfx table columns", table?.data?.columns, ["Title", "Aa", "Bb"]);
  eq("C3 pzfx table rows", table?.data?.rows, [
    [null, "1.", "100."],
    [null, "2.", "90."],
  ]);
}

// ── D. Write-direction (` .hlx` → Prism) loss report ───────────────────────
{
  eq(
    "D1 write loss report exact",
    writeLossReport(
      {
        tables: ["T"],
        analyses: ["A"],
        analysesNotWritten: ["ANOVA"],
        graphsNotWritten: ["G"],
        layoutsNotWritten: ["L"],
        infoSheets: ["I"],
        issues: [],
      },
      "in.hlx",
      "in.prism",
    ),
    {
      source: "in.hlx",
      format: ".hlx",
      status: "converted",
      output: "in.prism",
      transferred: ["table “T”", "analysis “A”", "info sheet “I”"],
      regenerated: [],
      dropped: [
        "analysis “ANOVA” not written — Prism does not carry this analysis",
        "graph “G” not written — Prism stores graphs in an undocumented binary blob",
        "layout “L” not written — Prism does not carry Titer figures",
      ],
      warnings: [],
    },
  );
}

// ── E. Batch summary + text form, pinned exactly ───────────────────────────
{
  const report = summarizeBatch([
    failedLossReport("bad.prism", ".prism", "boom"),
    skippedLossReport("notes.txt", ".txt", "not a .prism or .pzfx file"),
  ]);
  eq("E1 batch totals exact", report.totals, {
    discovered: 1,
    converted: 0,
    failed: 1,
    skipped: 1,
    transferred: 0,
    regenerated: 0,
    dropped: 0,
    warnings: 0,
  });
  eq(
    "E2 batch text exact",
    formatBatchReportText(report),
    [
      "Import loss report: 0 converted, 1 failed, 1 skipped (1 Prism file(s) found).",
      "“bad.prism” (.prism): FAILED — boom",
      "“notes.txt” (.txt): skipped — not a .prism or .pzfx file",
      "Totals: 0 transferred, 0 regenerated, 0 dropped, 0 warning(s).",
    ].join("\n"),
  );
  eq(
    "E3 single-file text exact",
    formatFileLossReport(pzfxLossReport(parsePzfx(PZFX_TEXT), "good2.pzfx", "good2.hlx")),
    [
      "“good2.pzfx” (.pzfx) → “good2.hlx”: converted",
      "  transferred: table “Data 1”; info sheet “Project info 1”",
      "  dropped: analyses, graphs and layouts in the compressed <Template> (8 characters) not transferred — re-create them from the tables",
      `  Warning: ${TEMPLATE_WARNING.message}`,
    ].join("\n"),
  );
}

// ── F. CLI batch over a temp folder: outcomes + pinned JSON report ─────────
const cliPath = fileURLToPath(new URL("../../converter/src/cli.ts", import.meta.url));
const runCli = (cwd: string, ...args: string[]) =>
  spawnSync(process.execPath, ["--import", "tsx", cliPath, ...args], {
    encoding: "utf8",
    env: { ...process.env, INIT_CWD: cwd },
  });

const BAD_ERROR =
  "“bad.prism” isn't a Prism 10 .prism file — it isn't a ZIP archive. A .prism file is a ZIP holding JSON and CSV files.";

{
  const dir = await mkdtemp(join(tmpdir(), "titer-seq945-batch-"));
  try {
    const inDir = join(dir, "in");
    const outDir = join(dir, "out");
    await mkdir(join(inDir, "subdir"), { recursive: true });
    const goodBytes = await prismGood();
    await writeFile(join(inDir, "good.prism"), goodBytes);
    await writeFile(join(inDir, "good2.pzfx"), PZFX_TEXT);
    await writeFile(join(inDir, "bad.prism"), "not a zip at all");
    await writeFile(join(inDir, "notes.txt"), "hello\n");

    const run = runCli(dir, "--batch", inDir, outDir);
    check("F1 batch with one bad file exits 1", run.status === 1, `status=${run.status}`);
    check("F2 failure is loud on stderr", /error: “bad\.prism”/.test(run.stderr), run.stderr);
    check("F3 good .hlx written", existsSync(join(outDir, "good.hlx")));
    check("F4 good2 .hlx written", existsSync(join(outDir, "good2.hlx")));
    check("F5 no .hlx for the bad file", !existsSync(join(outDir, "bad.hlx")));
    check("F6 source bytes untouched", (await readFile(join(inDir, "good.prism"))).equals(goodBytes));

    const report = JSON.parse(await readFile(join(outDir, "import-loss-report.json"), "utf8"));
    eq("F7 batch JSON report exact", report, {
      kind: "titer-import-loss-report",
      version: 1,
      files: [
        {
          source: "bad.prism",
          format: ".prism",
          status: "failed",
          error: BAD_ERROR,
          transferred: [],
          regenerated: [],
          dropped: [],
          warnings: [],
        },
        {
          source: "good.prism",
          format: ".prism",
          status: "converted",
          output: "good.hlx",
          transferred: ["table “Measured values”"],
          regenerated: [],
          dropped: [
            "graph “graph sheet A0000099” not transferred — Prism stores graphs in an undocumented binary blob; re-create in Titer",
            "layout “layout sheet A0000098” not transferred — Regenerate graphs… can rebuild it as a figure when its graphs regenerate",
            "not transferred: One-way ANOVA (ONE_WAY_ANOVA — no input datasets in the archive)",
          ],
          warnings: [],
        },
        {
          source: "good2.pzfx",
          format: ".pzfx",
          status: "converted",
          output: "good2.hlx",
          transferred: ["table “Data 1”", "info sheet “Project info 1”"],
          regenerated: [],
          dropped: [
            "analyses, graphs and layouts in the compressed <Template> (8 characters) not transferred — re-create them from the tables",
          ],
          warnings: [TEMPLATE_WARNING],
        },
        {
          source: "notes.txt",
          format: ".txt",
          status: "skipped",
          skipReason: "not a .prism or .pzfx file",
          transferred: [],
          regenerated: [],
          dropped: [],
          warnings: [],
        },
        {
          source: "subdir",
          format: "directory",
          status: "skipped",
          skipReason: "directory — batch import does not recurse; convert the files inside it directly",
          transferred: [],
          regenerated: [],
          dropped: [],
          warnings: [],
        },
      ],
      totals: {
        discovered: 3,
        converted: 2,
        failed: 1,
        skipped: 2,
        transferred: 3,
        regenerated: 0,
        dropped: 4,
        warnings: 1,
      },
    });

    const txt = await readFile(join(outDir, "import-loss-report.txt"), "utf8");
    check(
      "F8 txt report header + totals",
      txt.startsWith("Import loss report: 2 converted, 1 failed, 2 skipped (3 Prism file(s) found).\n") &&
        txt.includes("Totals: 3 transferred, 0 regenerated, 4 dropped, 1 warning(s).\n"),
      txt.slice(0, 120),
    );

    // Round-trip: every transferred name is a real node in the `.hlx` output.
    for (const [file, hlx] of [
      ["good", "good.hlx"],
      ["good2", "good2.hlx"],
    ] as const) {
      const parsed = parseProjectText(await readFile(join(outDir, hlx), "utf8"));
      check(`F9 ${hlx} parses`, !("error" in parsed));
      if ("error" in parsed) continue;
      const nodeNames = Object.values(parsed.project.nodes).map((n) => n.name);
      const entry = report.files.find((f: { source: string }) => f.source.startsWith(file));
      const missing = (entry.transferred as string[])
        .map((t) => /“(.*)”/.exec(t)?.[1])
        .filter((name) => !name || !nodeNames.includes(name));
      check(`F10 ${hlx} holds every transferred item`, missing.length === 0, missing.join(","));
    }
    const goodParsed = parseProjectText(await readFile(join(outDir, "good.hlx"), "utf8"));
    if (!("error" in goodParsed)) {
      const table = Object.values(goodParsed.project.nodes).find((n) => n.type === "table");
      eq("F11 batch good.hlx rows", table?.data?.rows, [
        [null, "1.5"],
        [null, "2"],
      ]);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ── G. Single-file `.pzfx` CLI (new) and `.prism` CLI (regression) ─────────
{
  const dir = await mkdtemp(join(tmpdir(), "titer-seq945-single-"));
  try {
    await writeFile(join(dir, "one.pzfx"), PZFX_TEXT);
    const pzfxRun = runCli(dir, "one.pzfx", "--json");
    check("G1 single .pzfx exits 0", pzfxRun.status === 0, pzfxRun.stderr);
    const pzfxJson = JSON.parse(pzfxRun.stdout);
    eq("G2 single .pzfx tables", pzfxJson.tables, ["Data 1"]);
    eq("G3 single .pzfx lossReport exact", pzfxJson.lossReport, {
      source: "one.pzfx",
      format: ".pzfx",
      status: "converted",
      output: "one.hlx",
      transferred: ["table “Data 1”", "info sheet “Project info 1”"],
      regenerated: [],
      dropped: [
        "analyses, graphs and layouts in the compressed <Template> (8 characters) not transferred — re-create them from the tables",
      ],
      warnings: [TEMPLATE_WARNING],
    });
    check("G4 single .pzfx source untouched", (await readFile(join(dir, "one.pzfx"), "utf8")) === PZFX_TEXT);

    const goodBytes = await prismGood();
    await writeFile(join(dir, "input.prism"), goodBytes);
    const prismRun = runCli(dir, "input.prism", "--json");
    check("G5 single .prism exits 0", prismRun.status === 0, prismRun.stderr);
    const prismJson = JSON.parse(prismRun.stdout);
    eq("G6 single .prism tables unchanged", prismJson.tables, ["Measured values"]);
    eq("G7 single .prism lossReport transferred", prismJson.lossReport.transferred, ["table “Measured values”"]);
    check("G8 single .prism source untouched", (await readFile(join(dir, "input.prism"))).equals(goodBytes));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ── H. Batch exit codes: all-good 0, empty 1, collision counted ────────────
{
  const dir = await mkdtemp(join(tmpdir(), "titer-seq945-exits-"));
  try {
    const inDir = join(dir, "in");
    const outDir = join(dir, "out");
    await mkdir(inDir, { recursive: true });
    await writeFile(join(inDir, "a.pzfx"), PZFX_TEXT);
    const okRun = runCli(dir, "--batch", inDir, outDir, "--json");
    check("H1 all-good batch exits 0", okRun.status === 0, `status=${okRun.status} ${okRun.stderr}`);
    eq("H2 --json prints the report", JSON.parse(okRun.stdout).totals, {
      discovered: 1,
      converted: 1,
      failed: 0,
      skipped: 0,
      transferred: 2,
      regenerated: 0,
      dropped: 1,
      warnings: 1,
    });

    const emptyIn = join(dir, "empty");
    const emptyOut = join(dir, "empty-out");
    await mkdir(emptyIn, { recursive: true });
    const emptyRun = runCli(dir, "--batch", emptyIn, emptyOut);
    check("H3 empty folder exits 1", emptyRun.status === 1, `status=${emptyRun.status}`);
    check("H4 empty folder is loud", /No \.prism or \.pzfx files found/.test(emptyRun.stderr), emptyRun.stderr);
    eq("H5 empty report totals", JSON.parse(await readFile(join(emptyOut, "import-loss-report.json"), "utf8")).totals, {
      discovered: 0,
      converted: 0,
      failed: 0,
      skipped: 0,
      transferred: 0,
      regenerated: 0,
      dropped: 0,
      warnings: 0,
    });

    // Collision: a pre-existing output is a counted failure, never an overwrite.
    const colIn = join(dir, "col-in");
    const colOut = join(dir, "col-out");
    await mkdir(colIn, { recursive: true });
    await mkdir(colOut, { recursive: true });
    await writeFile(join(colIn, "a.pzfx"), PZFX_TEXT);
    await writeFile(join(colOut, "a.hlx"), "sentinel");
    const colRun = runCli(dir, "--batch", colIn, colOut);
    check("H6 collision batch exits 1", colRun.status === 1, `status=${colRun.status}`);
    const colReport = JSON.parse(await readFile(join(colOut, "import-loss-report.json"), "utf8"));
    check(
      "H7 collision counted failed with reason",
      colReport.totals.failed === 1 && /output already exists/.test(colReport.files[0].error),
      colReport.files[0].error,
    );
    check("H8 existing output not overwritten", (await readFile(join(colOut, "a.hlx"), "utf8")) === "sentinel");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ── I. Batch reports exclusive; output folder checked canonically ──────────
{
  const dir = await mkdtemp(join(tmpdir(), "titer-seq945-cr-"));
  try {
    const inDir = join(dir, "in");
    const outDir = join(dir, "out");
    await mkdir(inDir, { recursive: true });
    await writeFile(join(inDir, "a.pzfx"), PZFX_TEXT);
    const first = runCli(dir, "--batch", inDir, outDir);
    check("I1 first batch exits 0", first.status === 0, `status=${first.status} ${first.stderr}`);
    const json1 = await readFile(join(outDir, "import-loss-report.json"), "utf8");
    const txt1 = await readFile(join(outDir, "import-loss-report.txt"), "utf8");
    await writeFile(join(inDir, "b.pzfx"), PZFX_TEXT);
    const second = runCli(dir, "--batch", inDir, outDir);
    check(
      "I2 rerun refuses before converting (reports exist)",
      second.status === 1 && /loss report.*already exists/.test(`${second.stdout}${second.stderr}`),
      `status=${second.status} out=${second.stdout} err=${second.stderr}`,
    );
    check(
      "I3 earlier JSON record preserved byte-identical",
      (await readFile(join(outDir, "import-loss-report.json"), "utf8")) === json1,
    );
    check(
      "I4 earlier text record preserved byte-identical",
      (await readFile(join(outDir, "import-loss-report.txt"), "utf8")) === txt1,
    );
    check("I5 rerun converted nothing new", !existsSync(join(outDir, "b.hlx")));

    const sIn = join(dir, "s-in");
    const sOut = join(dir, "s-out");
    await mkdir(sIn, { recursive: true });
    await mkdir(sOut, { recursive: true });
    await writeFile(join(sIn, "a.pzfx"), PZFX_TEXT);
    const sentinel = join(dir, "sentinel.txt");
    await writeFile(sentinel, "sentinel");
    await symlink(sentinel, join(sOut, "import-loss-report.json"));
    const sRun = runCli(dir, "--batch", sIn, sOut);
    check(
      "I6 symlinked report path refused",
      sRun.status === 1 && /loss report.*already exists/.test(`${sRun.stdout}${sRun.stderr}`),
      `status=${sRun.status} out=${sRun.stdout} err=${sRun.stderr}`,
    );
    check("I7 sentinel target untouched", (await readFile(sentinel, "utf8")) === "sentinel");
    check("I8 no conversion behind symlinked report", !existsSync(join(sOut, "a.hlx")));

    const linkOut = join(dir, "link-out");
    await symlink(inDir, linkOut);
    const linkRun = runCli(dir, "--batch", inDir, linkOut);
    check(
      "I9 symlinked output into input refused",
      linkRun.status === 2 && /outside the input folder/.test(linkRun.stderr),
      `status=${linkRun.status} err=${linkRun.stderr}`,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

console.log(`\nseq945 loss-report pins: ${pass} passed, ${fail} failed.`);
if (fail > 0) process.exitCode = 1;
