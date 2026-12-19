#!/usr/bin/env node
// Quota-aware independent review ledger (Plane seq 928).
//
// CodeRabbit's quota means a fired `@coderabbitai review` trigger often
// never lands. This ledger records, per PR in a drain snapshot, whether
// the trigger was fired and whether a review actually landed, so the
// drain can require a recorded adversarial review lane (a different
// agent than the author) for every PR CodeRabbit never reviewed —
// instead of assuming silence means clean. Never wait on CodeRabbit:
// fire once, record the outcome here, move on.
//
// Usage: node scripts/review-ledger.mjs <pr> [<pr> ...]
// Prints one markdown table row per PR for the drain log:
//   | PR | trigger | CodeRabbit | adversarial lane required |
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const REFUSAL_MARKERS = [
  "rate limit exceeded",
  "rate-limited",
  "review limit",
  "quota",
  "skip review",
  "skipped",
];

/**
 * Classify one PR's independent-review state from its issue comments
 * and reviews (GitHub API shapes: {user:{login}, body}).
 * Returns { triggerFired, outcome, adversarialRequired } where outcome
 * is "landed" | "refused" | "pending" | "never-triggered".
 */
export function classifyReview({ comments = [], reviews = [] } = {}) {
  const triggerFired = comments.some(
    (c) => c.user?.login !== "coderabbitai[bot]" && /@coderabbitai\s+review/.test(c.body ?? ""),
  );
  const botTexts = [
    ...comments.filter((c) => c.user?.login === "coderabbitai[bot]").map((c) => c.body ?? ""),
    ...reviews.filter((r) => r.user?.login === "coderabbitai[bot]").map((r) => r.body ?? ""),
  ];
  const refused = botTexts.some((t) => {
    const lower = t.toLowerCase();
    return REFUSAL_MARKERS.some((m) => lower.includes(m));
  });
  // A landed review is a bot review, or a bot comment that is not a
  // refusal/skip notice. The auto-generated summary comment alone is
  // not a review of the diff.
  const landed =
    reviews.some((r) => r.user?.login === "coderabbitai[bot]") ||
    botTexts.some((t) => {
      const lower = t.toLowerCase();
      return (
        !REFUSAL_MARKERS.some((m) => lower.includes(m)) &&
        !lower.includes("auto-generated comment: summarize")
      );
    });
  const outcome = landed
    ? "landed"
    : refused
      ? "refused"
      : triggerFired
        ? "pending"
        : "never-triggered";
  return { triggerFired, outcome, adversarialRequired: outcome !== "landed" };
}

export function ledgerRow(pr, state) {
  return `| #${pr} | ${state.triggerFired ? "fired" : "not fired"} | ${state.outcome} | ${state.adversarialRequired ? "YES — record reviewer + verdict before merge" : "no"} |`;
}

function ghJson(path) {
  return JSON.parse(
    execFileSync("gh", ["api", `repos/smitpatel316/Titer/${path}`], { encoding: "utf8" }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prs = process.argv.slice(2).map((a) => a.replace(/^#/, ""));
  if (!prs.length) {
    console.error("usage: node scripts/review-ledger.mjs <pr> [<pr> ...]");
    process.exit(2);
  }
  console.log("| PR | trigger | CodeRabbit | adversarial lane required |");
  console.log("|---|---|---|---|");
  for (const pr of prs) {
    const comments = ghJson(`issues/${pr}/comments?per_page=100`);
    const reviews = ghJson(`pulls/${pr}/reviews?per_page=100`);
    console.log(ledgerRow(pr, classifyReview({ comments, reviews })));
  }
}
