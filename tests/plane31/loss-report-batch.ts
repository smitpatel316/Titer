/// <reference types="node" />
// Lane E pins, Round 31 — Prism import summary UX + batch CLI remainder.
//
// Base origin/main e1e0b77a (2.11.0). VERIFY-FIRST on base: the seq 945
// CLI loss report + `--batch` directory conversion already ship
// (converter/src/loss-report.ts, pinned in tests/plane27/c.ts — 50/50
// green on this head after the move, unchanged). The ABSENT remainder
// this lane ships is the in-app surface of the same buckets:
// `src/lib/import-loss-summary.ts` (canonical builders the CLI now
// re-exports), prism/pzfx/write summaries for the Convert dialog done
// panel, the counts headline in the "Prism File Imported" dialog, the
// `.pzfx` regenerated bucket from the heuristic graph plans, and the
// saved-layout-presets dropped bucket the CLI report previously missed.
// On base this file FAILs (no src/lib/import-loss-summary module); on
// head every check passes. Fixtures are synthetic (seeded buildPrism +
// a hand-written `.pzfx` string), never corpus files. Batch section E
// re-pins the shipped CLI end-to-end (good .prism + .pzfx, corrupt file
// failing loudly per-file without killing the batch) — it passes on
// base too; the file as a whole does not.
// Run: node --import tsx tests/plane31/loss-report-batch.ts
import { deepStrictEqual, ok } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { convertPrism } from "../../src/lib/prism";
import { parsePzfx } from "../../src/lib/pzfx";
import { parseProjectText } from "../../src/lib/project-file";
import {
  formatImportSummaryHeadline,
  prismImportSummary,
  prismWriteSummary,
  pzfxImportSummary,
} from "../../src/lib/import-loss-summary";
import { prismLossReport, pzfxLossReport, writeLossReport } from "../../converter/src/loss-report";
import { buildPrism } from "../../converter/tests/build-prism";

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

// ── Seeded synthetic fixtures (same shapes as plane27, re-derived) ─────────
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

// ── A. `.prism` in-app summary == CLI buckets, pinned exactly ──────────────
{
  const { report } = await convertPrism(await prismGood(), "good.prism");
  const summary = prismImportSummary(report);
  eq("A1 prism summary exact", summary, {
    transferred: ["table “Measured values”"],
    regenerated: [],
    dropped: [
      "graph “graph sheet A0000099” not transferred — Prism stores graphs in an undocumented binary blob; re-create in Titer",
      "layout “layout sheet A0000098” not transferred — Regenerate graphs… can rebuild it as a figure when its graphs regenerate",
      "not transferred: One-way ANOVA (ONE_WAY_ANOVA — no input datasets in the archive)",
    ],
    warnings: [],
  });
  const cli = prismLossReport(report, "good.prism", "good.hlx");
  eq("A2 app summary equals CLI buckets", summary, {
    transferred: cli.transferred,
    regenerated: cli.regenerated,
    dropped: cli.dropped,
    warnings: cli.warnings,
  });
  eq("A3 headline exact", formatImportSummaryHeadline(summary), "Import summary: 1 transferred · 0 regenerated · 3 dropped.");
}

// ── B. Transferred analysis -> regenerated bucket ──────────────────────────
{
  const { report } = await convertPrism(await prismFit(), "fit.prism");
  eq("B1 fit summary exact", prismImportSummary(report), {
    transferred: ["table “Data”", "analysis “Fit (Control)”"],
    regenerated: ["analysis “Fit (Control)” results recomputed from its table on open"],
    dropped: [],
    warnings: [],
  });
}

// ── C. `.pzfx` summary: CLI parity + in-app regenerated graphs ─────────────
{
  const imported = parsePzfx(PZFX_TEXT);
  const cli = pzfxLossReport(imported, "good2.pzfx", "good2.hlx");
  eq("C1 pzfx summary (no plans) equals CLI buckets", pzfxImportSummary(imported), {
    transferred: cli.transferred,
    regenerated: [],
    dropped: cli.dropped,
    warnings: cli.warnings,
  });
  const withPlans = pzfxImportSummary(imported, 2);
  eq("C2 pzfx regenerated from heuristic plans", withPlans.regenerated, [
    "2 graphs can be built by “Regenerate graphs…” from the transferred tables (guessed from the tables — Prism's graph types aren't in a .pzfx file)",
  ]);
  eq("C3 pzfx headline with plans", formatImportSummaryHeadline(withPlans), "Import summary: 2 transferred · 1 regenerated · 1 dropped.");
  eq("C4 pzfx singular regenerated", pzfxImportSummary(imported, 1).regenerated, [
    "1 graph can be built by “Regenerate graphs…” from the transferred table (guessed from the table — Prism's graph type isn't in a .pzfx file)",
  ]);
}

