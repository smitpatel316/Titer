# Drain review checklist (Plane seq 928)

Independent review must not silently depend on CodeRabbit's quota.
Sweep-131 RCA: most triggers in that window were refused or never
landed, and the independent-reviewer leg was absent without anyone
recording it.

For every drain snapshot:

1. Fire `@coderabbitai review` once per PR that was never reviewed.
   Never wait on it — no polling for acceptance, quota, or landing.
2. Run the ledger over the snapshot and paste its table into the
   drain log:

   ```sh
   node scripts/review-ledger.mjs <pr> [<pr> ...]
   ```

   | PR | trigger | CodeRabbit | adversarial lane required |
   |---|---|---|---|
   | #000 | fired | refused | YES — record reviewer + verdict before merge |

3. Every PR whose CodeRabbit outcome is not `landed` (refused,
   pending, or never-triggered) needs a recorded adversarial review
   lane before drain merge: a different agent than the PR's author,
   reading the diff against current main, with its verdict (findings
   fixed, or clean with what was checked) recorded in the drain log
   next to the ledger row. "No comments" is never recorded as clean.
4. CodeRabbit comments that do land are read in full and each valid
   finding is fixed or answered on the PR. Comments landing after a
   drain are addressed in a later drain.
