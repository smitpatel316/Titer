// Sweep 198 lane F1 (claims/wiring): What's New 2.47.0 undercounted
// the Scientific Workbench hub (788 claimed, 824 actual) because
// Batches 209-217 (36 tools) landed on main before the staging/2.47.0
// merge, and the old `<=` claim pin in tests/lab-workbench.ts only
// rejected overclaims. Pins: 2.47.0 = 824 tools / adds 108 /
// Batches 191-217 with the 36 named, 2.46.0 stays historical at
// 716 / Batches 171-190, no stale 788 claim on the other public
// claim sites, and the lab-workbench pin is registry equality.
// UNRUN in the fix lane (no test runs there); drain chains this
// file into test:sweep198 and runs it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

const whatsNew = readFileSync("src/lib/whats-new.ts", "utf8");

function entry(version: string): string {
  const start = whatsNew.indexOf(`version: "${version}"`);
  assert.ok(start >= 0, `whats-new entry ${version} missing`);
  const next = whatsNew.indexOf('version: "', start + 1);
  return whatsNew.slice(start, next < 0 ? undefined : next);
}

// The 36 Batches 209-217 tools omitted from the original 2.47.0
// entry: registry id -> name as it must appear in the entry body.
const BATCHES_209_217: ReadonlyArray<readonly [string, string]> = [
  ["anderberg-dissim", "Anderberg"],
  ["braun-blanquet-sim", "Braun-Blanquet"],
  ["cole-assoc-index", "Cole C7"],
  ["forbes-assoc-index", "Forbes"],
  ["jaccard-binary-dist", "binary Jaccard"],
  ["kulczynski-binary-sim", "binary Kulczynski-2"],
  ["michael-binary-sim", "Michael"],
  ["ochiai-binary-sim", "binary Ochiai"],
  ["simpson-beta-div", "Simpson beta"],
  ["sokal-sneath2-sim", "Sokal-Sneath-2"],
  ["sokal-sneath3-sim", "Sokal-Sneath-3"],
  ["sokal-sneath4-sim", "Sokal-Sneath-4"],
  ["sokal-sneath5-sim", "Sokal-Sneath-5"],
  ["yule-y-colligation", "Yule Y"],
  ["doolittle-skill-index", "Doolittle/Clayton"],
  ["gilbert-skill-index", "Gilbert ETS"],
  ["heidke-skill-index", "Heidke HSS"],
  ["peirce-skill-index", "Peirce TSS"],
  ["atac-mito-qc-calc", "ATAC-seq mito/TSS QC"],
  ["dnase-hs-peak-qc", "DNase-seq SPOT QC"],
  ["gro-seq-runon-qc", "GRO-seq run-on/strand QC"],
  ["icshape-rna-qc", "icSHAPE RNA structure QC"],
  ["net-seq-pol2-qc", "NET-seq Pol II/splicing QC"],
  ["pro-seq-pause-qc", "PRO-seq pausing/spike-in QC"],
  ["slam-seq-conv-qc", "SLAM-seq conversion QC"],
  ["start-seq-tss-qc", "Start-seq short-capped TSS QC"],
  ["tt-seq-labeling-qc", "TT-seq labeling QC"],
  ["amikacin-ntm-pk-dosing", "amikacin NTM"],
  ["azithromycin-ntm-pk-dosing", "azithromycin NTM"],
  ["clarithromycin-ntm-pk-dosing", "clarithromycin NTM"],
  ["ethambutol-tb-pk-dosing", "ethambutol TB"],
  ["imipenem-ntm-pk-dosing", "imipenem NTM"],
  ["isoniazid-tb-pk-dosing", "isoniazid TB"],
  ["rifampin-tb-pk-dosing", "rifampin TB"],
  ["rifapentine-tb-pk-dosing", "rifapentine TB"],
  ["streptomycin-tb-pk-dosing", "streptomycin TB"],
];

check("registry holds 824 tools including all 36 Batches 209-217 ids", () => {
  assert.equal(WORKBENCH_TOOLS.length, 824);
  const ids = new Set(WORKBENCH_TOOLS.map((t) => t.id));
  assert.equal(BATCHES_209_217.length, 36);
  for (const [id] of BATCHES_209_217) {
    assert.ok(ids.has(id), `registry missing Batches 209-217 tool ${id}`);
  }
});

check("whats-new 2.47.0 claims 824 tools, adds 108, Batches 191-217", () => {
  const e = entry("2.47.0");
  assert.ok(e.includes("grows to 824 tools (Batches 191-217)"), "2.47.0 title claim wrong");
  assert.ok(e.includes("hub of 824 tools adds 108 new calculators across Batches 191-217"), "2.47.0 body claim wrong");
  assert.ok(!e.includes("788"), "2.47.0 entry still mentions 788");
  assert.ok(!e.includes("191-208"), "2.47.0 entry still scopes to Batches 191-208");
  assert.ok(e.includes("142 MCP tools, 96 on by default"), "2.47.0 MCP claim changed");
});

check("whats-new 2.47.0 names all 36 Batches 209-217 calculators", () => {
  const e = entry("2.47.0");
  for (const [id, name] of BATCHES_209_217) {
    assert.ok(e.includes(name), `2.47.0 entry does not name ${name} (${id})`);
  }
});

check("whats-new 2.46.0 stays historical at 716 tools, Batches 171-190", () => {
  const e = entry("2.46.0");
  assert.ok(e.includes("grows to 716 tools (Batches 171-190)"), "2.46.0 title rewritten");
  assert.ok(e.includes("hub of 716 tools adds 80 new calculators across Batches 171-190"), "2.46.0 body rewritten");
  // 716 (2.46.0) + 108 (2.47.0) = 824 (registry).
  assert.equal(716 + 108, WORKBENCH_TOOLS.length);
});

check("no stale 788 claim on README/ROADMAP/site/CITATION", () => {
  for (const path of ["README.md", "ROADMAP.md", "site/index.html", "CITATION.cff"]) {
    const text = readFileSync(path, "utf8");
    assert.ok(!text.includes("788 tools"), `${path} claims 788 tools`);
    assert.ok(!text.includes("Batches 191-208"), `${path} scopes to Batches 191-208`);
  }
});

check("lab-workbench claim pin is registry equality, not <=", () => {
  const pin = readFileSync("tests/lab-workbench.ts", "utf8");
  assert.ok(
    pin.includes("assert.equal(Number(hubCount[1]), WORKBENCH_TOOLS.length"),
    "tests/lab-workbench.ts newest-entry pin is not registry equality",
  );
  assert.ok(
    !pin.includes("Number(hubCount[1]) <= WORKBENCH_TOOLS.length"),
    "tests/lab-workbench.ts still has the <= undercount hole",
  );
});

console.log(`sweep198 claims: ${passed} checks passed`);
