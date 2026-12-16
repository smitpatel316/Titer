/// <reference types="node" />
// Plane 7 Lane B (flow-keywords): .wsp keyword retrieval for $PnN/$PnS/
// $PnR/$PnB must resolve by exact parameter number — a missing $P2N must
// not truncate $P3N (the old loop broke at the first gap), and keyword
// names are case-insensitive / space-padded like FCS TEXT keys (Bug #124
// precedent in the Rust reader). Synthetic workspaces only; every pin
// fails on the base commit and passes on the lane head. Run directly:
//   node --import tsx tests/plane7/flow-keywords.ts
import { deepStrictEqual, strictEqual } from "node:assert/strict";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";

function workspace(keywords: [string, string][], par: string | undefined): string {
  const kw = [
    ...(par === undefined ? [] : [[`$PAR`, par] as [string, string]]),
    ...keywords,
  ]
    .map(([name, value]) => `<Keyword name="${name}" value="${value}"/>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<Workspace version="20.0">
  <SampleList><Sample>
    <DataSet uri="file:/data/E01.fcs" sampleID="1"/>
    <Keywords>${kw}</Keywords>
    <SampleNode name="E01.fcs" count="100" sampleID="1"></SampleNode>
  </Sample></SampleList>
</Workspace>`;
}

function paramsOf(xml: string) {
  const parsed = parseFlowWorkspace(xml);
  strictEqual(parsed.samples.length, 1, "one sample must read back");
  return parsed.samples[0].sample.parameters;
}

// 1. Gap with $PAR bound: $P2N missing, $P3N present — P3 keeps its OWN
// stain/range/bits (no truncation, no shift onto P2's keywords).
deepStrictEqual(
  paramsOf(
    workspace(
      [
        ["$P1N", "FSC-A"], ["$P1S", "FSC"], ["$P1R", "262144"], ["$P1B", "32"],
        ["$P2S", "ORPHAN"], ["$P2R", "999"],
        ["$P3N", "CD4"], ["$P3S", "APC"], ["$P3R", "1024"], ["$P3B", "16"],
      ],
      "3",
    ),
  ),
  [
    { name: "FSC-A", stain: "FSC", range: 262144, bits: 32 },
    { name: "CD4", stain: "APC", range: 1024, bits: 16 },
  ],
  "a $P2N gap must not truncate or shift $P3N",
);

// 2. Gap without $PAR: the walk must still reach $P3N (bound derived from
// the keyword keys actually present, not the first gap).
deepStrictEqual(
  paramsOf(
    workspace(
      [
        ["$P1N", "FSC-A"],
        ["$P3N", "CD4"], ["$P3S", "APC"],
      ],
      undefined,
    ),
  ),
  [{ name: "FSC-A" }, { name: "CD4", stain: "APC" }],
  "without $PAR a gap must not truncate later parameters",
);

// 3. Case / space variants of the keyword NAMES resolve (FCS keywords are
// case-insensitive; vendor keys are often space-padded).
deepStrictEqual(
  paramsOf(
    workspace(
      [
        [" $p1n ", "FSC-A"], ["$P1s", " FITC "], ["$p1R", "262144"], [" $P1B", "32"],
        ["$p2N", "CD8"],
      ],
      "2",
    ),
  ),
  [
    { name: "FSC-A", stain: "FITC", range: 262144, bits: 32 },
    { name: "CD8" },
  ],
  "lowercase/space-padded keyword names must resolve per parameter",
);

// 4. Whitespace-only stain is no stain; padded stain reads trimmed.
deepStrictEqual(
  paramsOf(
    workspace(
      [
        ["$P1N", "FSC-A"], ["$P1S", "   "],
        ["$P2N", "CD4"], ["$P2S", "  APC  "],
      ],
      "2",
    ),
  ),
  [{ name: "FSC-A" }, { name: "CD4", stain: "APC" }],
  "whitespace-only $PnS must not survive as a stain",
);

// 5. Ordinary contiguous shape is unchanged (bit-identical control).
deepStrictEqual(
  paramsOf(
    workspace(
      [
        ["$P1N", "FSC-A"], ["$P2N", "CD4"], ["$P2S", "APC"], ["$P2R", "1024"], ["$P2B", "16"],
      ],
      "2",
    ),
  ),
  [{ name: "FSC-A" }, { name: "CD4", stain: "APC", range: 1024, bits: 16 }],
  "contiguous parameters must read exactly as before",
);

console.log("plane7/flow-keywords: all pins passed");
