/// <reference types="node" />
// Sweep-131 lane E pins (flow/plugins): legacy-convention Gating-ML
// export conversion, fluor-alias collision, synthetic-id reservation
// from the custom_info tree, non-finite matrix inverse, namespace
// rebinding unbind, hostile $PnN index, .wsp log base/floor
// round-trip, bounded-transform refusal + convention on the Rust
// wire, and the host-fetch hop deadline race. Standalone:
//   node --import tsx tests/sweep131/flow.ts
import { ok, strictEqual, throws, rejects } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { exportGatingMl, importGatingMl } from "../../src/flow/gating";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { buildFlowWorkspace } from "../../src/flow/workspace";
import {
  applyFlowTransform,
  applyTransformValue,
  invertTransformValue,
  resolveTransform,
} from "../../src/flow/transforms";
import { createInvokeFetchHopTransport } from "../../src/plugins/host-fetch";
import type { FlowSampleRef } from "../../src/flow/sample";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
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

// ── 1. applyFlowTransform: convention on the wire, bounded refused
await pin("bounded transform refused before the Rust command (bounds unread there)", async () => {
  await rejects(
    applyFlowTransform("s1", "CD4", {
      parameter: "CD4",
      kind: "linear",
      params: { T: 100, A: 0, convention: 2, boundMax: 1 },
    }),
    /output bounds/,
  );
});
await pin("applyFlowTransform sends convention: resolved.convention", () => {
  const src = readFileSync(new URL("../../src/flow/transforms.ts", import.meta.url), "utf8");
  ok(src.includes("convention: resolved.convention"), "convention must ride to flow_apply_transform");
  ok(!src.includes("boundMin: resolved.boundMin"), "unread bounds must not be sent as if applied");
});

// ── 2. Legacy convention bounds convert to current space on export
await pin("legacy logicle gate bounds export in current convention space", () => {
  const legacy = resolveTransform("logicle", { T: 262144, W: 0.5, M: 4.5, A: 0, convention: 1 });
  const current = resolveTransform("logicle", { T: 262144, W: 0.5, M: 4.5, A: 0, convention: 2 });
  const expectedMin = applyTransformValue(current, invertTransformValue(legacy, -0.85));
  ok(!near(expectedMin, -0.85, 1e-6), "fixture must actually move under conversion");
  const xml = exportGatingMl(
    sample({
      // No convention on the persisted ref = legacy (pre-reflection).
      transforms: [{ parameter: "CD4", kind: "logicle", params: { T: 262144, W: 0.5, M: 4.5, A: 0 } }],
      gating: {
        populations: [
          root,
          { id: "g1", name: "Low", parentId: "root", predicate: { kind: "range", param: "CD4", min: -0.85, max: 0.5 } },
          {
            id: "g2",
            name: "Poly",
            parentId: "root",
            predicate: { kind: "polygon", xParam: "CD4", yParam: "CD8", vertices: [[-0.85, 0], [0.5, 0], [0.5, 0.5]] },
          },
        ],
      },
    }),
  );
  const min = Number(/gating:min="([^"]+)"/.exec(xml)![1]);
  ok(near(min, expectedMin), `exported min ${min} must be current-space ${expectedMin}, not legacy -0.85`);
  ok(!xml.includes('data-type:value="-0.85"'), "polygon vertex must convert too");
  const back = importGatingMl(xml);
  const g1 = back.populations.find((p) => p.id === "g1")!;
  ok(g1.predicate?.kind === "range" && near(g1.predicate.min!, expectedMin), "re-import keeps the converted bound");
  strictEqual(back.transforms[0].params.convention, 2, "re-import stamps current convention");
});

// ── 8. Fluor alias uniquified against all parameter names
await pin("fluor alias does not collide with a non-detector parameter", () => {
  const xml = exportGatingMl(
    sample({
      parameters: [{ name: "FL1" }, { name: "FL1_fluor" }, { name: "CD8" }],
      compensation: { fluorochromes: ["FL1"], spillover: [[1]], source: "manual", applied: true },
      gating: {
        populations: [
          root,
          { id: "g1", name: "Pos", parentId: "root", predicate: { kind: "range", param: "FL1", min: 0.1 } },
        ],
      },
    }),
  );
  ok(xml.includes('data-type:name="FL1_fluor_"'), `alias must uniquify past FL1_fluor:\n${xml}`);
  const back = importGatingMl(xml);
  const g1 = back.populations.find((p) => p.id === "g1")!;
  ok(g1.predicate?.kind === "range" && g1.predicate.param === "FL1", "gate reads back on FL1");
});

// ── 3. Synthetic-id reservation reads the custom_info tree placement
await pin("synthetic ids reserve custom_info tree population ids", () => {
  const xml =
    `<gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
    `xmlns:transforms="http://www.isac-net.org/std/Gating-ML/v2.0/transformations" ` +
    `xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes" xmlns:titer="https://titer.example/flow">` +
    `<gating:RectangleGate gating:id="a">` +
    `<gating:dimension gating:compensation-ref="uncompensated" gating:min="0.1"><data-type:fcs-dimension data-type:name="CD4"/></gating:dimension>` +
    `<gating:dimension gating:compensation-ref="uncompensated" gating:min="0.2"><data-type:fcs-dimension data-type:name="CD8"/></gating:dimension>` +
    `</gating:RectangleGate>` +
    `<data-type:custom_info><titer:tree>` +
    `<titer:population titer:id="a__dim1" titer:name="TreeOnly" titer:parentId=""/>` +
    `</titer:tree></data-type:custom_info></gating:Gating-ML>`;
  const back = importGatingMl(xml);
  const ids = back.populations.map((p) => p.id);
  strictEqual(new Set(ids).size, ids.length, `ids must be unique: ${ids.join(",")}`);
  const treeOnly = back.populations.find((p) => p.id === "a__dim1")!;
  strictEqual(treeOnly.name, "TreeOnly");
  strictEqual(treeOnly.predicate, undefined, "tree population must not absorb the synthetic operand");
});

