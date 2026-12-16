// Lane A (plane9/plane-zero-verdicts) pins — Round 9 plane-zero audit doc
// completeness: docs/plane-zero-verdicts.md carries exactly one verdict row
// per snapshot seq (153), verdict counts match the audit header, and the
// load-bearing main-state claims behind the special verdicts still hold
// (94 host shipped + readTableData still absent until #190 lands; 181 Auto
// DF shipped). Pure fs/stat checks — no webR boot, no store fixtures.
//
// Run standalone: node --import tsx tests/plane9/plane-zero-verdicts.ts
// FAIL on base c122cf5d (doc absent) -> PASS on head.
// Flip instruction: when #190 lands, the readTableData-absence check below
// must invert (host verification becomes shipped for seq 94/759).

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "../..");

let failures = 0;
let total = 0;
function check(name: string, cond: boolean, detail = ""): void {
  total++;
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const EXPECTED_SEQS = [
  94, 174, 181, 184, 185, 289,
  ...Array.from({ length: 111 }, (_, i) => 315 + i),
  750, 753, 754,
  ...Array.from({ length: 33 }, (_, i) => 755 + i),
];
const EXPECTED_COUNTS: Record<string, number> = {
  SHIPPED: 113,
  PARTIAL: 19,
  PINNED: 1,
  "CANCEL-RECOMMENDED": 3,
  HELD: 2,
  "NEEDS-SMIT": 3,
  DEFERRED: 2,
  "ATLAS-OWNED": 3,
  "UNATTESTED-MISSING": 7,
};
const VERDICTS = Object.keys(EXPECTED_COUNTS);

const docPath = resolve(root, "docs/plane-zero-verdicts.md");
check("audit doc exists", existsSync(docPath));
const doc = existsSync(docPath) ? readFileSync(docPath, "utf8") : "";

const rowSeqs: number[] = [];
const counts: Record<string, number> = {};
for (const line of doc.split("\n")) {
  const m = line.match(/^\| (\d+) \|/);
  if (!m) continue;
  rowSeqs.push(Number(m[1]));
  const verdict = VERDICTS.find((v) => line.includes(`| ${v} |`));
  if (verdict) counts[verdict] = (counts[verdict] ?? 0) + 1;
}
check("exactly 153 verdict rows", rowSeqs.length === 153, `got ${rowSeqs.length}`);
check(
  "seq set is the full snapshot (no dupes, none missing)",
  JSON.stringify([...rowSeqs].sort((a, b) => a - b)) === JSON.stringify(EXPECTED_SEQS),
);
for (const [verdict, n] of Object.entries(EXPECTED_COUNTS)) {
  check(`count ${verdict} = ${n}`, counts[verdict] === n, `got ${counts[verdict] ?? 0}`);
}
check("base SHA recorded", doc.includes("c122cf5d1ce3bce4dfeead62fd2f96c4274bc64d"));

function srcHas(rel: string, needle: string): boolean {
  const p = resolve(root, rel);
  return existsSync(p) && readFileSync(p, "utf8").includes(needle);
}
check("94: production workflow host shipped", srcHas("src/store/workflow-host.ts", "createProductionWorkflowHost"));
check("94: saved-workflow library shipped", srcHas("src/lib/workflow-library.ts", "listSavedWorkflows"));
check("94/759: host readTableData shipped (#190 landed in 2.5.0)", srcHas("src/store/workflow-host.ts", "readTableData"));
check("181: Auto DF shipped", srcHas("src/stats/types.ts", '"kenward-roger" | "auto"'));
check("181: Nakagawa R2 shipped", srcHas("src/stats/mixed/mixed-effects.ts", "Marginal R² (Nakagawa)"));

console.log(`\n${total - failures}/${total} ok`);
process.exit(failures ? 1 : 0);
