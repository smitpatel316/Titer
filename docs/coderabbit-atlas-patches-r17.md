# Atlas-owned patch refresh — Round 17 Lane F (docs/pins)

Base `origin/main` `31fd7ca8` (2.6.3 build 76). This file is the
refreshed patch text for the rows that lane branches must not edit
directly (`tests/checks.ts`, `.gitattributes`, `package.json`).
Pin: `tests/plane17/f.ts`.

## Low#18 / Low#88 / Low#91 — staging equivalence (verified)

Atlas applied all three in staging commit `1c00b15d`
("test(pins): apply Low#18/#88/#91 Atlas patches", on `staging/2.6.4`).
Equivalence vs the exact patch texts in PR #258's body: **every**
added and deleted line of all three patch texts appears verbatim in
`1c00b15d` (script-checked 2026-12-16: 6+3 lines Low#88, 3+2 Low#91,
7+0 Low#18, all present). Production on main already behaves as the
patches assume (controls in `tests/plane17/f.ts`):

- Low#88: `src/lib/tabular-import.ts:917` emits exact counts
  (`1 empty row was skipped.` / `N empty rows were skipped.`).
- Low#91: `parseXlsx` blanks non-decimal shared-string refs (`2.9`,
  `2abc`) even when index 2 exists.
- Low#18: all 49 entries of `qa/prism-11/seq701/SHA256SUMS.txt`
  verify against the committed LF bytes on this checkout today.

Anchor refresh on `31fd7ca8` (were 87034/87038 and 87369 on #258's
base `63e5e290`; uniformly +3):

- Low#88 weak lines: `tests/checks.ts:87037` and `:87041`
  (`includes("empty row")` only). Patch body unchanged from #258.
- Low#91 fixture line: `tests/checks.ts:87372` (single-index `ss`).
  Patch body unchanged from #258.
- Low#18: `.gitattributes` on main still pins only
  `public/plugin-isolation.js eol=lf`. Patch body unchanged from #258:

```
qa/prism-11/seq701/SHA256SUMS.txt eol=lf
qa/prism-11/seq701/*.md eol=lf
qa/prism-11/seq701/results-text/*.txt eol=lf
```

Atlas action at drain: nothing re-derived here — `1c00b15d` already
carries the patches; confirm it survives the 2.6.4 squash/rebase and
re-run `tests/plane17/f.ts` controls after landing.

## 26 shared-checks strengthening rows (Atlas-owned, unchanged)

Roster (addendum 7 OPEN / #258 Remaining-Atlas): Low#9, #12, #13,
#14, #15, #16, #21, #22, #23, #24, #62, #63, #95, #96, #97, #98,
#103, #110, #111, #115, #124, #125, #146, #187, #255, #301.
These edit `tests/checks.ts` only — no lane-branch edits; each row's
patch text lives on its original CodeRabbit thread (thread-verified
in #258). Spot re-verification on `31fd7ca8` (weak anchors still
present, +3 vs #258 base): Low#95 `checks.ts:86340`
(`includes("allowEmpty: false")`), Low#110 `:84232`
(`closed > 1000` admits Infinity), Low#124 `:85761`
(`sout.comparisons ?? []` loop). Low#301's watch regex at `:56400`
already parses the `ignored` array literal (sweep-128 comment) —
Atlas to re-verify whether that row is still weak or already fixed
before spending a patch. Remaining rows not individually re-derived
this lane; roster and ownership unchanged, no disposition claimed.

## Wiring inventory refresh (Atlas applies at drain)

On main today `test:plane14`/`test:plane15` are wired; plane16
(#258 stack) and plane17 (this lane) are not. Atlas sketch, same
shape as #258's:

```diff
 # package.json scripts — add:
+    "test:plane16": "node --import tsx tests/plane16/f.ts",
+    "test:plane17": "node --import tsx tests/plane17/f.ts",
 # package.json "test" chain — after the test:plane15 leg add:
+ npm run test:plane16 && npm run test:plane17 &&
 # tests/checks.ts dirScripts map — add after plane15:
+    plane16: "test:plane16",
+    plane17: "test:plane17",
 # scripts/scoped-gate.mjs — add after the plane15 line:
+  ["plane16", [npm, "run", "test:plane16"]],
+  ["plane17", [npm, "run", "test:plane17"]],
```

(Exact anchor lines to be taken at drain time; plane16's file list
depends on which #258-stack lane files land.)

## Pin-effectiveness audit spot-checks (this lane)

Existing pins are source-text or behavioural; a pin that passes on
base where it should fail is a silent no-op. Spot-check method:
run the pin file in a detached base-main worktree and count
failures of its fix-checks (controls pass on base by design).

- `tests/plane15/f.ts` on base `31fd7ca8`: see PR body gate table.
- `tests/plane14/f.ts` on base `31fd7ca8`: see PR body gate table.
- This file's own controls carry in-pin effectiveness self-tests
  (wrong-count note rejected, forged checksum rejected, index-2
  fixture present), so the controls cannot pass vacuously.

## Ideation proposals (no code; for Atlas to file)

1. A `test:plane17`-style "patch-text drift" check: when Atlas
   applies a lingering patch-text row, delete the corresponding
   section here in the same commit so this file stays the exact
   open-patch inventory (today it can drift silently).
2. Promote the seq701 checksum verifier from this pin into a
   `scripts/` check wired into `npm test`, so a CRLF checkout on
   Windows CI fails loudly instead of only when someone runs pins.
3. A generic pin-effectiveness gate: CI job that runs each
   `tests/plane*/f.ts` against its lane's base SHA and fails if a
   fix-check passes there (needs base-SHA metadata per pin file —
   one header line per file).
