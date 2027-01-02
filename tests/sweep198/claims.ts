// Sweep 198 lane F1 (claims/wiring), corrected at 2.49.0 drain:
// the lane claimed What's New 2.47.0 undercounted the hub (788
// claimed, 824 actual) because Batches 209-217 landed on main
// before the staging/2.47.0 merge into main. That conflates the
// main tip with the shipped release: tag v2.47.0's registry holds
// 788 tools (tests/lab-workbench.ts at the tag pins 788), and the
// 36 Batches 209-217 tools first shipped in 2.48.0 (824). So the
// historical entries stay exactly as shipped — 2.46.0 = 716,
// 2.47.0 = 788, 2.48.0 = 824 — and these pins guard that truth
// against retro-edits. The newest-entry pin in
// tests/lab-workbench.ts stays `<=` registry (sweep 184): batches
// landing on main after a release must not force a retro-edit of
// that release's entry; equality would do exactly that.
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

check("registry holds 1004 tools (968 shipped + Batches 227-232 add 36)", () => {
  assert.equal(WORKBENCH_TOOLS.length, 1004);
  const ids = new Set(WORKBENCH_TOOLS.map((t) => t.id));
  assert.equal(ids.size, 1004);
});

check("whats-new 2.47.0 stays historical at 788 tools, Batches 191-208", () => {
  const e = entry("2.47.0");
  assert.ok(e.includes("grows to 788 tools (Batches 191-208)"), "2.47.0 title rewritten");
  assert.ok(
    e.includes("hub of 788 tools adds 72 new calculators across Batches 191-208"),
    "2.47.0 body rewritten",
  );
  assert.ok(!e.includes("824"), "2.47.0 entry retro-claims the 2.48.0 hub size");
  assert.ok(e.includes("142 MCP tools, 96 on by default"), "2.47.0 MCP claim changed");
});

check("whats-new 2.48.0 claims 824 tools, adds 36, Batches 209-217", () => {
  const e = entry("2.48.0");
  assert.ok(e.includes("grows to 824 tools (Batches 209-217)"), "2.48.0 title claim wrong");
  assert.ok(
    e.includes("hub of 824 tools adds 36 new calculators across Batches 209-217"),
    "2.48.0 body claim wrong",
  );
  for (const name of [
    "Anderberg", "Braun-Blanquet", "Cole", "Doolittle", "Forbes", "Gilbert",
    "Heidke", "Peirce", "Simpson beta", "Sokal-Sneath 2-5", "Yule Y",
    "ATAC mitochondrial", "DNase HS", "GRO-seq", "icSHAPE", "NET-seq",
    "PRO-seq", "SLAM-seq", "START-seq", "TT-seq",
    "amikacin", "azithromycin", "clarithromycin", "ethambutol", "imipenem",
    "isoniazid", "rifampin", "rifapentine", "streptomycin",
  ]) {
    assert.ok(e.includes(name), `2.48.0 entry does not name ${name}`);
  }
  // 788 (2.47.0) + 36 (2.48.0) = 824; Batch 218 shipped 840 in
  // 2.50.0; Batch 219 shipped 856 in 2.51.0; Batch 220 shipped 872 in 2.52.0; Batch 221 shipped 888 in 2.53.0; Batch 222 shipped 904 in 2.54.0; Batch 223 shipped 920 in 2.55.0; Batch 224 shipped 936 in 2.56.0; Batch 225 shipped 952 in 2.57.0; Batch 226 shipped 968 in 2.58.0; Batches 227-232 add 36, registry 1004 in 2.59.0, history stays.
  assert.equal(788 + 36, 824);
  assert.equal(968 + 36, WORKBENCH_TOOLS.length);
});

check("whats-new 2.46.0 stays historical at 716 tools, Batches 171-190", () => {
  const e = entry("2.46.0");
  assert.ok(e.includes("grows to 716 tools (Batches 171-190)"), "2.46.0 title rewritten");
  assert.ok(
    e.includes("hub of 716 tools adds 80 new calculators across Batches 171-190"),
    "2.46.0 body rewritten",
  );
  assert.equal(716 + 72, 788);
});

check("no stale hub claim on README/ROADMAP/site/CITATION", () => {
  for (const path of ["README.md", "ROADMAP.md", "site/index.html", "CITATION.cff"]) {
    const text = readFileSync(path, "utf8");
    assert.ok(!text.includes("788 tools"), `${path} claims 788 tools`);
    assert.ok(!text.includes("Batches 191-208"), `${path} scopes to Batches 191-208`);
  }
});

check("lab-workbench newest-entry pin is <= registry (sweep 184), not equality", () => {
  const pin = readFileSync("tests/lab-workbench.ts", "utf8");
  assert.ok(
    pin.includes("Number(hubCount[1]) <= WORKBENCH_TOOLS.length"),
    "tests/lab-workbench.ts newest-entry pin lost its <= bound",
  );
});

console.log(`sweep198 claims: ${passed} checks passed`);
