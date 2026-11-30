# BUG-REPORT.md cleanup — 3 entries removed (Nov 30, 2026, 2.0.12 batch)

Source: `BUG-REPORT.md` at main `e88db65b` (tag v2.0.12; 1196 lines, 64 Active).
Removed the 3 entries fully fixed by the 2.0.12 batch — both their
summary-table rows and their detail sections. Nothing else was altered
(verified by diffing entry numbers before/after: the 61 remaining
entries are exactly the original set minus {1, 23, 119}).

Header updated: **61 Active (32 High, 26 Medium, 3 Low)** (was 64 Active:
35 High, 26 Medium, 3 Low). Round 2 Partial list drops #1 and #23
(23 → 21); New in `2aab5466..ad3fe0d0` drops #119 (25 → 24 New,
10 → 9 High). Table counts re-verified from the file: Partial 36,
Open 1, New 24; High 32, Medium 26, Low 3.

## Removed entries

### #1 [High, Partial] — Unrestricted AppleScript execution (RCE), arbitrary file deletion, and ungated file moves in new shell IPC commands
- Fix: branch `fix/bug-1-shell-ipc` @ `9e766ddc` "Fix BUG-REPORT #1 remainder: confine shell IPC temp gate to the app's own temp dir", merged to main in the 2.0.12 batch (staging `fe851440`).
- Evidence on the merged tip `e88db65b`: `canonicalize_in_temp_dir` refuses symlinks (`src-tauri/src/main.rs:689`), confines to `app_temp_dir()` (`:692-694`), re-checks extension on canonical (`:699`); `send_to_keynote` takes typed params (`png_path`, `path`, `title`, `width_pt`, `height_pt`) — no raw script (`:1096`); `move_file` gated (test `move_file_refuses_an_ungated_extension` at `:3021`).

### #23 [High, Partial] — `.xlsx` import misclassifies custom number formats containing `[Red]`, currency codes, or unit suffixes as dates
- Fix: branch `fix/bug-23-xlsx-dates` @ `6ff8095a`, merged to main in the 2.0.12 batch (staging `38aef296`).
- Evidence on the merged tip `e88db65b`: all three "Remaining at `8c877d8`" items fixed in `src/lib/tabular-import.ts` — `decodeEntities(code)` first (`:239`); elapsed `[h]/[m]/[s]` tokens kept as date tokens; non-finite guard in `excelSerialToIso` (`:259` `if (!Number.isFinite(d.getTime())) return String(serial)`).

### #119 [High, New] — `setFlowSampleTransform` omitted from `UNDOABLE`/`MUTATING` in `use-project-store.tsx`
- Fix: branch `fix/119-transform-undoable` @ `5d662837`, merged to main in the 2.0.12 batch (staging `ce6fa1e7`).
- Evidence on the merged tip `e88db65b`: `"setFlowSampleTransform"` in `UNDOABLE` (`src/store/use-project-store.tsx:1728`) and in `changeName` (`:1836`) — the suggested fix exactly as written.

## Not removed

- BUG-REPORT #45 (macOS OAuth `O_NONBLOCK`) is NOT Plane seq 45 (QQ plots) and stays.
- #606 (column-table regression) is not a BUG-REPORT entry (finding numbers stop at 145).
