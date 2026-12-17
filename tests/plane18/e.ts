/// <reference types="node" />
// Lane E (plane18/cr-flow) — Round 18 CodeRabbit flow/files/import-export
// burn-down, fuzz-hunt round. Base: origin/main 31fd7ca8 (2.6.3 build 76).
// Standalone: node --import tsx tests/plane18/e.ts
// FIX pins FAIL on base, PASS on head. CONTROL pins pass on both.
// test:plane18 wiring is deferred to Atlas at drain (shared
// tests/checks.ts is never edited from a lane branch).
//
// Items (the two ideations #281 left open; the #216 flow/files cluster
// itself was re-derived exhausted in Round 17 Lane C #281, cited not
// duplicated, as are frozen #262/#268/#276 clusters):
//  E1 unreferenced Gating-ML transformation definitions dropped silently
//     on import — now named in the import's warnings.
//  E2 unreferenced Gating-ML compensation matrix definitions dropped
//     silently on import — now named likewise.
//  E3 duplicate .wsp Keyword entries (after the reader's trim+uppercase
//     normalisation) last-won silently — now warned by name, last kept.
import { ok, strictEqual } from "node:assert/strict";
import { exportGatingMl, importGatingMl } from "../../src/flow/gating";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { buildFlowWorkspace } from "../../src/flow/workspace";
import type { FlowSampleRef } from "../../src/flow/sample";

