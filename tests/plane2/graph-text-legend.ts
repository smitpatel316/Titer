// Lane E (plane2/graph-text-legend) pins — seq 352/353/354/355/356/320.
// Run: node --import tsx tests/plane2/graph-text-legend.ts
// Every block FAILS on base (f9a5c271) and passes on the lane head.
// 324 (paste/embed live results) is pinned by scope in the PR body, not here:
// no figure panel kind can hold a live analysis result yet.
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import {
  projectFromTemplate,
  templateById,
  TEMPLATES,
} from "../../src/lib/templates";
import { fontFamilyKind } from "../../src/lib/vector-export-pdf";
import { DEFAULT_GRAPH_OPTIONS, type ProjectNode, type TableData } from "../../src/store/types";
import { baseLayout } from "../../src/views/graphs/plot-helpers";
import { TEXT_FONT_FAMILIES } from "../../src/views/graphs/selected-text";

let failures = 0;
let passes = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    passes++;
    console.log(`ok - ${name}`);
  } else {
    failures++;
    console.log(`FAIL - ${name}${detail ? ` (${detail})` : ""}`);
  }
}

const TIMES = "'Times New Roman', Times, serif";
const COURIER = "'Courier New', Courier, monospace";

// ── 352: a graph-wide font face ──────────────────────────────────────────
{
  const { readGraphFontFamily } = await import("../../src/views/graphs/selected-text");
  check("352 reader keeps a known family", readGraphFontFamily(TIMES) === TIMES);
  check("352 reader keeps Courier", readGraphFontFamily(COURIER) === COURIER);
  check("352 reader drops an unknown family", readGraphFontFamily("Comic Sans MS, cursive") === undefined);
  check("352 reader drops non-strings", readGraphFontFamily(42) === undefined && readGraphFontFamily(null) === undefined);
  for (const f of TEXT_FONT_FAMILIES)
    if (f.family) check(`352 offered family reads back: ${f.label}`, readGraphFontFamily(f.family) === f.family);

  // The base layout carries the graph font; without one it is the preference default.
  const withFont = baseLayout({ ...DEFAULT_GRAPH_OPTIONS, fontFamily: TIMES }, ["A", "B"]) as {
    font: { family: string };
  };
  check("352 base layout uses the graph font", withFont.font.family === TIMES, withFont.font.family);
  const plain = baseLayout({ ...DEFAULT_GRAPH_OPTIONS }, ["A", "B"]) as { font: { family: string } };
  check("352 base layout without a graph font keeps the default", plain.font.family !== TIMES && plain.font.family.length > 0, plain.font.family);

  // .hlx round-trip: a chosen family survives save+open; a bogus one is dropped on read.
  const project = projectFromTemplate(templateById("example-two-group")!);
  const graphId = Object.values(project.nodes).find((n) => n.type === "graph")!.id;
  (project.nodes[graphId] as ProjectNode).graphOptions = { ...DEFAULT_GRAPH_OPTIONS, fontFamily: TIMES };
  const text = serializeProjectFile(project);
  const back = parseProjectFile(JSON.parse(text));
  check("352 round-trip parses", "project" in back);
  if ("project" in back) {
    const g = back.project.nodes[graphId];
    check("352 fontFamily survives .hlx round-trip", g.graphOptions?.fontFamily === TIMES, String(g.graphOptions?.fontFamily));
  }
  const bogus = projectFromTemplate(templateById("example-two-group")!);
  const bogusId = Object.values(bogus.nodes).find((n) => n.type === "graph")!.id;
  (bogus.nodes[bogusId] as ProjectNode).graphOptions = { ...DEFAULT_GRAPH_OPTIONS, fontFamily: "Papyrus, fantasy" };
  const bogusBack = parseProjectFile(JSON.parse(serializeProjectFile(bogus)));
  check("352 bogus round-trip parses", "project" in bogusBack);
  if ("project" in bogusBack)
    check("352 bogus family dropped on read", bogusBack.project.nodes[bogusId].graphOptions?.fontFamily === undefined);

  // Export honesty: SVG names the family (the layout above); PDF/EPS map it to the
  // closest base-14 family — never a silent claim of the named face.
  check("352 PDF/EPS kind for Times is serif", fontFamilyKind(TIMES) === "serif");
  check("352 PDF/EPS kind for Courier is mono", fontFamilyKind(COURIER) === "mono");
  check("352 PDF/EPS kind for Arial is sans", fontFamilyKind("Arial, sans-serif") === "sans");
  check("352 PDF/EPS kind for Georgia is serif", fontFamilyKind("Georgia, serif") === "serif");

  // Saved layouts carry the graph font when set, and read it back validated.
  const { captureLayoutStyle, readLayoutStyle, applyLayoutStyle } = await import("../../src/lib/saved-layouts");
  const captured = captureLayoutStyle({ ...DEFAULT_GRAPH_OPTIONS, fontFamily: COURIER });
  check("352 layout captures the graph font", captured.fontFamily === COURIER);
  const readBack = readLayoutStyle(JSON.parse(JSON.stringify(captured)));
  check("352 layout font survives read-back", readBack?.fontFamily === COURIER);
  const bogusLayout = readLayoutStyle({ ...JSON.parse(JSON.stringify(captured)), fontFamily: "Papyrus, fantasy" });
  check("352 layout bogus font drops on read", bogusLayout?.fontFamily === undefined);
  const applied = applyLayoutStyle({ ...DEFAULT_GRAPH_OPTIONS }, { ...captured });
  check("352 applying a layout sets the graph font", applied.fontFamily === COURIER);
  const plainLayout = readLayoutStyle(JSON.parse(JSON.stringify(captureLayoutStyle({ ...DEFAULT_GRAPH_OPTIONS }))));
  const keptOwn = applyLayoutStyle({ ...DEFAULT_GRAPH_OPTIONS, fontFamily: TIMES }, plainLayout ?? captured);
  check("352 layout without a font never clears the target's", keptOwn.fontFamily === TIMES, String(keptOwn.fontFamily));
}

