# PCFFGRA4 graph blob decode experiment (seq 962, 2026-12-22)

Clean-room specimen study only: synthetic Prism 11.2 captures in
`qa/prism-11/seq701/` (files Prism wrote), never Prism's program, never
Mansi's files. No fake `data.bin` is written by Titer — this note is
the experiment record, not a writer.

## What the archive carries

- `document.json` `sheets.graphs` lists graph uids; each graph is
  `graphs/<uid>/sheet.json` (`FENGraphSheet`, `fenID`, `title`,
  `isAutoCreated`, `inputDataSets` as bare dataset uid strings) plus
  `graphs/<uid>/data.bin`.
- Every `data.bin` in the seq701 set starts with the 8-byte magic
  `PCFFGRA4` — the same magic as the legacy `.pzf` container
  (`src/lib/pzf.ts`), followed by `\x01\x80\x0c\x00\x00\x00\x90\x01`
  in the auto-created-graph specimens.
- In this set, the plain `Data N` graphs are mostly ~18.7 KB
  (18,672–18,776 B across table types), with one 20,764 B outlier
  (`Data 1` in `seq701-layout-linked-table.prism`); graphs with
  plotted analysis results are ~23–29 KB (22,957–29,041 B observed).
  Size does not identify an auto-created graph, and neither does
  the flag alone: every graph in the set — estimation plots
  included — carries `isAutoCreated: true` in its `sheet.json`, so
  `isAutoCreated` does not mean "plain/empty graph". One
  24,347 B blob is byte-identical between
  `seq701-layout-linked-table.prism` and
  `seq701-ttest-unpaired.prism` (sha256 prefix `deb20195b3c0`), so
  parts of the serialization are template-like, not data-derived.
- Printable strings in an auto-created blob (offsets below are
  examples from these specimens, not a fixed layout): a UUID at
  offset ~150, the graph title (`Data 1`) at ~193, and placeholder
  axis-title markers (`Title`, `XTitle`, `YTitle`, `Y1Title`)
  around offsets 7.6–9.5 KB. Dataset titles (`Control`, `Treated`) do not appear —
  datasets are referenced by uid/position, not name.

## Verdict for this batch

The blob is a full graph serialization (geometry, axes, series
styling, text objects), not a small header Titer can synthesize
honestly from observed fields. Regenerating it would mean
reverse-engineering ~18 KB of undocumented binary and proving byte-
level acceptance in real Prism 11 for every graph family — not
something to guess at, and a fake/template blob is forbidden
(seq 289). The writer therefore keeps naming every graph/layout not
written, and graph regeneration on import
(`src/lib/prism-graph-regen.ts`) remains the round-trip path.

## Next specimen-diff steps (before ~Jan 3 licence expiry)

1. Capture synthetic twins in Prism 11: same table with/without its
   auto-created graph; title-only change; one dataset added; axis
   title set. Diff blobs to isolate the title/uid/series regions.
2. Test whether Prism 11 opens a file whose graph sheet.json exists
   without `data.bin`, and one whose `data.bin` is a captured blob
   with only the title/uid bytes patched — acceptance there decides
   whether a *captured-template* graph (real Prism bytes, patched
   identity) is ever legitimate, vs. full regeneration.
3. Only with (1)+(2) green: scope a writer for the single
   auto-created graph family, with real-Prism open/compute proof per
   table type. Layouts (`layouts/<uid>/`) get the same treatment
   after graphs.

## Twins diff from existing seq701 captures (2026-12-22, offline)

Same-size auto-created graph blobs already in `seq701/` diff as
near-templates, no new capture needed for this step:

- `seq701-profile-4pl-truncated` vs `seq701-profile-exp-decay`
  (both 18,776 B, 3 input datasets, title `Data 1`): differ in
  exactly 29 bytes, all inside offsets 150–185 — the internal UUID
  string. That UUID is neither the graph sheet `uid` nor any
  `inputDataSets` uid; the title follows it at ~193, length-prefixed.
- Two-dataset auto graphs (18,720 B: anova-twoway, contingency
  Data 1/Data 2, ttest-paired, ttest-unpaired): pairwise diffs are
  35–158 bytes — the UUID/title region plus a handful of single
  bytes at offsets ~520–1056 and ~3050–3923 in these specimens
  (examples only; axis-range/series fields, values not yet
  decoded, not guessed).
- Layout `data.bin` carries the same `PCFFGRA4` magic + header.

So the auto-graph blob is template + internal identity + small
data-dependent fields, not a data-derived serialization. Whether
Prism accepts a patched/transplanted blob (or sheet.json without
data.bin) is still undecided — that needs real Prism 11.2.
`make-962-specimens.py` (this directory) generates the four
acceptance inputs (A sheet-json-only, B patched title, C patched
internal UUID, D transplanted donor blob) from the synthetic
seq701 captures; open each in Prism 11.2 and record
open/graph-render/compute outcome before scoping any writer.

## Acceptance verdict (2026-12-23, real Prism 11.2.0 build 337, Mac)

The four `make-962-specimens.py` variants were opened in real Prism
11.2 (synthetic seq701 source; window-title observation, screen
locked so no visual graph check):

- **A sheet.json-only: REJECTED.** No project window; Prism shows an
  error dialog. A graph sheet without `data.bin` is not a writable
  shape — there is no clean graph write.
- **B patched title (`Data 1`→`Data 9` in blob): opens** as a project.
- **C patched internal UUID: opens** as a project.
- **D transplanted donor blob: opens**, and after Save in Prism the
  graph `data.bin` is byte-identical to the donor blob (sha256
  prefix `8ba51857a98f`) — Prism accepts the transplant verbatim and
  does not regenerate or normalize it.

So a captured-template blob would "work" mechanically, but it stays
forbidden (seq 289: no fake/template `data.bin` — the transplanted
serialization carries the donor's axis/series fields, so the graph
can silently misrepresent the data). **Seq962 graph write verdict:
not writable honestly; graphs keep being named not-written, and
regeneration on import remains the round-trip path.** What did ship
from this lane: layout reconstruction on import — a layout sheet's
`linkedGraphSheets` (JSON sidecar) rebuilds the layout as a Titer
figure over its regenerated graphs, partial rebuilds naming the
missing graph (tests/prism-regen.ts R8, pinned on
`seq701-layout-linked-table.prism`).

Round-trip matrix (seq963, executable pins): all 34 seq701+seq963
specimens import → write → re-import with table names, analysis
name/type pairs, and every original numeric cell value preserved
(tests/prism-write.ts W21 — parameter-by-parameter identity is not
pinned there; defaults materialize and descriptive sets collapse
subcolumns on the round trip, so exact params equality would pin
normalization, not preservation. Descriptive-on-XY and nested
t/ANOVA round-trips fixed in this lane and open+save-proven in real
Prism 11.2 — computed values not visually read, screen locked).
Graph regeneration plans cover 27/27 specimen graphs (27 counted
from each specimen's document.json, not from the plans) and the
1 layout document.json lists across the captures
(tests/prism-regen.ts R9); the formerly declined estimation/profile/
MV result graphs now rebuild from their imported analyses.
