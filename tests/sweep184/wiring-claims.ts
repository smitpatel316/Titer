// Sweep cycle 184 lane A pins (wiring / claims). UNRUN in-lane
// (code-reading only); drain wires test:sweep184 script, chain, and
// scoped leg, then runs these plus the gate.
//
// Window 793aa5f0..91493a73 (Batches 57-58 + 61-68, hub 180 -> 220;
// Batches 59-60 are only in staging/2.33.0 #823). Registry = hub =
// MCP cases = MCP examples held at 220, but two claim surfaces
// drifted: (1) the 2.32.0 roll left three visibleWhatsNewEntries
// asserts in tests/checks.ts at 2.31.0, contradicting the rolled
// asserts above them, so the checks leg is red on main; (2) pins in
// tests/lab-workbench.ts, tests/sweep181 and tests/sweep182 forced
// the newest whats-new entry to claim the current registry count,
// so Batches 61-68 retro-edited the shipped 2.32.0 entry (188 tools,
// adds 8) into a "hub of 220 tools adds 8" self-contradiction.
// Checks 2-3 are red on main by design; check 1 guards the window
// end state.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";
import { WHAT_S_NEW, visibleWhatsNewEntries } from "../../src/lib/whats-new";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

// Batches 57-58 + 61-68: 20 panels + 20 dialogs, registry order.
const NEW_TOOLS = [
  "weighted-kappa-gwet", "cusum-ewma-spc", "hurdle-poisson",
  "deming-passing-bablok", "flow-staining-spillover",
  "western-densitometry", "primer-tm-gc", "michaelis-menten-ki",
  "multinomial-logit", "bivariate-copula", "maldi-ms-adduct",
  "freeze-thaw-osmotic", "hidden-markov-viterbi", "stratified-logrank",
  "enzyme-turnover-kcat", "spectro-beer-mix", "log-logistic-aft",
  "competing-risks-cif", "sec-mw-calibration", "membrane-dialysis",
  "bliss-loewe-synergy", "poisson-changepoint",
  "nanoparticle-encapsulation", "fluorescence-anisotropy",
  "clsi-ep05-precision", "funnel-egger-bias", "lcms-matrix-recovery",
  "chromatography-gradient", "clsi-ep06-linearity",
  "p-curve-evidential", "thermal-shift-dsf", "auc-sedimentation",
  "mantel-cox-trend", "nonparam-equivalence-tost",
  "cyclic-voltammetry", "osmotic-pump-dosing", "clsi-ep17-lob-lod",
  "grim-sprite-audit", "silac-tmt-proteomics", "in-vitro-clint-ivive",
] as const;

check("registry = hub = MCP cases/examples (1048, kind-consistent); 40 new tools reachable", () => {
  assert.equal(WORKBENCH_TOOLS.length, 1048);
  assert.equal(new Set(WORKBENCH_TOOLS.map((t) => t.id)).size, 1048);
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const calc = src("src/lib/workbench-calculator.ts");
  const panelCases = new Set([...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]));
  const dialogMounts = new Set(
    [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map((m) => m[1]),
  );
  assert.equal(panelCases.size + dialogMounts.size, 1048);
  for (const tool of WORKBENCH_TOOLS) {
    if (tool.kind === "panel") assert.ok(panelCases.has(tool.id), `hub panel case missing ${tool.id}`);
    else assert.ok(dialogMounts.has(tool.id), `hub dialog mount missing ${tool.id}`);
    assert.ok(calc.includes(`case "${tool.id}":`), `MCP adapter missing ${tool.id}`);
    assert.ok(WORKBENCH_MCP_EXAMPLES[tool.id], `MCP example missing ${tool.id}`);
  }
  for (const id of NEW_TOOLS) {
    assert.ok(WORKBENCH_TOOLS.some((t) => t.id === id), `registry missing ${id}`);
    const example = WORKBENCH_MCP_EXAMPLES[id] as Record<string, unknown>;
    if ("mode" in example) {
      const r = runWorkbenchCalculator(id, {
        ...example,
        mode: "sweep184-nope",
      }) as { error?: string };
      assert.ok(
        r?.error?.includes("input.mode must be one of"),
        `${id}: unknown mode must error, got ${JSON.stringify(r).slice(0, 200)}`,
      );
    }
  }
});

check("newest whats-new entry is internally consistent and does not overclaim the registry", () => {
  const [newest, previous] = WHAT_S_NEW;
  const titleCount = newest.title.match(/(?:grows to|stays at) (\d+) tools/);
  const body = newest.items.join("\n");
  const hubCount = body.match(/hub of (\d+) tools/);
  const addsCount = body.match(/adds (\d+) new calculators/);
  assert.ok(titleCount && hubCount, "newest whats-new hub claim missing");
  // Title and body must name the same hub size (2.32.0 shipped at
  // 188; the pre-fix body claimed 220 while adding only 8).
  assert.equal(Number(hubCount[1]), Number(titleCount[1]));
  // The entry describes its own release: it may lag the registry
  // while batches are unreleased, but never exceed it, and the
  // adds arithmetic must close against the previous entry.
  assert.ok(Number(hubCount[1]) <= WORKBENCH_TOOLS.length);
  const prevHub = previous.items.join("\n").match(/hub of (\d+) tools/);
  assert.ok(prevHub, "previous whats-new hub claim missing");
  // Fix-only releases add no calculators: no adds claim, and the
  // hub must equal the previous entry's hub exactly.
  if (addsCount) {
    assert.equal(Number(hubCount[1]) - Number(prevHub[1]), Number(addsCount[1]));
  } else {
    assert.equal(Number(hubCount[1]), Number(prevHub[1]),
      "no adds claim but hub size changed vs previous entry");
  }
});

check("visibleWhatsNewEntries pins in checks.ts are rolled to the newest entry", () => {
  const [newest, previous] = WHAT_S_NEW;
  const shown = (seen: unknown) => visibleWhatsNewEntries(seen).map((e) => e.version);
  assert.deepEqual(shown(newest.version), []);
  assert.deepEqual(shown(null), [newest.version]);
  assert.deepEqual(shown("banana"), [newest.version]);
  assert.deepEqual(shown(previous.version), [newest.version]);
  // The 2.32.0 roll missed the tail asserts in tests/checks.ts,
  // leaving visible(previous) === [] next to visible(previous) ===
  // [newest] in the same check. Guard the source so the next roll
  // cannot half-land the same way.
  const checks = src("tests/checks.ts");
  assert.ok(
    !checks.includes(`shownVersions(visibleWhatsNewEntries("${previous.version}")), []`),
    "checks.ts still pins the previous version as already-current",
  );
  assert.ok(
    checks.includes(`shownVersions(visibleWhatsNewEntries(null)), ["${newest.version}"]`),
    "checks.ts no-record pin is not rolled to the newest entry",
  );
});

console.log(`\n${passed}/${passed} checks passed.`);
