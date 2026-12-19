/// <reference types="node" />
// Sweep-138 lane pins (flow-rust):
//  F1 CLI/argv .fcs: the 2.9.0 .fcs file association delivers a
//     Windows/Linux double-click (and bare `titer file.fcs` /
//     `titer open file.fcs`) as an argv path, but cli.rs
//     validate_open_path accepted only .hlx/.pzt — the launch
//     errored and no window opened, while macOS (Finder Opened
//     event) imported. Behaviour pinned in the cli.rs unit test
//     (validate_open_path_accepts_fcs_and_uppercase_fcs); the
//     acceptance + CLI help text are pinned here (source).
//  F2 WRITABLE_EXTENSIONS mirror drift: native.ts claimed to mirror
//     file_io.rs WRITE_FILE_EXTENSIONS but omitted "wsp"/"fcs", so
//     ensureSaveExtension doubled a typed "workspace.wsp" to
//     "workspace.wsp.png" instead of keeping the typed extension
//     write_file accepts. The two sets are compared exactly here.
//  Controls: both FCS dialog filters present (counted, not one
//  shared string vouching for both), choose_fcs_file stays inside
//  the seq-750 dialog gate (residual OPEN — this pins wiring only,
//  never that the crash is fixed), and the analysis-params schema
//  carries the seq-938 bayes/TOST params on both t-test types.
// Standalone: node --import tsx tests/sweep138/flow-rust.ts
import { deepStrictEqual, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string): string => readFileSync(resolve(root, rel), "utf8");

await pin("F1 cli validate_open_path accepts .fcs (argv / file association)", () => {
  const cli = read("src-tauri/src/cli.rs");
  const from = cli.indexOf("pub fn validate_open_path");
  const body = cli.slice(from, cli.indexOf("\n}\n", from));
  ok(
    body.includes('ext != "hlx" && ext != "pzt" && ext != "fcs"'),
    "the open validator must accept .fcs alongside .hlx/.pzt",
  );
  ok(
    cli.includes("validate_open_path_accepts_fcs_and_uppercase_fcs"),
    "cargo pin for .fcs/.FCS acceptance present",
  );
  const conf = read("src-tauri/tauri.conf.json");
  ok(conf.includes(".fcs file to import"), "CLI help names the .fcs import");
  ok(conf.includes("import .fcs files"), "open subcommand help names .fcs");
});

await pin("F2 WRITABLE_EXTENSIONS mirrors WRITE_FILE_EXTENSIONS exactly", () => {
  const native = read("src/native.ts");
  const tsBlock = /const WRITABLE_EXTENSIONS = new Set\(\[([\s\S]*?)\]\);/.exec(native);
  ok(tsBlock, "WRITABLE_EXTENSIONS set present");
  const tsExts = [...tsBlock![1].matchAll(/"([a-z0-9]+)"/g)].map((m) => m[1]).sort();
  const fileIo = read("src-tauri/src/file_io.rs");
  const rsBlock = /WRITE_FILE_EXTENSIONS: &\[&str\] = &\[([\s\S]*?)\];/.exec(fileIo);
  ok(rsBlock, "WRITE_FILE_EXTENSIONS present");
  const rsExts = [...rsBlock![1].matchAll(/"([a-z0-9]+)"/g)].map((m) => m[1]).sort();
  deepStrictEqual(tsExts, rsExts, "TS writable set must mirror the Rust write gate");
  ok(tsExts.includes("wsp") && tsExts.includes("fcs"), "wsp/fcs typed names are kept, not doubled");
});

await pin("CONTROL both FCS dialog filters present, counted", () => {
  const main = read("src-tauri/src/main.rs");
  const filters = main.match(/\.add_filter\("Flow Cytometry \(FCS\)", &\["fcs"\]\)/g) ?? [];
  deepStrictEqual(filters.length, 2, "choose_project + choose_fcs_file filters");
});

await pin("CONTROL choose_fcs_file inside the seq-750 gate (wiring only)", () => {
  const main = read("src-tauri/src/main.rs");
  const from = main.indexOf("fn choose_fcs_file(");
  const body = main.slice(from, main.indexOf("#[tauri::command]", from + 1));
  ok(body.includes("enqueue_picker") && body.includes('"chooseFcsFile"'), "picker enqueued");
  ok(body.includes("picker_done"), "picker releases the gate");
  // FCS Lane C added choose_wsp_file (Import FlowJo Workspace) as a
  // seventh gated picker, enqueued like choose_fcs_file.
  const wspFrom = main.indexOf("fn choose_wsp_file(");
  const wspBody = main.slice(wspFrom, main.indexOf("#[tauri::command]", wspFrom + 1));
  ok(wspBody.includes("enqueue_picker") && wspBody.includes('"chooseWspFile"'), "wsp picker enqueued");
  ok(wspBody.includes("picker_done"), "wsp picker releases the gate");
  deepStrictEqual((main.match(/\.pick_file\(/g) ?? []).length, 7, "seven gated pickers");
});

await pin("CONTROL schema carries bayes/TOST params on both t-test types", () => {
  const schema = JSON.parse(read("src-tauri/src/analysis-params-schema.json")) as Record<
    string,
    { params: { name: string }[] }
  >;
  for (const type of ["compare-two-groups", "one-sample-t"]) {
    const names = schema[type]!.params.map((p) => p.name);
    for (const name of ["bayesFactor", "bayesPriorScaleR", "equivalenceLower", "equivalenceUpper", "equivalenceAlpha"]) {
      ok(names.includes(name), `${type} schema carries ${name}`);
    }
  }
});

console.log(`sweep138 flow-rust: ${passed} pins passed`);
