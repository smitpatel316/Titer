/// <reference types="node" />
// Round 20 Lane F pins (plane20/cr-flow-ui) — flow/ui remainder on
// origin/main a5307ccc (2.6.5), re-fetched at lane start. Plane is
// unreachable to this lane: rows are keyed by #216 row id only, no
// seq is claimed and seq750 stays untouched.
//
// FIXED here (§A FAIL on base a5307ccc, PASS on head):
//  - Hunt (dialog focus/lifecycle): a tracked invoker that is still
//    connected but DISABLED while a dialog/sheet is open was treated
//    as a live focus target. Focusing a disabled control is a no-op
//    in every engine, so restore landed on <body>. isLiveFocusCandidate
//    now rejects :disabled, and the Dialog capture + unmount-cleanup
//    sites route through the same predicate instead of bare
//    isConnected. Distinct from #302 (open): that PR adds the
//    disconnected-invoker fallback in the same cleanup; this lane
//    narrows which connected invokers count as live. On rebase over
//    #302, keep its fallback chain and this predicate.
//
// VERDICTS — already fixed on main, CLOSE-main evidence (§B, pass on
// base production by design; not this lane's fix):
//  - BUG17-C1 (XLSX unterminated XML constructs phantom-read as rows):
//    rode #281 (plane17/cr-flow-files), MERGED 2026-12-17; commit
//    299cfdbf is an ancestor of a5307ccc and sanitizeXmlPart refuses
//    unterminated comment/CDATA/PI by name (tabular-import.ts). §B
//    re-locks the refusal + the terminated-construct control.
//  - Drain 2.6.5 (#279-#299) also landed the R17 "claimed by frozen
//    PR" flow set: #268, #262, #276 MERGED, #298 (sweep-133) MERGED.
//    Cited, not duplicated.
//
// Low#64 Atlas-wiring row — verdict on a5307ccc (shared tests/checks.ts
// is never edited by this lane): the host+frame SOURCE pins landed
// via merged #292 (#292 inspections in checks.ts plugin-isolation
// checks: host rejects event.source !== own frame; frame rejects
// init !== window.parent), and the vm behavioural test in checks.ts
// covers frame-init DEDUPE only (deliverInit always posts from the
// parent). The stranger-init behavioural half rides #302 §E (open,
// frame side). So the row stays Atlas wiring for host-side
// behavioural provenance; §C locks the on-main source-pin state.
//
// Cited, not duplicated (verified OPEN/MERGED this lane):
//  - #300 (Lane E): duplicate XLSX rows/cells naming + Rust FCS dup
//    keywords — tabular-import.ts / fcs-export.ts untouched here.
//  - #302 (R19 Lane F): Low#151b method note, dialog unmount fallback,
//    Low#64 frame control — template.ts / document-import.ts /
//    template-dialog.tsx untouched here.
//  - #132 (plugin attestation/scope), #185 (updater), #304/#305:
//    lanes' own claims untouched. CodeRabbit comments on #302 read
//    first: 0 inline reviews, 1 rate-limit walkthrough — none actionable.
//
// Hunt notes (no defect claimed): bridge type spellings agree on both
// sides (constants in isolation.ts == frame literals; host handles
// titer-plugin-error with pluginId check). XLSX attribute-embedded
// tag text either refuses by name (fake open tag / DOCTYPE entity)
// or imports the intended values (lenient, counts agree) — §D locks
// both edges. Standalone: `node --import tsx tests/plane20/f.ts`.
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { parseXlsx } from "../../src/lib/tabular-import";
import { isLiveFocusCandidate, firstLiveFocusTarget } from "../../src/ui/dialog";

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
const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

