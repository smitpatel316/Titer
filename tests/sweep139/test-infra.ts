/// <reference types="node" />
// Sweep-139 lane pins (test-infra): CITATION.cff 2.10.0 release date,
// ROADMAP use-project-store line count, scoped-gate fcs-open leg (and
// the general rule that every npm-test-chained test:* script has a
// scoped-gate leg), plane28 wiring completeness, 2.10.0 version/link
// consistency across release surfaces, analysis-params schema
// equivalenceScale parity with the TS params, and the test:sweep139
// wiring this lane owns (script, npm-test chain, scoped-gate leg,
// seq-551 dirScripts — complete only when all five sweep139 lane PRs
// merge). Source pins: these surfaces are files, not importable logic.
// Standalone: node --import tsx tests/sweep139/test-infra.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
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

// ── CITATION.cff: 2.10.0 shipped 2026-12-18, not the 17th ─────────
await pin("CITATION.cff version tracks package.json, date is the ship date", () => {
  const citation = read("../../CITATION.cff");
  ok(citation.includes(`version: ${pkg.version}`), "CITATION version must match package.json");
  // v2.10.0 published 2026-12-18T11:09:07Z (Dec 18 PT); the file said
  // 2026-12-17. Pin the corrected date for this version.
  if (pkg.version === "2.10.0") {
    ok(citation.includes("date-released: 2026-12-18"), "2.10.0 date-released must be 2026-12-18");
    ok(!citation.includes("date-released: 2026-12-17"), "stale 2026-12-17 must not come back");
  }
});

// ── ROADMAP module sizes: count, don't trust the string ────────────
await pin("ROADMAP use-project-store line count matches the file", () => {
  const lines = read("../../src/store/use-project-store.tsx").split("\n").length - 1;
  const formatted = lines.toLocaleString("en-US");
  const roadmap = read("../../ROADMAP.md");
  const at = roadmap.indexOf("src/store/use-project-store.tsx");
  ok(at >= 0, "ROADMAP must name use-project-store.tsx");
  ok(
    roadmap.slice(at, at + 80).includes(`${formatted} L`),
    `ROADMAP use-project-store count must match the file (${formatted} L)`,
  );
});

// ── Scoped gate: every chained test:* script has a leg ─────────────
await pin("scoped gate offers a leg for every npm-test-chained test:* script", () => {
  const gate = read("../../scripts/scoped-gate.mjs");
  const chained = [...pkg.scripts.test.matchAll(/npm run (test:[\w:-]+)/g)].map((m) => m[1]);
  ok(chained.length > 40, "npm test must chain the pin suites");
  for (const script of chained) {
    ok(
      gate.includes(`, [npm, "run", "${script}"]]`),
      `scoped gate must offer a leg running ${script} (fcs-open was the gap)`,
    );
  }
  ok(gate.includes('["fcs-open", [npm, "run", "test:fcs-open"]]'), "fcs-open leg by name");
});

// ── Plane28 wiring: all seven specs, every surface ─────────────────
await pin("plane28 specs wired in script, npm chain, scoped gate, dirScripts", () => {
  const specs = [
    "checkin-r",
    "cumming-log-ratio",
    "seq938-followon",
    "seq946-gap1",
    "seq947-refband",
    "373-fixes-1",
    "373-fixes-2",
  ];
  strictEqual(
    pkg.scripts["test:plane28"],
    specs.map((s) => `node --import tsx tests/plane28/${s}.ts`).join(" && "),
    "test:plane28 runs all seven plane28 specs",
  );
  ok(/(^|&&\s*)npm run test:plane28(\s*&&|$)/.test(pkg.scripts.test), "npm test chains plane28");
  ok(
    read("../../scripts/scoped-gate.mjs").includes('["plane28", [npm, "run", "test:plane28"]]'),
    "scoped gate offers plane28 leg",
  );
  ok(read("../checks.ts").includes('plane28: "test:plane28"'), "seq-551 dirScripts knows plane28");
});

// ── 2.10.0 consistency across release surfaces ──────────────────────
await pin("version and download links agree across release surfaces", () => {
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
    ok(!new RegExp(`releases/download/v(?!${v.replace(/\./g, "\\.")}/)`).test(surface),
      `${rel} must not link an older release's assets`);
  }
  const site = read("../../site/index.html");
  for (const asset of [`Titer-${v}-aarch64.dmg`, `Titer-${v}-windows-x64.exe`, `Titer-${v}-linux.AppImage`]) {
    ok(site.includes(`releases/download/v${v}/${asset}`), `site links ${asset}`);
  }
});

// ── Schema drift: plane28 equivalenceScale in schema and TS ────────
await pin("analysis-params schema equivalenceScale matches TS params", () => {
  const schema = JSON.parse(read("../../src-tauri/src/analysis-params-schema.json")) as Record<
    string,
    { params: { name: string; type: string; enum?: string[] }[] }
  >;
  for (const analysis of ["compare-two-groups", "one-sample-t"]) {
    const param = schema[analysis].params.find((p) => p.name === "equivalenceScale");
    ok(param, `${analysis} must carry equivalenceScale`);
    strictEqual(param!.type, "string", `${analysis} equivalenceScale type`);
    deepStrictEqual(param!.enum, ["raw", "standardized"], `${analysis} equivalenceScale enum`);
  }
  ok(
    read("../../src/lib/project-file-params.ts").includes('equivalenceScale: ["raw", "standardized"]'),
    "TS PARAMS equivalenceScale choices match the schema enum",
  );
});

// ── test:sweep139 wiring (complete when all five lane PRs merge) ───
await pin("test:sweep139 wiring: package, npm chain, scoped gate, dirScripts", () => {
  const lanes = ["checkin-r", "estimation-stats", "export-mcp", "refband-ui", "test-infra"];
  strictEqual(
    pkg.scripts["test:sweep139"],
    lanes.map((lane) => `node --import tsx tests/sweep139/${lane}.ts`).join(" && "),
    "test:sweep139 runs all five sweep139 lane pins",
  );
  ok(
    /(^|&&\s*)npm run test:sweep139(\s*&&|$)/.test(pkg.scripts.test),
    "npm test chains sweep139 as a whole segment",
  );
  ok(
    read("../../scripts/scoped-gate.mjs").includes('["sweep139", [npm, "run", "test:sweep139"]]'),
    "scoped gate offers sweep139 leg",
  );
  ok(read("../checks.ts").includes('sweep139: "test:sweep139"'), "seq-551 dirScripts knows sweep139");
});

console.log(`sweep139/test-infra: ${passed} pins passed`);
