/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  invalidTokensMessage,
  parseStrictNumber,
  parseStrictNumberList,
} from "../src/lib/strict-numeric-list";
import {
  WORKBENCH_CATEGORIES,
  WORKBENCH_TOOLS,
  searchWorkbenchTools,
} from "../src/lib/lab-workbench-registry";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("registry has 39 unique tools covering all 5 categories", () => {
  // 31 on main + 8 sweep-179 suites (#681-#688); union with #676 = 71.
  assert.equal(WORKBENCH_TOOLS.length, 39);
  const ids = new Set(WORKBENCH_TOOLS.map((t) => t.id));
  assert.equal(ids.size, 39);
  // Sweep 176 C1/A1/B3: the previously orphaned panels and registry
  // omissions are registered.
  for (const id of [
    "elisa-4pl",
    "dose-response-quick",
    "qpcr-ddct",
    "western-blot",
    "plate-layout",
    "km-logrank",
    "meta-diagnostics",
    "volcano-hits",
    "plate-qc",
  ]) {
    assert.ok(ids.has(id), `missing workbench tool ${id}`);
  }
  const byCategory = new Map<string, number>();
  for (const tool of WORKBENCH_TOOLS) {
    byCategory.set(tool.category, (byCategory.get(tool.category) ?? 0) + 1);
  }
  assert.equal(byCategory.get("Pharmacology & Assays"), 7);
  assert.equal(byCategory.get("Molecular & Wet Lab"), 10);
  assert.equal(byCategory.get("Clinical & Method Comparison"), 6);
  assert.equal(byCategory.get("Statistics & Power"), 13);
  assert.equal(byCategory.get("Publishing & QC"), 3);
  for (const cat of WORKBENCH_CATEGORIES) {
    assert.ok(WORKBENCH_TOOLS.some((t) => t.category === cat), `missing category ${cat}`);
  }
});

check("search filters by multi-token keywords and category accurately", () => {
  const byQuery = searchWorkbenchTools("delong roc");
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0]!.id, "roc-cutoff");

  const byCat = searchWorkbenchTools("", "Molecular & Wet Lab");
  assert.equal(byCat.length, 10);
  assert.ok(byCat.every((t) => t.category === "Molecular & Wet Lab"));

  const none = searchWorkbenchTools("nonexistent-xyz-token");
  assert.equal(none.length, 0);
});

check("sweep176 C1: every registry tool is dispatched by the hub and reachable from the menu", () => {
  const hub = readFileSync("src/components/lab-workbench-dialog.tsx", "utf8");
  for (const tool of WORKBENCH_TOOLS) {
    assert.ok(
      hub.includes(`"${tool.id}"`),
      `hub does not dispatch registered tool ${tool.id}`,
    );
  }
  assert.ok(hub.includes("Search ${WORKBENCH_TOOLS.length} tools"));
  const menu = readFileSync("src/app-menu.ts", "utf8");
  assert.ok(menu.includes("Scientific Workbench & Calculators…"));
  assert.ok(menu.includes('openSelector({ kind: "lab-workbench" })'));
  const store = readFileSync("src/store/use-project-store.tsx", "utf8");
  assert.ok(store.includes('| { kind: "lab-workbench" }'));
  const shell = readFileSync("src/components/app-shell.tsx", "utf8");
  assert.ok(shell.includes("LabWorkbenchDialog"));
  assert.ok(shell.includes('keepMounted(selector?.kind === "lab-workbench", "lab-workbench")'));
  assert.ok(shell.includes('createTableWithData("column", table, name)'));
});

check("sweep176 C4: strict numeric parsing never drops tokens or coerces blank to 0", () => {
  assert.deepEqual(parseStrictNumberList("980, abc, 1010; 1e3"), {
    values: [980, 1010, 1000],
    invalid: ["abc"],
  });
  assert.equal(parseStrictNumber(""), null);
  assert.equal(parseStrictNumber("   "), null);
  assert.equal(parseStrictNumber("0"), 0);
  assert.equal(parseStrictNumber("nope"), null);
  assert.ok(invalidTokensMessage(["abc"], "Values")?.includes("abc"));
  assert.equal(invalidTokensMessage([], "Values"), null);
});

