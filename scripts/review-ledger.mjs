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

// Sweep 146: bot issue comments that are not a diff review. The old
// classifier excluded only the "summarize" auto-generated marker, so
// the walkthrough comment (and processing acknowledgements, and even
// an empty bot comment) counted as a landed review and waived the
// adversarial lane — the exact silent dependence seq 928 exists to
// prevent. Every auto-generated variant and acknowledgement is
// non-review; only an actual PR review, or a substantive bot comment
// with no refusal on record, counts as landed.
const NON_REVIEW_MARKERS = [
  "auto-generated comment:",
  "currently processing",
  "currently reviewing",
  "processing new changes",
  "review in progress",
];

const hasMarker = (text, markers) => {
  const lower = text.toLowerCase();
  return markers.some((m) => lower.includes(m));
};

/**
 * Classify one PR's independent-review state from its issue comments
 * and reviews (GitHub API shapes: {user:{login}, body}).
 * Returns { triggerFired, outcome, adversarialRequired } where outcome
 * is "landed" | "refused" | "pending" | "never-triggered".
 */
export function classifyReview({ comments = [], reviews = [] } = {}) {
  // Case-insensitive (GitHub mentions are), and "reviews" /
  // "review-ledger" in prose is not a trigger.
  const triggerFired = comments.some(
    (c) =>
      c.user?.login !== "coderabbitai[bot]" &&
      /@coderabbitai\s+review(?![\w-])/i.test(c.body ?? ""),
  );
  const botComments = comments
    .filter((c) => c.user?.login === "coderabbitai[bot]")
    .map((c) => c.body ?? "");
  const botReviews = reviews
    .filter((r) => r.user?.login === "coderabbitai[bot]")
    .map((r) => r.body ?? "");
  const refused = [...botComments, ...botReviews].some((t) =>
    hasMarker(t, REFUSAL_MARKERS),
  );
  // A landed review is a bot PR review (an empty body is an
  // inline-comments review; a short refusal notice submitted as a
  // review is not), or — only with no refusal on record — a
  // substantive bot comment that is not an auto-generated summary /
  // walkthrough or a processing acknowledgement.
  const landedReview = botReviews.some(
    (t) => !(hasMarker(t, REFUSAL_MARKERS) && t.trim().length < 1000),
  );
  const landedComment =
    !refused &&
    botComments.some(
      (t) =>
        t.trim().length > 0 &&
        !hasMarker(t, REFUSAL_MARKERS) &&
        !hasMarker(t, NON_REVIEW_MARKERS),
    );
  const landed = landedReview || landedComment;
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
    execFileSync("gh", ["api", `repos/smitpatel316/Titer/${path}`], {
      encoding: "utf8",
      // Sweep 146: 100 bot comments with walkthrough bodies overflow
      // execFileSync's 1MB default and crashed the whole ledger.
      maxBuffer: 64 * 1024 * 1024,
    }),
  );
}

// Sweep 146: page past the first 100 — a drain PR with more comments
// or reviews than one page silently lost its trigger/review rows.
function ghJsonPaged(path) {
  const all = [];
  for (let page = 1; ; page++) {
    const batch = ghJson(`${path}?per_page=100&page=${page}`);
    all.push(...batch);
    if (batch.length < 100) return all;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prs = process.argv.slice(2).map((a) => a.replace(/^#/, ""));
  if (!prs.length) {
    console.error("usage: node scripts/review-ledger.mjs <pr> [<pr> ...]");
    process.exit(2);
  }
  console.log("| PR | trigger | CodeRabbit | adversarial lane required |");
  console.log("|---|---|---|---|");
  let failed = false;
  for (const pr of prs) {
    // Sweep 146: one bad PR number (or a gh failure) must not abort
    // the table for the rest of the snapshot, and an unreadable PR
    // fails closed — adversarial lane required, non-zero exit.
    try {
      if (!/^\d+$/.test(pr)) throw new Error(`not a PR number: ${pr}`);
      const comments = ghJsonPaged(`issues/${pr}/comments`);
      const reviews = ghJsonPaged(`pulls/${pr}/reviews`);
      console.log(ledgerRow(pr, classifyReview({ comments, reviews })));
    } catch (error) {
      failed = true;
      console.error(`review-ledger: #${pr}: ${error.message}`);
      console.log(
        `| #${pr} | ? | error | YES — record reviewer + verdict before merge |`,
      );
    }
  }
  if (failed) process.exit(1);
}