// ── D. Write summaries: `.prism` vs `.pzfx` wording + saved presets ────────
{
  const report = {
    tables: ["T"],
    analyses: ["A"],
    analysesNotWritten: ["ANOVA"],
    graphsNotWritten: ["G"],
    layoutsNotWritten: ["L"],
    savedLayoutsNotWritten: ["House style"],
    infoSheets: ["I"],
    issues: [{ severity: "warning" as const, message: "writer note" }],
  };
  eq("D1 prism write summary exact", prismWriteSummary(report, "prism"), {
    transferred: ["table “T”", "analysis “A”", "info sheet “I”"],
    regenerated: [],
    dropped: [
      "analysis “ANOVA” not written — Prism does not carry this analysis",
      "graph “G” not written — Prism stores graphs in an undocumented binary blob",
      "layout “L” not written — Prism does not carry Titer figures",
      "saved layout preset “House style” not written — a .prism file carries no Titer style presets",
    ],
    warnings: [{ severity: "warning", message: "writer note" }],
  });
  eq("D2 pzfx write summary dropped wording", prismWriteSummary(report, "pzfx").dropped, [
    "analysis “ANOVA” not written — a .pzfx file never contains analyses",
    "graph “G” not written — Prism stores graphs in an undocumented binary blob",
    "layout “L” not written — Prism does not carry Titer figures",
    "saved layout preset “House style” not written — a .pzfx file carries no Titer style presets",
  ]);
  // The CLI report gains the saved-presets bucket (completeness fix);
  // fixtures without the field are unchanged (plane27/sweep138 pins).
  check(
    "D3 CLI writeLossReport names saved presets",
    writeLossReport(report, "in.hlx", "in.prism").dropped.some((d) => d.includes("House style")),
  );
  eq(
    "D4 CLI writeLossReport without saved presets unchanged",
    writeLossReport({ ...report, savedLayoutsNotWritten: undefined }, "in.hlx", "in.prism").dropped.length,
    3,
  );
}

// ── E. Batch CLI E2E: folder converts, corrupt fails per-file ──────────────
{
  const dir = await mkdtemp(join(tmpdir(), "titer-r31-batch-"));
  try {
    const inDir = join(dir, "in");
    const outDir = join(dir, "out");
    await mkdir(join(inDir, "subdir"), { recursive: true });
    await writeFile(join(inDir, "good.prism"), await prismGood());
    await writeFile(join(inDir, "good2.pzfx"), PZFX_TEXT);
    await writeFile(join(inDir, "corrupt.prism"), "not a zip at all");
    await writeFile(join(inDir, "notes.txt"), "hello");

    const cliPath = fileURLToPath(new URL("../../converter/src/cli.ts", import.meta.url));
    const run = spawnSync(process.execPath, ["--import", "tsx", cliPath, "--batch", "in", "out"], {
      encoding: "utf8",
      env: { ...process.env, INIT_CWD: dir },
    });
    eq("E1 batch exit 1 (one corrupt file)", run.status, 1);
    check("E2 corrupt named loudly on stderr", /error: “corrupt\.prism”/.test(run.stderr), run.stderr.slice(0, 120));
    check("E3 good .prism converted despite corrupt sibling", existsSync(join(outDir, "good.hlx")));
    check("E4 good .pzfx converted despite corrupt sibling", existsSync(join(outDir, "good2.hlx")));

    const report = JSON.parse(await readFile(join(outDir, "import-loss-report.json"), "utf8"));
    eq("E5 batch totals exact", report.totals, {
      discovered: 3,
      converted: 2,
      failed: 1,
      skipped: 2,
      transferred: 3,
      regenerated: 0,
      dropped: 4,
      warnings: 1,
    });
    eq(
      "E6 per-file statuses in folder order",
      report.files.map((f: { source: string; status: string }) => `${f.source}:${f.status}`),
      ["corrupt.prism:failed", "good.prism:converted", "good2.pzfx:converted", "notes.txt:skipped", "subdir:skipped"],
    );
    const corrupt = report.files[0];
    eq("E7 corrupt error exact", corrupt.error, "“corrupt.prism” isn't a Prism 10 .prism file — it isn't a ZIP archive. A .prism file is a ZIP holding JSON and CSV files.");
    const good = report.files[1];
    eq("E8 good.prism entry buckets", { t: good.transferred, r: good.regenerated, d: good.dropped }, {
      t: ["table “Measured values”"],
      r: [],
      d: [
        "graph “graph sheet A0000099” not transferred — Prism stores graphs in an undocumented binary blob; re-create in Titer",
        "layout “layout sheet A0000098” not transferred — Regenerate graphs… can rebuild it as a figure when its graphs regenerate",
        "not transferred: One-way ANOVA (ONE_WAY_ANOVA — no input datasets in the archive)",
      ],
    });
    const pzfx = report.files[2];
    eq("E9 good2.pzfx entry buckets", { t: pzfx.transferred, d: pzfx.dropped }, {
      t: ["table “Data 1”", "info sheet “Project info 1”"],
      d: ["analyses, graphs and layouts in the compressed <Template> (8 characters) not transferred — re-create them from the tables"],
    });
    // Converted outputs are real projects carrying the transferred tables.
    for (const [file, tableName] of [["good.hlx", "Measured values"], ["good2.hlx", "Data 1"]] as const) {
      const parsed = parseProjectText(await readFile(join(outDir, file), "utf8"));
      check(`E10 ${file} parses with table ${tableName}`, !("error" in parsed) && Object.values(parsed.project.nodes).some((n) => n.type === "table" && n.name === tableName));
    }
    const txt = await readFile(join(outDir, "import-loss-report.txt"), "utf8");
    check(
      "E11 text report headline + FAILED line",
      txt.startsWith("Import loss report: 2 converted, 1 failed, 2 skipped (3 Prism file(s) found).\n") &&
        txt.includes("“corrupt.prism” (.prism): FAILED — "),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

console.log(`\nplane31 loss-report-batch pins: ${pass} passed, ${fail} failed.`);
if (fail > 0) process.exit(1);