check("sweep176 C1/C19: whats-new and AI-connections counts agree with source", () => {
  const whatsNew = readFileSync("src/lib/whats-new.ts", "utf8");
  assert.ok(whatsNew.includes(`hub of ${WORKBENCH_TOOLS.length} tools`));
  assert.ok(!whatsNew.includes("not yet reachable from the Analyze picker"));
  const totalMatch = whatsNew.match(/(\d+) MCP tools, (\d+) on by default/);
  assert.ok(totalMatch, "whats-new MCP count claim missing");
  const ai = readFileSync("src/components/ai-connections-dialog.tsx", "utf8");
  assert.ok(ai.includes(`(${totalMatch[2]} tools)`));
  const split = ai.match(/There are (\d+) read-only and (\d+) that can change data/);
  assert.ok(split, "AI connections read/write count claim missing");
  assert.equal(Number(split[1]) + Number(split[2]), Number(totalMatch[1]));
});


check("sweep179 E1: every panel/dialog component has a src caller (reachability pin)", () => {
  // Cycles 178+179 landed 40 workbench suites with zero src/ callers:
  // registry->hub was pinned, panel->registry was not. This pin scans
  // src/components/*-{panel,dialog}.tsx and requires an import from
  // another src/ file, so the next suite cannot land dead. The 32
  // suites wired by staging/2.27.0 (#676, #645-#680) are allowlisted
  // until that branch unions with this one (63 + 8 = 71 tools); the
  // staleness assert below then fails until the allowlist is deleted,
  // so it cannot silently outlive the wiring. On main without either
  // branch this pin fails listing all 40 dead suites (by design).
  const KNOWN_UNWIRED_676 = [
    "ancova-suite-panel",
    "assumption-diagnostics-panel",
    "bayes-t-panel",
    "bench-biophysics-dialog",
    "calibration-lod-panel",
    "chisq-table-panel",
    "chromatography-qc-dialog",
    "cloning-calculator-dialog",
    "correlation-suite-panel",
    "exp-decay-panel",
    "friedman-posthoc-panel",
    "hill-schild-panel",
    "hotelling-mahalanobis-panel",
    "kruskal-dunn-panel",
    "logistic-quick-panel",
    "microbiology-titer-dialog",
    "nonparam-rank-panel",
    "paired-proportions-panel",
    "parametric-survival-panel",
    "pk-dosing-panel",
    "poisson-rates-panel",
    "proportion-trend-panel",
    "radioisotope-decay-dialog",
    "randomization-dialog",
    "reference-intervals-panel",
    "reliability-suite-panel",
    "rm-sphericity-panel",
    "spectroscopy-optics-dialog",
    "trend-changepoint-panel",
    "two-way-anova-panel",
    "viability-assay-dialog",
    "welch-anova-panel",
  ];
  // Pre-existing zero-caller components that are not workbench suites
  // (found by this pin, sweep 179); triage/wire separately, then remove.
  const EXCLUDED_PREEXISTING = [
    "hybrid-export-dialog",
    "office-relink-dialog",
    "r-script-dialog",
    "redacted-diag-dialog",
    "ro-crate-dialog",
    "script-preview-panel",
  ];
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`],
    );
  const srcFiles = walk("src").filter((f) => /\.tsx?$/.test(f));
  const contents = new Map(srcFiles.map((f) => [f, readFileSync(f, "utf8")]));
  const dead: string[] = [];
  for (const file of readdirSync("src/components")) {
    if (!/-(panel|dialog)\.tsx$/.test(file)) continue;
    const base = file.replace(/\.tsx$/, "");
    const self = `src/components/${file}`;
    const hasCaller = srcFiles.some(
      (f) =>
        f !== self &&
        (contents.get(f)!.includes(`/${base}"`) ||
          contents.get(f)!.includes(`/${base}'`)),
    );
    if (!hasCaller) dead.push(base);
  }
  const allowed = new Set([...KNOWN_UNWIRED_676, ...EXCLUDED_PREEXISTING]);
  assert.deepEqual(
    dead.filter((d) => !allowed.has(d)),
    [],
    "panel/dialog components with no src/ caller (wire into the workbench hub or remove)",
  );
  assert.deepEqual(
    [...allowed].filter((a) => !dead.includes(a)),
    [],
    "stale reachability allowlist entries (now wired: delete them, e.g. at the #676 union)",
  );
});

console.log(`\n${passed}/${passed} checks passed.`);
