import { expect, test } from "./fixtures";
import { formatProjectReportMarkdown } from "../../src/lib/project-report";
import {
  escapeNoteText,
  formatAnalysisMarkdown,
  inlineEscape,
  mdCell,
} from "../../src/lib/results-markdown";

test("Copy Markdown copies GFM analysis results and updates button label", async ({ page }) => {
  await page.addInitScript(() => {
    const win = window as unknown as { __copiedMarkdown?: string };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          win.__copiedMarkdown = text;
        },
      },
    });
  });

  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/tests/ui/results-markdown.html");

  const btn = page.getByTestId("copy-results-markdown");
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText("Copy Markdown");

  await btn.click();
  await expect(btn).toHaveText("Copied Markdown");

  const copied = await page.evaluate(
    () => (window as unknown as { __copiedMarkdown?: string }).__copiedMarkdown ?? "",
  );
  expect(copied).toContain("# Unpaired t test");
  expect(copied).toContain("## Summary Statistics");
  expect(copied).toContain("| Metric | Value |");
  expect(copied).toContain("| P value |");
  expect(copied).toContain("## Group Descriptives");
  expect(copied).toContain("| Control | 5 |");
  expect(copied).toContain("## Assumption Checks");
  expect(copied).toContain("## Notes");
});

// Sweep 159 (report escaping): note structure (short setext, pipe-less
// table delimiter, link/footnote reference definitions, lone \r) and
// raw sibling fields (summary/equation/notes/comparisons label,
// tableType/graphType/error, floating link) are text, not Markdown;
// mdCell escapes ~ and & too.
test("sweep-159: report escaping treats sibling fields as text", async () => {

  expect(escapeNoteText("=")).toBe("\\=");
  expect(escapeNoteText("--")).toBe("\\--");
  expect(escapeNoteText("a|b\n---|---")).toBe("a|b\n\\---|---");
  // Sweep 160: inline escaping also escapes the closing bracket
  // (was "\\[x]: …" before).
  expect(escapeNoteText("[x]: https://example.org")).toBe("\\[x\\]: https://example.org");
  expect(escapeNoteText("[^1]: note")).toBe("\\[^1\\]: note");
  expect(escapeNoteText("intro\r# Head")).toBe("intro\n\\# Head");
  expect(mdCell("R&D ~5")).toBe("R\\&D \\~5");
  expect(mdCell("a\rb")).toBe("a b");

  const md = formatAnalysisMarkdown("Fit", {
    testType: "compare-two-groups",
    summary: "intro\n# SummaryHead",
    equation: "y=`x`\n# EquationHead",
    stats: [],
    groups: [],
    comparisons: [{ group1: "A", group2: "B", diff: 1, p: 0.5 }],
    comparisonsLabel: "Pairs <b> & ~x",
    notes: "[x]: https://example.org\n---",
  });
  expect(md).toContain("\\# SummaryHead");
  expect(md).toContain("**Equation:** `y='x''# EquationHead`");
  expect(md).toContain("## Pairs \\<b\\> \\& \\~x");
  expect(md).toContain("\\[x\\]: https://example.org");
  expect(md).not.toContain("\n# SummaryHead");
  expect(md).not.toContain("\n# EquationHead");
  expect(md).not.toContain("\n[x]:");

  const report = formatProjectReportMarkdown({
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "Data",
        parentId: null,
        tableType: "col`umn\n# TableType",
        data: { columns: [], rows: [] },
        floatingNotes: [
          { id: "fn1", text: "see note", link: "a & b ~c" },
          // Sweep 160: a newline in the link must not inject a heading.
          { id: "fn2", text: "see other", link: "x\n# Head" },
        ],
      },
      a1: {
        id: "a1",
        type: "analysis",
        name: "Bad",
        parentId: "t1",
        cachedResult: { error: "Bad <b> & ~x" },
      },
      g1: {
        id: "g1",
        type: "graph",
        name: "Graph",
        parentId: "t1",
        graphType: "mean`error\n# GraphType",
      },
    } as never,
    rootOrder: ["t1", "g1"],
    childOrder: { t1: ["a1"] },
  });
  expect(report).toContain("Type: `col'umn'# TableType`");
  expect(report).toContain("Type: `mean'error'# GraphType`");
  expect(report).toContain("**error** — Bad \\<b\\> \\& \\~x");
  expect(report).toContain("(a \\& b \\~c)");
  expect(report).toContain("(x # Head)");
  expect(report).not.toContain("\n# TableType");
  expect(report).not.toContain("\n# GraphType");
  expect(report).not.toContain("\n# Head");

  // Sweep 160: Methods/Assumption Checks prose interpolates raw
  // names (full mdCell set, no trim/"—" substitution); summary and
  // notes inline-escape < > [ ] ` ~ & while the note markers
  // **bold**/*italic*/__underline__ stay live; bare ordered
  // markers, leading $$ math and tab-stop indent are structure.
  expect(inlineEscape("")).toBe("");
  expect(inlineEscape(" **x** [y](z) <b> & ~ ")).toBe(
    " \\*\\*x\\*\\* \\[y\\](z) \\<b\\> \\& \\~ ",
  );
  expect(escapeNoteText("1.")).toBe("1\\.");
  expect(escapeNoteText("1)")).toBe("1\\)");
  expect(escapeNoteText("$$")).toBe("\\$\\$");
  // Sweep 161: every "$" escapes (inline $..$ math is text too),
  // not just a leading "$$" block opener.
  expect(escapeNoteText("$$x$$")).toBe("\\$\\$x\\$\\$");
  expect(escapeNoteText(" \t# Head")).toBe("   \\# Head");
  expect(
    escapeNoteText("**bold** *italic* __underline__ [x](url) <img> `code` ~~gone~~ R&D"),
  ).toBe(
    "**bold** *italic* __underline__ \\[x\\](url) \\<img\\> \\`code\\` \\~\\~gone\\~\\~ R\\&D",
  );
  expect(escapeNoteText("\\[x](url)")).toBe("\\[x\\](url)");

  const prose = formatAnalysisMarkdown(
    "Fit",
    {
      testType: "compare-two-groups",
      summary: "**x** [y](z) <b> & ~",
      stats: [],
      groups: [],
      checks: [{ ok: false, text: "**x** [y](z) <b> & ~ failed" }],
      notes: "",
    },
    { methods: "Compared **x** and [y](z) <b> & ~ (95% CI [0.10, 1.52])." },
  );
  // Summary keeps the note marker **x** live; the rest is text.
  expect(prose).toContain("**Summary:** **x** \\[y\\](z) \\<b\\> \\& \\~");
  expect(prose).toContain(
    "Compared \\*\\*x\\*\\* and \\[y\\](z) \\<b\\> \\& \\~ (95% CI \\[0.10, 1.52\\]).",
  );
  expect(prose).toContain("- **Warning:** \\*\\*x\\*\\* \\[y\\](z) \\<b\\> \\& \\~ failed");
  expect(prose).not.toContain("[y](z)");
  expect(prose).not.toContain("<b>");
});

