# Drain prep for 2.7.2 — PRs #310, #316–#322 re-verified against `e5b6824b` (2.7.1)

Round 22 Lane B, read-only re-verification (no target branch pushed, merged, or closed).
Base for every verdict: `origin/main` `e5b6824b0ebea16cdf1a401c4ba1794622a50f43`
("Merge staging/2.7.1: sweep 134, CodeRabbit R20, coverage (2.7.1)"), re-fetched at lane start.
No prior-round result was reused; each claim below was re-derived from the current heads
(`#316 97d47a50`, `#317 389bc425`, `#318 8e285b2b`, `#319 d72389d1`, `#320 bdcb6a8d`,
`#321 55d3a18a`, `#322 2392ed92`, `#310 7b1115be`).

Method: `git merge-tree --write-tree` per PR against `e5b6824b`, then a sequential
merge-tree chain (e5b + #317 + #320 + #321 + #316 + #318 + #319 + #322, final tree
`4122d13cdea916f192ebeedb595a964aedd86296`); file-list diffs per PR; lane pins executed
on each head in a detached worktree with symlinked `node_modules`; `gate-surface`
executed on each head; full `tests/checks.ts` executed on the merged tree and on plain
`e5b6824b` in the same environment for a failure-set diff; CI state from `gh pr checks`
plus job-level API inspection for every red deployment.

## 1. Per-PR verdicts

| PR | Head / base | Merge vs e5b | Pin on head (this lane, re-run) | CI at fetch | Verdict |
|---|---|---|---|---|---|
| #310 docs | `7b1115be` on `plane19/coderabbit-resume10` | **Already in e5b** (ancestor; addendum-11 diff empty, 23,306 B identical) | n/a (doc-only) | `check` cancelled infra; renderer undo-routing4 flake | **Do not merge — Atlas closes as already landed.** Zero drain action. |
| #316 security | `97d47a50` on 2.7.0 | Clean (exit 0) | `plane21/b.ts` **8/0 exit 0** | `check` cancelled infra; renderer **pass**; CodeQL 1 high (fixture) | Drain step 5. Real defect found → stacked #326 (wiring). |
| #317 signing | `389bc425` on e5b | Clean | `plane21/f.ts` **17/0 exit 0** | Pending (queued 13:12Z; Analyze legs pass) | Drain step 3. |
| #318 seq750 | `8e285b2b` on 2.7.0 | Clean | `plane21/seq750.ts` **11/0 exit 0** (narrowing, not a fix) | `check` cancelled infra; renderer undo-routing4 flake | Drain step 4. Defect → stacked #327. No dialog.tsx overlap (see below). |
| #319 Atlas-25 | `d72389d1` on 2.7.0 | Clean | `plane21/c.ts` **41/0 exit 0** (deduped head) | `check` cancelled infra; renderer flake; CodeQL 1 high (fixture) | Drain step 6. Defect → stacked #328. Pin texts: §3 below. |
| #320 sweep135 | `bdcb6a8d` on e5b | Clean | `plane21/a.ts` **14 ok exit 0** | Pending (queued 13:12Z) | **Drain first** (step 1): sole carrier of `checks.ts` + ROADMAP + scoped leg with #317. |
| #321 coverage | `55d3a18a` on e5b | Clean | `plane21/d.ts` **49/0 exit 0** (characterization; passes on base by design) | Pending (queued 13:13Z) | Drain step 2. |
| #322 addendum-12 | `2392ed92` on #310 head | Clean (new doc file only) | n/a (doc-only) | Pending (queued 13:11Z) | Drain step 7, anytime. |