// ── §A dialog liveness: disabled invokers are not live (fix) ─────────
{
  const fakeEl = (o: { connected?: boolean; disabled?: boolean; dialogOpen?: boolean | null }) =>
    ({
      isConnected: o.connected ?? true,
      closest: (s: string) => (s === "dialog" ? (o.dialogOpen == null ? null : { open: o.dialogOpen }) : null),
      matches: (s: string) => s === ":disabled" && !!o.disabled,
    }) as unknown as Element;
  const enabled = fakeEl({});
  const disabled = fakeEl({ disabled: true });

  check("A1 disabled connected control is not a live focus candidate", isLiveFocusCandidate(disabled) === false);
  check("A2 firstLiveFocusTarget skips disabled for the enabled control", firstLiveFocusTarget([disabled, enabled], isLiveFocusCandidate) === enabled);
  const dialogSrc = src("src/ui/dialog.tsx");
  check(
    "A3 Dialog open/StrictMode capture routes through isLiveFocusCandidate",
    (dialogSrc.match(/\(el\) => isLiveFocusCandidate\(el\)/g) ?? []).length >= 2,
  );
  check("A4 Dialog unmount cleanup requires isLiveFocusCandidate(invoker)", (dialogSrc.includes("&& isLiveFocusCandidate(invoker)") || dialogSrc.includes("firstConnected([invokerRef.current, lastOutsideFocus], (el) => isLiveFocusCandidate(el))")));
  check("A5 control: enabled connected control is live", isLiveFocusCandidate(enabled) === true);
  check("A6 control: disconnected control is not live", isLiveFocusCandidate(fakeEl({ connected: false })) === false);
  check("A7 control: control inside a closed dialog is not live", isLiveFocusCandidate(fakeEl({ dialogOpen: false })) === false);
  check("A8 control: control inside an open dialog is live", isLiveFocusCandidate(fakeEl({ dialogOpen: true })) === true);
}

// ── §B BUG17-C1 CLOSE-main evidence (on a5307ccc via merged #281) ────
const xlsx = async (sheetXml: string): Promise<Uint8Array> => {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  );
  zip.file("xl/worksheets/sheet1.xml", sheetXml);
  return zip.generateAsync({ type: "uint8array" });
};
const sheet = (inner: string, extra = "") =>
  `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${extra}<sheetData>${inner}</sheetData></worksheet>`;
const row = (n: number) => `<row r="${n}"><c r="A${n}"><v>${n}</v></c></row>`;
const refuses = async (xml: string, re: RegExp): Promise<boolean> => {
  try {
    await parseXlsx(await xlsx(xml));
    return false;
  } catch (e) {
    return re.test((e as Error).message);
  }
};
const rowsOf = async (xml: string): Promise<string> =>
  JSON.stringify((await parseXlsx(await xlsx(xml))).sheet.rows);

check("B1 unterminated XML comment refuses by name (BUG17-C1)", await refuses(sheet(`${row(1)}<!-- <row r="9"><c r="A9"><v>9</v></c></row>`), /XML comment.*unterminated/));
check("B2 unterminated CDATA refuses by name (BUG17-C1)", await refuses(sheet(`${row(1)}<![CDATA[<row r="9">`), /CDATA.*unterminated/));
check(
  "B3 terminated comment holding a row imports real rows only",
  (await rowsOf(sheet(`${row(1)}<!-- <row r="9"><c r="A9"><v>9</v></c></row> -->${row(2)}`))) === JSON.stringify([["1"], ["2"]]),
);

// ── §C Low#64 wiring state on base + bridge spellings (controls) ─----
{
  const checks = src("tests/checks.ts");
  check("C1 checks.ts carries host frame-source pin", checks.includes("event.source !== frame.contentWindow"));
  check("C2 checks.ts carries frame parent-source pin + dedupe-only vm note", checks.includes("event.source !== window.parent") && checks.includes("duplicate delivery (load + ready)"));
  const constants = src("src/plugins/isolation.ts");
  const frame = src("public/plugin-isolation.js");
  const host = src("src/plugins/isolation-view.tsx");
  const types = ["titer-plugin-init", "titer-plugin-ready", "titer-plugin-error", "titer-plugin-call", "titer-plugin-result"];
  check(
    "C3 bridge type spellings agree (constants, frame, host)",
    types.every((t) => frame.includes(t)) &&
      ["titer-plugin-init", "titer-plugin-ready", "titer-plugin-error"].every((t) => constants.includes(t)) &&
      host.includes("titer-plugin-call") &&
      host.includes("titer-plugin-result"),
  );
}

// ── §D import-hostile edges (controls: refuse by name or import) ─----
check("D1 baseline sheet imports both rows", (await rowsOf(sheet(`${row(1)}${row(2)}`))) === JSON.stringify([["1"], ["2"]]));
check("D2 fake <row> inside an attribute value refuses by name", await refuses(sheet(`<row r="1" x="<row r="99">"><c r="A1"><v>1</v></c></row>`), /truncated or corrupt/));
check(
  "D3 fake </row> inside an attribute value imports intended rows",
  (await rowsOf(sheet(`<row r="1" x="</row>"><c r="A1"><v>1</v></c></row>${row(2)}`))) === JSON.stringify([["1"], ["2"]]),
);

console.log(`\nplane20/f: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
