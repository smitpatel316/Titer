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
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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

// ── R27 Lane R CR follow-ups on #369 (wiring-class pins: the audited
// harness/fixture code paths only run under the full audit / Playwright,
// so these pin the contracted shapes; G1 additionally recomputes the
// corpus behaviorally and must match the regenerated audit report). ──
{
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const read = (rel: string) => readFileSync(join(root, rel), "utf8");
  const auditSrc = read("scripts/pin-mutation-audit.mjs");
  const fixtureSrc = read("tests/ui/multi-window-fixture.tsx");
  const specSrc = read("tests/ui/multi-window.spec.ts");
  const fixturesSrc = read("tests/ui/fixtures.ts");

  // G1: corpus discovery covers every registered tests/checks/*.ts file
  // and the checked-in audit report matches the recomputed corpus.
  const checksDir = join(root, "tests", "checks");
  const discovered = readdirSync(checksDir).filter((f) => f.endsWith(".ts")).sort();
  let cTotal = 0;
  let cSource = 0;
  const cPerFile: Record<string, { total: number; sourceOnly: number }> = {};
  for (const f of discovered) {
    const src = readFileSync(join(checksDir, f), "utf8");
    const blocks = src.split(/\n {2}check\("/).slice(1);
    let s = 0;
    for (const block of blocks) {
      const reads = /readFileSync\(|readRust|readFormatSections|readMcpDispatch|readUseDocument/.test(block);
      const imports = /await import\(|from "\.\.\/\.\.\/src\//.test(block);
      if (reads && !imports) s++;
    }
    cPerFile[f] = { total: blocks.length, sourceOnly: s };
    cTotal += blocks.length;
    cSource += s;
  }
  const report = JSON.parse(read("tests/plane27/pin-mutation-report.json")) as {
    generatedAt?: string;
    corpusRecomputed?: { note?: string; commit?: string; recomputedAt?: string; presentAtBase?: string };
    summary: { corpusRegisteredChecks: { total: number; sourceOnly: number; share: number; perFile: Record<string, { total: number; sourceOnly: number }> } };
  };
  const corpus = report.summary.corpusRegisteredChecks;
  check(
    "G1 audit corpus discovers all registered checks files and report matches",
    corpus.total === cTotal &&
      corpus.sourceOnly === cSource &&
      // Sweep 158: share is always emitted by the audit
      // (sourceOnly / total); a hand-edited report dropping it must fail.
      corpus.share === (cTotal ? cSource / cTotal : 0) &&
      // Sweep 138: per-file counts too — totals alone let a report
      // with shuffled per-file numbers pass.
      JSON.stringify(corpus.perFile) === JSON.stringify(cPerFile) &&
      JSON.stringify(Object.keys(corpus.perFile).sort()) === JSON.stringify(discovered),
    `report ${corpus.sourceOnly}/${corpus.total} vs discovered ${cSource}/${cTotal} files=${discovered.join(",")}`,
  );
  // Sweep 161: the hand annotation must quote the same corpus
  // counts as the summary it annotates (it lagged a recompute).
  // Sweep 162: its provenance fields must describe that same
  // recompute — they still described the previous (175/74) one
  // after the note moved to 178/77. Pin the shape: full commit
  // and presentAtBase SHAs, the note naming that commit, and a
  // recomputedAt after the original run's generatedAt. (Whether
  // presentAtBase is an ancestor needs git history, which a
  // shallow checkout may not have — not pinned here.)
  // Sweep 163: shape alone lets stale provenance recur, so pin
  // the exact current literals too — a recompute must roll
  // these consciously in the same change as the report.
  const recomputed = report.corpusRecomputed;
  check(
    "G1b audit report hand annotation matches corpus counts",
    (recomputed?.note ?? "").includes(
      `(${corpus.total} total / ${corpus.sourceOnly} source-only)`,
    ) &&
      /^[0-9a-f]{40}$/.test(recomputed?.commit ?? "") &&
      /^[0-9a-f]{40}$/.test(recomputed?.presentAtBase ?? "") &&
      recomputed?.commit !== recomputed?.presentAtBase &&
      (recomputed?.note ?? "").includes((recomputed?.commit ?? "").slice(0, 8)) &&
      Number.isFinite(Date.parse(recomputed?.recomputedAt ?? "")) &&
      Date.parse(recomputed?.recomputedAt ?? "") > Date.parse(report.generatedAt ?? "") &&
      recomputed?.commit === "905a416b06455543d8935d4b0e6115a792542b2d" &&
      recomputed?.recomputedAt === "2026-12-22T10:49:47Z" &&
      recomputed?.presentAtBase === "6399b5c6469726a3c175532d4dda3f2579b9b33b",
    JSON.stringify(recomputed),
  );

  // G2: abnormal mutant-child exits are harness errors, never kills.
  check(
    "G2 audit preserves signal/error and classifies abnormal exits harness-error",
    auditSrc.includes("signal: result.signal") &&
      auditSrc.includes("mutant-abnormal-exit") &&
      auditSrc.indexOf("mutant-abnormal-exit") < auditSrc.indexOf('record.outcome = "killed"'),
  );

  // G3: order-log appends serialized on a same-origin lock.
  check("G3 recordOrder serialized via navigator.locks", fixtureSrc.includes("navigator.locks") && fixtureSrc.includes('.request("titer-mw-order"'));

  // G4: no timer rejection of queued RPCs (retry would duplicate grants).
  check("G4 rpcCall never timer-rejects queued waits", !fixtureSrc.includes("mw rpc timeout"));

  // G5: guest page gets the shared diagnostics, coverage stopped pre-close.
  check(
    "G5 pageB registered with shared diagnostics and coverage stopped before close",
    fixturesSrc.includes("export async function registerPageDiagnostics") &&
      specSrc.includes("registerPageDiagnostics(pageB)") &&
      specSrc.includes("await diagB.stopCoverage()"),
  );
}

console.log(`\nplane27/d: ${passed} passed / ${failed} failed / 0 skipped`);
if (failed) {
  console.log(`FAILURES:\n${failures.map((f) => `  - ${f}`).join("\n")}`);
  process.exitCode = 1;
}
