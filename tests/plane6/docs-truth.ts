/// <reference types="node" />
// Plane 6 lane E — docs truth: every count in the public docs is derived
// from the code that owns it, never from a second hardcoded copy.
//
//   graph types   GraphType union (src/store/types.ts) split into the
//                 picker-offered types (GRAPH_OPTIONS_BY_TABLE in
//                 src/views/graphs/index.ts) and the opt-in flow types.
//   analyses      AnalysisType union (src/stats/types.ts).
//   MCP tools     ALLOWLIST_GROUPS tool lists (src-tauri/src/mcp/
//                 settings.rs); the read-only split is read from the
//                 server instructions in src-tauri/src/mcp.rs.
//   palettes      PALETTES entries (src/lib/palettes.ts).
//   Prism parity  the largest "N of 470" the What's New history claims
//                 (src/lib/whats-new.ts); the README percent must be
//                 that fraction's arithmetic, not a stale round number.
//   R version     R_VERSION (src/stats/webr.ts).
//
// Run: node --import tsx tests/plane6/docs-truth.ts
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

let failures = 0;
let checks = 0;
function check(name: string, cond: boolean, detail = ""): void {
  checks++;
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const unionMembers = (src: string, typeName: string): string[] => {
  const m = src.match(new RegExp(`export type ${typeName}\\s*=\\s*([\\s\\S]*?);`));
  if (!m) throw new Error(`${typeName} union not found`);
  return [...m[1].matchAll(/\|\s*"([^"]+)"/g)].map((x) => x[1]);
};

// --- Graph types -------------------------------------------------------
const graphUnion = unionMembers(read("src/store/types.ts"), "GraphType");
const flowGraphs = graphUnion.filter((g) => g.startsWith("flow-"));
const graphsSrc = read("src/views/graphs/index.ts");
const pickerBlock = graphsSrc.slice(
  graphsSrc.indexOf("export const GRAPH_OPTIONS_BY_TABLE"),
  graphsSrc.indexOf("const SUMMARY_GRAPHS"),
);
const pickerValues = new Set(
  [...pickerBlock.matchAll(/optionsFor\(\[([\s\S]*?)\]\)/g)].flatMap((m) =>
    [...m[1].matchAll(/"([a-z0-9\-]+)"/g)].map((x) => x[1]),
  ),
);
check(
  "every non-flow graph type is picker-offered and no flow type is",
  graphUnion.filter((g) => !g.startsWith("flow-")).every((g) => pickerValues.has(g)) &&
    flowGraphs.every((g) => !pickerValues.has(g)),
  `union=${graphUnion.length} picker=${pickerValues.size} flow=${flowGraphs.length}`,
);
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const readme = read("README.md");
check(
  "README graph-type count matches the registry",
  readme.includes(
    `**${graphUnion.length} graph types** (${pickerValues.size} in the standard pickers, plus ${flowGraphs.length} opt-in FlowJo types)`,
  ),
  `registry total=${graphUnion.length} picker=${pickerValues.size} flow=${flowGraphs.length}`,
);
check(
  "AI starter prompt graph-type count matches the pickers",
  read("src/lib/ai-prompt.ts").includes(
    `${pickerValues.size} graph types, plus ${WORDS[flowGraphs.length]} flow graphs with the FlowJo module`,
  ),
  `picker=${pickerValues.size}`,
);

// --- Analyses ----------------------------------------------------------
const analysisUnion = unionMembers(read("src/stats/types.ts"), "AnalysisType");
check(
  "README analysis count matches the AnalysisType union",
  readme.includes(`**${analysisUnion.length} analyses**`),
  `union=${analysisUnion.length}`,
);
check(
  "AI starter prompt analysis count matches the union",
  read("src/lib/ai-prompt.ts").includes(`${analysisUnion.length} analysis types`),
  `union=${analysisUnion.length}`,
);

// --- MCP tools ---------------------------------------------------------
const settings = read("src-tauri/src/mcp/settings.rs");
const toolLists = [...settings.matchAll(/tools:\s*&\[([\s\S]*?)\]/g)];
const allowlistTotal = toolLists.reduce(
  (sum, m) => sum + [...m[1].matchAll(/"titer_[a-z_]+"/g)].length,
  0,
);
const mcpSrc = read("src-tauri/src/mcp.rs");
const split = mcpSrc.match(/(\d+) of the (\d+) are read-only and (\d+) are not/);
check("server instructions state a read-only split", split !== null);
const readOnly = split ? Number(split[1]) : -1;
const mutating = split ? Number(split[3]) : -1;
check(
  "allowlist inventory equals the instructed total",
  allowlistTotal === (split ? Number(split[2]) : -1),
  `allowlist=${allowlistTotal}`,
);
check(
  "README MCP tool counts match the server inventory",
  readme.includes(`It offers ${allowlistTotal} tools: ${readOnly} only read, ${mutating} that can change data or run actions`),
  `total=${allowlistTotal} read=${readOnly} mutating=${mutating}`,
);
check(
  "AI Connections dialog MCP split matches the server inventory",
  read("src/components/ai-connections-dialog.tsx").includes(
    `There are ${readOnly} read-only and ${mutating} that can`,
  ),
  `read=${readOnly} mutating=${mutating}`,
);

// --- Palettes ----------------------------------------------------------
const palettesSrc = read("src/lib/palettes.ts");
const paletteNames = [...palettesSrc.matchAll(/^\s+name:\s*"([^"]+)"/gm)].map((m) => m[1]);
check(
  "README palette count matches PALETTES",
  readme.includes(`${paletteNames.length} palettes`),
  `palettes=${paletteNames.length}`,
);

// --- Prism parity ------------------------------------------------------
const whatsNew = read("src/lib/whats-new.ts");
const parityClaims = [...whatsNew.matchAll(/(\d+) of 470/g)].map((m) => Number(m[1]));
const parityBest = Math.max(...parityClaims);
const parityPct = ((parityBest / 470) * 100).toFixed(1);
check(
  "README parity fraction matches the What's New inventory",
  readme.includes(`${parityBest} of 470`),
  `whats-new best=${parityBest} of ${parityClaims.length} claims`,
);
check(
  "README parity percent is the fraction's arithmetic",
  readme.includes(`${parityPct}%`),
  `expected ${parityPct}% from ${parityBest}/470`,
);
check(
  "README drops the unverifiable exact Prism-10 catalogue count",
  !readme.includes("all 56 analyses in GraphPad Prism 10's catalogue"),
);

// --- R version + suite size -------------------------------------------
const rVersion = read("src/stats/webr.ts").match(/export const R_VERSION = "([^"]+)"/)?.[1];
check(
  "README R version matches the shipped webR build",
  rVersion !== undefined && readme.includes(`(webR, R ${rVersion})`),
  `R_VERSION=${rVersion}`,
);
const countRegistrations = (source: string) => source.match(/^\s*check\(/gm)?.length ?? 0;
const registeredChecks =
  countRegistrations(read("tests/checks.ts")) +
  readdirSync(join(ROOT, "tests/checks"))
    .filter((name) => name.endsWith(".ts"))
    .reduce((sum, name) => sum + countRegistrations(read(`tests/checks/${name}`)), 0);
check(
  "README check-count lower bound holds",
  readme.includes("over 2,100 checks") && registeredChecks > 2100,
  `registrations=${registeredChecks}`,
);

// --- Site + roadmap structure -----------------------------------------
const pkgVersion = (JSON.parse(read("package.json")) as { version: string }).version;
check(
  "site download page names the current release",
  read("site/index.html").includes(`Version ${pkgVersion}`),
  `package.json=${pkgVersion}`,
);
for (const rel of [
  "src/views/graphs/format-sections.tsx",
  "src/lib/vector-export.ts",
  "src-tauri/src/mcp/tests/mod.rs",
  "tests/checks/cli.ts",
  "tests/checks/terminal.ts",
  "tests/checks/launch-dialog.ts",
]) {
  check(`roadmap-named file exists: ${rel}`, existsSync(join(ROOT, rel)));
}
check(
  "ROADMAP no longer presents the split mcp tests as one current file",
  !read("ROADMAP.md").includes("it is still a single file (4,875 L)"),
);

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures > 0) process.exit(1);
