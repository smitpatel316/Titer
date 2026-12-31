// Sweep cycle 196 lane A pins (wiring / claims / drain audit).
// UNRUN in-lane (code-reading only); drain chains this file into
// test:sweep196 (package.json is drain-owned), then runs it plus
// the gate (FAIL-on-base for the enum-typo check / PASS after).
//
// Window 7566515e..ddfaca28 (Batches 159-190, hub 588 -> 716;
// releases 2.44.0/588 and 2.45.0/636). Registry = hub panels +
// dialog mounts = MCP cases = MCP examples held set-equal at 716
// (387 panels + 329 dialogs); finiteOk wraps every Batch 159-190
// engine; the duplicate test:sweep193 leg is gone. The confirmed
// residue: four Batch 171-188 dialog engines took an enum typo
// silently through a ternary else (ceftolozane indication ->
// cUTI half-dose, oritavancin infusion product -> "NS permitted",
// teicoplanin indication -> standard trough target, rifaximin
// course indication -> fabricated 30-day course), while their 18
// sibling enum fields already errored loudly.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../../src/lib/lab-workbench-registry";
import {
  runWorkbenchCalculator,
  WORKBENCH_MCP_EXAMPLES,
} from "../../src/lib/workbench-calculator";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

// Batches 159-190: 64 panels + 64 dialogs, registry order.
const NEW_TOOLS = [
  "brier-skill-score","westgard-multi-rule-qc",
  "spatial-visium-spot-calc","ganciclovir-valganciclovir-pk",
  "ewma-control-limits","clsi-ep22-risk-mitigation",
  "rna-scope-smfish-calc","colistin-cba-pk-dosing",
  "terry-hoeffding-scores","clsi-ep18-risk-control",
  "merfish-seqfish-panel","posaconazole-itraconazole-pk",
  "bowman-shenton-normality","tarone-ware-logrank",
  "riboseq-codon-periodicity","cefepime-pkpd-ft-mic",
  "henze-zirkler-normality","peto-prentice-logrank",
  "mnase-seq-nucleosome","daptomycin-auc-pk-dosing",
  "royston-mvn-normality","bhattacharyya-distance-calc",
  "gro-seq-nascent-rna","piperacillin-tazo-pkpd",
  "gehan-breslow-wilcoxon","hellinger-distance-calc",
  "rip-seq-rna-ip-calc","flucytosine-tdm-pk",
  "wasserstein-1d-distance","clsi-ep20-error-budget",
  "pro-seq-runon-calc","isoniazid-rifampin-tdm",
  "jensen-shannon-divergence","clsi-ep33-drift-verify",
  "cageseq-tss-enrichment","ceftazidime-avibactam-pk",
  "energy-distance-two-sample","total-variation-distance",
  "damid-seq-lamina-calc","ethambutol-pyrazinamide-pk",
  "kullback-leibler-discrete","mmd-rbf-two-sample",
  "brdu-seq-replication-calc","aztreonam-renal-pkpd",
  "cochran-armitage-exact","chi-square-divergence",
  "chrip-seq-rna-chromatin","ertapenem-renal-pkpd",
  "renyi-entropy-discrete","clsi-ep08-linearity-check",
  "drp-seq-rna-pol-calc","ceftolozane-tazo-pkpd",
  "tsallis-entropy-discrete","jeffreys-divergence-calc",
  "tt-seq-nascent-calc","teicoplanin-trough-pk",
  "alpha-divergence-discrete","chao1-richness-estimator",
  "slam-seq-t2c-calc","micafungin-pk-dosing",
  "renyi-divergence-discrete","morisita-horn-overlap",
  "bru-seq-pulse-calc","anidulafungin-pk-dosing",
  "tsallis-divergence-discrete","good-turing-coverage",
  "drip-seq-rloop-calc","caspofungin-pk-dosing",
  "berger-parker-dominance","canberra-distance-calc",
  "medip-seq-ip-calc","trimethoprim-smx-pk",
  "pielou-evenness-calc","cosine-similarity-calc",
  "hmedip-seq-5hmc-calc","metronidazole-pk-dosing",
  "margalef-menhinick-richness","sorensen-dice-overlap",
  "em-seq-conversion-calc","doxycycline-pk-dosing",
  "gini-simpson-index","chebyshev-distance-calc",
  "oxbs-seq-5mc-calc","clindamycin-pk-dosing",
  "ochiai-similarity-index","kulczynski-similarity-calc",
  "rrbs-seq-digest-calc","tigecycline-pk-dosing",
  "simpson-evenness-calc","manhattan-distance-calc",
  "wgbs-seq-depth-calc","tedizolid-pk-dosing",
  "brillouin-diversity-calc","heip-evenness-calc",
  "tab-seq-5hmc-calc","minocycline-pk-dosing",
  "mcintosh-diversity-calc","camargo-evenness-calc",
  "par-clip-t2c-calc","fidaxomicin-pk-dosing",
  "rarefaction-expected-richness","jackknife1-richness-est",
  "eclip-seq-input-calc","nitrofurantoin-renal-pk",
  "fisher-alpha-diversity","chao2-incidence-richness",
  "iclip-seq-cdna-calc","fosfomycin-uti-pk",
  "smith-wilson-evenness","jackknife2-richness-est",
  "nomeseq-gpcc-calc","dalbavancin-pk-dosing",
  "hurlbert-pie-calc","ace-richness-est",
  "merip-m6a-peak-calc","oritavancin-pk-dosing",
  "bulla-evenness-calc","ice-incidence-est",
  "ac4c-seq-red-calc","rifaximin-he-pk",
  "sheldon-evenness-calc","whittaker-beta-div",
  "psiseq-cmc-calc","telavancin-renal-pk",
  "alatalo-evenness-calc","harrison-beta-turn",
  "m1a-seq-rt-calc","plazomicin-tdm-pk",
];

