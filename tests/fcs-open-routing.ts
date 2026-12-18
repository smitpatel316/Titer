// FCS open routing pins (Smit live QA Dec 17 2026): .fcs was greyed out
// in File > Open and routed to the project opener on drag/Open With.
// Pre-fix FAIL, post-fix PASS. Run: node --import tsx tests/fcs-open-routing.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classifyOpenPaths, isFcsFile } from "../src/store/document-helpers";

let n = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); n++; };

ok(isFcsFile("/data/fortessa-mock-comp.fcs"), "lowercase .fcs");
ok(isFcsFile("/data/SAMPLE.FCS"), "uppercase .FCS");
ok(isFcsFile("C:\\data\\Sample.FcS"), "mixed case, windows path");
ok(!isFcsFile("/data/project.hlx"), "hlx is not fcs");
ok(!isFcsFile("/data/fcs.txt"), "fcs in name only");
ok(!isFcsFile("/data/sample.fcs.bak"), "trailing ext wins");

const c = classifyOpenPaths([
  "/a/one.fcs", "/a/two.FCS", "/a/proj.hlx", "/a/t.pzt", "/a/m.pzm",
  "/a/p.pzfx", "/a/d.csv", "/a/x.xlsx", "/a/unknown.xyz",
]);
assert.deepEqual(c.fcs, ["/a/one.fcs", "/a/two.FCS"]); n++;
assert.deepEqual(c.projects, ["/a/proj.hlx", "/a/t.pzt"]); n++;
assert.deepEqual(c.methods, ["/a/m.pzm"]); n++;
assert.deepEqual(c.prism, ["/a/p.pzfx"]); n++;
assert.deepEqual(c.data, ["/a/d.csv", "/a/x.xlsx"]); n++;
assert.deepEqual(c.unknown, ["/a/unknown.xyz"]); n++;

// Every entry path is wired (source pins — native dialog/association
// cannot run headless; the Playwright spec covers the frontend paths).
const main = readFileSync("src-tauri/src/main.rs", "utf8");
ok((main.match(/\.add_filter\("Flow Cytometry \(FCS\)", &\["fcs"\]\)/g) ?? []).length === 2, "Open + Import FCS dialog filters both include fcs (counted: one shared string must not vouch for both)");
ok(main.includes("choose_fcs_file"), "choose_fcs_file command exists");
ok(main.includes("fcs-file-picked"), "fcs picker event emitted");
const conf = readFileSync("src-tauri/tauri.conf.json", "utf8");
ok(/"ext":\s*\[\s*"fcs"\s*\]/.test(conf), "file association for fcs (Open With)");
const doc = readFileSync("src/store/use-document.ts", "utf8");
ok(doc.includes("classifyOpenPaths"), "drag-drop routing uses classifier");
ok(doc.includes("isFcsFile(path)"), "load/opening guard routes fcs to import, not project opener");
const menu = readFileSync("src/app-menu.ts", "utf8");
ok(menu.includes("Import FCS File"), "File menu has Import FCS File");
const imp = readFileSync("src/store/document-import.ts", "utf8");
ok(imp.includes("executeImportFcs"), "UI import reuses the proven MCP import executor");
const fcsSegment = imp.slice(imp.indexOf("const importFcsFile"), imp.indexOf("const importFcs ="));
ok(!fcsSegment.includes("damaged"), "FCS import error copy never claims damaged");

console.log(`fcs-open-routing: ${n} passed`);
