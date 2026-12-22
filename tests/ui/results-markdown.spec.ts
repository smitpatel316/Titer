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
  expect(escapeNoteText("$$x$$")).toBe("\\$\\$x$$");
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
