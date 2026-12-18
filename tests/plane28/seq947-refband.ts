/// <reference types="node" />
// Seq 947 (lane B, plane 28): a reference line can show a band — mean ± SD,
// SEM or 95% CI of one of the graph's table groups, or a typed ± amount —
// with its own fill colour and opacity (clean-room slice from the slave
// project's public 1.1.6 release-note behaviour line; no upstream source,
// text or fixtures were read — every fixture here is re-derived).
//
// Standalone per-lane pins:
//
//   node --import tsx tests/plane28/seq947-refband.ts
//
// Exits 1 on any failure. On the base commit the band module and the band
// shapes do not exist, so the NEW checks fail; the presence pins at the end
// (error-band style, 10 s autosave) pass on both and say so.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import { withOpacity } from "../../src/lib/palettes";
import { AUTOSAVE_DEBOUNCE_MS } from "../../src/lib/autosave";
import { DEFAULT_GRAPH_OPTIONS, GRAPH_CHOICES, type GraphOptions, type ProjectNode, type RefLine } from "../../src/store/types";
import { INK, refLineParts } from "../../src/views/graphs/plot-helpers";
import type { DataSet } from "../../src/lib/dataset";

const checks: [string, () => void | Promise<void>][] = [];
const check = (name: string, fn: () => void | Promise<void>) => checks.push([name, fn]);

// The band resolver module is new in this lane: load it dynamically so the
// base failure is a named failed check, not a link error hiding the rest.
type RefBandModule = typeof import("../../src/lib/reference-band");
let bandModule: RefBandModule | undefined;
try {
  bandModule = await import("../../src/lib/reference-band");
} catch {
  bandModule = undefined;
}
const needModule = (): RefBandModule => {
  if (!bandModule) throw new Error("src/lib/reference-band.ts is missing (the reference-band resolver)");
  return bandModule;
};