// ── 5. Non-finite inverse refused
await pin("matrix inverting to non-finite coefficients is refused", () => {
  const xml =
    `<gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
    `xmlns:transforms="http://www.isac-net.org/std/Gating-ML/v2.0/transformations" ` +
    `xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">` +
    `<transforms:spectrumMatrix transforms:id="M" transforms:matrix-inverted-already="true">` +
    `<transforms:fluorochromes><data-type:fcs-dimension data-type:name="FL1_fluor"/></transforms:fluorochromes>` +
    `<transforms:detectors><data-type:fcs-dimension data-type:name="FL1"/></transforms:detectors>` +
    `<transforms:spectrum><transforms:coefficient transforms:value="5e-324"/></transforms:spectrum>` +
    `</transforms:spectrumMatrix></gating:Gating-ML>`;
  throws(() => importGatingMl(xml), /non-finite/);
});

// ── 6. Namespace rebinding unbinds the canonical prefix
await pin("rebinding a prefix to a foreign URI unbinds it for the subtree", () => {
  const xml =
    `<gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
    `xmlns:g="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
    `xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">` +
    `<g:RectangleGate g:id="real">` +
    `<g:dimension g:compensation-ref="uncompensated" g:min="0.1"><data-type:fcs-dimension data-type:name="CD4"/></g:dimension>` +
    `</g:RectangleGate>` +
    `<wrap xmlns:g="http://example.invalid">` +
    `<g:RectangleGate g:id="foreign">` +
    `<g:dimension g:compensation-ref="uncompensated" g:min="0.1"><data-type:fcs-dimension data-type:name="CD4"/></g:dimension>` +
    `</g:RectangleGate></wrap></gating:Gating-ML>`;
  const back = importGatingMl(xml);
  strictEqual(back.populations.length, 1, "only the canonically-bound gate imports");
  strictEqual(back.populations[0].id, "real");
});

// ── 4. Hostile $PnN index does not spin the parameter walk
await pin("hostile $P1000000000N parses from present keys only", () => {
  const xml =
    `<Workspace><SampleList><Sample><DataSet uri="file:/tmp/a.fcs"/>` +
    `<SampleNode name="S1"><Subpopulations/></SampleNode>` +
    `<Keywords><Keyword name="$P1N" value="CD4"/><Keyword name="$P1000000000N" value="Far"/>` +
    `<Keyword name="$TOT" value="100"/></Keywords></Sample></SampleList></Workspace>`;
  const started = Date.now();
  const r = parseFlowWorkspace(xml);
  ok(Date.now() - started < 2000, "parameter walk must not count to a billion");
  strictEqual(r.samples[0].sample.parameters.map((p) => p.name).join(","), "CD4,Far");
  const bounded = parseFlowWorkspace(xml.replace("$TOT", "$PAR\" value=\"1\"/><Keyword name=\"$TOT"));
  strictEqual(bounded.samples[0].sample.parameters.map((p) => p.name).join(","), "CD4", "$PAR still bounds");
});

// ── 7. .wsp log base/floor round-trip
await pin("wsp log export writes titer:base/floor and reads them back", () => {
  const { xml } = buildFlowWorkspace({
    samples: [
      {
        sample: sample({
          parameters: [{ name: "CD4" }],
          transforms: [
            { parameter: "CD4", kind: "log", params: { T: 262144, M: 4.5, base: 2, floor: -0.25, convention: 2 } },
          ],
          gating: { populations: [root] },
        }),
      },
    ],
  });
  ok(xml.includes('titer:base="2"'), `base must be written:\n${xml}`);
  ok(xml.includes('titer:floor="-0.25"'), "floor must be written");
  const back = parseFlowWorkspace(xml);
  const t = back.samples[0].sample.transforms!.find((x) => x.parameter === "CD4")!;
  strictEqual(t.kind, "log");
  strictEqual(t.params.base, 2);
  strictEqual(t.params.floor, -0.25);
  ok(near(t.params.T!, 262144, 1e-9), `T round-trips under base 2 (got ${t.params.T})`);
});

// ── 9. Hop deadline races a hung invoke
await pin("host-fetch hop invoke is raced against its deadline", async () => {
  const hung = createInvokeFetchHopTransport(() => new Promise(() => undefined));
  const started = Date.now();
  await rejects(
    hung({ url: "https://example.invalid/", method: "GET", headers: {}, timeoutMs: 25 }),
    (err: Error) => err.name === "AbortError" && /timed out/.test(err.message),
  );
  ok(Date.now() - started < 2000, "deadline must fire promptly");
  const fast = createInvokeFetchHopTransport(async () => ({ status: 200, bodyBase64: "" }));
  strictEqual((await fast({ url: "https://example.invalid/", method: "GET", headers: {}, timeoutMs: 1000 })).status, 200);
});

console.log(`sweep131/flow: ${passed} pins passed`);
