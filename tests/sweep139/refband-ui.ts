/// <reference types="node" />
// Sweep 139 lane pins (refband-ui): window 98bc6fce..e2fc5b48, the
// seq947 reference-line band and its Format-panel / persistence paths.
// Run: node --import tsx tests/sweep139/refband-ui.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DataSet } from "../../src/lib/dataset";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import {
  bandGroupNames,
  nextRefBand,
  refBandHalfWidth,
  refBandKindOptions,
  refBandSets,
} from "../../src/lib/reference-band";
import { followTable } from "../../src/store/references";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions, type ProjectNode, type RefLine } from "../../src/store/types";
import { INK, refLineParts } from "../../src/views/graphs/plot-helpers";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}

const col = (name: string, values: number[], spread?: { sd: (number | null)[]; n: (number | null)[] }) => ({
  name,
  cells: values.map(String),
  byRow: [...values],
  values,
  rows: values.map((_, i) => i),
  ...(spread ? { spread } : {}),
});
const optionsWith = (refLines: RefLine[]): GraphOptions => ({ ...DEFAULT_GRAPH_OPTIONS, refLines });

// ── An XY/Survival table's X column is no band group ─────────────────
// The picker offered (and defaulted to) the first set, so ± SD of the
// doses banded a Y reference line; a stored band naming X drew it too.
await test("refBandSets excludes the X set on xy/survival tables only", () => {
  const sets: DataSet[] = [
    { name: "Dose", columns: [col("Dose", [0, 1, 10, 100])] },
    { name: "Response", columns: [col("Response", [10, 11, 12, 13])] },
  ];
  assert.deepEqual(bandGroupNames(refBandSets(sets, "xy")), ["Response"]);
  assert.deepEqual(bandGroupNames(refBandSets(sets, "survival")), ["Response"]);
  assert.deepEqual(bandGroupNames(refBandSets(sets, "column")), ["Dose", "Response"]);
  assert.deepEqual(bandGroupNames(refBandSets(sets, undefined)), ["Dose", "Response"]);
  assert.equal(refBandHalfWidth({ kind: "sd", group: "Dose" }, refBandSets(sets, "xy")), undefined);
  assert.ok(refBandHalfWidth({ kind: "sd", group: "Response" }, refBandSets(sets, "xy")) !== undefined);
  // Both draw paths and the picker read the band through the exclusion.
  assert.ok(read("src/views/graphs/format-panel.tsx").includes("refBandSets(dataset.sets, parent?.tableType)"));
  assert.ok(
    read("src/views/graphs/graph-view.tsx").includes("refBandSets(curDataset?.sets ?? [], curParent?.tableType)"),
  );
  assert.ok(
    read("src/views/graphs/graph-figure.ts").includes("refBandSets(dataset.sets, parent.tableType)"),
  );
});

// ── A band's group follows a rename ──────────────────────────────────
// followTable renamed sets/series/points but not refLines[].band.group,
// so renaming Sham → Control silently stopped the band resolving.
await test("followTable renames a reference band's group", () => {
  const node = {
    id: "g1",
    type: "graph",
    name: "G",
    parentId: "t1",
    graphOptions: optionsWith([
      { value: 12, dash: "dash", width: 1, band: { kind: "sd", group: "Sham", fill: "#123456" } },
      { value: 5, dash: "solid", width: 1, band: { kind: "plusminus", amount: 2, group: "Sham" } },
      { value: 1, dash: "solid", width: 1 },
    ]),
  } as unknown as ProjectNode;
  const moved = followTable(node, { renamed: { Sham: "Control" } }, ["Title", "Control", "Drug"]);
  assert.equal(moved.graphOptions?.refLines?.[0].band?.group, "Control");
  assert.equal(moved.graphOptions?.refLines?.[1].band?.group, "Control", "a dormant group follows too");
  assert.equal(moved.graphOptions?.refLines?.[2].band, undefined);
  const untouched = followTable(node, { renamed: { Drug: "Dose" } }, ["Title", "Sham"]);
  assert.equal(untouched.graphOptions?.refLines?.[0], node.graphOptions?.refLines?.[0], "no rename, same line object");
});

// ── A kind change keeps amount, group, fill, opacity ─────────────────
// Toggling ± typed → ± SD → ± typed reset the amount to 1, and
// switching kind with a stale group silently reassigned the band to
// the first eligible group.
await test("nextRefBand preserves amount/group/fill/opacity across kind changes", () => {
  const typed = { kind: "plusminus", amount: 2.5, fill: "#00ff00", opacity: 0.5 } as const;
  const asSd = nextRefBand(typed, "sd", ["Sham", "Drug"]);
  assert.deepEqual(asSd, { kind: "sd", amount: 2.5, group: "Sham", fill: "#00ff00", opacity: 0.5 });
  assert.deepEqual(nextRefBand(asSd, "plusminus", ["Sham", "Drug"]), {
    kind: "plusminus",
    amount: 2.5,
    group: "Sham",
    fill: "#00ff00",
    opacity: 0.5,
  });
  const stale = { kind: "sd", group: "Gone" } as const;
  assert.equal(nextRefBand(stale, "ci95", ["Sham"]).group, "Gone", "a stale group is kept, not reassigned");
  assert.deepEqual(nextRefBand(undefined, "plusminus", ["Sham"]), { kind: "plusminus", amount: 1 });
  assert.deepEqual(nextRefBand(undefined, "sem", ["Sham"]), { kind: "sem", group: "Sham" });
  assert.deepEqual(nextRefBand(undefined, "sd", []), { kind: "sd" });
});

