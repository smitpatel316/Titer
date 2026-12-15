/// <reference types="node" />
// Pin tests for plane4 lane C (cancel-candidates): seq 315 (Welcome Learn
// section — built), seq 329 (legacy Prism .pzm import — built for the
// Prism 10+ ZIP container, loud refusal for legacy OLE2), and the
// cancel-recommendations for seq 321 (Finder Quick Look), seq 322 (macOS
// tabbed windows) and seq 326 (Send by Email), pinned as deliberate
// absences so a future build updates them on purpose.
// Run: `node --import tsx tests/plane4/cancel-candidates.ts`
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { convertPrism } from "../../src/lib/prism";
import {
  PRISM_METHOD_ZIP_PREFIX,
  extractMethod,
  foreignTemplateMessage,
  methodForTable,
  prismContainerFormat,
  prismMethodConversionNotes,
} from "../../src/lib/template";
import type { TableData } from "../../src/store/types";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

// ── Seq 329: a real Prism-authored ZIP .pzm converts to a method ──────────
// The fixture is the seq 701 capture in-repo (synthetic data, Prism 11.2):
// a method file carrying an unpaired t-test project. On the base tree this
// file has no prismContainerFormat/apply path at all (imports fail) — the
// FAIL-on-base pin.
const methodBytes = new Uint8Array(readFileSync(join(root, "qa/prism-11/seq701/seq701-method.pzm")));
strictEqual(prismContainerFormat(methodBytes), "zip", "the seq701 .pzm is a ZIP container");
const converted = await convertPrism(methodBytes, "seq701-method.pzm");
const method = extractMethod(converted.project);
ok(method, "the converted Prism method file yields a method");
strictEqual(method.sourceTableType, "column");
strictEqual(method.analyses.length, 2, `expected the t-test + Mann-Whitney analyses, got ${JSON.stringify(method.analyses.map((a) => a.name))}`);
ok(method.analyses.some((a) => a.name.includes("t test")), "the unpaired t test is in the method");
ok(method.analyses.some((a) => a.name.includes("Mann-Whitney")), "the Mann-Whitney test is in the method");

// Applying it to a Column table with the same datasets keeps both analyses.
const columnTable = { columns: ["Title", "Control", "Treated"], rows: [] } as unknown as TableData;
const kept = methodForTable(method, "column", columnTable);
strictEqual(kept.analyses.length, 2, "both analyses apply to a matching Column table");
strictEqual(kept.skipped.length, 0, "nothing is skipped for a matching Column table");

// Applying it to an XY table keeps nothing and says why, per analysis.
const xyTable = { columns: ["X", "Y"], rows: [] } as unknown as TableData;
const keptXy = methodForTable(method, "xy", xyTable);
strictEqual(keptXy.analyses.length, 0);
strictEqual(keptXy.skipped.length, 2, "both analyses are named as skipped on an XY table");
ok(keptXy.skipped.every((s) => s.reason.includes("not offered")), JSON.stringify(keptXy.skipped));

// Container kinds and the loud messages.
const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
strictEqual(prismContainerFormat(ole), "ole2");
strictEqual(prismContainerFormat(new TextEncoder().encode('{"app":"titer"}')), null);
const oleMessage = foreignTemplateMessage("ELISA.pzm", ole)!;
ok(oleMessage.includes("can't apply Prism method files yet"), oleMessage);
const zipFallback = foreignTemplateMessage("ELISA.pzm", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]))!;
ok(zipFallback.includes("couldn't be read as a method file"), zipFallback);
ok(!zipFallback.includes("can't apply Prism method files yet"), zipFallback);
// A Prism .pzt template still refuses in words (template opening is not converted).
const pztMessage = foreignTemplateMessage("ELISA.pzt", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]))!;
ok(pztMessage.includes("can't open Prism templates yet"), pztMessage);

