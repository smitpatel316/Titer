/// <reference types="node" />
// Lane C (plane9/gate-surface) pins — gate-surface audit, base c122cf5d.
//
// Run: node --import tsx tests/plane9/gate-surface.ts
//
// What this pins (the wiring contract a silent-dead suite breaks):
//  1. Every standalone suite the audit wired (WIRED below) is reachable
//     from `npm test` (package.json "test" + every `npm run` leg it
//     expands to). FAILS on the base commit: none of the 32 plane-era
//     suites is in the chain there. PASSES on this lane's head.
//  2. The three stale-pin orphans (BLOCKED below) stay OUT of the chain
//     until their pins are fixed — wiring one now reds the gate. Each
//     carries the evidence for its staleness; deleting a line here
//     without wiring+fixing the file fails check 4 (unclassified).
//  3. tests/release-channel.ts stays intentionally standalone (live
//     network checks against the release channel; own script
//     `test:release-channel`, never part of `npm test`).
//  4. No unclassified orphans: every tests/**/*.ts file is wired (1),
//     checks.ts-imported/registered, a lib/helper imported by another
//     test file, a Playwright spec under tests/ui, referenced by a
//     Playwright/scoped-gate config, this file, or classified above.
//  5. checks.ts register invariant: every tests/checks/*.ts module
//     (except types.ts) is imported by tests/checks.ts and its
//     register function is actually called — no dead registrations.
//  6. E2E floor (derived-count tripwire, floors not exact counts):
//     >= 36 Playwright specs and >= 875 `expect(` assertions in them
//     (audit counts on c122cf5d: 36 specs, 875 expect( in *.spec.ts).
//  7. scripts/scoped-gate.mjs exposes "plane" and "gate-surface" legs.
//
// No network, no webR, no corpus: pure source-text audit, fast anywhere.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SELF = "tests/plane9/gate-surface.ts";
const rel = (p: string) => relative(ROOT, p).split("\\").join("/");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

let failures = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// --- the audit's wiring decision (base c122cf5d) ---------------------------
// 32 standalone plane-era suites that PASS on c122cf5d and were silent-dead
// (header run-commands only; never in `npm test`, CI, or the scoped gate).
const WIRED = [
  "tests/linux-smoke.ts",
  "tests/a11y-docs-truth.ts",
  "tests/seq758-mcp-stale.ts",
  "tests/sweep127/flow-gate-import.ts",
  "tests/plane/format-fuzz.ts",
  "tests/plane/stats-correctness.ts",
  "tests/plane2/analysis-surface.ts",
  "tests/plane2/format-remainders.ts",
  "tests/plane2/graph-text-legend.ts",
  "tests/plane2/guidance-workflows.ts",
  "tests/plane2/heatmap-mv-grouping.ts",
  "tests/plane2/navigator-zoom.ts",
  "tests/plane2/tables.ts",
  "tests/plane3/axis-scales.ts",
  "tests/plane3/bar-xy-appearance.ts",
  "tests/plane3/layout-objects.ts",
  "tests/plane3/survival-small-format.ts",
  "tests/plane3/xy-lines.ts",
  "tests/plane4/cancel-candidates.ts",
  "tests/plane4/cif-dedupe.ts",
  "tests/plane4/hardening-inset.ts",
  "tests/plane4/hardening-tables.ts",
  "tests/plane4/hardening.ts",
  "tests/plane4/partials-completion.ts",
  "tests/plane4/postland-legs.ts",
  "tests/plane5/graph-picture.ts",
  "tests/plane5/graph-types.ts",
  "tests/plane5/integration-prep.ts",
  "tests/plane5/ln-ticks.ts",
  "tests/plane5/ole2-pzm.ts",
  "tests/plane5/ux-remainders.ts",
  "tests/plane5/ytitle-paper.ts",
] as const;

// Stale pins: FAIL on c122cf5d for pin-drift reasons (evidence in PR body).
// Wiring any of these reds `npm test`; fix the pin first, then move it here.
const BLOCKED: Record<string, string> = {
  "tests/parity-mediums/parity-mediums.ts":
    "rm-anova dfMethod enum pin expects 3 methods; schema ships 4 with \"auto\" (src/lib/project-file-params.ts) — stale pin",
  "tests/plane/equiv-staleness.ts":
    "761 createGraph mock ignores shipped create-with-name; fix owned by open PR #199 — stale pin",
  "tests/plane3/remainders-round12.ts":
    "registry-count pins expect 63 graphs / README 60+5; registry ships 66 — stale count pins",
};

// Intentionally standalone (own script, live environment): never in npm test.
const CLASSIFIED_STANDALONE: Record<string, string> = {
  "tests/release-channel.ts": "live network release-channel checks (own test:release-channel script)",
};

// --- inventory -------------------------------------------------------------
function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}
const allTestFiles = walk(join(ROOT, "tests"))
  .filter((p) => p.endsWith(".ts") || p.endsWith(".tsx"))
  .map(rel)
  .sort();

