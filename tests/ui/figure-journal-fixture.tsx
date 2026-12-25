import { journalPresetById } from "../../src/lib/journal-presets";
import {
  auditFigureJournalCompliance,
  figureSizeForJournal,
  harmonizeFigurePanels,
} from "../../src/lib/figure";
import { DEFAULT_GRAPH_OPTIONS, type FigurePanel } from "../../src/store/types";

const nature = journalPresetById("nature")!;
const size = figureSizeForJournal(nature, "full", 140);
const panels: FigurePanel[] = ["g1", "g2", "g3", "g4"].map((id, i) => ({
  graphId: id,
  label: ["A", "B", "C", "D"][i]!,
  title: "",
  row: Math.floor(i / 2),
  col: i % 2,
  rowSpan: 1,
  colSpan: 1,
}));
const graphs = Object.fromEntries(
  panels.map((p) => [p.graphId, { ...DEFAULT_GRAPH_OPTIONS, title: `Panel ${p.label}`, fontSize: 16 }]),
);
const patches = harmonizeFigurePanels(panels, graphs, {
  fontFamily: "Arial, Helvetica, sans-serif",
  axisLabelPt: 7,
  tickLabelPt: 5,
  lineWidth: 1.25,
});
const audit = auditFigureJournalCompliance(size, nature, "full", [5, 7, 7, 5]);
document.getElementById("result")!.textContent = JSON.stringify({
  patchedIds: Object.keys(patches),
  audit,
  tickFontPx: patches.g1!.fontSize,
});
