// Lane L2 (stress/grid-ceiling): data-grid ceiling pins — the deterministic
// behavior behind the loud caps (capped Find, Exclude/Copy cell limits,
// targeted find-stepping) plus the invariants undo relies on at scale
// (ops never mutate their input; excluded marks survive paste/fill).
// Run: node --import tsx tests/stress/grid-ceiling.ts
import {
  columnsBeyond,
  COPY_CELL_LIMIT,
  EXCLUDE_CELL_LIMIT,
  excludeOverLimitMessage,
  fillRange,
  filledCellCount,
  FIND_MATCH_LIMIT,
  findCells,
  findNextCell,
  isRangeExcluded,
  rangeCellCount,
  toggleExcluded,
  writeBlock,
  type Range,
} from "../../src/views/tables/table-data";
import { newGroupedTable } from "../../src/views/tables/table-data";
import type { TableData } from "../../src/store/types";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name} ${detail}`);
  }
}
const eq = (name: string, got: unknown, want: unknown) =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `got=${JSON.stringify(got)} want=${JSON.stringify(want)}`);

// Synthetic seeded table: Title + A/B/C; every data cell holds "v<k>" with k
// cycling 0..6, row titles "t<i>". Deterministic, built in-file (no blobs).
function makeTable(nRows: number): TableData {
  const rows: (string | null)[][] = [];
  for (let i = 0; i < nRows; i++) rows.push([`t${i}`, `v${i % 7}`, `v${(i + 1) % 7}`, i % 3 === 0 ? null : "x1"]);
  return { columns: ["Title", "A", "B", "C"], rows };
}
const whole = (t: TableData): Range => ({ r0: 0, c0: 1, r1: t.rows.length - 1, c1: t.columns.length - 1 });

const table = makeTable(30);

// ── Find: capped collection, loud truncation ────────────────────────────────
eq("FIND_MATCH_LIMIT is a positive cap", FIND_MATCH_LIMIT > 0, true);
{
  // "v1" appears in A every 7th row and B shifted: >5 matches in 30 rows.
  const capped = findCells(table, "v1", 5);
  eq("findCells caps at limit", capped.matches.length, 5);
  eq("findCells reports truncation", capped.truncated, true);
  eq("findCells prefix is row-major first", capped.matches[0], { r: 0, c: 2 });
  const full = findCells(table, "v1", 10_000);
  eq("findCells uncapped is not truncated", full.truncated, false);
  check("uncapped finds more than the cap", full.matches.length > 5, `len=${full.matches.length}`);
  eq("findCells no match", findCells(table, "needleXYZ"), { matches: [], truncated: false });
  eq("findCells case-insensitive", findCells(table, "V1", 10_000).matches.length, full.matches.length);
}

// ── findNextCell: targeted stepping past the capped prefix ──────────────────
{
  const fwd = (from: { r: number; c: number }) => findNextCell(table, "v1", from, 1);
  const bwd = (from: { r: number; c: number }) => findNextCell(table, "v1", from, -1);
  eq("next after origin is first match", fwd({ r: 0, c: 0 }), { r: 0, c: 2 });
  eq("next skips the cell itself", fwd({ r: 0, c: 2 }), { r: 1, c: 1 });
  eq("next wraps to first", fwd({ r: 29, c: 3 }), { r: 0, c: 2 });
  eq("prev before a match", bwd({ r: 1, c: 1 }), { r: 0, c: 2 });
  eq("prev wraps to last", bwd({ r: 0, c: 0 })?.r, 29);
  eq("next with no match is null", findNextCell(table, "needleXYZ", { r: 0, c: 0 }, 1), null);
  eq("next from past stored rows wraps to first", fwd({ r: 999, c: 1 }), { r: 0, c: 2 });
  eq("prev from past stored rows lands on last", bwd({ r: 999, c: 1 })?.r, 29);
  eq("next on empty table is null", findNextCell({ columns: ["Title"], rows: [] }, "x", { r: 0, c: 0 }, 1), null);
}

// ── Exclude guard counts ────────────────────────────────────────────────────
eq("EXCLUDE_CELL_LIMIT is a positive cap", EXCLUDE_CELL_LIMIT > 0, true);
{
  const n = filledCellCount(table, whole(table));
  // 30 rows × 3 data cols = 90, minus C nulls (every 3rd row: 10) = 80.
  eq("filledCellCount exact", n, 80);
  eq("filledCellCount clamps to stored", filledCellCount(table, { r0: 0, c0: 1, r1: 999_999, c1: 999 }), 80);
  eq("filledCellCount skips column 0", filledCellCount(table, { r0: 0, c0: 0, r1: 29, c1: 0 }), 0);
  const over = filledCellCount(table, whole(table), 10);
  check("filledCellCount stops past limit", over > 10 && over <= 11, `count=${over}`);
  check(
    "exclude message names the limit",
    excludeOverLimitMessage.includes(EXCLUDE_CELL_LIMIT.toLocaleString()),
    excludeOverLimitMessage,
  );
}

// ── Copy guard counts ───────────────────────────────────────────────────────
eq("COPY_CELL_LIMIT is a positive cap", COPY_CELL_LIMIT > 0, true);
eq("rangeCellCount exact", rangeCellCount(table, whole(table)), 90);
eq("rangeCellCount includes row titles when in range", rangeCellCount(table, { r0: 0, c0: 0, r1: 29, c1: 3 }), 120);
eq("rangeCellCount clamps beyond stored", rangeCellCount(table, { r0: 0, c0: 0, r1: 999_999, c1: 999 }), 120);
eq("rangeCellCount empty table is 0", rangeCellCount({ columns: ["Title"], rows: [] }, { r0: 0, c0: 0, r1: 5, c1: 3 }), 0);

// ── Toggle semantics (unchanged) + excluded survival through edits ──────────
{
  const excluded = toggleExcluded(table, { r0: 0, c0: 1, r1: 2, c1: 2 });
  eq("toggle excludes filled cells", [...(excluded.excluded ?? [])].sort(), ["0,1", "0,2", "1,1", "1,2", "2,1", "2,2"]);
  eq("isRangeExcluded after toggle", isRangeExcluded(excluded, { r0: 0, c0: 1, r1: 2, c1: 2 }), true);
  const restored = toggleExcluded(excluded, { r0: 0, c0: 1, r1: 2, c1: 2 });
  eq("toggle again includes them back", restored.excluded, undefined);

  // Paste a value over an excluded cell: the mark stays with the value.
  const pasted = writeBlock(excluded, 0, 1, [["new"]], "column");
  check("value paste keeps exclusion", (pasted.excluded ?? []).includes("0,1"), JSON.stringify(pasted.excluded));
  eq("value paste lands", pasted.rows[0][1], "new");
  // Paste blank over it: the mark drops (no phantom *, #21).
  const blanked = writeBlock(excluded, 0, 1, [[null]], "column");
  check("blank paste drops exclusion", !(blanked.excluded ?? []).includes("0,1"), JSON.stringify(blanked.excluded));
  // Fill a value: exclusions untouched. Clear: exclusions in range drop.
  const filled = fillRange(excluded, { r0: 0, c0: 1, r1: 0, c1: 1 }, "z");
  check("fill value keeps exclusion", (filled.excluded ?? []).includes("0,1"));
  const cleared = fillRange(excluded, { r0: 0, c0: 1, r1: 0, c1: 1 }, null);
  check("fill clear drops exclusion", !(cleared.excluded ?? []).includes("0,1"));
  eq("fill clear nulls the cell", cleared.rows[0][1], null);
}

// ── fillRange clear scans the marks, not the range (sweep 128) ──────────────
{
  const marked: TableData = { ...table, excluded: ["0,1", "0,2", "5,1", "5,3"] };
  const cleared = fillRange(marked, { r0: 0, c0: 1, r1: 0, c1: 2 }, null);
  eq("clear drops only in-range exclusions", cleared.excluded, ["5,1", "5,3"]);
  eq("clear nulls the in-range cells", [cleared.rows[0][1], cleared.rows[0][2]], [null, null]);
  eq("clear leaves out-of-range cells", cleared.rows[5][1], table.rows[5][1]);
  // No marks: nothing to scan, excluded stays omitted (an empty list
  // normalizes to omitted, as before).
  eq("clear with no exclusions keeps excluded omitted", fillRange(table, whole(table), null).excluded, undefined);
  eq(
    "clear with empty exclusions normalizes to omitted",
    fillRange({ ...table, excluded: [] }, whole(table), null).excluded,
    undefined,
  );
  // A range past the stored rows/cols (whole-column select) still drops
  // in-range marks — including a stale mark past the stored rows — and
  // keeps marks outside the range bounds.
  const stale: TableData = { ...table, excluded: ["0,1", "99999,1", "0,1000"] };
  eq(
    "clear past stored bounds drops in-range marks only",
    fillRange(stale, { r0: 0, c0: 1, r1: 999_999, c1: 999 }, null).excluded,
    ["0,1000"],
  );
  // Duplicates collapse and non-canonical keys survive, exactly as the
  // old per-cell delete behaved.
  const messy: TableData = { ...table, excluded: ["5,1", "5,1", "0,1", "00,2", "junk"] };
  eq(
    "clear dedupes marks and keeps non-canonical keys",
    fillRange(messy, { r0: 0, c0: 1, r1: 0, c1: 2 }, null).excluded,
    ["5,1", "00,2", "junk"],
  );
  // Clearing every mark omits the field again.
  eq("clear of all marks omits excluded", fillRange(marked, whole(table), null).excluded, undefined);
}

// ── Immutability: undo is keeping the previous TableData, so no edit op may
//    mutate its input (byte-identical restore depends on it) ──────────────────
{
  const before = JSON.stringify(table);
  writeBlock(table, 5, 2, [["changed"], ["x"]], "column");
  fillRange(table, whole(table), "9");
  toggleExcluded(table, whole(table));
  eq("edit ops do not mutate their input", JSON.stringify(table), before);
}

// ── Paste at scale shape: a 20k-row block lands whole ───────────────────────
{
  const block = Array.from({ length: 20_000 }, (_, i) => [`p${i}`, `${i}`, `${i * 2}`]);
  const empty: TableData = { columns: ["Title", "A", "B"], rows: [] };
  const pasted = writeBlock(empty, 0, 0, block, "column");
  eq("20k paste row count", pasted.rows.length, 20_000);
  eq("20k paste first row", pasted.rows[0], ["p0", "0", "0"]);
  eq("20k paste last row", pasted.rows[19_999], ["p19999", "19999", "39998"]);
  eq("20k paste adds no phantom rows to source", empty.rows.length, 0);
}

// ── Grouped overflow stays countable (the loud paste/fill warnings read it) ─
{
  const grouped = newGroupedTable(2, 2);
  const wide = [["1", "2", "3", "4", "5", "6"]];
  eq("grouped columnsBeyond counts the excess", columnsBeyond(grouped, 1, wide), 2);
  eq("plain table columnsBeyond is 0 (it grows)", columnsBeyond(table, 1, wide), 0);
}

console.log(failures ? `\n${failures} FAILURE(S)` : "\nall grid-ceiling pins pass");
process.exit(failures ? 1 : 0);
