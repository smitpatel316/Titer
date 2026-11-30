# BUG-REPORT.md cleanup — 6 entries removed (Nov 30, 2026, 2.0.13 batch)

Source: `BUG-REPORT.md` at staging `check/bug-closeout-overnight` @ `f73f9ee3`
(1137 lines, 61 Active). Fixes merged to main in the 2.0.13 batch — batch
merge `c9988ea0` ("Merge check/2.0.13-batch into main (2.0.13: 591r4, 598,
462, bugs 6/7/11/24/28/29, seq 612 + pin re-baseline)", tag `v2.0.13`).
Removed the 6 entries fully fixed by the 2.0.13 batch — both their
summary-table rows and their detail sections. Nothing else was altered
(verified by diffing entry numbers before/after: the 55 remaining entries
are exactly the original set minus {6, 7, 11, 24, 28, 29}).

Header updated: **55 Active (26 High, 26 Medium, 3 Low)** (was 61 Active:
32 High, 26 Medium, 3 Low). Round 2 Partial list drops #6, #7, #11, #24,
#28, #29 (21 → 15). The header note's stale `#11` clause ("release CSP /
same-`pluginId` remount") was removed with the entry, and a one-sentence
pointer to this audit log was added beside the Nov 27 removal sentence.
Table counts re-verified from the file: Partial 30, Open 1, New 24;
High 26, Medium 26, Low 3.

## ⚠️ #6 caveat — NO payload-based pin

**#6's payload-based pin could not be embedded (safety flag).** The code
fix is in main (`b7c89816`, see below) and the 2.0.13 batch gate was green,
but there is **NO pin for #6** — no payload-based check demonstrating the
bypass on the old code and the block on the fixed code was landed. The
`tests/checks.ts` change in `b7c89816` (+72) covers the gate hardening
without an exploit-payload pin. If a payload pin is ever wanted for #6, it
must be re-attempted (and may hit the same flag); do not claim #6 is
pin-covered.

## Removed entries

### #6 [High, Partial] — Plugin static-gate bypasses (`__TAURI_INTERNALS__` regex typo, `Function()`, R backtick/dynamic dispatch) and `.GlobalEnv` escape in shared WebR
- Fix: branch `fix/bug6-static-gate-bypass` @ `b7c89816` "fix(bug6): close static-gate bypass remainders + shadow plugin-env escapes in webR", merged to the 2.0.13 batch in `9f6371d5`, merged to main in `c9988ea0` (tag v2.0.13).
- Evidence on the merged tip: `src/plugins/gates.ts` (+89) and `src/stats/webr.ts` (+128) close the static-gate bypass remainders and shadow plugin-env escapes in webR. See the #6 caveat above: **no payload-based pin** for this fix.

### #7 [High, Partial] — Path traversal in `manifest.entry` / zip-slip entries in `loadPluginFromZip`, plus unverified manifest ID/version on marketplace install & update
- Fix: branch `fix/bug7-zip-slip` @ `a13883ad` "fix(plugins): reject oversized zip entries before full decompression (Bug #7 remainder)", merged to the 2.0.13 batch in `4a027b88`, merged to main in `c9988ea0` (tag v2.0.13).
- Evidence on the merged tip: `src/plugins/loader.ts` (+144) rejects oversized zip entries before full decompression; `tests/checks.ts` (+146) pins the bounded-decompression behaviour.

### #11 [High, Partial] — `PluginIsolationWebview` is non-functional in both dev (`<StrictMode>` teardown) and release builds (Tauri CSP blocks `srcDoc` inline `<script>`s)
- Fix: branch `fix/bug11-isolation-webview` @ `8c803680` "Fix BUG-REPORT #11 remainder: opaque-origin frame script loads under release CSP; replaced session re-executes", merged to the 2.0.13 batch in `35ac5048`, merged to main in `c9988ea0` (tag v2.0.13). Follow-up `fad74164` restored a `checks.ts` pin closing brace cut by the #11 merge hunk.
- Evidence on the merged tip: `public/plugin-isolation.html` / `public/plugin-isolation.js`, `src-tauri/tauri.conf.json`, `src/plugins/isolation-view.tsx` and `src/plugins/isolation.ts` make the opaque-origin frame script load under the release CSP and re-execute a replaced session; `tests/checks.ts` (+133) pins it.

### #24 [High, Partial] — `.xlsx` / CSV importer corrupts rows on self-closing `<row .../>` and `<t/>` tags, crashes on malformed attributes/entities, and overflows the call stack before `MAX_IMPORT_ROWS` truncation
- Fix: branch `fix/bug24-xlsx-row-corruption` @ `52c8c7fa` "fix(import): cap malformed/huge xlsx row and column refs before allocation (Bug 24 remainder)", merged to the 2.0.13 batch in `c295045b`, merged to main in `c9988ea0` (tag v2.0.13).
- Evidence on the merged tip: `src/lib/tabular-import.ts` (+32) caps malformed/huge row and column refs before allocation; `tests/checks.ts` (+65) pins the caps.

### #28 [High, Partial] — PDF vector export corrupts all non-ASCII text (`−`, `R²`, `±`, `µM`, `°C`, `×`) by writing UTF-16BE bytes into single-byte Type1 `Tj` streams
- Fix: branch `fix/bug28-pdf-nonascii` @ `ab3956f3` "fix(bug28): EPS re-encodes WinAnsi fonts and splits Greek to Symbol", merged to the 2.0.13 batch in `02aff874`, merged to main in `c9988ea0` (tag v2.0.13).
- Evidence on the merged tip: `src/lib/vector-export.ts` (+119/−33) re-encodes WinAnsi fonts in EPS and splits Greek to `/Symbol`; `tests/checks.ts` (+49) pins the routing.

### #29 [High, Partial] — Vector PDF/EPS export silently ignores Plotly CSS `px` units (`font-size`, `stroke-width`, `stroke-dasharray`), erases parent `<g>` opacity, and `grayscaleFigure` rewrites series labels matching CSS color names
- Fix: branch `fix/bug29-vector-css-units` @ `ef203509` "fix(bug29): convert pt/in/cm/mm/pc units in fontSizeOf and svgLength", merged to the 2.0.13 batch in `4291f5f0`, merged to main in `c9988ea0` (tag v2.0.13).
- Evidence on the merged tip: `src/lib/vector-export.ts` converts `pt`/`in`/`cm`/`mm`/`pc` units in `fontSizeOf` and `svgLength`; `tests/checks.ts` (+24) pins the conversions.

## Verification (run before commit)

- Headings before vs after: 61 → 55; summary-table rows before vs after: 61 → 55; the two sets agree. Removed set equals exactly {6, 7, 11, 24, 28, 29} in both; nothing added.
- Severity counts re-counted from the table: High 32 → 26, Medium 26, Low 3 (all six removed entries were High). Status counts after: Partial 30, Open 1, New 24.
- No `[PARTIALLY FIXED]` heading and no summary-table row remains for any of the six numbers. The only remaining mentions of #6/#7/#11/#24/#28/#29 in the file are the new audit-pointer sentence in the header.
- No consecutive `---` separators; no empty `##` section headings; file ends cleanly after Issue #145 (1016 lines).
