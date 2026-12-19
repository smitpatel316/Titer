/// <reference types="node" />
// Sweep-140 lane pins (test-infra): window e2fc5b48..23729c29
// (2.11.0 + 2.12.0). Masking/vacuous pins found in the new
// plane29/plane30/sweep138/sweep139 + UI specs, the seq-551
// scoped-gate leg probe, pin-mutation-audit argument handling, the
// seq750-print headless-batch membership pin, 2.12.0 version/count
// consistency, and the test:sweep140 wiring this lane owns
// (script, npm-test chain, scoped-gate leg, seq-551 dirScripts —
// complete only when all five sweep140 lane PRs merge).
// Source pins: these surfaces are files/harnesses, not importable
// logic. Standalone: node --import tsx tests/sweep140/test-infra.ts
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const pkg = JSON.parse(read("../../package.json")) as {
  version: string;
  scripts: Record<string, string>;
};

await pin("CITATION.cff version tracks package.json, 2.12.0 date is the ship date", () => {
  const citation = read("../../CITATION.cff");
  ok(citation.includes(`version: ${pkg.version}`), "CITATION version must match package.json");
  // v2.12.0 published 2026-12-18T21:04:31Z (Dec 18 PT).
  if (pkg.version === "2.12.0") {
    ok(citation.includes("date-released: 2026-12-18"), "2.12.0 date-released must be 2026-12-18");
  }
});

await pin("64 analyses / 69 graph types consistent on public surfaces", () => {
  const readme = read("../../README.md");
  ok(readme.includes("**64 analyses**"), "README analysis count 64 (ICC + kappa)");
  ok(
    readme.includes("**69 graph types** (64 in the standard pickers, plus 5 opt-in FlowJo types)"),
    "README graph count 69 (radar)",
  );
  const prompt = read("../../src/lib/ai-prompt.ts");
  ok(prompt.includes("64 analysis types"), "AI prompt analysis count 64");
  ok(
    prompt.includes("64 graph types, plus five flow graphs"),
    "AI prompt graph count 64 + 5 flow = 69",
  );
  ok(!prompt.includes("62 analysis types"), "62 is stale");
  ok(!readme.includes("**62 analyses**") && !readme.includes("**68 graph types**"), "stale counts gone");
});

await pin("2.12.0 version and download links agree across release surfaces", () => {
  const v = pkg.version;
  ok(read("../../src-tauri/Cargo.toml").includes(`version = "${v}"`), "Cargo.toml version");
  ok(
    read("../../src-tauri/Cargo.lock").includes(`name = "titer"\nversion = "${v}"`),
    "Cargo.lock titer version",
  );
  const lock = JSON.parse(read("../../package-lock.json")) as {
    version: string;
    packages: Record<string, { version: string }>;
  };
  strictEqual(lock.version, v, "package-lock version");
  strictEqual(lock.packages[""].version, v, "package-lock root version");
  ok(read("../../src/lib/whats-new.ts").includes(`version: "${v}"`), "what's-new newest entry");
  for (const rel of ["../../README.md", "../../site/index.html"]) {
    const surface = read(rel);
    ok(surface.includes(`releases/download/v${v}/Titer-${v}-x64.dmg`), `${rel} Intel DMG link`);
    ok(
      !new RegExp(`releases/download/v(?!${v.replace(/\./g, "\\.")}/)`).test(surface),
      `${rel} must not link an older release's assets`,
    );
  }
});

await pin("seq-551 scoped-gate leg probe is anchored, not substring", () => {
  const src = read("../checks.ts");
  ok(
    !src.includes('gate.includes(`["${dir}", [npm, "run", "${script}"]]` )'.replace("] )", "])")),
    "substring gate-leg probe is gone (a commented leg must not vouch)",
  );
  ok(src.includes('new RegExp(`^\\\\s*\\\\["${esc(dir)}"'), "gate leg matched as a live line");
});

await pin("pin-mutation audit refuses unknown and duplicated flags", () => {
  const src = read("../../scripts/pin-mutation-audit.mjs");
  ok(src.includes("unknown argument:"), "typo'd/--only=<ids> flags refuse, not full sample");
  ok(src.includes("given more than once"), "duplicated flags refuse");
  ok(src.includes("needs a nonempty value"), "valueless flags still refuse");
});

await pin("radar/venn SVG export legs run unconditionally", () => {
  for (const spec of ["../ui/radar-power.spec.ts", "../ui/venn-upset.spec.ts"]) {
    const src = read(spec);
    ok(!src.includes("if (exported)"), `${spec}: no conditional export assertion`);
  }
  for (const fixture of ["../ui/radar-power-fixture.tsx", "../ui/venn-upset-fixture.tsx"]) {
    ok(read(fixture).includes("loadPlotly()"), `${fixture}: exposes Plotly for toImage`);
  }
});

await pin("seq953 lit-row pin names the exact rows; plane30 D4b is equality", () => {
  ok(
    read("../ui/seq953-selection.spec.ts").includes('toEqual(["Row 1", "Row 4"])'),
    "lit rows are exactly resting + reflected, not any two",
  );
  const a = read("../plane30/a.ts");
  ok(a.includes("stops === opens && captures === opens"), "D4b counts equal openPair calls");
  ok(!a.includes("stops >= 4"), "D4b >= floor is gone");
});

await pin("seq750-print is pinned in the headless batch inventory", () => {
  ok(
    read("../plane27/e2e-headless.ts").includes('"seq750-print.spec.ts"'),
    "inventory asserts seq750-print batch membership",
  );
  ok(
    read("../../scripts/run-headless-e2e.mjs").includes('"tests/ui/seq750-print.spec.ts"'),
    "headless batch runs seq750-print",
  );
});

await pin("plane29/plane30/sweep138/sweep139 wiring complete on every surface", () => {
  const gate = read("../../scripts/scoped-gate.mjs");
  const checks = read("../checks.ts");
  for (const dir of ["plane29", "plane30", "sweep138", "sweep139"]) {
    ok(pkg.scripts[`test:${dir}`], `test:${dir} script exists`);
    ok(
      new RegExp(`(^|&&\\s*)npm run test:${dir}(\\s*&&|$)`).test(pkg.scripts.test),
      `npm test chains ${dir}`,
    );
    ok(gate.includes(`["${dir}", [npm, "run", "test:${dir}"]]`), `scoped gate offers ${dir}`);
    ok(checks.includes(`${dir}: "test:${dir}"`), `dirScripts knows ${dir}`);
  }
});

await pin("test:sweep140 wiring: package, npm chain, scoped gate, dirScripts", () => {
  const lanes = ["stats-new", "graphs", "store-ui", "mcp-rust", "test-infra"];
  strictEqual(
    pkg.scripts["test:sweep140"],
    lanes.map((lane) => `node --import tsx tests/sweep140/${lane}.ts`).join(" && "),
    "test:sweep140 runs all five sweep140 lane pins",
  );
  ok(
    /(^|&&\s*)npm run test:sweep139(\s*&&\s*)npm run test:sweep140(\s*&&|$)/.test(pkg.scripts.test),
    "npm test chains sweep140 right after sweep139",
  );
  ok(
    read("../../scripts/scoped-gate.mjs").includes('["sweep140", [npm, "run", "test:sweep140"]]'),
    "scoped gate offers sweep140 leg",
  );
  ok(read("../checks.ts").includes('sweep140: "test:sweep140"'), "seq-551 dirScripts knows sweep140");
});

console.log(`sweep140/test-infra: ${passed} pins passed`);
