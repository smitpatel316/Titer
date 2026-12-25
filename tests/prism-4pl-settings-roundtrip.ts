/// <reference types="node" />
// Variable-slope 4PL settings round-trip through .prism (Dec 25,
// 2026 Mac session: "nonlinear 4PL writer/import loses
// variable-slope settings"). The writer emitted constraints: {}
// unconditionally, handleReplicatesAs INDIVIDUAL and a disabled fit
// range, so a fixed HillSlope / bounds / replicates-as-means /
// X-range analysis came back from Prism (or Titer's own importer)
// with every setting gone. The importer already read CONST /
// GREATER / LESS constraints, AVERAGE replicates and the range;
// the writer now emits them.
//
// Run: node --import tsx tests/prism-4pl-settings-roundtrip.ts
import { convertPrism } from "../src/lib/prism";
import { writePrism } from "../src/lib/prism-write";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) { pass++; console.log(`ok   ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${detail}`); }
};
const eq = (name: string, got: unknown, want: unknown) =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `(got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`);

const project = {
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Dose",
      parentId: null,
      tableType: "xy",
      data: {
        columns: ["Title", "X", "Y1"],
        rows: [
          [null, "0", "0.05"], [null, "0.1", "0.1"], [null, "1", "0.8"],
          [null, "3", "1.3"], [null, "10", "2.0"], [null, "100", "2.45"],
        ],
      },
    },
    a1: {
      id: "a1",
      type: "analysis",
      name: "4PL fit",
      parentId: "t1",
      analysisType: "nonlinear-regression",
      analysisParams: {
        model: "sigmoidal-4pl-x",
        y: "Y1",
        fixed: { HillSlope: 1.1, Bottom: 0 },
        bounds: { Top: [null, 3], EC50: [0.01, null] },
        replicates: "means",
        fitXMin: 0.1,
        fitXMax: 100,
      },
    },
  },
  rootOrder: ["t1"],
  childOrder: { t1: ["a1"] },
  activeNodeId: "t1",
};

const written = await writePrism(project as never, "2.19.0");
const back = await convertPrism(written.bytes, "round-trip.prism");
const analysis = Object.values(back.project.nodes).find((n) => n.type === "analysis");
check("analysis survives the round trip", !!analysis, JSON.stringify(back.report));
const params = (analysis?.analysisParams ?? {}) as Record<string, unknown>;
eq("model round-trips", params.model, "sigmoidal-4pl-x");
eq("fixed HillSlope + Bottom round-trip", params.fixed, { HillSlope: 1.1, Bottom: 0 });
eq("one-sided bounds round-trip (EC50 via IC50 constraint)", params.bounds, { Top: [null, 3], EC50: [0.01, null] });
eq("replicates-as-means round-trips", params.replicates, "means");
eq("fit X-range round-trips", [params.fitXMin, params.fitXMax], [0.1, 100]);
check(
  "no warning claims the carried settings were dropped",
  !written.report.issues.some((i) => /fixed parameters|fit-replicates|fit X-range/.test(i.message)),
  JSON.stringify(written.report.issues),
);

console.log(`\nprism-4pl-settings-roundtrip: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