check("registry = hub dispatch = MCP cases/examples (set-equal, >= 716, kind-consistent)", () => {
  const ids = WORKBENCH_TOOLS.map((t) => t.id);
  assert.ok(ids.length >= 716, "registry holds the 716 window-end tools");
  assert.equal(new Set(ids).size, ids.length, "no duplicate registry ids");
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const panelCases = [...hub.matchAll(/case "([^"]+)":/g)].map((m) => m[1]);
  const dialogMounts = [...hub.matchAll(/openDialogId === "([^"]+)"/g)].map(
    (m) => m[1],
  );
  const panels = WORKBENCH_TOOLS.filter((t) => t.kind === "panel").map(
    (t) => t.id,
  );
  const dialogs = WORKBENCH_TOOLS.filter((t) => t.kind === "dialog").map(
    (t) => t.id,
  );
  assert.deepEqual([...panelCases].sort(), [...panels].sort(), "hub panel cases");
  assert.deepEqual(
    [...dialogMounts].sort(),
    [...dialogs].sort(),
    "hub dialog mounts",
  );
  const adapter = src("src/lib/workbench-calculator.ts");
  const mcpCases = [
    ...adapter.slice(adapter.indexOf("switch (toolId)")).matchAll(/case "([^"]+)":/g),
  ].map((m) => m[1]);
  assert.deepEqual([...mcpCases].sort(), [...ids].sort(), "MCP adapter cases");
  assert.deepEqual(
    Object.keys(WORKBENCH_MCP_EXAMPLES).sort(),
    [...ids].sort(),
    "MCP examples",
  );
  for (const id of NEW_TOOLS) assert.ok(ids.includes(id), `missing ${id}`);
});

check("every Batch 159-190 MCP example computes; mode typos fail loudly", () => {
  for (const id of NEW_TOOLS) {
    const r = runWorkbenchCalculator(
      id,
      WORKBENCH_MCP_EXAMPLES[id],
    ) as { ok?: boolean; error?: string };
    assert.notEqual(r.ok, false, `${id} example must compute: ${r.error ?? ""}`);
    assert.equal(r.error, undefined, `${id} example errored`);
    if ("mode" in WORKBENCH_MCP_EXAMPLES[id]) {
      const bad = runWorkbenchCalculator(id, {
        ...WORKBENCH_MCP_EXAMPLES[id],
        mode: "sweep196-typo",
      }) as { error?: string };
      assert.ok(
        bad.error && bad.error.includes("input.mode must be one of"),
        `${id} mode typo must fail loudly, got ${JSON.stringify(bad)}`,
      );
    }
  }
});

