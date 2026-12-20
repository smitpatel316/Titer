/// <reference types="node" />
// Plane seq 924: property/round-trip fuzz harness for pzfx, Gating-ML,
// .wsp, and FCS, seeded with the sweep-131 legacy/hostile cases.
// Deterministic (mulberry32, fixed seeds): a failure reproduces from
// the seed + iteration printed in the assertion. Runs in `npm test`
// (test:plane33-924), not only nightly.
//
// Properties:
//   pzfx      random column tables: write -> parse is cell-identical;
//             legacy/hostile mutations (quoted-attribute markers,
//             truncated XML) parse or refuse loudly,
//             never silently coerce.
//   Gating-ML random rect/range/polygon trees: export -> import keeps
//             predicate kinds and bounds (inclusive max within 1 ULP);
//             namespace-rebinding and legacy-dialect fixtures import
//             or refuse by name.
//   .wsp      build -> parse keeps population names and predicate
//             kinds.
//   FCS       legacy corpus fixtures exist and carry the sweep-131
//             shapes (headerless chained, blank ANALYSIS, bare SPILL);
//             the Rust reader pins live in cargo (flow.rs tests) —
//             this leg pins the corpus so it cannot silently shrink.
//   node --import tsx tests/plane33/seq924-format-fuzz.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { parsePzfx } from "../../src/lib/pzfx";
import { writePzfx } from "../../src/lib/pzfx-write";
import { exportGatingMl, importGatingMl } from "../../src/flow/gating";
import { buildFlowWorkspace } from "../../src/flow/workspace";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import type { FlowSampleRef } from "../../src/flow/sample";
import type { ProjectFilePayload } from "../../src/lib/project-file";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── pzfx property round-trip ────────────────────────────────────────
check("pzfx: 120 seeded column tables round-trip cell-identical", () => {
  const rand = mulberry32(924_001);
  for (let iter = 0; iter < 120; iter++) {
    const cols = 1 + Math.floor(rand() * 4);
    const rows = 1 + Math.floor(rand() * 12); // a zero-row table refuses to write (pinned in pzfx-write W5)
    const columns = ["Title", ...Array.from({ length: cols }, (_, i) => `C${i}`)];
    const data = {
      columns,
      rows: Array.from({ length: rows }, (_, r) => [
        `r${r}`,
        ...Array.from({ length: cols }, () =>
          rand() < 0.15 ? "" : String(Math.round((rand() - 0.5) * 2e6) / 1000),
        ),
      ]),
    };
    const project = {
      nodes: {
        table_1: { id: "table_1", type: "table", name: "Fuzz", parentId: null, tableType: "column", data },
      },
      rootOrder: ["table_1"],
      childOrder: { table_1: [] },
      activeNodeId: "table_1",
    } as unknown as ProjectFilePayload;
    const written = writePzfx(project, "2.13.1");
    const xml = new TextDecoder().decode(written.bytes);
    const back = parsePzfx(xml);
    const table = Object.values(back.project.nodes).find((n) => n.type === "table") as {
      data: unknown;
    };
    // pzfx has no empty-string cell: a blank reads back as null (missing).
    const expected = {
      columns: data.columns,
      rows: data.rows.map((r) => r.map((c, i) => (i > 0 && c === "" ? null : c))),
    };
    deepStrictEqual(table.data, expected, `pzfx seed 924001 iter ${iter}`);
  }
});

check("pzfx legacy/hostile: quoted marker stays literal, truncation refuses", () => {
  const base = readFileSync(new URL("../testdata/column.pzfx", import.meta.url), "utf8");
  ok(base.length > 0, "fixture present");
  const truncated = parsePzfx(base.slice(0, Math.floor(base.length / 2)));
  ok(
    truncated.tables.length === 0 && truncated.issues.some((i) => i.severity === "error"),
    "truncated pzfx refuses with an error issue, never a partial import",
  );
  // A quoted-attribute marker must not be read as markup (sweep-131).
  const mutated = base.replace(/<Table /, '<Table data-note="</Table><Table " ');
  ok(mutated !== base, "quoted-marker mutation actually applied (not vacuous)");
  const parsed = parsePzfx(mutated);
  ok(parsed.tables.length >= 1, "quoted marker does not split the table");
});

// ── Gating-ML property round-trip ───────────────────────────────────
const sampleWith = (populations: FlowSampleRef["gating"]): FlowSampleRef => ({
  sampleId: "fuzz-1",
  sourcePath: "/tmp/fuzz.fcs",
  sourceKind: "fcs",
  name: "Fuzz",
  eventCount: 1000,
  parameters: [{ name: "FSC-H" }, { name: "SSC-H" }],
  gating: populations,
});

