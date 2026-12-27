/// <reference types="node" />
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKBENCH_TOOLS } from "../src/lib/lab-workbench-registry";
import { runWorkbenchCalculator, WORKBENCH_MCP_EXAMPLES } from "../src/lib/workbench-calculator";

let checks = 0;
const check = (name: string, fn: () => void) => { fn(); checks++; console.log(`ok   ${name}`); };

check("every hub tool has an MCP example and adapter (no unknown/no-adapter error)", () => {
  strictEqual(WORKBENCH_TOOLS.length, 39); // 31 + sweep-179 #681-#688; union with #676 = 71
  for (const t of WORKBENCH_TOOLS) {
    ok(WORKBENCH_MCP_EXAMPLES[t.id], `${t.id} example`);
    const r = runWorkbenchCalculator(t.id, WORKBENCH_MCP_EXAMPLES[t.id]) as { error?: string };
    ok(!r?.error?.includes("Unknown workbench"), `${t.id}: ${r?.error}`);
    ok(!r?.error, `${t.id} example must compute: ${r?.error}`);
  }
});
check("serial dilution + buffer + manuscript compute through adapter", () => {
  const sd = runWorkbenchCalculator("serial-dilution", { topConcentration: 100, unit: "uM", stockConcentration: 1000, dilutionFactor: 10, steps: 3, replicates: 1, wellVolumeUl: 100 }) as { rows?: unknown[]; error?: string };
  ok(!sd.error && (sd.rows?.length ?? 0) >= 3, JSON.stringify(sd));
  const buf = runWorkbenchCalculator("buffer-calculator", WORKBENCH_MCP_EXAMPLES["buffer-calculator"]) as { error?: string };
  ok(!buf.error, JSON.stringify(buf));
  const ms = runWorkbenchCalculator("manuscript-stats", { comparisons: [
    { id: "1", groupA: "A", groupB: "B", pValue: 0.01 },
    { id: "2", groupA: "A", groupB: "C", pValue: 0.4 },
    { id: "3", groupA: "B", groupB: "C", pValue: 0.5 },
  ] }) as { error?: string; rows?: unknown[] };
  ok(!ms.error && ms.rows?.length === 3, JSON.stringify(ms));
});
check("unknown tool and bad input fail loudly", () => {
  ok("error" in (runWorkbenchCalculator("nope", {}) as object));
  ok("error" in (runWorkbenchCalculator("serial-dilution", null) as object));
});
check("Rust tool, allowlist, dispatch and counts wired", () => {
  const rust = readFileSync("src-tauri/src/mcp/tools_analyses.rs", "utf8");
  ok(rust.includes('name = "titer_run_workbench_calculator"'));
  ok(readFileSync("src-tauri/src/mcp/settings.rs", "utf8").includes('"titer_run_workbench_calculator"'));
  ok(readFileSync("src/store/mcp-dispatch.ts", "utf8").includes('case "workbench-calculator":'));
  ok(readFileSync("tests/mcp-coverage-180.ts", "utf8").includes("EXPECTED_TOOL_COUNT = 142"));
});
console.log(`\n${checks}/${checks} checks passed.`);