// Sweep 161 (CLI/report): a "Data analyzed" set name is leading
// structure in its standalone paragraph; inline $..$ math is text
// in every escape set (mdCell/inlineEscape/note/floating link);
// the fitted curve joins the omitted-tables notice after best-fit
// values; every project-report analysis block carries its Type.
test("sweep-161: data-analyzed structure, $math$ text, curve notice, analysis Type", async () => {
  const md = formatAnalysisMarkdown("Fit", {
    testType: "nonlinear-regression",
    analyzed: {
      sets: [{ name: "# Head", n: 3 }, { name: "Drug $x$", n: 3 }],
      how: "vs",
      detail: "paired $y$",
      left: [],
    },
    fit: { sets: ["# Head"], rows: [] },
    curve: [{ x: 1, y: 2 }],
    stats: [],
    groups: [],
    notes: "cost $5 and $10 total",
  });
  expect(md).toContain("## Data analyzed\n\n\\# Head (n = 3) vs. Drug \\$x\\$ (n = 3) — paired \\$y\\$");
  expect(md).not.toContain("\n# Head");
  expect(md).toContain("cost \\$5 and \\$10 total");
  expect(md).toContain(
    "_Additional result tables in Titer are not included in this copy: best-fit values, fitted curve._",
  );
  expect(mdCell("$x$")).toBe("\\$x\\$");
  // CodeRabbit #495: a dollar-bearing string stat escapes once
  // (mdTable owns it), not three backslashes deep.
  const dollar = formatAnalysisMarkdown("Fit", {
    testType: "compare-two-groups",
    // Loader admits a string stat value; StatRow types it number.
    stats: [{ label: "Cost", value: "$5" as unknown as number }],
    groups: [],
    notes: "",
  });
  expect(dollar).toContain("| Cost | \\$5 |");
  expect(dollar).not.toContain("\\\\\\$5");
  expect(inlineEscape("$x$")).toBe("\\$x\\$");
  expect(escapeNoteText("$x$")).toBe("\\$x\\$");

  const report = formatProjectReportMarkdown({
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "Data",
        parentId: null,
        tableType: "column",
        data: { columns: [], rows: [] },
        floatingNotes: [{ id: "fn1", text: "see note", link: "a $x$ b" }],
      },
      a1: {
        id: "a1",
        type: "analysis",
        name: "Ready",
        parentId: "t1",
        analysisType: "anova",
        cachedResult: { testType: "anova", stats: [], groups: [], notes: "" },
      },
      a2: {
        id: "a2",
        type: "analysis",
        name: "FromCache",
        parentId: "t1",
        cachedResult: { testType: "compare-two-groups", stats: [], groups: [], notes: "" },
      },
      a3: { id: "a3", type: "analysis", name: "Pending", parentId: "t1" },
      a4: {
        id: "a4",
        type: "analysis",
        name: "Bad",
        parentId: "t1",
        cachedResult: { error: "boom" },
      },
    } as never,
    rootOrder: ["t1"],
    childOrder: { t1: ["a1", "a2", "a3", "a4"] },
  });
  expect(report).toContain("(a \\$x\\$ b)");
  expect(report).toContain("Type: `anova`");
  expect(report).toContain("Type: `compare-two-groups`");
  // Pending (no type anywhere) and Bad (error, no testType) both
  // fall back to unknown — every analysis block carries a Type.
  expect(report.match(/Type: `unknown`/g)).toHaveLength(2);
});

