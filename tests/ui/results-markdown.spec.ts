import { expect, test } from "./fixtures";
import { formatProjectReportMarkdown } from "../../src/lib/project-report";
import {
  escapeNoteText,
  formatAnalysisMarkdown,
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
  expect(escapeNoteText("[x]: https://example.org")).toBe("\\[x]: https://example.org");
  expect(escapeNoteText("[^1]: note")).toBe("\\[^1]: note");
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
  expect(md).toContain("\\[x]: https://example.org");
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
        floatingNotes: [{ id: "fn1", text: "see note", link: "a & b ~c" }],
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
  expect(report).not.toContain("\n# TableType");
  expect(report).not.toContain("\n# GraphType");
});
