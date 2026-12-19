/// <reference types="node" />
// Plane seq 928: quota-aware independent review. Pins the ledger
// classification (landed / refused / pending / never-triggered), the
// adversarial-lane requirement for every non-landed outcome, and the
// drain checklist fields. Simulated GitHub payloads; the live snapshot
// run is recorded in the PR body.
//   node --import tsx tests/plane33/seq928-review-ledger.ts
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-expect-error plain .mjs tool, no types
import { classifyReview, ledgerRow } from "../../scripts/review-ledger.mjs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};
const bot = (body: string) => ({ user: { login: "coderabbitai[bot]" }, body });
const human = (body: string) => ({ user: { login: "smitpatel316" }, body });

check("landed review: no adversarial lane required", () => {
  const s = classifyReview({
    comments: [human("@coderabbitai review")],
    reviews: [bot("Potential issue: null deref at line 10")],
  });
  strictEqual(s.outcome, "landed");
  strictEqual(s.adversarialRequired, false);
});

check("summary comment alone is not a landed review", () => {
  const s = classifyReview({
    comments: [
      bot("<!-- This is an auto-generated comment: summarize by coderabbit.ai -->"),
      human("@coderabbitai review"),
    ],
    reviews: [],
  });
  strictEqual(s.outcome, "pending");
  strictEqual(s.adversarialRequired, true);
});

check("rate-limit refusal requires the adversarial lane", () => {
  const s = classifyReview({
    comments: [human("@coderabbitai review"), bot("Rate limit exceeded. Please wait.")],
    reviews: [],
  });
  strictEqual(s.outcome, "refused");
  strictEqual(s.adversarialRequired, true);
});

check("never triggered requires the adversarial lane", () => {
  const s = classifyReview({ comments: [], reviews: [] });
  strictEqual(s.triggerFired, false);
  strictEqual(s.outcome, "never-triggered");
  strictEqual(s.adversarialRequired, true);
});

check("ledger row carries PR, trigger, outcome, requirement", () => {
  const row = ledgerRow(430, classifyReview({ comments: [human("@coderabbitai review")], reviews: [] }));
  ok(row.includes("#430") && row.includes("fired") && row.includes("pending") && row.includes("YES"), row);
});

check("drain checklist names trigger, ledger, adversarial lane, never-wait", () => {
  const doc = read("docs/drain-review.md");
  for (const needle of ["@coderabbitai review", "review-ledger.mjs", "adversarial review", "Never wait", "different agent than the PR's author"]) {
    ok(doc.includes(needle), `checklist mentions ${needle}`);
  }
});

console.log(`seq928: ${passed} checks passed`);