// Sweep 162 (CLI/report): the project report Type line resolves a
// plugin node's pluginAnalysisId (the loader deletes analysisType
// for plugin nodes) and trims/falls through blank candidates to
// unknown, mirroring the CLI; string values in every results table
// reach mdTable raw and escape exactly once — a p-flagged string
// stat is a literal, not ∞ — while numeric formatting is unchanged.
test("sweep-162: plugin/blank Type, single-escape string table values", async () => {
  const md = formatAnalysisMarkdown("Fit", {
    testType: "compare-two-groups",
    stats: [
      { label: "P value", value: "$0.01", p: true },
      { label: "Cost", value: "$5" },
      { label: "Numeric P", value: 0.5, p: true },
      { label: "Numeric", value: 2.5 },
    ],
    anovaTable: [{ source: "Treat $x$", df: "$1", ss: "$2", ms: "$3", f: "$4", p: "$0.5" }],
    coefficients: [
      {
        term: "Slope $x$",
        estimate: "$1",
        stdError: "$2",
        t: "$3",
        df: "$4",
        p: "$0.5",
        low: "$0",
        high: "$9",
        hazardRatio: "$7",
        dependency: "$0.1",
      },
      {
        term: "Ambiguous",
        estimate: "$1",
        stdError: "$2",
        t: 3,
        df: 4,
        p: 0.5,
        low: null,
        high: null,
        hazardRatio: null,
        dependency: null,
        ambiguous: true,
      },
    ],
    showDependency: true,
    comparisons: [
      { group1: "A $x$", group2: "B", diff: "$1", low: "$0", high: "$2", p: "$0.5" },
    ],
    groups: [
      {
        name: "G $x$",
        n: 3,
        mean: "$1",
        sd: "$2",
        sem: "$3",
        median: "$4",
        sum: "$5",
        ciLow: "$0",
        ciHigh: "$9",
        cv: "$6",
        geoMean: "$7",
        skewness: "$8",
        kurtosis: "$9",
        min: "$0",
        q1: "$1",
        q3: "$3",
        max: "$4",
        range: "$4",
      },
    ],
    notes: "",
  } as never);
  expect(md).toContain(String.raw`| P value | \$0.01 |`);
  expect(md).toContain(String.raw`| Cost | \$5 |`);
  expect(md).toContain("| Numeric P | 0.5 |");
  expect(md).toContain("| Numeric | 2.5 |");
  expect(md).toContain(String.raw`| Treat \$x\$ | \$1 | \$2 | \$3 | \$4 | \$0.5 |`);
  expect(md).toContain(
    String.raw`| Slope \$x\$ | \$1 | \$2 | \$3 | \$4 | \$0.5 | \$0 to \$9 | \$7 | \$0.1 |`,
  );
  expect(md).toContain(String.raw`| Ambiguous | \~\$1 | \~\$2 | 3 | 4 | 0.5 | Very wide | — | — |`);
  expect(md).toContain(String.raw`| A \$x\$ vs. B | \$1 | \[\$0, \$2\] | \$0.5 |`);
  expect(md).toContain(
    String.raw`| G \$x\$ | 3 | \$1 | \$2 | \$3 | \$4 | \$5 | \$0 to \$9 | \$6 | \$7 | \$8 | \$9 | \$0 | \$1 | \$3 | \$4 | \$4 |`,
  );
  // Exactly one escape everywhere: no doubled backslash, no ∞.
  expect(md).not.toContain(String.raw`\\$`);
  expect(md).not.toContain("∞");

  const report = formatProjectReportMarkdown({
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "Data",
        parentId: null,
        tableType: "column",
        data: { columns: [], rows: [] },
      },
      a1: {
        id: "a1",
        type: "analysis",
        name: "PluginPending",
        parentId: "t1",
        pluginAnalysisId: "plugin:acme:assay",
      },
      a2: { id: "a2", type: "analysis", name: "Blank", parentId: "t1", analysisType: "   " },
      a3: {
        id: "a3",
        type: "analysis",
        name: "BlankFromCache",
        parentId: "t1",
        analysisType: "  ",
        cachedResult: { testType: " compare-two-groups ", stats: [], groups: [], notes: "" },
      },
      a4: {
        id: "a4",
        type: "analysis",
        name: "BlankPlugin",
        parentId: "t1",
        pluginAnalysisId: "  ",
        analysisType: "anova",
      },
    } as never,
    rootOrder: ["t1"],
    childOrder: { t1: ["a1", "a2", "a3", "a4"] },
  });
  // Plugin uncomputed: the namespaced id, not unknown/empty.
  expect(report).toContain("Type: `plugin:acme:assay`");
  expect(report).toContain("Status: _not computed (no cached result stored)_");
  // Blank analysisType falls through to the trimmed cached
  // testType; blank plugin id falls through to analysisType.
  expect(report).toContain("Type: `compare-two-groups`");
  expect(report).toContain("Type: `anova`");
  // Blank everywhere is unknown — never an empty Type line.
  expect(report.match(/Type: `unknown`/g)).toHaveLength(1);
  expect(report).not.toContain("Type: ``");
  expect(report).not.toContain("Type: `   `");
});