check("enum typos in Batch 171-188 dialog engines fail loudly, not via ternary else", () => {
  const cases: [string, Record<string, unknown>, string][] = [
    ["ceftolozane-tazo-pkpd",
      { mode: "ceftolo-renal-dose", crclMlMin: 60, indication: "pneumoniaa" },
      "Unknown indication"],
    ["oritavancin-pk-dosing",
      { mode: "orita-infusion-rate", product: "orbactivv" },
      "Unknown product"],
    ["teicoplanin-trough-pk",
      { mode: "teico-trough-target", cminMgL: 18, indication: "deepp" },
      "Unknown indication"],
    ["rifaximin-he-pk",
      { mode: "rifax-course-tabs", indication: "hee" },
      "Unknown indication"],
    ["rifaximin-he-pk",
      { mode: "rifax-course-tabs", indication: 42 },
      "Unknown indication"],
  ];
  for (const [id, input, needle] of cases) {
    const r = runWorkbenchCalculator(id, input) as {
      ok?: boolean; error?: string;
    };
    assert.ok(
      r.ok === false && r.error && r.error.includes(needle),
      `${id} enum typo must fail loudly, got ${JSON.stringify(r)}`,
    );
  }
  // Valid values still compute (the guard is not a blanket refusal).
  const okCases: [string, Record<string, unknown>][] = [
    ["ceftolozane-tazo-pkpd",
      { mode: "ceftolo-renal-dose", crclMlMin: 60, indication: "cuti" }],
    ["oritavancin-pk-dosing",
      { mode: "orita-infusion-rate", product: "kimyrsa" }],
    ["teicoplanin-trough-pk",
      { mode: "teico-trough-target", cminMgL: 18, indication: "deep" }],
    ["rifaximin-he-pk", { mode: "rifax-course-tabs", indication: "he" }],
  ];
  for (const [id, input] of okCases) {
    const r = runWorkbenchCalculator(id, input) as {
      ok?: boolean; error?: string;
    };
    assert.ok(r.ok === true, `${id} valid enum must compute: ${r.error ?? ""}`);
  }
});

check("npm test chain has no duplicate legs; sweep195/196 wired in gate + dirScripts", () => {
  const pkg = JSON.parse(src("package.json"));
  const legs = [...pkg.scripts.test.matchAll(/npm run ([\w:-]+)/g)].map(
    (m) => m[1],
  );
  const dupes = legs.filter((leg, i) => legs.indexOf(leg) !== i);
  assert.deepEqual(dupes, [], `duplicate npm test legs: ${dupes.join(", ")}`);
  assert.equal(
    legs.filter((leg) => leg === "test:sweep193").length, 1,
    "test:sweep193 runs exactly once",
  );
  const gate = src("scripts/scoped-gate.mjs");
  assert.ok(gate.includes('"sweep195"') && gate.includes('"sweep196"'));
  const checks = src("tests/checks.ts");
  assert.ok(checks.includes('sweep195: "test:sweep195"'));
  assert.ok(checks.includes('sweep196: "test:sweep196"'));
});

check("whats-new newest entry never overclaims the registry; MCP counts honest", () => {
  const whatsNew = src("src/lib/whats-new.ts");
  const firstEntry = whatsNew.indexOf('version: "');
  const secondEntry = whatsNew.indexOf('version: "', firstEntry + 1);
  const newest = whatsNew.slice(0, secondEntry);
  const titleCount = newest.match(/(?:grows to|stays at) (\d+) tools/);
  const hubCount = newest.match(/hub of (\d+) tools/);
  assert.ok(titleCount && hubCount, "newest whats-new hub count claim missing");
  assert.equal(Number(hubCount[1]), Number(titleCount[1]));
  assert.ok(
    Number(hubCount[1]) <= WORKBENCH_TOOLS.length,
    "newest whats-new claims more hub tools than the registry has",
  );
  assert.ok(newest.includes("(142 MCP tools, 96 on by default)"));
});

console.log(`\n${passed}/${passed} sweep196 wiring checks passed.`);