// Import graph over tests/** (relative specifiers only).
const imported = new Set<string>();
for (const f of allTestFiles) {
  const text = read(f);
  for (const m of text.matchAll(/from\s+"(\.[^"]+)"/g)) {
    const target = join(dirname(join(ROOT, f)), m[1]!);
    for (const cand of [`${target}.ts`, `${target}.tsx`]) {
      const r = rel(cand);
      if (allTestFiles.includes(r)) imported.add(r);
    }
  }
}

// `npm test` reachability: test script + transitive `npm run` legs.
const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
const reachable = new Set<string>(["test"]);
const queue = ["test"];
while (queue.length) {
  const cur = queue.pop()!;
  const body = pkg.scripts[cur] ?? "";
  for (const m of body.matchAll(/npm run ([\w:.-]+)/g)) {
    if (!reachable.has(m[1]!)) {
      reachable.add(m[1]!);
      queue.push(m[1]!);
    }
  }
}
const chainText = [...reachable].map((s) => pkg.scripts[s] ?? "").join("\n");
const inChain = (f: string) => chainText.includes(f);

// Config texts that legitimately reference test files without imports.
const configFiles = [
  ...readdirSync(ROOT).filter((n) => /^playwright.*\.config\.ts$/.test(n)),
  "scripts/scoped-gate.mjs",
];
const configText = configFiles.map((f) => read(f)).join("\n");
const checksText = read("tests/checks.ts");

// --- 1+2: wired / blocked --------------------------------------------------
const unwired = WIRED.filter((f) => !inChain(f));
check(
  `all ${WIRED.length} audited suites are in the npm test chain`,
  unwired.length === 0,
  unwired.length ? `missing: ${unwired.join(", ")}` : "",
);
for (const [f, why] of Object.entries(BLOCKED)) {
  check(`blocked stale pin stays unwired: ${f}`, !inChain(f), `${why}; fix, then wire`);
}

// --- 3+4: classification completeness --------------------------------------
const unclassified: string[] = [];
for (const f of allTestFiles) {
  if (f === SELF) continue;
  if ((WIRED as readonly string[]).includes(f)) continue;
  if (f in BLOCKED) continue;
  if (f in CLASSIFIED_STANDALONE) continue;
  if (f.startsWith("tests/ui/") && f.endsWith(".spec.ts")) continue; // Playwright testDir: specs
  if (f.startsWith("tests/ui/") && f.endsWith("-fixture.tsx")) continue; // Playwright harness entries
  if (imported.has(f)) continue; // lib / helper / registered module
  if (configText.includes(f)) continue; // e.g. tests/ui/global-setup.ts
  if (inChain(f)) continue; // any other directly-chained suite
  unclassified.push(f);
}
check(
  "no unclassified orphan test files",
  unclassified.length === 0,
  unclassified.length ? unclassified.join(", ") : "",
);

// --- 5: checks.ts register invariant ---------------------------------------
const checksDirFiles = allTestFiles.filter((f) => f.startsWith("tests/checks/") && f.endsWith(".ts"));
for (const f of checksDirFiles) {
  const stem = f.slice("tests/checks/".length, -".ts".length);
  if (stem === "types") continue;
  const importLine = checksText.match(new RegExp(`import\\s*\\{\\s*(\\w+)\\s*\\}\\s*from\\s*"\\./checks/${stem}"`));
  check(`checks.ts imports tests/checks/${stem}.ts`, importLine !== null);
  if (importLine) {
    const called = new RegExp(`${importLine[1]!}\\(check\\b`).test(checksText);
    check(`checks.ts calls ${importLine[1]!}`, called);
  }
}
// The one plane module registered into checks.ts must stay registered.
check(
  "checks.ts registers plane3/axis-frame-inspector",
  checksText.includes('from "./plane3/axis-frame-inspector"') && /registerAxisFrameInspectorChecks\(check\b/.test(checksText),
);

// --- 6: E2E floors ----------------------------------------------------------
const specs = allTestFiles.filter((f) => f.startsWith("tests/ui/") && f.endsWith(".spec.ts"));
const expectCount = specs.reduce((n, f) => n + (read(f).match(/expect\(/g)?.length ?? 0), 0);
check(`Playwright spec count >= 36 (got ${specs.length})`, specs.length >= 36);
check(`Playwright expect( assertions >= 875 (got ${expectCount})`, expectCount >= 875);
check(
  "playwright.config.ts testDir is tests/ui",
  read("playwright.config.ts").includes('testDir: "./tests/ui"'),
);

// --- 7: scoped-gate legs ----------------------------------------------------
const scopedGate = read("scripts/scoped-gate.mjs");
check('scoped gate exposes "plane" leg', /\[["']plane["']/.test(scopedGate));
check('scoped gate exposes "gate-surface" leg', /\[["']gate-surface["']/.test(scopedGate));

console.log(
  `\ngate-surface: ${allTestFiles.length} tests/**/*.{ts,tsx} inventoried; ` +
    `${WIRED.length} wired by this lane, ${Object.keys(BLOCKED).length} blocked-stale, ` +
    `${Object.keys(CLASSIFIED_STANDALONE).length} classified-standalone; ${failures} failure(s)`,
);
if (failures > 0) {
  console.log("gate-surface pins FAILED");
  process.exit(1);
}
console.log("gate-surface: all pins pass");