// Sweep 163: blank-string cached values count as absent — a blank
// hazardRatio/df/dependency adds no column or log-hazard header, a
// blank CI renders "—" (never " to " / "[, ]"), a blank ambiguous
// estimate is "—" (never a bare "~"), and blank group extras add
// no columns.
test("sweep-163: blank cached values are absent in results markdown", async () => {
  const md = formatAnalysisMarkdown("Fit", {
    testType: "compare-two-groups",
    stats: [],
    coefficients: [
      {
        term: "Blank",
        estimate: 1,
        stdError: 2,
        t: 3,
        df: " ",
        p: 0.5,
        low: "",
        high: " ",
        hazardRatio: "",
        dependency: " ",
      },
      {
        term: "AmbiguousBlank",
        estimate: "",
        stdError: " ",
        t: 3,
        df: "",
        p: 0.5,
        low: "",
        high: "",
        hazardRatio: " ",
        dependency: "",
        ambiguous: true,
      },
    ],
    showDependency: true,
    comparisons: [{ group1: "A", group2: "B", diff: 1, low: "", high: " ", p: 0.5 }],
    groups: [
      {
        name: "G",
        n: 3,
        mean: 1,
        sd: 2,
        sem: 3,
        median: 4,
        sum: "",
        ciLow: " ",
        ciHigh: "",
        cv: "",
        geoMean: " ",
        skewness: "",
        kurtosis: " ",
        min: "",
        q1: " ",
        q3: "",
        max: " ",
        range: "",
      },
    ],
    notes: "",
  } as never);
  expect(md).toContain("| Term | Estimate | Std. Error | t | P value | 95% CI |");
  expect(md).not.toContain("Hazard ratio");
  expect(md).not.toContain("log hazard");
  expect(md).not.toContain("| DF |");
  expect(md).not.toContain("Dependency");
  expect(md).toContain("| Blank | 1 | 2 | 3 | 0.5 | — |");
  expect(md).toContain("| AmbiguousBlank | — | — | 3 | 0.5 | Very wide |");
  expect(md).not.toContain("~");
  // Blank comparison CI: no CI column at all, no "[, ]".
  expect(md).toContain("| A vs. B | 1 | 0.5 |");
  expect(md).not.toContain("[, ]");
  expect(md).not.toContain(" to ");
  // Blank group extras: original six columns only.
  expect(md).toContain("| Group | N | Mean | SD | SEM | Median |");
  expect(md).toContain("| G | 3 | 1 | 2 | 3 | 4 |");
  expect(md).not.toContain("95% CI of mean");

  // One-sided blanks: the column exists (the other bound is real)
  // but the blank side renders the whole CI as "—".
  const oneSided = formatAnalysisMarkdown("Fit", {
    testType: "compare-two-groups",
    stats: [],
    coefficients: [
      { term: "Half", estimate: 1, stdError: 2, t: 3, p: 0.5, low: "", high: 9 },
    ],
    comparisons: [
      { group1: "A", group2: "B", diff: 1, low: " ", high: 2, p: 0.5 },
      { group1: "C", group2: "D", diff: 1, low: 0, high: 2, p: 0.5 },
    ],
    groups: [
      { name: "G", n: 3, mean: 1, sd: 2, sem: 3, median: 4, ciLow: "", ciHigh: 9 },
    ],
    notes: "",
  } as never);
  expect(oneSided).toContain("| Half | 1 | 2 | 3 | 0.5 | — |");
  expect(oneSided).toContain("| A vs. B | 1 | — | 0.5 |");
  expect(oneSided).toContain("| C vs. D | 1 | \\[0, 2\\] | 0.5 |");
  expect(oneSided).toContain("| G | 3 | 1 | 2 | 3 | 4 | — |");
  expect(oneSided).not.toContain(" to ");
  expect(oneSided).not.toContain("[, 2]");
});