// Fixture group "Sham": [10, 11, 12, 13, 14] — mean 12, SS = 10, sample
// SD = sqrt(10/4) = sqrt(2.5), SEM = SD/sqrt(5), 95% CI half = t(0.975, 4) *
// SEM with t(0.975, 4) = 2.7764451051977987 (the standard t-table value,
// re-derived here as a constant, not copied from any suite).
const shamValues = [10, 11, 12, 13, 14];
const col = (name: string, values: number[]) => ({
  name,
  cells: values.map(String),
  byRow: [...values],
  values,
  rows: values.map((_, i) => i),
});
const sets: DataSet[] = [
  { name: "Sham", columns: [col("Sham", shamValues)] },
  { name: "Drug", columns: [col("Drug", [3, 4])] },
  { name: "Solo", columns: [col("Solo", [7])] },
];
const SD = Math.sqrt(2.5);
const SEM = SD / Math.sqrt(5);
const CI95 = 2.7764451051977987 * SEM;
const close = (a: number | undefined, b: number, what: string) =>
  ok(a !== undefined && Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${what}: got ${a}, want ${b}`);

const optionsWith = (refLines: RefLine[]): GraphOptions => ({ ...DEFAULT_GRAPH_OPTIONS, refLines });

check("seq947: the reference-band resolver module exists", () => {
  ok(bandModule, "src/lib/reference-band.ts must exist");
});

check("seq947: typed ± amount is its own half-width (and 0 / negative / missing amount resolve to nothing)", () => {
  const m = needModule();
  strictEqual(m.refBandHalfWidth({ kind: "plusminus", amount: 2 }, sets), 2);
  strictEqual(m.refBandHalfWidth({ kind: "plusminus", amount: 0 }, sets), undefined);
  strictEqual(m.refBandHalfWidth({ kind: "plusminus", amount: -1 }, sets), undefined);
  strictEqual(m.refBandHalfWidth({ kind: "plusminus" }, sets), undefined);
  strictEqual(m.refBandHalfWidth(undefined, sets), undefined);
});

check("seq947: a group's SD / SEM / 95% CI half-widths match the re-derived values", () => {
  const m = needModule();
  close(m.refBandHalfWidth({ kind: "sd", group: "Sham" }, sets), SD, "SD half-width");
  close(m.refBandHalfWidth({ kind: "sem", group: "Sham" }, sets), SEM, "SEM half-width");
  close(m.refBandHalfWidth({ kind: "ci95", group: "Sham" }, sets), CI95, "95% CI half-width");
  // A grouped table's group pools every replicate column's numbers.
  const grouped: DataSet[] = [
    { name: "A", columns: [col("A:Y1", [10, 12]), col("A:Y2", [11, 13, 14])] },
  ];
  close(m.refBandHalfWidth({ kind: "sd", group: "A" }, grouped), SD, "pooled SD half-width");
});

check("seq947: unresolvable bands draw nothing — missing group, one-value group, kind without its field", () => {
  const m = needModule();
  strictEqual(m.refBandHalfWidth({ kind: "sd", group: "Nope" }, sets), undefined);
  strictEqual(m.refBandHalfWidth({ kind: "sd", group: "Solo" }, sets), undefined);
  strictEqual(m.refBandHalfWidth({ kind: "ci95", group: "Solo" }, sets), undefined);
  strictEqual(m.refBandHalfWidth({ kind: "sem" }, sets), undefined);
  strictEqual(m.refBandHalfWidth({ kind: "bogus" } as never, sets), undefined);
  deepStrictEqual(m.bandGroupNames(sets), ["Sham", "Drug"], "the picker offers groups with at least two numbers");
});

check("seq947: a banded line draws its rect under its line; an unbanded line draws exactly as before", () => {
  const m = needModule();
  const plain = refLineParts(optionsWith([{ value: 10, dash: "dash", width: 1 }]), false);
  deepStrictEqual(plain.shapes, [
    {
      type: "line",
      xref: "paper",
      x0: 0,
      x1: 1,
      yref: "y",
      y0: 10,
      y1: 10,
      line: { color: INK, width: 1, dash: "dash" },
      layer: "above",
    },
  ]);

  const banded = refLineParts(
    optionsWith([{ value: 10, dash: "dash", width: 1, band: { kind: "plusminus", amount: 2 } }]),
    false,
    undefined,
    (line) => m.refLineBandHalfWidth(line, sets),
  );
  strictEqual(banded.shapes.length, 2, "band rect + line");
  deepStrictEqual(banded.shapes[0], {
    type: "rect",
    xref: "paper",
    x0: 0,
    x1: 1,
    yref: "y",
    y0: 8,
    y1: 12,
    fillcolor: withOpacity(INK, 0.25),
    line: { color: INK, width: 0 },
    layer: "below",
  });
  strictEqual((banded.shapes[1] as { type?: string }).type, "line");

  const dressed = refLineParts(
    optionsWith([
      { value: 12, dash: "solid", width: 2, color: "#ff0000", band: { kind: "sd", group: "Sham", fill: "#00ff00", opacity: 0.5 } },
    ]),
    false,
    undefined,
    (line) => m.refLineBandHalfWidth(line, sets),
  );
  const rect = dressed.shapes[0] as { y0: number; y1: number; fillcolor: string };
  ok(Math.abs(rect.y0 - (12 - SD)) < 1e-12 && Math.abs(rect.y1 - (12 + SD)) < 1e-12, `group band edges ${rect.y0}..${rect.y1}`);
  strictEqual(rect.fillcolor, withOpacity("#00ff00", 0.5));
});

check("seq947: horizontal bars band along X, and a log axis drops only the band that crosses zero", () => {
  const m = needModule();
  const resolve = (line: RefLine) => m.refLineBandHalfWidth(line, sets);
  const horiz = refLineParts(
    optionsWith([{ value: 10, dash: "dash", width: 1, band: { kind: "plusminus", amount: 3 } }]),
    true,
    undefined,
    resolve,
  );
  const hrect = horiz.shapes[0] as { type: string; x0: number; x1: number; yref: string };
  strictEqual(hrect.type, "rect");
  strictEqual(hrect.x0, 7);
  strictEqual(hrect.x1, 13);
  strictEqual(hrect.yref, "paper");

  const logOpts = { ...optionsWith([{ value: 10, dash: "dash", width: 1, band: { kind: "plusminus", amount: 20 } }]), yScale: "log10" as const };
  const logged = refLineParts(logOpts, false, undefined, resolve);
  strictEqual(logged.shapes.length, 1, "the log-crossing band is skipped");
  strictEqual((logged.shapes[0] as { type: string }).type, "line", "the line itself still draws");
});

const roundTrip = (refLines: unknown): RefLine[] | undefined => {
  const project = {
    nodes: {
      t1: { id: "t1", type: "table" as const, name: "T", tableType: "column" as const, parentId: null, data: { columns: ["Title", "Sham"], rows: [["r", "10"]] } },
      g1: {
        id: "g1",
        type: "graph",
        name: "G",
        graphType: "individual",
        parentId: "t1",
        graphOptions: { ...DEFAULT_GRAPH_OPTIONS, refLines },
      } as ProjectNode,
    },
    rootOrder: ["t1"],
    childOrder: { t1: ["g1"], g1: [] },
    activeNodeId: "t1",
    projectName: "P",
  };
  const parsed = parseProjectFile(JSON.parse(serializeProjectFile(project)));
  if ("error" in parsed) throw new Error(parsed.error);
  return (parsed.project.nodes["g1"] as ProjectNode).graphOptions?.refLines;
};

check("seq947: a valid band survives a save/load round trip; a malformed band is dropped but its line stays", () => {
  const good = roundTrip([
    { value: 10, dash: "dash", width: 1, band: { kind: "ci95", group: "Sham", fill: "#123456", opacity: 0.4 } },
  ]);
  deepStrictEqual(good, [
    { value: 10, dash: "dash", width: 1, band: { kind: "ci95", group: "Sham", fill: "#123456", opacity: 0.4 } },
  ]);

  const badKind = roundTrip([{ value: 10, dash: "dash", width: 1, band: { kind: "bogus", group: "Sham" } }]);
  strictEqual(badKind?.length, 1, "the line survives a bogus band kind");
  strictEqual(badKind?.[0].band, undefined);

  const badAmount = roundTrip([{ value: 10, dash: "dash", width: 1, band: { kind: "plusminus", amount: -2 } }]);
  strictEqual(badAmount?.[0].band, undefined, "a negative typed amount drops the band");

  const noGroup = roundTrip([{ value: 10, dash: "dash", width: 1, band: { kind: "sd" } }]);
  strictEqual(noGroup?.[0].band, undefined, "a group band without its group drops");

  const badOpacity = roundTrip([{ value: 10, dash: "dash", width: 1, band: { kind: "sd", group: "Sham", opacity: 4 } }]);
  strictEqual(badOpacity?.[0].band, undefined, "an out-of-range opacity drops the band");
});

check("seq947: a summary-format group bands from its plotted means alone, never its SD/N metadata", () => {
  const m = needModule();
  // One row of Mean=10, SD=2, N=5: one plotted mean, no spread — the
  // metadata must not pool into a phantom [10, 2, 5] sample.
  const oneRow: DataSet[] = [
    { name: "A", columns: [col("A:Mean", [10]), col("A:SD", [2]), col("A:N", [5])] },
  ];
  strictEqual(m.refBandHalfWidth({ kind: "sd", group: "A" }, oneRow, "mean-sd-n"), undefined);
  deepStrictEqual(m.bandGroupNames(oneRow, "mean-sd-n"), []);
  // Two rows: the spread is over the means [10, 12] alone (SD = sqrt(2)).
  const twoRows: DataSet[] = [
    { name: "A", columns: [col("A:Mean", [10, 12]), col("A:SD", [2, 3]), col("A:N", [5, 5])] },
  ];
  close(m.refBandHalfWidth({ kind: "sd", group: "A" }, twoRows, "mean-sd-n"), Math.SQRT2, "summary means SD");
  deepStrictEqual(m.bandGroupNames(twoRows, "mean-sd-n"), ["A"]);
  // Replicates pooling is unchanged when no summary format is named.
  close(m.refBandHalfWidth({ kind: "sd", group: "Sham" }, sets), SD, "replicates SD unchanged");
});

check("seq947: MCP band fill must be #rrggbb, the saved-file colour format", async () => {
  const src = await import("node:fs").then((fs) => fs.readFileSync("src/store/mcp-graphs.ts", "utf8"));
  ok(
    /band\.fill.*#\[0-9a-f\]\{6\}/s.test(src),
    "mcp-graphs validates band fill against #rrggbb so accepted bands survive save/reload",
  );
});

// Presence pins (pass on base and head — counted, labelled, first-checked):
check("seq947 presence pin: error bars already offer a band style (1.1.5 behaviour present)", () => {
  ok((GRAPH_CHOICES.errorStyle as readonly string[]).includes("band"), "errorStyle must offer band");
});

check("seq947 presence pin: crash recovery anchors exist — 10 s in-place autosave for named files", () => {
  strictEqual(AUTOSAVE_DEBOUNCE_MS, 10000, "named-file autosave debounce stays 10 s (well under a minute)");
});

let failed = 0;
for (const [name, fn] of checks) {
  try {
    await fn();
    console.log(`ok - ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL - ${name}\n  ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
  }
}
console.log(`seq947: ${checks.length - failed}/${checks.length} checks passed`);
process.exitCode = failed ? 1 : 0;
