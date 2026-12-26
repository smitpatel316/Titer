/// <reference types="node" />
import { ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { CheckRegistrar } from "./types";

// L6 (docs/ai-mcp-descriptions): pins for the MCP tool descriptions, the
// server instructions, the allowlist group copy and the AI starter prompt
// after the description audit. Each pin names the verified wording; the
// stale wording it replaced is asserted absent so a revert reads as a
// failure, not a silent pass.
export function registerAiMcpDescriptionChecks(check: CheckRegistrar): void {
  check("L6 mcp descriptions: titer_build_graph names the real flow graph types (flow-*-plot)", () => {
    const src = readFileSync("src-tauri/src/mcp/tools_graphs.rs", "utf8");
    ok(src.includes("flow-dot-plot, flow-density-plot, flow-contour-plot, flow-pseudocolor-plot, flow-histogram"), "build_graph description must name flow-dot-plot etc. — the GraphType ids");
    ok(!src.includes("(flow-dot, flow-density"), "the bare flow-dot names do not exist as graph types");
  });

  check("L6 mcp descriptions: titer_send_feedback says what is posted (context included) and saved on this machine", () => {
    const src = readFileSync("src-tauri/src/mcp/tools_read.rs", "utf8");
    ok(src.includes("saved on this machine for the user to review"), "feedback saves locally on any platform");
    ok(src.includes("recent Activity lines reduced to tool name, time and ok flag"), "the posted context is described honestly");
    ok(!src.includes("the report text only"), "the POST body is the entry plus context, not the report text only");
    ok(!src.includes("saved on this Mac"), "Titer ships Mac, Linux and Windows — never 'this Mac'");
    ok(!src.includes("stays on this Mac"), "Titer ships Mac, Linux and Windows — never 'this Mac'");
  });

  check("L6 mcp descriptions: feedback error strings and the sharing-off note say this machine", () => {
    const clients = readFileSync("src-tauri/src/mcp/clients.rs", "utf8");
    ok(!clients.includes("The report is saved on this Mac"), "feedback server errors must not claim a Mac");
    ok(clients.includes("The report is saved on this machine"), "feedback server errors point at the local copy on this machine");
    const mcp = readFileSync("src-tauri/src/mcp.rs", "utf8");
    ok(mcp.includes("saved on this machine only"), "the sharing-off note must not claim a Mac");
    ok(!mcp.includes("saved on this Mac"), "Titer ships Mac, Linux and Windows — never 'this Mac'");
  });

  check("L6 mcp descriptions: titer_write_table documents cell_backgrounds and the zero-rows refusal", () => {
    const src = readFileSync("src-tauri/src/mcp/tools_tables.rs", "utf8");
    ok(src.includes("cell_backgrounds, as"), "write_table must document cell_backgrounds (replace vs preserve)");
    ok(src.includes("A write with zero rows is refused"), "write_table must warn that zero rows is refused, not a silent erase");
  });

  check("L6 mcp descriptions: search matches tables by table type; summaries claim no recorded units", () => {
    const src = readFileSync("src-tauri/src/mcp/tools_read.rs", "utf8");
    ok(src.includes("and a table on its table type"), "search also matches a table's tableType discriminator");
    ok(src.includes("tables record no units field"), "the summary description must not imply recorded units");
    ok(!src.includes("units where recorded. Returns"), "no recorded units exist to report");
  });

  check("L6 mcp descriptions: titer_recommend_tests names its design inputs", () => {
    const src = readFileSync("src-tauri/src/mcp/tools_analyses.rs", "utf8");
    ok(src.includes("binary_outcome, categories, curve_kind, method_comparison, distribution"), "the advisor description must name the shaping inputs");
  });

  check("L6 mcp instructions: 99 not-read-only, all eight table types, no 'this Mac'", () => {
    const mcp = readFileSync("src-tauri/src/mcp.rs", "utf8");
    ok(mcp.includes("42 of the 141 are read-only and 99 are not (they change the project, write files, use the clipboard, or reach the network)"), "the 99 include exports/clipboard/cloud/feedback, not only project edits");
    ok(!mcp.includes("90 change the open project"), "90 non-read-only tools do not all change the open project");
    ok(!mcp.includes("28 of the 107"), "the stale 107-tool inventory must not return (sweep 127)");
    ok(!mcp.includes("79 are not"), "the stale 79 not-read-only count must not return (sweep 127)");
    ok(!mcp.includes("80 are not"), "the stale 80 not-read-only count must not return (plane4 lane B)");
    ok(mcp.includes("Survival, Nested and Parts of whole"), "the instructions must list all eight table types");
    ok(mcp.includes("unit hint parsed from header brackets"), "summaries parse a hint; tables record no units");
    ok(mcp.includes("the graphs a Prism import can rebuild"), "regenerable graphs are the import-time proposals");
    ok(!mcp.includes("on this Mac for the user to review"), "instructions must not claim a Mac");
  });

  check("L6 allowlist copy: read group names plugin analyses, read_more drops job status, export names the clipboard", () => {
    const src = readFileSync("src-tauri/src/mcp/settings.rs", "utf8");
    ok(src.includes("List projects, tables, plugin analyses, automatic backups, the graph gallery and the scripts saved in the project"), "the default read group also lists plugin analyses, the gallery and saved scripts");
    ok(src.includes("Figures, info sheets, and the activity and error logs."), "read_more holds no job-status tool (those live in analyses)");
    ok(!src.includes("the activity and error logs, and job status"), "job status is not in read_more");
    ok(src.includes("copy graphs and tables to the clipboard"), "the export group also copies to the clipboard");
    ok(!src.includes("saved on this Mac"), "allowlist copy must not claim a Mac");
  });

  check("sweep176 D1/D2: preflight is project-group, chat-excluded, and reads via its own native reader", () => {
    const settings = readFileSync("src-tauri/src/mcp/settings.rs", "utf8");
    const projectGroup = settings.slice(settings.indexOf('id: "project"'), settings.indexOf('id: "tabs"'));
    ok(projectGroup.includes('"titer_inspect_export_preflight"'), "preflight lives in the opt-in project group");
    const readGroup = settings.slice(settings.indexOf('id: "read"'), settings.indexOf('id: "read_more"'));
    ok(!readGroup.includes('"titer_inspect_export_preflight"'), "preflight is not default-on read");
    const chat = readFileSync("src-tauri/src/ai_chat_tools.rs", "utf8");
    ok(chat.includes('CHAT_EXCLUDED_FROM_DEFAULT: &[&str] = &['), "chat exclusion list exists");
    ok(chat.slice(chat.indexOf("CHAT_EXCLUDED_FROM_DEFAULT"), chat.indexOf("CHAT_CLOUD_WRITE_TOOLS")).includes('"titer_inspect_export_preflight"'), "preflight is chat-excluded from the default set");
    const fileIo = readFileSync("src-tauri/src/file_io.rs", "utf8");
    ok(fileIo.includes('PREFLIGHT_READ_EXTENSIONS: &[&str] = &["pdf", "eps", "tif", "tiff"]'), "native preflight reader admits exactly the preflight formats");
    ok(fileIo.includes("pub(crate) async fn read_preflight_bytes"), "dedicated native preflight read exists");
    const native = readFileSync("src/native.ts", "utf8");
    ok(native.includes('invoke<string>("read_preflight_bytes"'), "native.ts calls the preflight reader");
    const mcpExport = readFileSync("src/store/mcp-export.ts", "utf8");
    ok(mcpExport.includes("readPreflightBytes: nativeReadPreflightBytes"), "default export IO wires the preflight reader");
    ok(mcpExport.includes("io.readPreflightBytes ?? io.readFileBytes"), "preflight job prefers the dedicated reader");
  });

  check("L6 ai starter prompt: 67 analysis types, 65 graph types plus flow, merge formats incl. .pzf (seq 787 decision), this machine", () => {
    const src = readFileSync("src/lib/ai-prompt.ts", "utf8");
    // 67 analysis types in the union (ICC + kappa joined at 64, plane30 lane D).
    ok(src.includes("67 analysis types"), "the AnalysisType union and the params schema both hold 67");
    ok(!src.includes("62 analysis types"), "62 is stale (pre ICC/kappa)");
    ok(!src.includes("61 analysis types"), "61 is stale (pre competing-risks)");
    ok(!src.includes("53 analysis types"), "53 is stale");
    ok(src.includes("65 graph types, plus five flow graphs with the FlowJo module"), "65 table-offered graph types plus the five flow graphs");
    ok(!src.includes("57 graph types"), "57 is stale (pre raincloud/slopegraph/density additions)");
    ok(!src.includes("54 graph types"), "54 is stale (pre raincloud/slopegraph/CIF and the mv-* types)");
    ok(!src.includes("33 graph types"), "33 is stale");
    // Plane2 lane G disclosed exception (seq 787 decision implemented):
    // merge now accepts .pzf like .pzfx, so the prompt lists five formats.
    ok(src.includes("`.hlx`, `.pzt`, `.prism`, `.pzfx` or `.pzf`"), "merge accepts .pzf too (seq 787 decision)");
    ok(!src.includes("`.hlx`, `.pzt`, `.prism` or `.pzfx`, local paths only"), "the four-format list without .pzf is stale");
    ok(!src.includes("running on this Mac"), "Titer ships Mac, Linux and Windows");
    ok(!src.includes("leaves this Mac"), "Titer ships Mac, Linux and Windows");
    ok(!src.includes("saved on this Mac"), "Titer ships Mac, Linux and Windows");
  });
}
