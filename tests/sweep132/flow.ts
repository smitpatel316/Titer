/// <reference types="node" />
// Sweep-132 lane pins (flow/plugins/wiring): density span-overflow
// bin placement, wsp $P01N/$P1N duplicate parameter, Gating-ML
// canonicalisation duplicate attributes, hyperlog tiny-W coefficient
// collapse (TS + Rust mirror), and wsp log-offset underflow on write.
// Standalone:
//   node --import tsx tests/sweep132/flow.ts
import { ok, strictEqual, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bin2D, binCenters, histogram1D, linearEdges, pointDensities } from "../../src/flow/density";
import { importGatingMl } from "../../src/flow/gating";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { buildFlowWorkspace } from "../../src/flow/workspace";
import {
  applyTransformValue,
  invertTransformValue,
  resolveTransform,
} from "../../src/flow/transforms";
import type { FlowSampleRef } from "../../src/flow/sample";

let passed = 0;
function pin(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

const sample = (over: Partial<FlowSampleRef>): FlowSampleRef => ({
  sampleId: "s1",
  sourcePath: "/tmp/a.fcs",
  sourceKind: "fcs",
  name: "S1",
  eventCount: 100,
  parameters: [{ name: "CD4" }, { name: "CD8" }],
  ...over,
});
const root = { id: "root", name: "All", parentId: null };

// ── 1. Density: span-overflow range still places events by position
pin("bin2D over [-1e308, 1e308] places the midpoint in the middle bin", () => {
  const r = bin2D(
    new Float32Array([0, 1e30, -1e30]),
    new Float32Array([0, 0, 0]),
    8,
    8,
    [-1e308, 1e308],
    [-1, 1],
  );
  strictEqual(r.total, 3);
  strictEqual(
    r.counts.flat().reduce((s, c) => s + c, 0),
    r.total,
    "total == sum of counts",
  );
  // y=0 is the middle row; x=0 and x=1e30 sit just right of centre
  // (bin 4), x=-1e30 just left of it (bin 3) — not all in bin 0.
  strictEqual(r.counts[4][4], 2, "midpoint events land in the middle bin");
  strictEqual(r.counts[4][3], 1, "just-left-of-centre event lands in bin 3");
  strictEqual(r.counts[4][0], 0, "no collapse to bin 0");
});
pin("histogram1D over [-1e308, 1e308] places the midpoint in the middle bin", () => {
  const r = histogram1D(new Float32Array([0]), 8, [-1e308, 1e308]);
  strictEqual(r.total, 1);
  strictEqual(r.counts[4], 1, "midpoint lands in bin 4");
  strictEqual(r.counts.reduce((s, c) => s + c, 0), r.total, "total == sum of counts");
});
pin("binCenters stay finite for edges near 1e308", () => {
  const centers = binCenters(linearEdges(-1e308, 1e308, 8));
  strictEqual(centers.length, 8);
  ok(centers.every((c) => Number.isFinite(c)), `centers must be finite: ${centers.join(",")}`);
  ok(centers[7] > 0 && centers[0] < 0, "outer centers keep their sign");
});
pin("pointDensities over a span-overflow range interpolates at the midpoint", () => {
  const smoothed = [[0, 0, 0, 0, 1, 0, 0, 0]];
  const out = pointDensities(
    new Float32Array([0]),
    new Float32Array([0]),
    smoothed,
    linearEdges(-1e308, 1e308, 8),
    [-1, 1],
  );
  // fx = 3.5: halfway between the empty bin 3 and the peak bin 4.
  ok(near(out[0], 0.5), `midpoint density must interpolate to 0.5 (got ${out[0]})`);
});
pin("CONTROL ordinary histogram placement is unchanged", () => {
  const r = histogram1D(new Float32Array([0, 0.5, 1]), 8, [0, 1]);
  strictEqual(r.counts[0], 1);
  strictEqual(r.counts[4], 1);
  strictEqual(r.counts[7], 1, "the top endpoint clamps into the last bin");
  strictEqual(r.total, 3);
});

// ── 2. wsp reader: $P01N + $P1N is one parameter, not two
pin("wsp $P1N + $P01N yields a single parameter", () => {
  const xml =
    `<Workspace><SampleList><Sample><DataSet uri="file:/tmp/a.fcs"/>` +
    `<SampleNode name="S1"><Subpopulations/></SampleNode>` +
    `<Keywords><Keyword name="$PAR" value="2"/>` +
    `<Keyword name="$P1N" value="CD4"/><Keyword name="$P01N" value="CD4"/>` +
    `<Keyword name="$P2N" value="CD8"/><Keyword name="$TOT" value="100"/>` +
    `</Keywords></Sample></SampleList></Workspace>`;
  const r = parseFlowWorkspace(xml);
  strictEqual(r.samples[0].sample.parameters.map((p) => p.name).join(","), "CD4,CD8");
});

// ── 3. Gating-ML: canonicalisation must not last-wins duplicate attrs
const gatingXml = (gateAttrs: string) =>
  `<gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
  `xmlns:g="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
  `xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">` +
  `<gating:RectangleGate ${gateAttrs}>` +
  `<gating:dimension gating:compensation-ref="uncompensated" gating:min="0.1">` +
  `<data-type:fcs-dimension data-type:name="CD4"/></gating:dimension>` +
  `</gating:RectangleGate></gating:Gating-ML>`;
pin("two prefixes bound to one URI with the same local attribute are refused", () => {
  throws(() => importGatingMl(gatingXml(`gating:id="a" g:id="b"`)), /Duplicate attribute "gating:id"/);
});
pin("CONTROL a single alias prefix still imports", () => {
  const back = importGatingMl(gatingXml(`g:id="b"`));
  strictEqual(back.populations.length, 1);
  strictEqual(back.populations[0].id, "b");
});

// ── 4. Hyperlog tiny W: refused, not NaN for every event
pin("hyperlog W=1e-320 is refused by name", () => {
  throws(() => resolveTransform("hyperlog", { W: 1e-320 }), /W/);
});
pin("CONTROL hyperlog W=1e-300 resolves and round-trips", () => {
  const t = resolveTransform("hyperlog", { W: 1e-300 });
  ok(near(applyTransformValue(t, 262144), 1), "T still maps to display 1");
  ok(
    near(invertTransformValue(t, applyTransformValue(t, 1000)), 1000),
    "1000 round-trips through the tiny-W hyperlog",
  );
});
pin("Rust mirror carries the tiny-W guard and its cargo pin", () => {
  const src = readFileSync(new URL("../../src-tauri/src/flow_transform.rs", import.meta.url), "utf8");
  ok(src.includes("sweep132_hyperlog_tiny_w_rejected"), "cargo pin must exist");
  ok(src.includes("Hyperlog parameters collapse in the coefficient solve"), "Rust guard mirrors TS");
});

// ── 5. wsp log offset underflow: omit with a warning, never offset="0"
pin("log M=400 export warns and omits instead of writing offset=0", () => {
  const { xml, warnings } = buildFlowWorkspace({
    samples: [
      {
        sample: sample({
          parameters: [{ name: "CD4" }],
          transforms: [
            { parameter: "CD4", kind: "log", params: { T: 1e6, M: 400, base: 10, convention: 2 } },
          ],
          gating: { populations: [root] },
        }),
      },
    ],
  });
  ok(!xml.includes('transforms:offset="0"'), "underflowed offset must not be written");
  ok(!xml.includes("transforms:log"), "the unrepresentable declaration is omitted");
  ok(
    warnings.some((w) => /offset/.test(w)),
    `omission must warn (got: ${warnings.join(" | ") || "no warnings"})`,
  );
});
pin("CONTROL ordinary log export still writes its declaration without an offset warning", () => {
  const { xml, warnings } = buildFlowWorkspace({
    samples: [
      {
        sample: sample({
          parameters: [{ name: "CD4" }],
          transforms: [
            { parameter: "CD4", kind: "log", params: { T: 262144, M: 4.5, convention: 2 } },
          ],
          gating: { populations: [root] },
        }),
      },
    ],
  });
  ok(xml.includes("transforms:log"), "ordinary log declaration is written");
  ok(!warnings.some((w) => /offset/.test(w)), "no offset warning for a representable log");
});

console.log(`sweep132/flow: ${passed} pins passed`);
