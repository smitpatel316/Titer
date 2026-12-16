# OLE2 `.pzm` / `.pzt` — fixture and reader spec (Plane 5 lane C)

Status: **no reader**. Current behavior is a loud, content-based refusal.
This document records what was assessed, what is pinned now, and exactly
what a future reader lane needs. Clean-room rules apply throughout: no
decompiling Prism, no layouts copied from non-clean-room sources (in
particular nothing from the AGPL Helix 1.1.5+ line), synthetic data only,
never Mansi's files.

## What exists today (pinned)

- Detection is by content magic, never extension alone
  (`src/lib/template.ts`: `detectForeignTemplate` →
  `"prism-container"` for ZIP or OLE2 magic, `"not-titer"` otherwise,
  `null` for a Titer envelope).
- `foreignTemplateMessage` names the file, says Titer can't open Prism
  templates / apply Prism method files yet, and gives the way in: open
  in Prism, save as `.prism`, then File ▸ Import Prism File.
- Existing pins: `tests/checks.ts` seq 702 (magic-only synthetic bytes).
- This lane adds: `tests/plane5/ole2-pzm.ts` generates a structurally
  valid minimal compound file (512-byte header, one FAT sector, one
  directory sector with a Root Entry — built field-by-field from the
  published container layout) and pins the refusal + both messages
  against it, plus mutation checks (broken magic → `not-titer` hedged
  refusal; magic alone still sniffs as a container, which is the
  current detection level and is pinned honestly rather than
  overstated).

## Clean-room constructibility verdict

- **Container layer: constructible.** The OLE2/CFB container format is
  a published Microsoft specification (header, DIFAT/FAT chains,
  directory entries, mini-FAT). A minimal valid empty compound file
  was generated programmatically for the pins above; system `file`
  identifies it as "Composite Document File V2". Walking directories
  and streams of a real file is implementable from that spec alone.
- **Prism payload layer: NOT constructible clean-room today.** What
  streams a Prism legacy file contains, their names, record layouts,
  and text encodings are not in this repo and cannot be derived from
  the container spec. No Prism-authored legacy `.pzm`/`.pzt` fixture
  exists in-tree (seq 701, blocked on Mac/Prism availability).
  Guessing stream names/layouts, or taking them from a third-party
  implementation, is explicitly out of bounds. A guessed reader would
  be a failure, so none was written.

## What a future reader lane needs

1. **A lawful fixture.** A legacy `.pzm`/`.pzt` saved by Prism from a
   synthetic project (synthetic data only), obtained by the project
   owner. The fixture is examined as data — the same footing as the
   XML `.pzfx` corpus — and its byte structure documented from the
   file itself. Companion oracle: the same project saved by Prism as
   `.prism`, whose import result is the expected equivalence target.
2. **A stream inventory derived from that fixture:** stream names,
   sizes, storage tree (root → streams/sub-storages), and which stream
   carries tables vs analyses vs graphs vs templates/methods. Every
   claim traceable to fixture bytes.
3. **A payload decoder** for the documented streams only, written from
   that inventory. Unknown or missing streams must refuse loudly,
   naming what was found — never guess.
4. **Container robustness pins:** truncated files, bad FAT chains,
   directory loops, and oversized declared stream sizes refuse without
   hanging or allocating unboundedly (the CFB layer is attacker-shaped
   input like any other import).
5. **Equivalence pins:** legacy-fixture import ≡ `.prism` import of the
   same project (tables, values, analyses, graphs) on synthetic data;
   ordinary results bit-identical.
6. **Wire-in:** replace only the `"prism-container"` refusal for the
   OLE2 sub-case on the `.pzt` open and `.pzm` apply paths; ZIP-format
   Prism containers keep their existing paths (`#159`'s ZIP `.pzm`
   apply work is separate and must not be regressed). Keep the
   hedged `not-titer` refusal for everything else.

## Out of scope reminders

- `#159` (plane4/cancel-candidates) separately improves `.pzm` wording
  and adds ZIP-format `.pzm` method apply. This lane's pins avoid
  exact-phrase assertions that `#159`'s wording change would break;
  they pin file name, "GraphPad Prism", template/method noun, and the
  `.prism` remedy, which hold under both wordings.

## Plane 6 addendum (lane F, stacked on this PR)

- Re-assessed with the qa corpus in hand: `qa/prism-11/seq701/` holds
  Prism 11 captures only, and its `.pzm`/`.pzt` are ZIP containers, not
  OLE2 — still no lawful OLE2 fixture exists in-tree, so the verdict
  above stands: **no reader**. The payload layer remains
  non-derivable clean-room.
- Refusal pins extended (`tests/plane6/format-remainders.ts` Part A)
  with malformed-container mutations: magic-only (8 bytes), header-only
  (512 bytes), cut mid-directory (700 bytes), a FAT self-loop with a
  wild DIFAT entry, and a 2^40-byte declared stream size. All refuse
  identically as `prism-container` with the same message — the detector
  is deliberately magic-level and never parses the compound file, so
  attacker-shaped containers cannot hang it or force allocation. A
  future reader must replace these pins with real CFB validation
  (truncated/bad-chain/oversized cases refusing without unbounded
  allocation) before parsing anything.
- Message sharpened: the remedy now reads "open it in Prism 10 or
  later, save the project as a .prism file" — `.prism` is the Prism 10+
  format, so the version is part of the instruction, not a detail.
  (#159 separately owns the ZIP-method wording; the remedy line is the
  only shared text and the pins here stay substring-level.)