Pairwise overlaps (file lists, current heads): the only shared files in the whole set are
`package.json` (#317/#320/#321, plus stacked #326/#327/#328) and `scripts/scoped-gate.mjs`
(#317/#320, identical hunk). Everything else is disjoint. Sequential merge-tree confirms:
conflicts occur **only** in `package.json` at the #320 and #321 steps; #316/#318/#319/#322
add no new conflict. #319's former §A duplicate fixes are gone — its head touches exactly
one file (`tests/plane21/c.ts`, 418 lines); Low#2/3/4/5/7 live once in #316 (verified:
merged-tree `release.yml` contains no `actions: write`).

#318 vs merged sweep134 ui (#314): **no overlap — the brief's dialog.tsx concern does not
apply to the current heads.** #314 (ancestor of e5b) touched `src/ui/dialog.tsx` among its
20 files; #318 touches `src-tauri/src/dialog_gate.rs`, three exporters
(`src/store/mcp-export.ts`, `src/views/figures/figure-export.ts`,
`src/views/graphs/script-graph-export.ts`), `tests/plane21/seq750.ts`, and
`docs/seq750-analysis.md` — zero shared paths. None of #316/#318's touched non-test files
changed between their 2.7.0 base (`3219c06a`) and e5b, so their pins carry to the merged
tree byte-identically (also proven by the merged-tree runs in §5).

### Real defect found in three heads (fixed by stacked PRs, not by pushing targets)

`tests/plane9/gate-surface.ts` check 4 ("no unclassified orphan test files") **fails
exit 1** on the #316, #318, and #319 heads — each leaves its `plane21/*.ts` pin unwired
(#316 `b.ts`, #318 `seq750.ts`, #319 `c.ts` labelled standalone-diagnostic). #317/#320/#321
heads pass the same check. Stacked fixes (base = target branch, `package.json` only,
pattern identical to #321):

- #326 on #316: `test:plane21` = `b.ts` — gate-surface FAIL `97d47a50` → PASS `70f20663`.
- #327 on #318: `test:plane21` = `seq750.ts` — FAIL `8e285b2b` → PASS.
- #328 on #319: `test:plane21` = `c.ts` — FAIL `d72389d1` → PASS (41/0 re-run).

No other defect was found. In particular #321's missing scoped-gate leg is not a head
defect (seq-551's `dirScripts` has no `plane21` entry on its base, so nothing requires
the leg until #320 lands — and #320/#317 supply it).

## 2. Exact union resolutions (apply at drain)

### 2.1 `package.json`

`test` chain — keep exactly one insertion, at the position all three wiring PRs already
agree on (between the `test:plane18` and `test:plane19` legs):

```
npm run test:plane18 && npm run test:plane21 && npm run test:plane19 &&
```

`test:plane21` script — final value after all merges (each interim step below lists only
already-landed files, because `gate-surface` check 4 requires every landed pin file to be
chain-reachable and a script leg naming a not-yet-landed file would fail to run):

| Drain step | `test:plane21` value |
|---|---|
| after #320 | `node --import tsx tests/plane21/a.ts` |
| after #321 | `…/a.ts && …/d.ts` |
| after #317 | `…/a.ts && …/d.ts && …/f.ts` |
| after #318 | `… && node --import tsx tests/plane21/seq750.ts` |
| after #316 | insert `…/b.ts` after `a.ts` |
| after #319 (final) | `node --import tsx tests/plane21/a.ts && node --import tsx tests/plane21/b.ts && node --import tsx tests/plane21/c.ts && node --import tsx tests/plane21/d.ts && node --import tsx tests/plane21/f.ts && node --import tsx tests/plane21/seq750.ts` |

(Full paths are `tests/plane21/<file>`; `…` above abbreviates the prefix only.)

### 2.2 `scripts/scoped-gate.mjs`

Keep exactly one leg, immediately after the `plane20` leg (merged-tree line 60):
`  ["plane21", [npm, "run", "test:plane21"]],`
#317 and #320 carry the identical hunk (same resulting blob) — it auto-deduplicates in
the merge; #321 carries none. No manual resolution beyond keeping one copy.

### 2.3 `tests/checks.ts` (seq-551 `dirScripts`)

Keep exactly one entry, immediately after `plane20: "test:plane20",` (merged-tree
line 27989): `    plane21: "test:plane21",`
Only #320 touches `tests/checks.ts` in this set (this one line). Seq-551 asserts, per
`dirScripts` entry, both the `npm test` chain inclusion and the scoped-gate leg — the
final union satisfies all three together (proven in §5: seq-551 is not in the merged-tree
failure set). Do not land the `dirScripts` line without §2.1+§2.2.

### 2.4 ROADMAP count — final value **88,210**

Method: `git show <tree>:tests/checks.ts | wc -l` on the sequential merged tree
(§1 method line) = **88,210**. Cross-checks: e5b = 88,209; only #320 changes
`tests/checks.ts` (+1 line above) → 88,210; #320's ROADMAP hunk already states
`` `88,210` lines `` — correct as-is, no drain edit. This value is **pre-pin-apply**:
applying §3's 26 texts changes the count again; recount with the same `wc` method in the
pin-apply commit and update ROADMAP there.

## 3. #319 pin-text apply list for Atlas (26 texts + Low#5 already landed)

Exact texts are reproduced verbatim in §3.1 (extracted from the #319 body
"Atlas pin texts" section; anchors in the body headings are 2.7.0 line numbers — use the
search string in each text, locators below are re-based to the merged 88,210-line
`tests/checks.ts`). **Not applied by any lane PR** (`tests/checks.ts` untouched except
#320's one `dirScripts` line). Apply after the §4 merges, then run §2.4 recount.

| Row | Merged-tree locator (88,210-line `tests/checks.ts`; search string authoritative) | Action |
|---|---|---|
| Low#9 | `<<script>script>` row @1026 | Replace comment+assertion |
| Low#12 | `server.listen(0, "127.0.0.1", r)` @78268 | Insert after listen |
| Low#13 | `cargo.split(` assert @44516 | Replace assertion |
| Low#14 | `function urlHostnames` @850 | Replace helper + add asserts |
| Low#15 | `urlHostnames(report.message)` @31536 | Insert after |
| Low#16 | `plugin-isolation-r2` check @72802 + `plugin-isolation-598 inline bootstrap` check | Replace 3 strip+count sites (needs `parse5` devDependency promotion) |
| Low#21 | `includes("withoutDenseNote")` loop @24408 | Replace loop |
| Low#22 | `backup_write", bytes` asserts @61489 | Replace block |
| Low#23 | `typeof createBroadcastMemo` @50627 | Insert work-count probe |
| Low#24 | `const allFive` @12085; `const everySize` @26465 | Replace both helpers |
| Low#62 | `harnessB.deps.createAnalysis` stub @77488 | Replace stub + insert asserts |
| Low#63 | same cross-project block (`harnessB` @77470) | Insert before section 3 |
| Low#64 | `event.source !== frame.contentWindow` ok @70737 (see §3.2) | Insert source-bind after |
| Low#95 | `const applyProjectText` block (search `allowEmpty: target.allowEmpty`) | Replace wiring asserts |
| Low#96 | `Couldn't Restore Backup` assert @86446 | Replace title assert |
| Low#97 | `backupVersionNumber > 1` asserts @86502+86508 | Replace guard asserts |
| Low#98 | `Number(backupSchemaVersion)` assert @86505 | Replace conversion assert |
| Low#103 | 60k check, search `t.mode === "markers"` selection | Replace selections/asserts |
| Low#110 | `closed > 1000` @84847 | Tighten to finite check |
| Low#111 | `lec.stdError` assert @84302 | Insert after |
| Low#115 | `l2Close(tinySibling…1.5e-300…)` @84479 | Replace call |
| Low#124 | summary loop, search `sout.comparisons` | Insert pair-set assert + finite preasserts |
| Low#125 | both posthoc loops, search `c.low == null` | Replace loops (remove `continue`) |
| Low#146 | `no external image` block @87572 | Normalize + negative assert |
| Low#187 | `issues[0].severity === "warning"` @45004 | Insert after |
| Low#255 | Sex[Male] pooled-design block (search `Sex[Male]`) | Insert values assert |

Low#5 needs no apply: #316 already removed `actions: write` from both release jobs
(merged-tree verified, §1). The held diff in the #319 body is superseded by #316's
applied change; one real `release.yml` CI execution is still owed at drain (first
execution — no lane can run it without pushing `main`).

### 3.1 Exact texts (verbatim from #319 body)

> Anchors in headings are the body's 2.7.0 numbers; §3 table locators supersede them.

**Low#9** (replace comment+assertion at the `<<script>script>` row, checks.ts:1024-1025):
```ts
  // Equivalence characterisation (Low#9): the pre-fix regex /<[^>]*>/g and
  // stripTags delete the same <…> spans (first "<" to next ">"), so no input
  // distinguishes them; this row pins their agreement, not a regression.
  const oldStrip9 = (s: string) => s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "").trim();
  for (const inner of ["<<script>script>", "<scr<b>ipt>", "<b>bold</b> text", "a<b"]) {
    const html9 = `<table><tr><td>${inner}</td></tr></table>`;
    deepStrictEqual(parseClipboardHTML(html9, true), [[oldStrip9(inner)]]);
  }
```

**Low#12** (inside the bundled-repo server block, after `server.listen`, checks.ts:~78246):
```ts
  const repoPort = (server.address() as { port: number }).port;
  const trav = await fetch(`http://127.0.0.1:${repoPort}/%2e%2e%2fpackage.json`);
  strictEqual(trav.status, 404, "encoded traversal outside REPO_DIR must 404 (Low#12)");
  const okFile = await fetch(`http://127.0.0.1:${repoPort}/MANIFEST.json`);
  strictEqual(okFile.status, 200, "valid bundled-repo file stays served (Low#12 control)");
```

**Low#13** (replace the `cargo.split("\n").some(…)` assertion, checks.ts:44366):
```ts
  const cargoPkgSection = cargo.split("[package]")[1]?.split(/\n\[/)[0] ?? "";
  ok(
    cargoPkgSection.split("\n").some((line) => line.trim() === `version = "${pkg.version}"`),
    `Cargo.toml [package] version must track package.json (${pkg.version}) — dependency versions must not satisfy this (Low#13)`,
  );
  // Self-test: a dependency version equal to pkg.version must NOT satisfy the scoped matcher.
  const scoped13 = (text: string, v: string) =>
    (text.split("[package]")[1]?.split(/\n\[/)[0] ?? "").split("\n").some((l) => l.trim() === `version = "${v}"`);
  ok(!scoped13(`[package]\nname="x"\nversion = "0.0.0"\n[dependencies]\ny = { version = "${pkg.version}" }`, pkg.version), "dependency version must not hide a [package] mismatch (Low#13 self-test)");
```

**Low#14** (replace `urlHostnames`, checks.ts:850-852; add asserts beside first use):
```ts
function urlHostnames(text: string): string[] {
  return [...text.matchAll(/https?:\/\/[^\s"'<>\]]+/gi)].flatMap((m) => {
    try {
      return [new URL(m[0].replace(/\.+$/, "")).hostname.toLowerCase()];
    } catch {
      return [];
    }
  });
}
// Low#14 self-test: userinfo must not forge or hide the real host.
deepStrictEqual(urlHostnames("https://example.com:pw@evil.com/private-doc"), ["evil.com"]);
deepStrictEqual(urlHostnames("https://user:pw@example.com/private-doc"), ["example.com"]);
```

**Low#15** (error-log-144 check, after the `urlHostnames(report.message)` assertion, checks.ts:31519):
```ts
  strictEqual(report.message, "boom", "remote-bound message is the bare message — a scheme-less location leak cannot hide behind host parsing (Low#15)");
```

**Low#16** (replace the three fixed-point strip+count sites — template ~72806, inlined ~72927, CRLF ~73011 — with original-parse counting; `parse5` is in the lockfile transitively today, promote to devDependency when adopted):
```ts
const scriptElements16 = (html: string): { src: string | null; text: string }[] => {
  const { parse } = await import("parse5");
  const out: { src: string | null; text: string }[] = [];
  const walk = (n: unknown): void => {
    const node = n as { tagName?: string; attrs?: { name: string; value: string }[]; childNodes?: { value?: string }[] };
    if (node.tagName === "script")
      out.push({ src: node.attrs?.find((a) => a.name === "src")?.value ?? null, text: (node.childNodes ?? []).map((c) => c.value ?? "").join("") });
    for (const c of node.childNodes ?? []) walk(c);
  };
  walk(parse(html));
  return out;
};
// template: exactly 1 script element, external ./plugin-isolation.js, no inline content.
// inlined/CRLF docs: exactly 1 script element whose text is the bootstrap JS byte-for-byte.
```
(These checks are async-capable already; keep their existing byte-equality assertions on the parsed text.)

**Low#21** (replace bare-include loop, checks.ts:24363):
```ts
  for (const [file, needle] of [
    ["src/views/graphs/graph-export.ts", "layout: withoutDenseNote(layout)"],
    ["src/views/figures/figure-export.ts", "layout: withoutDenseNote(layout)"],
    ["src/store/mcp-export.ts", "layout: withoutDenseNote(layout)"],
    ["src/views/graphs/script-graph-export.ts", "layout: withoutDenseNote(mergedLayout)"],
  ] as const)
    ok(readFileSync(file, "utf8").includes(needle), `${file} hands the stripped layout to the renderer (Low#21)`);
```

**Low#22** (replace the three header `includes` block, checks.ts:61472-61477):
```ts
  const backupWriteSlice22 = bridge.slice(bridge.indexOf("export const backupWrite"), bridge.indexOf("/** The backups on disk"));
  ok(
    backupWriteSlice22.includes('invoke<BackupEntry>("backup_write", bytes') &&
      backupWriteSlice22.includes("identity: encodeURIComponent(identity)") &&
      backupWriteSlice22.includes("display_name: encodeURIComponent(displayName)") &&
      backupWriteSlice22.includes('source_path: encodeURIComponent(sourcePath ?? "")') &&
      !backupWriteSlice22.includes('display_name: ""'),
    "backupWrite must bind raw bytes + all headers in one invoke (untitled source_path stays optional) (Low#22)",
  );
```

**Low#23** (in the broadcast-aggregates check, checks.ts:50609; needs `parseFormula`/`evaluateFormula` imports from calcvars if not in scope):
```ts
  const parsed23 = parseFormula("MEAN(A)");
  if ("error" in parsed23) throw new Error(parsed23.error);
  const A23: (number | null)[] = [2, 4, 9, null, null];
  let calls23 = 0;
  const ctx23 = (row: number, memo: ReturnType<typeof createBroadcastMemo> | undefined) => ({
    value: () => A23[row] ?? null,
    values: () => { calls23++; return A23.filter((v): v is number => v != null); },
    valueAt: (_n: string, r: number) => A23[r] ?? null,
    rawTextAt: (_n: string, r: number) => (A23[r] == null ? null : String(A23[r])),
    rowCount: A23.length, row,
    ...(memo ? { broadcast: memo } : {}),
  });
  const memo23 = createBroadcastMemo();
  deepStrictEqual([0, 1, 2].map((r) => evaluateFormula(parsed23.ast, ctx23(r, memo23))), [5, 5, 5]);
  strictEqual(calls23, 1, "shared memo computes MEAN(A) once across rows (Low#23)");
  calls23 = 0;
  deepStrictEqual([0, 1, 2].map((r) => evaluateFormula(parsed23.ast, ctx23(r, undefined))), [5, 5, 5]);
  strictEqual(calls23, 3, "no-memo control recomputes per row (Low#23)");
```

**Low#24** (replace helpers at checks.ts:12085-12088 and :26466):
```ts
  const allFive = (v: number | number[] | undefined) =>
    v !== undefined && (Array.isArray(v) ? v.length > 0 : true) && (Array.isArray(v) ? v : [v]).every((s) => s === 5);
```
```ts
  const everySize = (t: Trace | undefined, want: number) =>
    t !== undefined && t.marker?.size !== undefined && (Array.isArray(t.marker.size) ? t.marker.size.length > 0 && t.marker.size : [t.marker.size]).every((s) => s === want);
```

**Low#62** (fixture stub at checks.ts:77471 — insert a real node in B, assert before the A-reject asserts):
```ts
    harnessB.deps.createAnalysis = (parentId, type) => {
      const id = "analysis_b_secret";
      harnessB.state().nodes[id] = { id, type: "analysis", name: "B analysis", parentId, analysisType: type } as never;
      return id;
    };
    // …after the create-analysis run into B:
    strictEqual(harnessB.state().nodes["analysis_b_secret"]?.parentId, secretB, "fixture: B's stub really inserted the analysis node in B (Low#62)");
    strictEqual(harnessB.state().nodes["analysis_b_secret"]?.type, "analysis", "fixture: B's executor can see the created analysis (Low#62)");
```
(`bNodesBefore` is captured after creation, so the untouched-B asserts still hold.)

**Low#63** (in the same cross-project check, before section 3; source-bind + binding-shaped behavioural):
```ts
    const hostViewSrc63 = readFileSync("src/plugins/plugin-host-view.tsx", "utf8");
    const dispatchSlice63 = hostViewSrc63.slice(hostViewSrc63.indexOf("const dispatch: PluginDispatchFn"), hostViewSrc63.indexOf("executeJob(job, jobDeps)"));
    ok(
      hostViewSrc63.includes("const getState = store.get;") && dispatchSlice63.includes("getState,") && dispatchSlice63.includes("project_id: getState().filePath"),
      "production dispatch binds the live store getter into JobDeps (Low#63)",
    );
    // Behavioural twin with distinct stores: a job dispatched with B's getter sees B's node.
    const jobB63 = { job_id: "job-l3-binding", project_id: "project-2", action: "run-analysis", args: { analysis_id: "analysis_b_secret" }, status: "queued" } as never;
    const seenB63 = await harnessB.run("job-l3-binding", "run-analysis", { analysis_id: "analysis_b_secret" });
    ok(!/No analysis with id/.test((seenB63 as { error?: string }).error ?? ""), "B-bound executor sees B's analysis node (Low#63)");
```
(Atlas: `harnessB.run` already routes through B's deps; keep the existing A-reject asserts — the pair proves binding, not metadata.)

**Low#64** (source-bind now; mounted-frame behavioural half needs the ui/Playwright harness — file as follow-up, do not fake it in checks.ts):
```ts
  const isoView64 = readFileSync("src/plugins/isolation-view.tsx", "utf8");
  const listenerSlice64 = isoView64.slice(isoView64.indexOf("const onMessage"), isoView64.indexOf("interceptPluginCall(sessionRef.current"));
  ok(
    listenerSlice64.includes("event.source !== frame.contentWindow") && isoView64.includes('window.addEventListener("message", onMessage)'),
    "registered message listener provenance-guards before dispatch (Low#64)",
  );
```

**Low#95** (replace the two wiring asserts, checks.ts:86359-86372):
```ts
  ok(document.includes("allowEmpty: target.allowEmpty ?? true"), "applyProjectText must preserve allowEmpty:false through ?? — || would silently flip it (Low#95)");
  const applyAt = document.indexOf("const applyProjectText");
  const apply = document.slice(applyAt, document.indexOf("const openInNewTab", applyAt));
  const errAt9 = apply.indexOf('if ("error" in parsed)');
  const failAt9 = apply.indexOf('return { status: "failed" }');
  ok(errAt9 >= 0 && failAt9 > errAt9 && apply.indexOf("loadProject(") > failAt9, "parse-error branch must return failed before loadProject (Low#95)");
```

**Low#96** (replace restore-slice title assert, checks.ts:~86435):
```ts
  const catchSlice96 = restore.slice(restore.indexOf("fatal: true"), restore.indexOf("let backupSchemaVersion"));
  ok(
    catchSlice96.includes("native.alert") && catchSlice96.includes("Couldn't Restore Backup") && catchSlice96.indexOf("native.alert") < catchSlice96.indexOf("backupDelete"),
    "the read/decode catch itself must alert before deleting — the newer-version branch sharing the title must not satisfy this (Low#96)",
  );
```

**Low#97** (replace guard asserts, checks.ts:86481-86491):
```ts
  ok(/backupVersionNumber > 1(?![0-9])/.test(restore), "restore must refuse schemaVersion > 1 exactly — > 1000 must not match (Low#97)");
  const guard97 = restore.slice(restore.indexOf("backupVersionNumber > 1"), restore.indexOf("applyProjectText(", restore.indexOf("backupVersionNumber > 1")));
  ok(guard97.includes("return;") && !guard97.includes("backupDelete"), "the refusal returns before applyProjectText and cannot delete the backup (Low#97)");
```

**Low#98** (replace conversion-text assert, checks.ts:86484):
```ts
  ok(/typeof backupSchemaVersion === "string"\s*\?\s*Number\(backupSchemaVersion\)/.test(restore), "the string branch must coerce — a repeated \"number\" typeof would NaN-bypass the refusal for \"999\" (Low#98)");
```

**Low#103** (60k check selections/asserts, checks.ts:~87690):
```ts
  const line = exported.find((t) => t.mode === "lines")!;
  deepStrictEqual(line.x, x);
  deepStrictEqual(line.y, y);
  const carrier = exported.find((t) => t.error_y)!;
  deepStrictEqual(carrier.x, x, "error carrier keeps whole x (Low#103)");
  deepStrictEqual(carrier.y, y, "error carrier keeps whole y (Low#103)");
  deepStrictEqual(carrier.error_y!.array, err);
  const points = exported.find((t) => t.type === "scatter" && t.mode === "markers" && !t.error_y)!;
  deepStrictEqual(points.x, x, "visible markers — not the carrier — export whole (Low#103)");
  deepStrictEqual(points.y, y, "visible markers export whole y (Low#103)");
```

**Low#110** (checks.ts:84251): `ok(closed != null && Number.isFinite(closed) && closed > 1000, …)` — rest unchanged.

**Low#111** (checks.ts:84281, after the stdError assert): `ok(lec.unstable !== true, "LogEC50 remains unflagged (Low#111)");`

**Low#115** (replace `l2Close(tinySibling.groups?.[1]?.mean, 1.5e-300, 1e-9);`, checks.ts:~84460):
```ts
    const tinyMean115 = tinySibling.groups?.[1]?.mean;
    ok(tinyMean115 != null && Math.abs(tinyMean115 / 1e-300 - 1.5) < 1e-9, `tiny mean at its own scale, got ${tinyMean115} — zero must fail (Low#115)`);
```

**Low#124** (before the summary loop, checks.ts:~85779):
```ts
  deepStrictEqual(
    (sout.comparisons ?? []).map((c) => `${c.group1}-${c.group2}`).sort(),
    ["A-B", "A-C", "B-C"],
    "summary Tukey must carry exactly the three pairs before parity is compared (Low#124)",
  );
```
(and inside the loop add finite preasserts: `ok(c.p != null && c.low != null && c.high != null, …)` per pair.)

**Low#125** (both loops, checks.ts:~85874 and ~85895 — remove `if (c.low == null…) continue;`, preassert first):
```ts
    const pairs125 = out.comparisons ?? [];
    strictEqual(pairs125.length, (params as { posthoc?: string }).posthoc === "dunnett" ? 2 : 3, "complete pair set before CI/P agreement (Low#125)");
    for (const c of pairs125) {
      ok(c.p != null && Number.isFinite(c.p) && c.low != null && Number.isFinite(c.low) && c.high != null && Number.isFinite(c.high), `finite p/CI required (Low#125): ${c.group1}-${c.group2}`);
      strictEqual(c.low! > 0 || c.high! < 0, c.p! < 0.05, `…existing agreement assert…`);
    }
```
(For games-howell/t3 use count 3.)

**Low#146** (checks.ts:86983-86996):
```ts
  const siteReadme = readFileSync(join(root, "site/README.md"), "utf8").replace(/\s+/g, " ");
  // …existing asserts on the normalized text…
  ok(!statsPage.includes("Each metric counts participating installs"), "site/stats.html must not restore the replaced install-count definition (Low#146)");
```

**Low#187** (`.pzfx import reads a Column table`, checks.ts:44986 — after the severity assert):
```ts
  ok(imported.issues[0].message.includes("they were not transferred"), "the <Template> warning must state the loss (Low#187)");
  const templateRaw187 = /<Template[^>]*>([\s\S]*?)<\/Template>/.exec(readFileSync(new URL("./testdata/column.pzfx", import.meta.url), "utf8"))?.[1].trim() ?? "";
  const size187 = /\((\d+) characters\)/.exec(imported.issues[0].message);
  ok(size187 != null && Number(size187[1]) === templateRaw187.length && templateRaw187.length > 0, `warning must report the exact Template size, got ${imported.issues[0].message} (Low#187)`);
```

**Low#255** (after the Group values assert, checks.ts:63986):
```ts
  deepStrictEqual(def.design[1].values, [0, 1, 0, 1, 1, 0, 1, 0], "pooled Sex[Male] dummy values (Low#255)");
```

### 3.2 Low#64 wiring — exact patch for Atlas (two halves, do not merge them)

Behavioural half (already landed, lane-owned): the vm pin driving the shipped frame
script lives in `tests/plane21/b.ts` (stranger-source init ignored; parent init executes
exactly once) and runs via the §2.1 `test:plane21` union `b.ts` leg. **Do not duplicate
it into `tests/checks.ts`.**

Shared-gate half (Atlas insert, exact placement): inside check
`"l2 ipc escape: broker denies privileged Tauri commands; frame neutralizes injected
Tauri globals"` (`tests/checks.ts:70658` on e5b), subsection `(2) pluginId spoofing`,
**immediately after** (merged-tree line 70737; e5b 70736):

```ts
  ok(view.includes("event.source !== frame.contentWindow"), "host view accepts calls only from its own frame");
```

and before the `data.pluginId !== sessionRef.current.pluginId` ok(): insert the Low#64
text from §3.1 verbatim (it re-reads `isolation-view.tsx` as `isoView64` and slices the
registered `onMessage` listener). The mounted-frame Playwright half stays a follow-up
per #319 — do not fake it in `checks.ts`.

After both halves land, Low#64 leaves Lane R's "OPEN 1" bucket (#322 addendum-12);
recount there, not here.

## 4. Merge order and sequencing constraints

1. **#320** — clean on e5b. Establishes `test:plane21` (= a.ts), seq-551 `dirScripts`
   entry, scoped leg, ROADMAP `88,210`. Self-consistent alone.
2. **#321** — clean except `package.json`: resolve the `test:plane21` definition to
   `a.ts && d.ts` (§2.1). Chain insertion is identical in both — keep one.
3. **#317** — clean except `package.json`: resolve definition to `a.ts && d.ts && f.ts`.
   `scoped-gate.mjs` hunk is identical to #320's — auto-merges, keep one leg (§2.2).
4. **#318** (+ stacked #327 first if #318 is gated standalone) — clean; append the
   `seq750.ts` leg in the same drain commit (§2.1). Gate-surface check 4 reds between
   merge and leg-append if run mid-step — append before running gates.
5. **#316** (+ stacked #326) — clean; insert the `b.ts` leg after `a.ts`.
6. **#319** (+ stacked #328) — clean; insert the `c.ts` leg after `b.ts`; normalize
   `test:plane21` to the final §2.1 string.
7. **#322** — clean doc-only add; any position (no dependencies either way).
8. **#310** — no merge (already in e5b, §1). Atlas closes as landed.

Constraints: never land a `plane21/*.ts` file without its §2.1 leg in the same step
(gate-surface check 4); never land §2.3 without §2.1+§2.2 (seq-551); run gates only at
step boundaries. Single-shot variant (merge all, write final §2.1 once, gate once) is
equivalent on the final tree — the sequential merge-tree in §1 used exactly that order
and conflicted only at steps 2–3 in `package.json`.

Post-drain gates owed: `npm run test:plane21`, `npm run test:gate-surface`, full
`tests/checks.ts` **with `webr-repo/` built**, `tsc --noEmit`, cargo test/clippy
(unchanged by this set except #318's `dialog_gate.rs` trace lines — compile owed),
§3 pin-apply + ROADMAP recount, one `release.yml` execution (Low#5), CodeQL fixture
dismissals (#316 `b.ts:110`, #319 `c.ts:73` — test-code alerts on intentional
malicious-string fixtures, zero production-code alerts).

## 5. Evidence from this lane (exact, re-run)

Union proof on the §1 merged tree (package.json resolved to §2.1 final string, local
worktree only, nothing committed): `npm run test:plane21` **exit 0** — a: all checks
passed (14 ok), b: 8/0, c: 41/0, d: 49/0, f: 17/0, seq750: 11/0.
`gate-surface` on merged tree: **exit 0**, 323 inventoried, 0 failures.
`tests/checks.ts` on merged tree: 2235 total, **58 failed — failure set byte-identical
(`diff` empty) to plain e5b in the same worktree** (both 58/2235, exit 1): every failure
is a webR-package-dependent R check and the worktree has no built `webr-repo/`
(header warning verbatim in both logs). Seq-551 passed on the merged tree. Zero
union-attributable regressions.

Per-head pins (detached worktree, symlinked `node_modules`): gate132-cr @e5b **50/0**;
a @#320 head exit 0 (14 ok); b @#316 **8/0**; c @#319 **41/0**; d @#321 **49/0**;
f @#317 **17/0**; seq750 @#318 **11/0**. Gate-surface per head: #317/#320/#321 pass;
#316/#318/#319 fail exit 1 (orphan, §1) → pass on stacked heads #326/#327/#328
(`npm run test:plane21` re-run green on each).

NOT run (honest): full `npm test` chain beyond `test:plane21`+gate-surface+checks.ts;
cargo test/clippy and `tsc` on the merged tree (disk at decision: 18 Gi avail —
below the ≥18 Gi same-command-prune bar for builds, so deferred, not claimed);
Playwright/E2E (no UI surface in this set beyond #318's native-dialog trace, which
needs trusted-AX GUI per #318 — seq750 remains open/narrowed, no fix claim);
live WebKit/Xvfb/mac-gate legs (per #316); `release.yml` execution (Low#5, above).
Do-not-fix list untouched. Disk: 18 Gi at start, 19 Gi at stacked-fix close; this
lane's worktree and temp files are removed at lane close (see PR body).

## 6. CI disambiguation (log evidence, not inference)

- **`check` job red on #310/#316/#318/#319 is infra, deterministic:** each job
  `conclusion=cancelled`, `runner_name=""`, **0 steps**, created→completed 15m01s
  (e.g. #316 job 154259436523, 11:15:18Z→11:30:19Z). The job never acquired a
  `macos-15` runner — the exact failure mode documented in `release.yml`'s own
  comment. Zero code signal; re-run at drain.
- **`renderer` red on #310/#318/#319 is one known flake spec:** `npm run test:ui`
  failure is solely `undo-routing4 … Control-Shift-Z redoes it` (1 failed / 214
  passed on #318 and #319 logs; #310 doc-only PR failed the same spec, proving it
  is not caused by any PR in this set). #316 renderer passed fully (15m58s).
  #321's local base run recorded different pre-existing spec failures
  (ai-chat/document-save, its PR body) — either way, non-blocking here; rerun owed.
- **CodeQL red on #316/#319 is real but fixture-only:** summary "1 new alert
  including 1 high"; annotations `tests/plane21/b.ts:110` (bad HTML filtering
  regexp) and `tests/plane21/c.ts:73` (incomplete multi-character sanitization) —
  both in new test files over intentional `<script>`-string batteries. All
  `Analyze (*)` legs pass. Open threads 4960641319 (#316) / 4960750416 (#319),
  author `github-advanced-security`. All `coderabbitai[bot]` threads on
  #310/#316/#319/#322 are resolved (GraphQL `reviewThreads` re-check this lane);
  #317/#318/#320/#321 carry no bot comments. Lane R owns retriggers.
- **Pending at fetch (13:16Z):** #317/#320/#321/#322 runs queued 13:11–13:13Z
  (fresh rebases onto e5b) — no verdict yet; re-check before draining them.
