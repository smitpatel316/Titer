/// <reference types="node" />
// G3-2 regression tests: extended journal presets + multi-panel figure harmonization.
// Run: node --import tsx tests/figure-journal.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import {
  ALL_JOURNAL_PRESETS,
  EXTENDED_JOURNAL_PRESETS,
  JOURNAL_PRESETS,
  journalPresetById,
} from "../src/lib/journal-presets";
import {
  auditFigureJournalCompliance,
  figureSizeForJournal,
  harmonizeFigurePanels,
} from "../src/lib/figure";
import { DEFAULT_GRAPH_OPTIONS, type FigurePanel, type GraphOptions } from "../src/store/types";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("JOURNAL_PRESETS keeps exact pinned 5-journal order", () => {
  deepStrictEqual(JOURNAL_PRESETS.map((p) => p.id), ["nature", "science", "cell", "pnas", "plos"]);
});

check("ALL_JOURNAL_PRESETS exposes all 11 publishers via journalPresetById", () => {
  strictEqual(EXTENDED_JOURNAL_PRESETS.length, 6);
  strictEqual(ALL_JOURNAL_PRESETS.length, 11);
  for (const id of ["jama", "nejm", "lancet", "acs", "ieee", "elife"]) {
    const preset = journalPresetById(id);
    ok(preset, `expected preset for ${id}`);
    ok(preset.singleColumnMm > 0 && preset.fullWidthMm > preset.singleColumnMm);
  }
});

check("Nature full-width 183 mm converts to exact 518.74 pt (±0.01 pt)", () => {
  const nature = journalPresetById("nature")!;
  const size = figureSizeForJournal(nature, "full", 120);
  const audit = auditFigureJournalCompliance(size, nature, "full", [5, 7, 7]);
  ok(Math.abs(audit.widthPt - 518.74) <= 0.05, `got ${audit.widthPt} pt`);
  ok(Math.abs(audit.targetWidthPt - 518.74) <= 0.01, `got target ${audit.targetWidthPt} pt`);
  strictEqual(audit.ok, true);
  strictEqual(audit.warnings.length, 0);
});

check("figureSizeForJournal clamps height to maxHeightMm", () => {
  const nature = journalPresetById("nature")!;
  const size = figureSizeForJournal(nature, "full", 500);
  ok(size.heightIn * 25.4 <= (nature.maxHeightMm ?? 999) + 0.01);
});

check("harmonizeFigurePanels unifies typography without mutating inputs", () => {
  const panels: FigurePanel[] = [
    { graphId: "g1", label: "A", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1 },
    { graphId: "g2", label: "B", title: "", row: 0, col: 1, rowSpan: 1, colSpan: 1 },
    { kind: "blank", graphId: "b1", label: "", title: "", row: 1, col: 0, rowSpan: 1, colSpan: 1 },
  ];
  const graphs: Record<string, GraphOptions> = {
    g1: { ...DEFAULT_GRAPH_OPTIONS, title: "A title", fontSize: 16, lineWidth: 3 },
    g2: { ...DEFAULT_GRAPH_OPTIONS, title: "B title", fontSize: 14, lineWidth: 2 },
  };
  const patches = harmonizeFigurePanels(panels, graphs, {
    fontFamily: "Arial, Helvetica, sans-serif",
    axisLabelPt: 7,
    tickLabelPt: 5,
    lineWidth: 1.5,
  });
  deepStrictEqual(Object.keys(patches).sort(), ["g1", "g2"]);
  strictEqual(patches.g1!.title, undefined);
  strictEqual(patches.g1!.fontSize, patches.g2!.fontSize);
  strictEqual(patches.g1!.lineWidth, 1.5);
  strictEqual(patches.g1!.xLabelStyle?.fontFamily, "Arial, Helvetica, sans-serif");
  // Originals untouched
  strictEqual(graphs.g1!.fontSize, 16);
  strictEqual(graphs.g2!.lineWidth, 2);
});

check("auditFigureJournalCompliance flags undersized fonts and wrong width", () => {
  const plos = journalPresetById("plos")!;
  const audit = auditFigureJournalCompliance({ widthIn: 4, heightIn: 12 }, plos, "full", [5, 8]);
  strictEqual(audit.ok, false);
  ok(audit.warnings.length >= 3);
});


check("sweep173 C7: NaN/negative sizes rejected; audit fails non-finite and axis labels; duplicates throw", () => {
  const nature = journalPresetById("nature")!;
  let threw = false;
  try { figureSizeForJournal(nature, "single", Number.NaN); } catch { threw = true; }
  ok(threw, "NaN height must throw");
  threw = false;
  try { figureSizeForJournal(nature, "single", -10); } catch { threw = true; }
  ok(threw, "negative height must throw");
  const size = figureSizeForJournal(nature, "single", 100);
  strictEqual(auditFigureJournalCompliance({ widthIn: Number.NaN, heightIn: 4 }, nature, "single", [7]).ok, false);
  strictEqual(auditFigureJournalCompliance(size, nature, "single", [Number.NaN]).ok, false);
  strictEqual(auditFigureJournalCompliance(size, nature, "single", [7], [3]).ok, false);
  const dup: FigurePanel[] = [
    { kind: "graph", graphId: "g1", label: "A", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1 },
    { kind: "graph", graphId: "g1", label: "B", title: "", row: 0, col: 1, rowSpan: 1, colSpan: 1 },
  ];
  threw = false;
  try {
    harmonizeFigurePanels(dup, { g1: { ...DEFAULT_GRAPH_OPTIONS } }, { axisLabelPt: 7, tickLabelPt: 5 });
  } catch { threw = true; }
  ok(threw, "duplicate panel graph must throw");
  threw = false;
  try {
    harmonizeFigurePanels(dup.slice(0, 1), { g1: { ...DEFAULT_GRAPH_OPTIONS } }, { axisLabelPt: Number.NaN, tickLabelPt: 5 });
  } catch { threw = true; }
  ok(threw, "NaN axisLabelPt must throw");
});

console.log(`\n${passed}/${passed} checks passed.`);