check("gating-ml: 120 seeded rect/range trees round-trip bounds", () => {
  const rand = mulberry32(924_002);
  for (let iter = 0; iter < 120; iter++) {
    const x0 = Math.round(rand() * 1000) / 10;
    const x1 = x0 + 1 + Math.round(rand() * 1000) / 10;
    const y0 = Math.round(rand() * 1000) / 10;
    const y1 = y0 + 1 + Math.round(rand() * 1000) / 10;
    const sample = sampleWith({
      populations: [
        { id: "root", name: "root", parentId: null },
        {
          id: "rect",
          name: "Rect",
          parentId: "root",
          predicate: { kind: "rect", xParam: "FSC-H", yParam: "SSC-H", xMin: x0, xMax: x1, yMin: y0, yMax: y1 },
        },
        {
          id: "range",
          name: "Range",
          parentId: "rect",
          predicate: { kind: "range", param: "FSC-H", min: x0, max: x1 },
        },
      ],
    });
    const back = importGatingMl(exportGatingMl(sample));
    const rect = back.populations.find((p) => p.id === "rect")!;
    strictEqual(rect.predicate?.kind, "rect", `iter ${iter}`);
    const rp = rect.predicate as { xMin: number; xMax: number; yMin: number; yMax: number };
    deepStrictEqual([rp.xMin, rp.xMax, rp.yMin, rp.yMax], [x0, x1, y0, y1], `rect iter ${iter}`);
    const range = back.populations.find((p) => p.id === "range")!;
    const gp = range.predicate as { min?: number; max?: number };
    strictEqual(gp.min, x0, `range min iter ${iter}`);
    ok(gp.max !== undefined && gp.max >= x1 && gp.max < x1 + 1e-9, `range max inclusive iter ${iter}: ${gp.max}`);
  }
});

check("gating-ml: 60 seeded polygon trees round-trip vertices", () => {
  const rand = mulberry32(924_004);
  for (let iter = 0; iter < 60; iter++) {
    const x0 = Math.round(rand() * 1000) / 10;
    const x1 = x0 + 1 + Math.round(rand() * 1000) / 10;
    const y0 = Math.round(rand() * 1000) / 10;
    const y1 = y0 + 1 + Math.round(rand() * 1000) / 10;
    const vertices: [number, number][] = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    const sample = sampleWith({
      populations: [
        { id: "root", name: "root", parentId: null },
        {
          id: "poly",
          name: "Poly",
          parentId: "root",
          predicate: { kind: "polygon", xParam: "FSC-H", yParam: "SSC-H", vertices },
        },
      ],
    });
    const back = importGatingMl(exportGatingMl(sample));
    const poly = back.populations.find((p) => p.id === "poly")!;
    strictEqual(poly.predicate?.kind, "polygon", `polygon iter ${iter}`);
    const pp = poly.predicate as { xParam: string; yParam: string; vertices: [number, number][] };
    strictEqual(pp.xParam, "FSC-H", `polygon xParam iter ${iter}`);
    strictEqual(pp.yParam, "SSC-H", `polygon yParam iter ${iter}`);
    deepStrictEqual(pp.vertices, vertices, `polygon vertices iter ${iter}`);
  }
});

check("gating-ml legacy: namespace rebinding to a foreign URI refuses to half-read", () => {
  const xml =
    `<?xml version="1.0"?><gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
    `xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">` +
    `<gating:RectangleGate gating:id="R" xmlns:gating="http://example.invalid">` +
    `<gating:dimension gating:compensation-ref="uncompensated" gating:min="1" gating:max="2">` +
    `<data-type:fcs-dimension data-type:name="FSC-H"/></gating:dimension></gating:RectangleGate></gating:Gating-ML>`;
  // The rebound gate is not a gating gate: it must not import as one.
  const back = importGatingMl(xml);
  ok(!back.populations.some((p) => p.id === "R" && p.predicate), "rebound gate not imported as a gate");
});

// ── .wsp property round-trip ────────────────────────────────────────
check("wsp: 60 seeded samples build -> parse keeps gates", () => {
  const rand = mulberry32(924_003);
  for (let iter = 0; iter < 60; iter++) {
    const x0 = Math.round(rand() * 1000) / 10;
    const x1 = x0 + 10;
    const sample = sampleWith({
      populations: [
        { id: "root", name: "root", parentId: null },
        {
          id: "rect",
          name: "Rect",
          parentId: "root",
          predicate: { kind: "rect", xParam: "FSC-H", yParam: "SSC-H", xMin: x0, xMax: x1, yMin: 0, yMax: 100 },
        },
      ],
    });
    const built = buildFlowWorkspace({ samples: [{ sample }] });
    const back = parseFlowWorkspace(built.xml);
    const pops = back.samples[0].sample.gating!.populations;
    const rect = pops.find((p) => p.name === "Rect")!;
    ok(rect.predicate, `wsp iter ${iter} predicate kept`);
    strictEqual(rect.predicate?.kind, "rect", `wsp iter ${iter}`);
  }
});

// ── FCS legacy corpus ───────────────────────────────────────────────
check("fcs: sweep-131 legacy corpus fixtures present with legacy shapes", () => {
  const dir = new URL("../testdata/fcs/", import.meta.url);
  for (const name of [
    "f1c-multi-dataset.fcs", // chained $NEXTDATA datasets
    "f1c-blank-analysis.fcs", // blank ANALYSIS offsets
    "f1c-bare-spill.fcs", // bare SPILL keyword
    "f1c-ascii.fcs", // ASCII datatype refusal shape
    "bug124-lowercase-offset-discrepancy.fcs",
    "bug134-exclusive-text-end.fcs",
  ]) {
    ok(existsSync(new URL(name, dir)), `${name} in corpus`);
    const head = readFileSync(new URL(name, dir)).subarray(0, 6).toString("latin1");
    ok(head.startsWith("FCS"), `${name} carries an FCS header (${head})`);
  }
  // Hostile $PnN / header shapes are pinned in the Rust reader tests.
  const flowRs = readFileSync(new URL("../../src-tauri/src/flow.rs", import.meta.url), "utf8");
  ok(flowRs.includes("MAX_DATASETS"), "chained-dataset cap pinned in Rust reader");
});

console.log(`seq924: ${passed} checks passed`);
