/// <reference types="node" />
// Sweep-138 lane pins (test-infra): harness bugs that masked failures
// in the seq922/923/931-935 test-infra window, plus the cycle-138
// wiring this lane owns (test:sweep138 script, npm-test chain,
// scoped-gate leg, seq-551 dirScripts entry — complete only when all
// five sweep138 lane PRs merge). Source pins where the surface is a
// shell/Python/Playwright harness not importable from node; each
// fails on base 98bc6fce and passes on this lane head by construction.
// Standalone: node --import tsx tests/sweep138/test-infra.ts
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

await pin("suite.py: empty --only refuses instead of running all 102", () => {
  const src = read("../../e2e/mcp/suite.py");
  ok(src.includes("if args.only is not None:"), "--only presence, not truthiness, gates the filter");
  ok(src.includes("--only names no cases"), "empty --only is an error");
  ok(src.includes("set(only) if only is not None else None"), "empty only set is not widened to all");
});

await pin("mock reset clears queued openings, keeps mounted menu tree", () => {
  const src = read("../ui/tauri-internals-mock.ts");
  ok(src.includes("state.openings.length = 0;"), "reset clears openings queue");
  ok(!src.includes("menuChildren.clear();"), "reset keeps the mounted menu's children");
});

await pin("multi-window: page B diagnostics registered before goto", () => {
  const src = read("../ui/multi-window.spec.ts");
  const diagAt = src.indexOf("registerPageDiagnostics(pageB)");
  const gotoAt = src.indexOf("pageB.goto(URL_B)");
  ok(diagAt >= 0 && gotoAt > diagAt, "diagB attaches before navigation (load errors caught)");
});

await pin("pin-mutation audit: flag values, unknown ids, same-mutant addressing", () => {
  const src = read("../../scripts/pin-mutation-audit.mjs");
  ok(src.includes("needs a nonempty value"), "valueless --only/--write-report refuse");
  ok(src.includes("value.trim() === \"\""), "empty/whitespace flag values refuse too");
  ok(src.includes("--only names unknown sample ids"), "unknown --only ids refuse even mixed with valid");
  ok(src.includes("pin not found in"), "classifier refuses an unfound pin instead of 'behavioral'");
  ok(
    src.includes("${r.mutant.replace}"),
    "addressed requires same find AND replace, not find alone",
  );
});

await pin("e2e-headless inventory: bounded case lists, title + batch-array evidence", () => {
  const src = read("../plane27/e2e-headless.ts");
  ok(src.includes('numericSrc.indexOf("\\n]", numericStart)'), "numeric list parse is bounded");
  ok(src.includes('stateSrc.indexOf("\\n]", stateStart)'), "state list parse is bounded");
  ok(src.includes('coreSpec.includes(`test("${name}:`)'), "core evidence is a test title, not a substring");
  ok(src.includes("batchBody"), "batch evidence parses the array, comments stripped");
});

await pin("headless-core pzfx round-trip exports to a distinct path", () => {
  const src = read("../ui/headless-core.spec.ts");
  // Both the round-trip and the negative control export to the
  // distinct path (base: only the negative control did).
  strictEqual(
    src.split('save-project", { path: "/mock/home/survival-export.pzfx", format: "pzfx" }').length - 1,
    2,
    "pzfx round-trip export does not overwrite the seeded input (no-op save cannot pass)",
  );
});

await pin("plane27/d G1 compares per-file corpus counts", () => {
  const src = read("../plane27/d.ts");
  ok(
    src.includes("JSON.stringify(corpus.perFile) === JSON.stringify(cPerFile)"),
    "report per-file numbers must match recomputation, not just totals",
  );
});

await pin("headless harness: vacuous checks and status failures refuse", () => {
  const src = read("../plane27/headless-harness.ts");
  ok(src.includes("vacuous numeric check"), "fieldless numeric check throws");
  ok(src.includes("assertedForKind"), "only the selected kind's fields count as asserted");
  ok(src.includes('expect(status, `outcome ${i} status`).toBe("computed")'), "non-computed status fails");
});

await pin("numeric fixture: stable menu rids, unknown rid throws, reset clears flow state", () => {
  const src = read("../ui/headless-numeric-fixture.tsx");
  ok(src.includes("menuSpecRids"), "menu triple rid is stable per spec");
  ok(src.includes("mock menu append: unknown rid"), "unknown menu rid throws instead of discarding");
  ok(src.includes("flowCompensation.clear();"), "reset clears fixture flow compensation");
});

await pin("side-by-side launch verifies provenance before killing prior app", () => {
  const src = read("../../qa/side-by-side-v1/harness/run-linux-side-by-side.sh");
  const shaAt = src.indexOf("no staged sha256/run dir");
  const killAt = src.indexOf('kill "$SBS_APP_PID"', src.indexOf("sbs_launch()"));
  ok(shaAt >= 0 && killAt > shaAt, "sha/run-dir refusal precedes killing the running app");
});

await pin("mac-gate: git-status failure stops gate; vite must claim :1420 in its log", () => {
  const src = read("../../scripts/mac-gate.sh");
  ok(src.includes("GIT STATUS FAILED"), "broken git status is not read as clean");
  ok(src.includes('grep -q "localhost:1420" "$WT/mac-vite-dev.log"'), "our vite log must claim :1420");
  ok(src.includes("NO_COLOR=1"), "vite log carries no ANSI splitting the URL");
});

await pin("seq-551 wiring checks are boundary-anchored, not substring", () => {
  const src = read("../checks.ts");
  ok(src.includes("const runsScript ="), "npm-test chain matched per && segment");
  ok(src.includes("const runsPinFile ="), "pin files matched per && segment");
  ok(!src.includes("scripts.test?.includes(`npm run ${script}`)"), "substring chain probe is gone");
  ok(src.includes("commented leg does not count"), "matcher excludes shell comments behaviorally");
});

await pin("test:sweep138 wiring: package, npm chain, scoped gate, dirScripts", () => {
  const pkg = JSON.parse(read("../../package.json")) as { scripts: Record<string, string> };
  const lanes = ["stats-formulas", "prism-converter", "flow-rust", "ui-store", "test-infra"];
  strictEqual(
    pkg.scripts["test:sweep138"],
    lanes.map((lane) => `node --import tsx tests/sweep138/${lane}.ts`).join(" && "),
    "test:sweep138 runs all five sweep138 lane pins",
  );
  ok(
    /(^|&&\s*)npm run test:sweep138(\s*&&|$)/.test(pkg.scripts.test),
    "npm test chains sweep138 as a whole segment",
  );
  ok(
    read("../../scripts/scoped-gate.mjs").includes('["sweep138", [npm, "run", "test:sweep138"]]'),
    "scoped gate offers sweep138 leg",
  );
  ok(read("../checks.ts").includes('sweep138: "test:sweep138"'), "seq-551 dirScripts knows sweep138");
});

console.log(`sweep138/test-infra: ${passed} pins passed`);
