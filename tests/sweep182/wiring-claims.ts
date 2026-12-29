// Sweep cycle 182 lane A pins (wiring / claims). UNRUN in-lane
// (code-reading only); drain wires test:sweep182 script, chain, and
// scoped leg AFTER staging/2.30.0 (#798) merges: on main 799d1e6c
// the 12 suites below are zero-caller (no registry/hub/MCP/scoped
// leg/cap-registry entry), so checks 1-2 are red by design until
// #798 lands. Check 4 is red even on #798 until the drain validates
// the HTS direction field in the MCP adapter (semantic change,
// flagged in the PR body).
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

// #799-#810: 6 stats panels + 6 lab dialogs.
const NEW_TOOLS = [
  ["ordinal-logistic", "panel", "Statistics & Power"],
  ["beta-regression", "panel", "Statistics & Power"],
  ["kalman-filter", "panel", "Statistics & Power"],
  ["markov-chain", "panel", "Statistics & Power"],
  ["firth-logistic", "panel", "Statistics & Power"],
  ["moran-spatial", "panel", "Statistics & Power"],
  ["qnmr-purity", "dialog", "Molecular & Wet Lab"],
  ["cd-ellipticity", "dialog", "Molecular & Wet Lab"],
  ["hts-zprime-ssmd", "dialog", "Pharmacology & Assays"],
  ["protein-purification", "dialog", "Molecular & Wet Lab"],
  ["gibson-assembly", "dialog", "Molecular & Wet Lab"],
  ["itc-thermodynamics", "dialog", "Molecular & Wet Lab"],
] as const;

check("12 suites #799-#810 are registered, hub-dispatched and MCP-adapted (368 total)", () => {
  assert.equal(WORKBENCH_TOOLS.length, 368);
  const byCategory = new Map<string, number>();
  for (const tool of WORKBENCH_TOOLS) {
    byCategory.set(tool.category, (byCategory.get(tool.category) ?? 0) + 1);
  }
  assert.equal(byCategory.get("Pharmacology & Assays"), 61);
  assert.equal(byCategory.get("Molecular & Wet Lab"), 104);
  assert.equal(byCategory.get("Clinical & Method Comparison"), 44);
  assert.equal(byCategory.get("Statistics & Power"), 138);
  assert.equal(byCategory.get("Publishing & QC"), 21);
  const hub = src("src/components/lab-workbench-dialog.tsx");
  const calc = src("src/lib/workbench-calculator.ts");
  for (const [id, kind, category] of NEW_TOOLS) {
    const tool = WORKBENCH_TOOLS.find((t) => t.id === id);
    assert.ok(tool, `registry missing ${id}`);
    assert.equal(tool.kind, kind, `${id} kind`);
    assert.equal(tool.category, category, `${id} category`);
    if (kind === "panel") {
      assert.ok(hub.includes(`case "${id}":`), `hub panel case missing ${id}`);
    } else {
      assert.ok(
        hub.includes(`openDialogId === "${id}"`),
        `hub dialog mount missing ${id}`,
      );
    }
    assert.ok(calc.includes(`case "${id}":`), `MCP adapter missing ${id}`);
    const example = WORKBENCH_MCP_EXAMPLES[id];
    assert.ok(example, `MCP example missing ${id}`);
    const r = runWorkbenchCalculator(id, example) as {
      ok?: boolean;
      error?: string;
    };
    assert.ok(!r?.error && r?.ok !== false, `${id} example must compute: ${r?.error}`);
  }
});

check("every npm-test-chained test:* script has a scoped-gate leg", () => {
  // Sweep 182: the 12 new scripts were chained in package.json but
  // were the only chained scripts with no scoped-gate leg; no pin
  // covered chained-script -> leg completeness (gate-surface only
  // inventories files, seq-551 only pins directory scripts).
  const pkg = JSON.parse(src("package.json")) as {
    scripts: Record<string, string>;
  };
  const gate = src("scripts/scoped-gate.mjs");
  const chained = [...pkg.scripts.test.matchAll(/npm run (test:[^ &]+)/g)].map(
    (m) => m[1],
  );
  assert.ok(chained.length > 0);
  for (const script of chained) {
    assert.ok(
      new RegExp(`^\\s*\\["[^"]+", \\[npm, "run", "${script}"\\]`, "m").test(gate),
      `scoped-gate leg missing for chained script ${script}`,
    );
  }
});

check("whats-new newest hub count and roadmap v5 wiring note agree with registry", () => {
  const whatsNew = src("src/lib/whats-new.ts");
  // Sweep 184: the newest entry is historical (2.32.0 shipped at 188;
  // Batches 61-68 are unreleased on main at 220). Equality with the
  // registry forced retro-editing that entry — pin title/body
  // agreement and no overclaim beyond the registry instead.
  // Sweep 187: slice to the second entry generically — the hard-coded
  // 2.31.0 bound went stale at the 2.32.0 roll and silently widened
  // this pin to five entries (first-match counts still passed).
  const firstEntry = whatsNew.indexOf('version: "');
  const secondEntry = whatsNew.indexOf('version: "', firstEntry + 1);
  const newest = whatsNew.slice(0, secondEntry);
  const titleCount = newest.match(/grows to (\d+) tools/);
  const hubCount = newest.match(/hub of (\d+) tools/);
  assert.ok(titleCount && hubCount, "whats-new hub count claim missing");
  assert.equal(Number(hubCount[1]), Number(titleCount[1]));
  assert.ok(Number(hubCount[1]) <= WORKBENCH_TOOLS.length);
  const roadmap = src("docs/roadmap-2027-v5.md");
  assert.ok(roadmap.includes("Baseline Shipped Through Batch 54 (`9154941a`)"));
  assert.ok(roadmap.includes("1,217 `tests/**/*.{ts,tsx}` files inventoried, 330 Playwright E2E specs, 3,491 assertions"));
  assert.ok(
    roadmap.includes("not reachable from the app/MCP on main at the baseline"),
    "roadmap v5 must not call the unwired baseline suites hub-shipped",
  );
  assert.ok(
    roadmap.includes("scoped-gate leg"),
    "roadmap v5 operating rules must name the scoped-gate leg surface",
  );
});

check("HTS hit-calling MCP direction typo fails loudly (not the low branch)", () => {
  // The #798 adapter passes input.direction through unvalidated and
  // computeHitCalling treats anything !== "high" as "low", so a typo
  // silently calls hits in the wrong direction (179 A4 pattern).
  const values = [10, 11, 9, 12, 10, 8, 11, 10, 42, 55];
  const good = runWorkbenchCalculator("hts-zprime-ssmd", {
    mode: "hit-calling",
    values,
    threshold: 3,
    direction: "high",
  }) as { ok?: boolean; error?: string };
  assert.ok(!good?.error && good?.ok !== false, `valid direction must compute: ${good?.error}`);
  const bad = runWorkbenchCalculator("hts-zprime-ssmd", {
    mode: "hit-calling",
    values,
    threshold: 3,
    direction: "sideways",
  }) as { ok?: boolean; error?: string };
  assert.ok(
    bad?.error?.includes("direction"),
    `unknown direction must error naming direction, got ${JSON.stringify(bad).slice(0, 200)}`,
  );
});

console.log(`\n${passed}/${passed} checks passed.`);
