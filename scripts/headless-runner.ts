/// <reference types="node" />
// Standalone headless workflow CLI (Roadmap A5-4).
// Usage:
//   node --import tsx scripts/headless-runner.ts --project <in.hlx> [--data <in.csv>] [--table <id>] [--script <in.txt>] [--title <str>] --out <dir>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runHeadlessWorkflow } from "../src/lib/headless-runner";

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i]!;
    if (tok.startsWith("--") && i + 1 < argv.length) {
      out[tok.slice(2)] = argv[i + 1]!;
      i++;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (!args.project || !args.out) {
  console.error(
    "Usage: node --import tsx scripts/headless-runner.ts --project <in.hlx> [--data <in.csv>] [--table <id>] [--script <in.txt>] [--title <str>] --out <dir>",
  );
  process.exit(1);
}

const projectJson = readFileSync(args.project, "utf8");
const dataCsv = args.data ? readFileSync(args.data, "utf8") : undefined;
const scriptText = args.script ? readFileSync(args.script, "utf8") : undefined;

const result = runHeadlessWorkflow({
  projectJson,
  ...(dataCsv !== undefined ? { dataCsv } : {}),
  ...(args.table ? { targetTableId: args.table } : {}),
  ...(scriptText !== undefined ? { scriptText } : {}),
  ...(args.title ? { reportTitle: args.title } : {}),
});

if (!result.ok) {
  console.error(`ERROR: ${result.error}`);
  process.exit(1);
}

mkdirSync(args.out, { recursive: true });
writeFileSync(join(args.out, "project.hlx"), result.projectJson, "utf8");
writeFileSync(join(args.out, "report.md"), result.reportMarkdown, "utf8");
writeFileSync(
  join(args.out, "results.json"),
  JSON.stringify({ summary: result.summary, effects: result.effects, warnings: result.warnings, log: result.log }, null, 2),
  "utf8",
);
for (const warning of result.warnings) console.warn(`WARNING: ${warning}`);
console.log(
  `Done: ${result.summary.tables} tables, ${result.summary.analyses} analyses, ${result.summary.graphs} graphs, ${result.summary.effectsCount} effects -> ${args.out}`,
);