// ── 320: eyedropper ───────────────────────────────────────────────────────
{
  const { eyeDropperOf, eyeDropperSupported, pickScreenColor } = await import("../../src/lib/eyedropper");
  const good = {
    EyeDropper: class {
      async open() {
        return { sRGBHex: "#A1B2C3" };
      }
    },
  };
  check("320 supported when EyeDropper exists", eyeDropperSupported(good) === true && eyeDropperOf(good) !== null);
  check("320 unsupported without EyeDropper", eyeDropperSupported({}) === false && eyeDropperOf({}) === null);
  check("320 pick returns the sRGB hex", (await pickScreenColor(good)) === "#A1B2C3");
  const cancelling = {
    EyeDropper: class {
      async open(): Promise<never> {
        throw new Error("AbortError");
      }
    },
  };
  check("320 cancel reads as null, never a throw", (await pickScreenColor(cancelling)) === null);
  check("320 pick without support reads as null", (await pickScreenColor({})) === null);
  const malformed = {
    EyeDropper: class {
      async open() {
        return { sRGBHex: "not-a-color" };
      }
    },
  };
  check("320 a malformed result reads as null", (await pickScreenColor(malformed)) === null);
}

// ── 355: legend direct edit (rename the data set its entry names) ────────
{
  const { renameDataSetByName, graphsShowingDataSet } = await import("../../src/lib/dataset-manager");
  const columnData: TableData = {
    columns: ["Title", "Control", "Treated"],
    rows: [
      [null, "12", "18"],
      [null, "14", "21"],
    ],
  };
  const renamed = renameDataSetByName(columnData, "column", "Control", "Vehicle");
  check("355 column legend entry renames its column", renamed?.data.columns[1] === "Vehicle");
  check("355 rename carries the renamed map", renamed?.renamed["Control"] === "Vehicle");
  check("355 unknown entry is a no-op", renameDataSetByName(columnData, "column", "Nope", "X") === null);
  check("355 blank new name is a no-op", renameDataSetByName(columnData, "column", "Control", "  ") === null);
  check(
    "355 duplicate target is a no-op",
    renameDataSetByName(columnData, "column", "Control", "Treated") === null,
  );
  check("355 same name is a no-op", renameDataSetByName(columnData, "column", "Control", "Control") === null);

  const groupedData: TableData = {
    columns: ["Title", "Drug:1", "Drug:2", "Placebo:1", "Placebo:2"],
    groups: 2,
    replicates: 2,
    rows: [[null, "1", "2", "3", "4"]],
  };
  const grouped = renameDataSetByName(groupedData, "grouped", "Drug", "Medication");
  check(
    "355 grouped legend entry renames the whole group",
    grouped?.data.columns[1] === "Medication:1" && grouped?.data.columns[2] === "Medication:2",
    grouped?.data.columns.join(","),
  );

  const dupData: TableData = {
    columns: ["Title", "A", "A"],
    rows: [[null, "1", "2"]],
  };
  check("355 ambiguous duplicate names are a no-op", renameDataSetByName(dupData, "column", "A", "B") === null);

  // 354: which graphs show a data set (sets filter unset = all sets).
  const nodes: Record<string, ProjectNode> = {
    t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "column", data: columnData },
    g1: { id: "g1", type: "graph", name: "G1", parentId: "t1", graphType: "individual", graphOptions: { ...DEFAULT_GRAPH_OPTIONS } },
    g2: {
      id: "g2",
      type: "graph",
      name: "G2",
      parentId: "t1",
      graphType: "individual",
      graphOptions: { ...DEFAULT_GRAPH_OPTIONS, sets: ["Control"] },
    },
    a1: { id: "a1", type: "analysis", name: "A1", parentId: "t1", analysisType: "t-test" },
  } as unknown as Record<string, ProjectNode>;
  const childOrder = { t1: ["g1", "g2", "a1"] };
  check(
    "354 unfiltered graph shows every set",
    graphsShowingDataSet(nodes, childOrder, "t1", "Treated").join() === "g1",
  );
  check(
    "354 filtered graph shows only its set",
    graphsShowingDataSet(nodes, childOrder, "t1", "Control").join() === "g1,g2",
  );
  check("354 unknown table shows nothing", graphsShowingDataSet(nodes, childOrder, "nope", "Control").length === 0);
}

