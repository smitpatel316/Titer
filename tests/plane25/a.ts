/// <reference types="node" />
// Sweep 139 Lane A pins (plane25/sweep139) on 312730da (2.7.3), re-fetched
// at lane start. Sweep 134-136 areas, sweep 137 (#336: variable-types /
// search / telemetry-audit), sweep 138 (#347: prism ranges, renames, paint
// clamp, keynote finite guard, writeBlock guard) and frozen #343-#348 file
// lists read first; nothing here duplicates a frozen lane (their files are
// docs, frame-provenance E2E, flow comp3 + flow.rs, plane24/b coverage,
// office-export/prism/table-data, coderabbit docs).
// Areas hunted this lane: project-parse.ts streaming protocol (deep),
// workflows/editor.ts index handling, series.ts fillSeries bounds (the
// MCP generate-series twin), native.ts Keynote handoff ordering.
// Clean on probe (no defect): calcvars MIN/MAX spread (the parser caps
// arity at 2..10, so the spread is unreachable), webr.ts claim helpers
// (ensurePackages validates names before registryByName is consulted),
// MCP insert-rows `at` (argInt rejects negatives before the helper).
//
// FIXED here (§A FAIL on base 312730da, PASS on head):
//  A1 — project-parse joined-rows fast path admitted a cell ending in
//    "^": separator-joined, the trailing caret fuses with the next
//    separator's leading "^" into ROW_SEP ("^^"), so decode split the
//    row in two, the assembled row count over-delivered, and the whole
//    worker parse threw (the app fell back to the synchronous parse —
//    correct, but every large open carrying such a cell silently lost
//    the worker). joinable() now refuses trailing-"^" cells (cloned path).
//  A2 — fillSeries validated its start row is a whole number but not
//    its column: a fractional column (the MCP generate-series column
//    arrives via argOptNumber, which admits 1.5) wrote row["1.5"]
//    expandos that JSON then dropped — the series vanished and the
//    caller reported success. The column now gets the same whole-
//    number/bounds refusal as the start row.
//  A3 — moveStep admitted NaN and fractional positions: NaN slipped
//    past both bounds checks and splice moved the step to the front,
//    1.5 silently truncated — against the editor's "reported, not
//    silently allowed" contract. Non-integer positions are now refused
//    with the existing outside-workflow message.
//  A4 — handoffPngToKeynote / handoffPngsToKeynote staged the temp PNG
//    (appTempDir + writeFile) BEFORE keynoteSizePoints validated the
//    size: an invalid size threw after the write, orphaning the temp
//    file (the shell only deletes temps on the send path). Sizes are
//    now computed — and refused — before anything is staged.
//
// Clean controls (§B, pass on base and head by design): ordinary rows
// round-trip the parse stream; a mid-cell caret ("a^b") round-trips;
// an integer series column fills exactly; a fractional start row still
// throws; integer moveStep positions move exactly; Infinity was
// already refused; a valid-size Keynote handoff off macOS still hits
// the macOS gate first.
// Standalone: `node --import tsx tests/plane25/a.ts`.
import {
  assembleParseStream,
  streamParsedProject,
  PARSE_STREAM_CHUNK_ROWS,
} from "../../src/lib/project-parse";
import { fillSeries } from "../../src/lib/series";
import { moveStep } from "../../src/workflows/editor";
import { handoffPngToKeynote, handoffPngsToKeynote } from "../../src/native";
import type { TableData } from "../../src/store/types";
import type { Workflow } from "../../src/workflows/types";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
}
function throwsWith(fn: () => unknown, needle: string): boolean {
  try {
    fn();
  } catch (err) {
    return err instanceof Error && err.message.includes(needle);
  }
  return false;
}
async function rejectsWith(p: Promise<unknown>, needle: string): Promise<boolean> {
  try {
    await p;
  } catch (err) {
    return err instanceof Error && err.message.includes(needle);
  }
  return false;
}