let passed = 0;
let failed = 0;
function pin(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`ok ${passed + failed} - ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${passed + failed} - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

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
const logicle = { T: 262144, W: 0.5, M: 4.5, A: 0 };

// ── E1: gateless parameter's transform definition is named, not dropped
pin("E1 FIX unreferenced transformation definition warns by name", () => {
  const xml = exportGatingMl(
    sample({
      transforms: [
        { parameter: "CD4", kind: "logicle", params: logicle },
        // A distinct CD8 transform: identical params dedupe to one
        // shared definition id on export, which CD4's gate references.
        { parameter: "CD8", kind: "logicle", params: { ...logicle, M: 5 } },
      ],
      gating: {
        populations: [
          root,
          { id: "g1", name: "CD4+", parentId: "root", predicate: { kind: "range", param: "CD4", min: 0.2, max: 0.8 } },
        ],
      },
    }),
  );
  const back = importGatingMl(xml);
  strictEqual(back.transforms.map((t) => t.parameter).join(","), "CD4");
  strictEqual(back.warnings.length, 1);
  ok(/references it — not imported/.test(back.warnings[0]), back.warnings[0]);
  ok(/Titer_logicle/.test(back.warnings[0]), back.warnings[0]);
});

pin("E1 CONTROL fully-referenced transforms import with no warnings", () => {
  const xml = exportGatingMl(
    sample({
      transforms: [
        { parameter: "CD4", kind: "logicle", params: logicle },
        { parameter: "CD8", kind: "logicle", params: logicle },
      ],
      gating: {
        populations: [
          root,
          {
            id: "g1", name: "Both", parentId: "root",
            predicate: { kind: "rect", xParam: "CD4", yParam: "CD8", xMin: 0.1, xMax: 0.9, yMin: 0.2, yMax: 0.8 },
          },
        ],
      },
    }),
  );
  const back = importGatingMl(xml);
  strictEqual(back.transforms.map((t) => t.parameter).sort().join(","), "CD4,CD8");
  strictEqual((back.warnings ?? []).length, 0);
});

// ── E2: unreferenced spectrum matrix is named, not dropped
pin("E2 FIX unreferenced compensation matrix warns by name", () => {
  const xml = exportGatingMl(
    sample({
      compensation: { fluorochromes: ["FL1"], spillover: [[1]], source: "manual", applied: true },
      gating: {
        populations: [
          root,
          { id: "g1", name: "CD4+", parentId: "root", predicate: { kind: "range", param: "CD4", min: 0.2, max: 0.8 } },
        ],
      },
    }),
  );
  ok(xml.includes("TiterCompensation"), "export must carry the matrix definition");
  const back = importGatingMl(xml);
  strictEqual(back.compensation.kind, "uncompensated");
  ok(
    back.warnings.some((w) => /Compensation matrix "TiterCompensation" is defined but no gate dimension references it/.test(w)),
    back.warnings.join(" | "),
  );
});

pin("E2 CONTROL referenced matrix imports with no matrix warning", () => {
  const xml = exportGatingMl(
    sample({
      parameters: [{ name: "FL1" }],
      compensation: { fluorochromes: ["FL1"], spillover: [[2]], source: "manual", applied: true },
      gating: {
        populations: [
          root,
          { id: "g1", name: "FL1+", parentId: "root", predicate: { kind: "range", param: "FL1", min: 0.2, max: 0.8 } },
        ],
      },
    }),
  );
  const back = importGatingMl(xml);
  strictEqual(back.compensation.kind, "matrix");
  strictEqual((back.warnings ?? []).length, 0);
});

// ── E3: duplicate .wsp keywords warn by name, last value kept
const wspHead =
  `<Workspace><SampleList><Sample><DataSet uri="file:/tmp/a.fcs"/>` +
  `<SampleNode name="S1"><Subpopulations/></SampleNode><Keywords>`;
const wspTail = `</Keywords></Sample></SampleList></Workspace>`;

pin("E3 FIX duplicate $P1N keyword warns and keeps the last value", () => {
  const r = parseFlowWorkspace(
    wspHead +
      `<Keyword name="$PAR" value="2"/><Keyword name="$P1N" value="CD4"/>` +
      `<Keyword name="$P1N" value="EVIL"/><Keyword name="$P2N" value="CD8"/><Keyword name="$TOT" value="5"/>` +
      wspTail,
  );
  strictEqual(r.samples[0].sample.parameters.map((p) => p.name).join(","), "EVIL,CD8");
  ok(r.warnings.some((w) => /duplicate Keyword "\$P1N" — the later value "EVIL" replaces the earlier one/.test(w)), r.warnings.join(" | "));
});

pin("E3 FIX duplicate detection sees case/space spellings of one key", () => {
  const r = parseFlowWorkspace(
    wspHead +
      `<Keyword name="$P1N" value="CD4"/><Keyword name="$p1n" value="EVIL"/>` +
      `<Keyword name=" $P1N " value="EVIL2"/><Keyword name="$TOT" value="5"/>` +
      wspTail,
  );
  strictEqual(r.samples[0].sample.parameters.map((p) => p.name).join(","), "EVIL2");
  strictEqual(r.warnings.filter((w) => w.includes('duplicate Keyword "$P1N"')).length, 2);
});

pin("E3 CONTROL distinct keywords import with no duplicate warning", () => {
  const r = parseFlowWorkspace(
    wspHead +
      `<Keyword name="$PAR" value="2"/><Keyword name="$P1N" value="CD4"/>` +
      `<Keyword name="$P2N" value="CD8"/><Keyword name="$TOT" value="5"/>` +
      wspTail,
  );
  strictEqual(r.samples[0].sample.parameters.map((p) => p.name).join(","), "CD4,CD8");
  ok(!r.warnings.some((w) => w.includes("duplicate Keyword")), r.warnings.join(" | "));
});

pin("E3 CONTROL Titer's own .wsp export re-reads with no duplicate warning", () => {
  const { xml } = buildFlowWorkspace({
    samples: [
      {
        sample: sample({
          gating: {
            populations: [
              root,
              { id: "g1", name: "CD4+", parentId: "root", predicate: { kind: "range", param: "CD4", min: 0.2, max: 0.8 } },
            ],
          },
        }),
      },
    ],
  });
  const r = parseFlowWorkspace(xml);
  ok(!r.warnings.some((w) => w.includes("duplicate Keyword")), r.warnings.join(" | "));
});

console.log(`plane18/e: ${passed} passed / ${failed} failed`);
if (failed > 0) process.exit(1);
