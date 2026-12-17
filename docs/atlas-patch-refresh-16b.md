# Atlas patch texts — refreshed against main (Round 16b, Lane F)

Refreshed 2026-12-16 against `origin/main` `31fd7ca8` (Titer 2.6.3).
Supersedes the patch texts in the [PR #258](https://github.com/smitpatel316/Titer/pull/258)
body where line numbers or anchors moved; the patches themselves are
unchanged in intent. None of this is applied by lane branches —
`tests/checks.ts`, `.gitattributes`, and `package.json` wiring are
Atlas-owned at drain. Behavioural controls for Low#88/Low#91 already
live in `tests/plane16/f.ts` (#258); Low#88 is re-pinned as a control
in `tests/plane16b/f.ts`.

## Low#18 — `.gitattributes` eol pin (Atlas/release applies)

Verified on current main: `.gitattributes` still pins only
`public/plugin-isolation.js eol=lf` (4 content lines + 3 comment
lines), and `git check-attr eol -- qa/prism-11/seq701/SHA256SUMS.txt`
reports `eol: unspecified`. The seq701 tree is unchanged in shape:
`SHA256SUMS.txt`, `CAPTURE-LOG.md`, `MANIFEST.md`, and
`results-text/*.txt` all exist on main. Append:

```diff
 public/plugin-isolation.js eol=lf
+
+# seq701 checksum inputs must keep their committed LF bytes under
+# core.autocrlf=true checkouts, or SHA256SUMS.txt stops matching the
+# blobs it lists (Low #18). Text files only — never the .prism/.pdf captures.
+qa/prism-11/seq701/SHA256SUMS.txt eol=lf
+qa/prism-11/seq701/*.md eol=lf
+qa/prism-11/seq701/results-text/*.txt eol=lf
```

Confirm after applying with
`git check-attr eol -- qa/prism-11/seq701/SHA256SUMS.txt` (expect
`eol: lf`) plus a simulated CRLF checkout
(`git -c core.autocrlf=true checkout` in a scratch clone) re-verifying
`shasum -a 256 -c SHA256SUMS.txt`.

## Low#88 — `tests/checks.ts` empty-row note fixtures (Atlas applies)

Production already notes exact counts
(`src/lib/tabular-import.ts:917`:
`` `${droppedEmptyRows} empty row${...} ${...} skipped.` ``), pinned
behaviourally in `tests/plane16b/f.ts`. The two assertions are still
the weak `includes("empty row")` form, now at
`tests/checks.ts:87037` (blank case) and `:87041-87043` (trailing
case). Replace:

```diff
   const blank = await importTabularFile("x.csv", "Title,A\nr1,1\n\nr3,3\n");
   deepStrictEqual(blank.data.rows, [
     ["r1", "1"],
     ["r3", "3"],
   ]);
-  ok(blank.notes.some((n) => n.includes("empty row")), `empty-row note missing: ${JSON.stringify(blank.notes)}`);
+  ok(
+    blank.notes.some((n) => n.includes("1 empty row was skipped.")),
+    `one-empty-row note missing: ${JSON.stringify(blank.notes)}`,
+  );
   const trailing = await importTabularFile("x.csv", "Title,A\nr1,1\n\n\n");
   deepStrictEqual(trailing.data.rows, [["r1", "1"]]);
   ok(
-    trailing.notes.some((n) => n.includes("empty row")),
-    `trailing-empty-row note missing: ${JSON.stringify(trailing.notes)}`,
+    trailing.notes.some((n) => n.includes("2 empty rows were skipped.")),
+    `two-empty-rows note missing: ${JSON.stringify(trailing.notes)}`,
   );
```

## Low#91 — `tests/checks.ts` xlsx shared-strings fixture (Atlas applies)

Unchanged on current main: the fixture `ss` at
`tests/checks.ts:87372` still holds only index 0, so `2.9`/`2abc`
cannot distinguish correct rejection from parseInt truncation to a
nonexistent index 2. Add indices 1–2 so index 2 exists; expectations
unchanged (E1/F1 still blank, still 5 unresolved):

```diff
-  const ss = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Alpha</t></si></sst>`;
+  const ss = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Alpha</t></si><si><t>Beta</t></si><si><t>Two</t></si></sst>`;
   const parsed = await parseXlsx(await make(ss));
-  // E1/F1: non-decimal spellings must not truncate via parseInt to index 2.
+  // E1/F1: non-decimal spellings must not truncate via parseInt to index 2
+  // (index 2 exists above, so a truncating parser would wrongly read "Two").
   deepStrictEqual(parsed.sheet.rows, [["Alpha", "", "", "", "", ""]]);
```

## 26 shared-`checks.ts` strengthening rows (Atlas-owned)

Carried unchanged from the #258 disposition (thread-verified there):
Low#9, #12, #13, #14, #15, #16, #21, #22, #23, #24, #62, #63, #95,
#96, #97, #98, #103, #110, #111, #115, #124, #125, #146, #187, #255,
Low#301. Spot re-verified on current main (`31fd7ca8`): Low#95
`checks.ts:86340` (`includes("allowEmpty: false")`), Low#110
`:84232` (`closed > 1000` admits Infinity), Low#115 `:84278`
(`rel * Math.max(1, …)` tolerance). Remaining anchors were
thread-verified in #258 against `63e5e290`; re-grep each quoted
anchor at apply time, as this file covers only the spot-checked
subset. Plus Low#18/#88/#91 above = 29 Atlas-owned rows.

## Test wiring — plane13–plane16b (Atlas applies at drain)

Verified on current main: `test:plane13`, `test:plane14`, and
`test:plane15` are fully wired — `package.json` scripts, the `test`
chain (`… test:plane13 && npm run test:plane14 && npm run
test:plane15 && …`), `tests/checks.ts` `dirScripts` entries
(plane13 `:27974`, plane14/plane15 adjacent), and
`scripts/scoped-gate.mjs` entries (plane13 `:47`, plane14 `:48`,
plane15 `:49`). `tests/plane14/` and `tests/plane15/` exist on main
with the wired file lists. Nothing to do for plane13–15.

plane16 exists only on the open Round 16 branches (one pin file per
lane PR, verified by `git ls-tree` on each head): `a.ts` (#259),
`b.ts` (#264), `c.ts` (#262), `d.ts` (#263), `e.ts` (#261), `f.ts`
(#258). No plane16 script/chain/dirScripts/scoped-gate wiring exists
anywhere yet. At drain, apply:

```diff
 # package.json scripts — add after test:plane15:
+    "test:plane16": "node --import tsx tests/plane16/a.ts && node --import tsx tests/plane16/b.ts && node --import tsx tests/plane16/c.ts && node --import tsx tests/plane16/d.ts && node --import tsx tests/plane16/e.ts && node --import tsx tests/plane16/f.ts",
 # package.json "test" chain — after the test:plane15 leg add:
+ npm run test:plane16 &&
 # tests/checks.ts dirScripts map (after plane15) — add:
+    plane16: "test:plane16",
 # scripts/scoped-gate.mjs (after the plane15 line) — add:
+  ["plane16", [npm, "run", "test:plane16"]],
```

plane16b pins land per-lane under `tests/plane16b/<lane>.ts` (this
lane: `f.ts`). Sibling 16b lane filenames are not known to this lane;
wire analogously with the actual landed list, e.g. if every 16b lane
follows the `<lane>.ts` convention:

```diff
 # package.json scripts — add after test:plane16:
+    "test:plane16b": "node --import tsx tests/plane16b/f.ts",
 # package.json "test" chain — after the test:plane16 leg add:
+ npm run test:plane16b &&
 # tests/checks.ts dirScripts map (after plane16) — add:
+    plane16b: "test:plane16b",
 # scripts/scoped-gate.mjs (after the plane16 line) — add:
+  ["plane16b", [npm, "run", "test:plane16b"]],
```

Extend both `test:plane16` and `test:plane16b` script strings with
each sibling file as its lane lands; keep `dirScripts` keys exactly
`plane16` / `plane16b` so the checks.ts wiring assertion
(`scripts.test` includes `npm run test:plane16`, scoped-gate entry)
holds for both.