// ── A1: parse-stream joined rows ───────────────────────────────────────
async function roundTrip(rows: (string | null)[][]): Promise<(string | null)[][] | string> {
  const node = {
    id: "t1",
    type: "table",
    name: "T",
    parentId: null,
    data: { columns: ["Title", "Y"], rows },
  } as never;
  const result = { project: { nodes: { t1: node } }, issues: [], updated: false } as never;
  try {
    const assembled = (await assembleParseStream(
      (async function* () {
        for (const m of streamParsedProject(result)) yield m;
      })(),
    )) as { project: { nodes: Record<string, { data: { rows: (string | null)[][] } }> } };
    return assembled.project.nodes.t1!.data.rows;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}
{
  const n = PARSE_STREAM_CHUNK_ROWS + 2;
  const rows: (string | null)[][] = Array.from({ length: n }, (_, i) => [`r${i}`, "x"]);
  rows[0] = ["a^", "b"];
  rows[5] = ["e^", "f"];
  rows[n - 1] = ["last^", "z"];
  const got = await roundTrip(rows);
  check(
    "A1a trailing-caret cells round-trip the parse stream",
    JSON.stringify(got) === JSON.stringify(rows),
    typeof got === "string" ? got : `row0=${JSON.stringify(got[0])} rows=${got.length}`,
  );
}
{
  const n = PARSE_STREAM_CHUNK_ROWS + 1;
  const rows: (string | null)[][] = Array.from({ length: n }, (_, i) => [`r${i}`, "x"]);
  rows[3] = ["^", "caret-only"];
  rows[4] = ["mid", "end^"];
  const got = await roundTrip(rows);
  check(
    "A1b caret-only and row-final trailing-caret cells round-trip",
    JSON.stringify(got) === JSON.stringify(rows),
    typeof got === "string" ? got : `row3=${JSON.stringify(got[3])} row4=${JSON.stringify(got[4])}`,
  );
}
{
  const n = PARSE_STREAM_CHUNK_ROWS + 2;
  const rows: (string | null)[][] = Array.from({ length: n }, (_, i) => [`r${i}`, "x"]);
  const got = await roundTrip(rows);
  check("B1a ordinary oversized holder round-trips", JSON.stringify(got) === JSON.stringify(rows));
  const caretRows: (string | null)[][] = Array.from({ length: n }, (_, i) => [`r${i}`, "x"]);
  caretRows[2] = ["a^b", "c^d"];
  const got2 = await roundTrip(caretRows);
  check("B1b mid-cell carets round-trip", JSON.stringify(got2) === JSON.stringify(caretRows), typeof got2 === "string" ? got2 : "");
}

// ── A2: fillSeries column bounds ───────────────────────────────────────
{
  const data: TableData = { columns: ["Title", "Y"], rows: [["a", null], ["b", null]] };
  check("A2a fractional column is refused", throwsWith(() => fillSeries(data, 1.5, 0, [10, 20]), "no column 1.5"));
  check("A2b NaN column is refused", throwsWith(() => fillSeries(data, NaN, 0, [10]), "no column NaN"));
  const wide: TableData = { columns: ["Title", "Y", "Z"], rows: [["a", null, null]] };
  check("A2c fractional column refused on a wider table too", throwsWith(() => fillSeries(wide, 2.5, 0, [7]), "no column 2.5"));
  const filled = fillSeries(data, 1, 0, [10, 20]);
  check("B2a integer column fills exactly", JSON.stringify(filled.rows) === JSON.stringify([["a", "10"], ["b", "20"]]), JSON.stringify(filled.rows));
  check("B2b fractional start row still refused", throwsWith(() => fillSeries(data, 1, 0.5, [10]), "whole number"));
}

// ── A3: moveStep positions ─────────────────────────────────────────────
{
  const wf = {
    id: "w",
    name: "W",
    steps: [{ id: "s1" }, { id: "s2" }, { id: "s3" }],
  } as unknown as Workflow;
  const nanMove = moveStep(wf, "s3", NaN);
  check("A3a NaN position is refused", !nanMove.ok && nanMove.error.includes("outside"), nanMove.ok ? nanMove.workflow.steps.map((s) => s.id).join(",") : nanMove.error);
  const fracMove = moveStep(wf, "s3", 1.5);
  check("A3b fractional position is refused", !fracMove.ok && fracMove.error.includes("outside"), fracMove.ok ? fracMove.workflow.steps.map((s) => s.id).join(",") : fracMove.error);
  const okMove = moveStep(wf, "s3", 0);
  check(
    "B3a integer position 0 moves to the front",
    okMove.ok && okMove.workflow.steps.map((s) => s.id).join(",") === "s3,s1,s2",
    okMove.ok ? okMove.workflow.steps.map((s) => s.id).join(",") : okMove.error,
  );
  check("B3b Infinity position was already refused", !moveStep(wf, "s3", Infinity).ok);
}

// ── A4: Keynote handoff validates size before staging ──────────────────
{
  const originalNavigator = globalThis.navigator;
  Object.defineProperty(globalThis, "navigator", {
    value: { userAgent: "Mozilla/5.0 Macintosh Intel", platform: "MacIntel" },
    configurable: true,
  });
  try {
    const png = new Uint8Array([1, 2, 3]);
    check(
      "A4a zero width refuses on size before any staging",
      await rejectsWith(handoffPngToKeynote(png, "T", "/tmp/x.key", 0, 100, 150), "positive image size"),
    );
    check(
      "A4b zero DPI refuses on size before any staging",
      await rejectsWith(handoffPngToKeynote(png, "T", "/tmp/x.key", 100, 100, 0), "positive DPI"),
    );
    check(
      "A4c multi-image handoff refuses on size before staging",
      await rejectsWith(
        handoffPngsToKeynote([{ png, title: "T", widthPx: 100, heightPx: 100, dpi: 0 }], "/tmp/x.key"),
        "positive DPI",
      ),
    );
  } finally {
    Object.defineProperty(globalThis, "navigator", { value: originalNavigator, configurable: true });
  }
  check(
    "B4 valid size still hits the macOS gate off-Mac",
    await rejectsWith(handoffPngToKeynote(new Uint8Array([1]), "T", "/tmp/x.key", 100, 100, 150), "needs macOS"),
  );
}

console.log(`\nplane25/a (sweep139): ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