// Conversion notes name what didn't carry across; a clean report is empty.
const notes = prismMethodConversionNotes({
  issues: [{ severity: "warning", message: "“document.json” lists “x” oddly." }],
  analysesUnsupported: ["Some exotic fit"],
  graphsNotTransferred: 2,
  graphNamesNotTransferred: ["Graph A", "Graph B"],
});
strictEqual(notes[0], "Prism conversion notes:");
ok(notes.some((l) => l.includes("Some exotic fit")), notes.join("\n"));
ok(notes.some((l) => l.includes("Graph A")), notes.join("\n"));
strictEqual(prismMethodConversionNotes({ issues: [], analysesUnsupported: [], graphsNotTransferred: 0 }).length, 0);

// Wiring: GUI bytes fallback, MCP marker transport, Rust readers.
const documentImport = read("src/store/document-import.ts");
ok(documentImport.includes("applyMethodBytes"), "the GUI converts Prism .pzm bytes (seq 329)");
ok(documentImport.includes("native.readPrismBytes(path)"), "the shell-marked path falls back to a bytes read");
ok(documentImport.includes("prismMethodConversionNotes(converted.report)"), "conversion notes ride the apply report");
const mcpDispatch = read("src/store/mcp-dispatch-project.ts");
ok(mcpDispatch.includes("PRISM_METHOD_ZIP_PREFIX"), "the MCP dispatcher reads the marked Prism bytes");
ok(mcpDispatch.includes("conversion_notes"), "the MCP result carries conversion notes");
strictEqual(PRISM_METHOD_ZIP_PREFIX, "prism-zip-base64:");
const argsRs = read("src-tauri/src/mcp/args.rs");
ok(argsRs.includes("prism-zip-base64:"), "the Rust MCP reader marks ZIP Prism .pzm bytes with the same prefix");
ok(argsRs.includes("legacy binary format"), "the Rust MCP reader refuses legacy OLE2 .pzm loudly");
const fileIo = read("src-tauri/src/file_io.rs");
ok(fileIo.includes('["prism", "pzf", "pzm"]'), "read_prism_bytes admits .pzm for method conversion (seq 329)");

// ── Seq 315: the Welcome dialog's Learn section ─────────────────────────────
const welcome = read("src/components/welcome-dialog.tsx");
ok(welcome.includes('title="Learn"'), "the Welcome dialog has a Learn section");
for (const label of ["Startup Guide", "What's New", "Titer User Guide", "Prism Statistics Guide", "Prism Curve Fitting Guide"])
  ok(welcome.includes(`label="${label}"`), `Learn lists “${label}”`);
ok(welcome.includes("onOpenGuide"), "the Startup Guide row is wired to the owner's guide opener");
ok(welcome.includes("openWhatsNew()"), "the What's New row opens the existing dialog");
for (const key of ["guide", "statistics", "curve-fitting"])
  ok(welcome.includes(`openLink("${key}")`), `Learn opens the shell's fixed “${key}” link`);
const appShell = read("src/components/app-shell.tsx");
ok(appShell.includes("onOpenGuide={() => documentActions.openGuide()}"), "the shell passes the real guide opener");

// ── Cancel-recommendations (321, 322, 326): pin the deliberate absences ────
// Seq 321 Finder Quick Look: no app-extension target exists in the bundle
// config — a Quick Look lane must add one deliberately (and update this pin).
const tauriConf = read("src-tauri/tauri.conf.json");
ok(!tauriConf.includes("appex") && !/QuickLook/i.test(tauriConf), "no Quick Look extension target (seq 321 cancel)");
// Seq 322 macOS tabbed windows: the app's internal project TabBar is the tab
// surface; no native-window-tabbing call exists in the Rust shell.
const platformRs = read("src-tauri/src/platform.rs");
ok(!platformRs.includes("tabbingMode") && !platformRs.includes("addTabbedWindow"), "no NSWindow tabbing (seq 322 cancel)");
ok(read("src/components/tab-bar.tsx").includes("export function TabBar"), "the internal project TabBar remains the tab surface");
// Seq 326 Send by Email: no menu item ships an email handoff; exports are
// the sharing path (see the lane report for the mailto-attachment evidence).
const appMenu = read("src/app-menu.ts");
ok(!appMenu.includes("Send by Email"), "no Send by Email menu item (seq 326 cancel)");

console.log("All plane4 cancel-candidates checks pass.");