// ── Group kinds are not offered with no group to take ────────────────
// ± SD with no eligible group made a group-less band that drew
// nothing and vanished on save/reload; the group picker's "None"
// placeholder made the same invalid band by hand.
await test("refBandKindOptions gates group kinds on an available group", () => {
  assert.deepEqual(refBandKindOptions(undefined, []), ["none", "plusminus"]);
  assert.deepEqual(refBandKindOptions({ kind: "plusminus", amount: 1 }, []), ["none", "plusminus"]);
  assert.deepEqual(refBandKindOptions(undefined, ["Sham"]), ["none", "sd", "sem", "ci95", "plusminus"]);
  assert.deepEqual(refBandKindOptions({ kind: "sd", group: "Gone" }, []), ["none", "sd", "sem", "ci95", "plusminus"]);
  assert.deepEqual(refBandKindOptions({ kind: "sd" }, []), ["none", "sd", "plusminus"]);
  const panel = read("src/views/graphs/format-panel.tsx");
  const groupSelect = panel.slice(panel.indexOf('ariaLabel="Band from group"'));
  assert.ok(!groupSelect.slice(0, 600).includes('placeholder="None"'), "no None placeholder clears the group");
});

// ── Summary metadata never pools into a phantom spread ───────────────
// A summary group whose Mean sub-column is gone (renamed away, a hand
// edit) fell back to pooling its SD/N sub-columns as observations.
await test("a summary group without Mean sub-columns has no band spread", () => {
  const noMean: DataSet[] = [{ name: "A", columns: [col("A:SD", [2, 3]), col("A:N", [5, 5])] }];
  assert.equal(refBandHalfWidth({ kind: "sd", group: "A" }, noMean, "mean-sd-n"), undefined);
  assert.deepEqual(bandGroupNames(noMean, "mean-sd-n"), []);
  const collapsed: DataSet[] = [
    { name: "A", columns: [col("A", [10, 12], { sd: [2, 3], n: [5, 5] })] },
  ];
  assert.equal(refBandHalfWidth({ kind: "sd", group: "A" }, collapsed, "mean-sd-n"), Math.SQRT2);
  const unnamed: DataSet[] = [
    { name: "", columns: [col("", [1, 2, 3])] },
    { name: "Sham", columns: [col("Sham", [1, 2, 3])] },
  ];
  assert.deepEqual(bandGroupNames(unnamed), ["Sham"], "an unnamed set is never the default group");
});

// ── Persistence: unknowns and the dormant field ride along ───────────
const roundTrip = (refLines: unknown): RefLine[] | undefined => {
  const project = {
    nodes: {
      t1: {
        id: "t1",
        type: "table" as const,
        name: "T",
        tableType: "column" as const,
        parentId: null,
        data: { columns: ["Title", "Sham"], rows: [["r", "10"]] },
      },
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

await test("a band's unknown fields and dormant amount/group survive save/load", () => {
  const kept = roundTrip([
    { value: 10, dash: "dash", width: 1, band: { kind: "sd", group: "Sham", amount: 2.5, pattern: "dots" } },
  ]);
  assert.deepEqual(kept?.[0].band, { kind: "sd", group: "Sham", amount: 2.5, pattern: "dots" });
  const dormantBad = roundTrip([
    { value: 10, dash: "dash", width: 1, band: { kind: "plusminus", amount: 2, group: "" } },
  ]);
  assert.deepEqual(dormantBad?.[0].band, { kind: "plusminus", amount: 2 }, "an invalid dormant field drops alone");
});

// ── The drawn rect never misreads a colour or emits Infinity ─────────
await test("refLineParts guards band ink, opacity and finite edges", () => {
  const named = refLineParts(
    optionsWith([{ value: 10, dash: "dash", width: 1, color: "red", band: { kind: "plusminus", amount: 2 } }]),
    false,
    undefined,
    () => 2,
  );
  const rect = named.shapes[0] as { fillcolor: string; line: { color: string } };
  assert.equal(rect.line.color, INK, "a named line colour is not misread as hex for the band");
  assert.ok(rect.fillcolor.startsWith("rgba(17,24,39,"), `band fill is the ink at opacity, got ${rect.fillcolor}`);

  const wild = refLineParts(
    optionsWith([{ value: 10, dash: "dash", width: 1, band: { kind: "plusminus", amount: 2, opacity: 4 } }]),
    false,
    undefined,
    () => 2,
  );
  assert.ok((wild.shapes[0] as { fillcolor: string }).fillcolor.endsWith(",1)"), "opacity clamps to 1");

  for (const [value, half] of [
    [10, Number.POSITIVE_INFINITY],
    [1e308, 1e308],
    [10, Number.NaN],
  ] as const) {
    const parts = refLineParts(
      optionsWith([{ value, dash: "dash", width: 1, band: { kind: "plusminus", amount: 1 } }]),
      false,
      undefined,
      () => half,
    );
    assert.equal(parts.shapes.length, 1, `no rect for value ${value} half ${half}`);
    assert.equal((parts.shapes[0] as { type: string }).type, "line");
  }
});

// ── MCP boundary: line colour is #rrggbb, dormant fields validated ───
await test("mcp-graphs validates ref-line colour and dormant band fields", () => {
  const src = read("src/store/mcp-graphs.ts");
  assert.ok(/refLines\[\$\{i\}\]\.color.*#\[0-9a-f\]\{6\}/s.test(src), "line colour must be #rrggbb like band fill");
  assert.ok(src.includes("if (b.amount !== undefined) band.amount"), "a dormant amount is kept, not dropped");
  assert.ok(src.includes("if (b.group !== undefined) band.group"), "a dormant group is kept, not dropped");
});

console.log(`\nsweep139 refband-ui: ${passed} passed`);
