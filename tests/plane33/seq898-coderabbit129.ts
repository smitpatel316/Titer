/// <reference types="node" />
// Plane seq 898: disposition of the 6 CodeRabbit Low findings from PR #129
// (Low #198-#203), re-audited against main fd4c2e1f (2.13.1).
//   #198 zeroing only over finite events — already fixed in flow.rs
//        (comment + Rust pin); source-pinned here, behaviour in cargo.
//   #199 decode character references in one pass — already fixed in both
//        gating.ts and wsp-reader.ts; behaviour-pinned below.
//   #200 accept valid XML names before token continuity — STILL OPEN at
//        fd4c2e1f: the Gating-ML tokenizer's ASCII-only name pattern
//        refused valid Unicode element/attribute names. Fixed here;
//        these pins FAIL on the base.
//   #201 preserve inclusive maxima expanding rectangles — already fixed
//        (nextUp widening in gating.ts); behaviour-pinned below.
//   #202 boolean dependencies without recursion — already fixed
//        (iterative DFS in wsp-reader.ts, deep-chain pin in
//        tests/plane12/d.ts); source-pinned here.
//   #203 sweep127 pins outside the regression suite — already fixed:
//        `test:sweep127` is in the `npm test` chain; pinned below.
//   node --import tsx tests/plane33/seq898-coderabbit129.ts
import { ok, strictEqual, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { importGatingMl } from "../../src/flow/gating";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const HEAD =
  `<?xml version="1.0" encoding="UTF-8"?>\n<gating:Gating-ML ` +
  `xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
  `xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">`;
const TAIL = `</gating:Gating-ML>`;
const dim = (name: string, attrs: string) =>
  `<gating:dimension gating:compensation-ref="uncompensated" ${attrs}><data-type:fcs-dimension data-type:name="${name}"/></gating:dimension>`;

check("#198: flow.rs zeroing check is over finite candidates, Rust pin present", () => {
  const flow = read("src-tauri/src/flow.rs");
  ok(flow.includes("Low #198: the zeroing half checks only the candidates paired"), "fix comment");
  ok(flow.includes("zeroing gain must not apply beside"), "rust pin present");
});

check("#199: character references decode in one pass (Gating-ML + .wsp)", () => {
  // &#x26; is "&": one pass yields the literal text &#65;, never "A".
  const g = importGatingMl(
    HEAD +
      `<gating:RectangleGate gating:id="R" gating:name="&#x26;#65;">${dim("FSC-H", 'gating:min="1" gating:max="2"')}</gating:RectangleGate>` +
      TAIL,
  );
  strictEqual(g.populations.find((p) => p.id === "R")?.name, "&#65;");
  const w = parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri="file:/tmp/a.fcs"/>` +
      `<SampleNode name="S1" count="1"><Subpopulations><Population name="&#x26;#65;"/></Subpopulations></SampleNode>` +
      `<Keywords><Keyword name="$P1N" value="CD4"/></Keywords></Sample></SampleList></Workspace>`,
  );
  ok(
    w.samples[0].sample.gating!.populations.some((p) => p.name === "&#65;"),
    "wsp name decoded once",
  );
});

check("#200: valid Unicode XML element/attribute names import", () => {
  const g = importGatingMl(
    HEAD +
      `<données café="oui">notes</données>` +
      `<gating:RectangleGate gating:id="R" gating:name="café" café="1">${dim("FSC-H", 'gating:min="1" gating:max="2"')}</gating:RectangleGate>` +
      TAIL,
  );
  strictEqual(g.populations.find((p) => p.id === "R")?.name, "café");
});

check("#200: invalid XML names still refuse, never half-read", () => {
  throws(
    () =>
      importGatingMl(
        HEAD +
          `<gating:RectangleGate gating:id="R" 1x="v">${dim("FSC-H", 'gating:min="1"')}</gating:RectangleGate>` +
          TAIL,
      ),
    /Malformed XML/,
  );
  throws(() => importGatingMl(HEAD + `<1bad/>` + TAIL), /Malformed XML/);
});

check("#201: open-rectangle expansion keeps the inclusive max (one ULP up)", () => {
  const g = importGatingMl(
    HEAD +
      `<gating:RectangleGate gating:id="Open">` +
      dim("FSC-H", 'gating:min="10" gating:max="20"') +
      dim("SSC-H", 'gating:min="5"') +
      `</gating:RectangleGate>` +
      TAIL,
  );
  const main = g.populations.find((p) => p.id === "Open")!;
  strictEqual(main.predicate?.kind, "boolean");
  const ids = (main.predicate as { populationIds: string[] }).populationIds;
  const operands = ids.map((id) => g.populations.find((p) => p.id === id)!);
  const x = operands.find((o) => o.predicate?.kind === "range" && o.predicate.param === "FSC-H")!;
  const max = (x.predicate as { max?: number }).max!;
  ok(max > 20 && max < 20.00000000001, `inclusive max 20 widened one ULP, got ${max}`);
});

check("#202: .wsp boolean cycle walk is iterative, deep-chain pin in suite", () => {
  const wsp = read("src/flow/wsp-reader.ts");
  ok(wsp.includes("Iterative form of the recursive DFS"), "iterative walk");
  ok(read("tests/plane12/d.ts").includes("NotNode"), "deep-chain pin exists");
});

check("#203: sweep127 pins run in the normal regression suite", () => {
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  ok(pkg.scripts.test.includes("test:sweep127"), "npm test includes sweep127");
  ok(pkg.scripts["test:sweep127"].includes("tests/sweep127/flow-gate-import.ts"));
});

console.log(`seq898: ${passed} checks passed`);