// ── 356: corner resize math ───────────────────────────────────────────────
{
  const { resizeBoth } = await import("../../src/views/graphs/plot-helpers");
  const start = { width: 640, height: 460 };
  // Bottom-left corner: dragging left grows the width, dragging down grows the height (zoom 1).
  const grown = resizeBoth(start, -80, 40, 1);
  check("356 corner drag grows both sides", grown.width === 720 && grown.height === 500, JSON.stringify(grown));
  const shrunk = resizeBoth(start, 40, -60, 2);
  check("356 corner drag divides by zoom", shrunk.width === 620 && shrunk.height === 430, JSON.stringify(shrunk));
  const clamped = resizeBoth({ width: 200, height: 150 }, -99999, 99999, 1);
  check("356 corner drag clamps to the size limits", clamped.width === 2400 && clamped.height === 1800, JSON.stringify(clamped));
}

// ── 353: Prism Magic examples + the font example ─────────────────────────
{
  const magic = templateById("example-magic-match");
  check("353 Magic example template exists", !!magic && magic.kind === "example");
  const project = magic ? projectFromTemplate(magic) : null;
  const graphs = project ? Object.values(project.nodes).filter((n) => n.type === "graph") : [];
  check("353 Magic example opens two graphs over one table", graphs.length === 2, String(graphs.length));
  check(
    "353 Magic example pair is styled vs plain",
    graphs.some((g) => (g.graphOptions?.fontSize ?? 0) > 13) &&
      graphs.some((g) => g.graphOptions?.fontSize === 13),
    graphs.map((g) => String(g.graphOptions?.fontSize)).join(","),
  );
  const font = templateById("example-graph-font");
  check("353 font example template exists", !!font && font.kind === "example");
  const fontProject = font ? projectFromTemplate(font) : null;
  const fontGraph = fontProject ? Object.values(fontProject.nodes).find((n) => n.type === "graph") : undefined;
  check("353 font example graph carries a known family", fontGraph?.graphOptions?.fontFamily === TIMES);
  // Synthetic data only: the new examples' data cells are numbers or blanks.
  for (const t of [magic, font]) {
    const cells = (t?.data?.rows ?? []).flat();
    check(
      `353 synthetic numeric data in ${t?.id}`,
      cells.length > 0 && cells.every((c) => c === null || /^-?\d*(\.\d+)?$/.test(String(c))),
    );
  }
  check("353 gallery still lists the four Round-1 examples", TEMPLATES.filter((t) => t.kind === "example").length >= 6);
}

console.log(`\n${passes} passed, ${failures} failed`);
if (failures > 0) process.exitCode = 1;
