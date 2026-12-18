/// <reference types="node" />
// Round 27 Lane D (seq 922 gate-RCA): pin-effectiveness follow-ups.
//
// The mutation audit (scripts/pin-mutation-audit.mjs, report in
// pin-mutation-report.json) found one vacuous behavioral pin in its
// 12-pin sample: plane25/b A3 "hex character reference in an attribute
// decodes" uses &#x42; ('B') — digits only — so it still passes when
// the wsp decode regex loses a-f hex letters ([0-9a-fA-F] -> [0-9]+).
// The behavior on base is correct; the pin was blind to the letter
// cases. These strengthened pins decode references whose digits NEED
// a-f (both cases, plus a supplementary-plane code point): they pass
// on unmutated base and fail on the D2 mutant. Harness entry
// E1-hex-ref-letters proves the kill mechanically.
// Standalone: node --import tsx tests/plane27/d.ts
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import type { FlowPopulationRef } from "../../src/flow/sample";

let passed = 0;
let failed = 0;
const failures: string[] = [];
function check(name: string, cond: boolean, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`ok ${passed + failed} - ${name}`);
  } else {
    failed++;
    failures.push(detail ? `${name} (${detail})` : name);
    console.log(`FAIL ${passed + failed} - ${name}${detail ? ` :: ${detail}` : ""}`);
  }
}

const kw = (n: string, v: string): string => `<Keyword name="${n}" value="${v}"/>`;
const wspDoc = (inner: string): string =>
  `<Workspace version="20.0"><SampleList><Sample><DataSet uri="file:///data/s.fcs"/>` +
  `<SampleNode name="S1"><Subpopulations>${inner}</Subpopulations></SampleNode>` +
  `<Keywords>${kw("$P1N", "CD4") + kw("$P2N", "CD8")}</Keywords></Sample></SampleList></Workspace>`;
const popOf = (xml: string, name: string): FlowPopulationRef | undefined =>
  parseFlowWorkspace(xml).samples[0]?.sample.gating?.populations.find((p) => p.name === name);

// &#x4A; = 'J' (uppercase A-F digit), &#x6f; = 'o' (lowercase a-f digit).
check(
  "E1 hex character references with a-f digits decode (upper and lower case)",
  popOf(wspDoc(`<Population name="&#x4A;&#x6f;"/>`), "Jo") !== undefined,
  JSON.stringify(parseFlowWorkspace(wspDoc(`<Population name="&#x4A;&#x6f;"/>`)).samples[0]?.sample.gating?.populations),
);
// &#x1F600; needs F in a supplementary-plane reference.
check(
  "E2 supplementary-plane hex reference decodes (&#x1F600;)",
  popOf(wspDoc(`<Population name="A&#x1F600;B"/>`), "A\u{1F600}B") !== undefined,
  JSON.stringify(parseFlowWorkspace(wspDoc(`<Population name="A&#x1F600;B"/>`)).samples[0]?.sample.gating?.populations),
);

console.log(`\nplane27/d: ${passed} passed / ${failed} failed / 0 skipped`);
if (failed) {
  console.log(`FAILURES:\n${failures.map((f) => `  - ${f}`).join("\n")}`);
  process.exitCode = 1;
}
