// Hostile-input cap registry (Plane seq 925). Sweep-131 RCA class E:
// stress ceilings existed per area, not per entry point, so a new
// parser/fetch/MCP surface could ship with no cap or deadline and no
// gate noticed. Every hostile-input entry point declares its byte /
// row / count cap and timeout here, with `evidence` naming the exact
// source text that enforces it. tests/plane33/seq925-cap-registry.ts
// enumerates exported parse/import functions and fetch call sites
// across all of src/ (recursively — sweep 146: the first audit only
// scanned src/lib + src/flow parsers and src/lib/flow/store fetch
// sites, so the marketplace, plugin, workflow, clipboard, and WebR
// surfaces shipped undeclared, one of them with no cap at all), Rust
// fetch modules (recursively, tests excluded), and MCP dispatch
// modules, and fails on any that is not declared here (or in
// SMALL_INPUT_PARSERS / FETCH_SITE_EXEMPTIONS with a reason).

export interface CapEntry {
  /** Stable id: "<file>:<entry point>". */
  id: string;
  kind: "parser" | "fetch" | "mcp" | "rust";
  /** The declared cap (bytes/rows/count) in words. */
  cap: string;
  /** Declared deadline, or why none applies. */
  timeout: string;
  /** Source substring that enforces the cap; the audit checks it. */
  evidence: string;
}

const parser = (id: string, cap: string, evidence: string): CapEntry => ({
  id,
  kind: "parser",
  cap,
  timeout: "synchronous parse of already-capped input; no I/O",
  evidence,
});

export const CAP_REGISTRY: readonly CapEntry[] = [
  // ── File-format parsers (input read through file_io caps first:
  // MAX_READ_BYTES 64 MiB, MAX_PROJECT_READ_BYTES 512 MiB) ──────────
  parser("src/lib/pzfx.ts:parsePzfx", "32 Mi chars, 2M values, 2.5M elements, depth 200", "MAX_PZFX_CHARS"),
  parser("src/lib/pzf.ts:parsePzf", "expanded cells <= MAX_PZFX_VALUES (2M)", "MAX_PZFX_VALUES"),
  parser("src/lib/tabular-import.ts:parseDelimited", "64 Mi chars, 1M rows, 2048 columns", "MAX_IMPORT_CHARS"),
  parser("src/lib/tabular-import.ts:parseXlsx", "zip entry <= 256 MiB decompressed", "MAX_ZIP_ENTRY_BYTES"),
  parser("src/lib/tabular-import.ts:parseXlsxSheet", "zip entry <= 256 MiB decompressed (loadXlsxWorkbook)", "MAX_ZIP_ENTRY_BYTES"),
  parser("src/lib/tabular-import.ts:parseXlsxSheets", "zip entry <= 256 MiB decompressed (loadXlsxWorkbook)", "MAX_ZIP_ENTRY_BYTES"),
  parser("src/lib/graph-style-presets.ts:parseStylePreset", "256 KB JSON, strings capped at 200 chars", "MAX_JSON_BYTES"),
  parser("src/lib/saved-graph-examples.ts:importPresetJsonAsSavedExample", "delegates to parseStylePreset 256 KB cap", "parseStylePreset"),
  parser("src/components/plate-import-dialog.tsx:parseDelimitedText", "pasted text <= MAX_PLATE_IMPORT_CHARS (64 Mi chars)", "MAX_PLATE_IMPORT_CHARS"),
  parser("src/lib/plate-map.ts:parsePlateMapGrid", "rows from capped tabular import (64 Mi chars / 1M rows)", "parsePlateMapGrid"),
  parser("src/lib/tabular-import.ts:importTabularFile", "delegates to parseDelimited/parseXlsx caps", "MAX_IMPORT_CHARS"),
  parser("src/lib/tabular-import.ts:importTabularFileMulti", "delegates to parseDelimited/parseXlsx caps", "MAX_IMPORT_CHARS"),
  parser("src/lib/repro-wiring.ts:parseIncomingProject", "caller read cap 512 MiB (MAX_PROJECT_READ_BYTES)", "parseProjectText"),
  parser("src/lib/import-choices.ts:parseImportText", "delegates to tabular-import caps", "parseDelimited"),
  parser("src/lib/prism-csv.ts:parseCsv", "caller read cap 64 MiB (file_io MAX_READ_BYTES)", "parseCsv"),
  parser("src/lib/linked-paste.ts:parseLinkedSource", "caller read cap 64 MiB (file_io MAX_READ_BYTES)", "parseLinkedSource"),
  parser("src/lib/project-file.ts:parseProjectText", "caller read cap 512 MiB (MAX_PROJECT_READ_BYTES)", "MAX_PICTURE_BYTES"),
  parser("src/lib/project-file.ts:parseProjectFile", "caller read cap 512 MiB (MAX_PROJECT_READ_BYTES)", "MAX_PICTURE_BYTES"),
  parser("src/lib/project-parse.ts:parseProjectTextAsync", "caller read cap 512 MiB; worker parse", "parseProjectTextAsync"),
  parser("src/lib/project-file.ts:parseProjectScripts", "scripts inside a capped project file", "parseProjectScripts"),
  parser("src/lib/prism-script.ts:parseScript", "script inside a capped project file", "parseScript"),
  parser("src/lib/workflow-library.ts:parseSavedWorkflowText", "caller read cap 64 MiB (file_io MAX_READ_BYTES)", "parseSavedWorkflowText"),
  parser("src/lib/layout-objects.ts:parseDrawingTransfer", "MAX_DRAWINGS + geometry cap 100k", "MAX_GEOMETRY"),
  parser("src/lib/vector-export-svg.ts:parseSvg", "own generated SVG; shape cap at export", "parseSvg"),
  parser("src/flow/gating.ts:importGatingMl", "XML depth 200, tree depth 1000, names 512", "stack.length > 200"),
  parser("src/flow/wsp-reader.ts:parseFlowWorkspace", "XML depth 200, compensation names 512", "depth > 200"),
  parser("src/flow/compensation.ts:parseSpilloverKeyword", "fluorochromes <= MAX_SPILLOVER_PARAMETERS (512)", "MAX_SPILLOVER_PARAMETERS"),
  parser("src/flow/compensation.ts:parseSpilloverCsv", "fluorochromes <= MAX_SPILLOVER_PARAMETERS (512)", "MAX_SPILLOVER_PARAMETERS"),
  parser("src/flow/fcs.ts:importFcs", "Rust: file <= 2 GiB, datasets <= 16", "importFcs"),
  parser("src/lib/calcvars.ts:parseFormula", "one cell's formula text", "parseFormula"),
  parser("src/lib/formula-engine.ts:parseFormulaBody", "one cell's formula text", "parseFormulaBody"),
  parser("src/lib/formula-engine.ts:parseCellFormula", "one cell's formula text", "parseCellFormula"),

  // ── Parsers outside src/lib + src/flow (sweep 146: invisible to the
  // first audit's enumeration) ─────────────────────────────────────
  parser("src/marketplace/index.ts:parseMarketplaceIndex", "index text <= MAX_MARKETPLACE_INDEX_BYTES (8 MiB) at fetch; listings field-validated", "v.listings"),
  parser("src/plugins/loader.ts:parsePluginPackage", "zip reader caps: 10 MiB total text, 5 MiB/entry, 1000 entries", "MAX_PLUGIN_ZIP_TOTAL_BYTES"),
  parser("src/workflows/serialize.ts:parseWorkflowFile", "caller file-read cap 64 MiB (file_io MAX_READ_BYTES); kind/version gated", "WORKFLOW_FILE_VERSION"),
  parser("src/views/tables/table-data.ts:parseClipboardHTML", "expanded cells <= COPY_CELL_LIMIT (4M), span cap 1000", "EXPANDED_CELL_LIMIT"),
  parser("src/views/tables/table-data.ts:parseTSV", "user clipboard payload; paste lands under the COPY_CELL_LIMIT grid ceiling", "COPY_CELL_LIMIT"),
  parser("src/views/tables/table-data.ts:parseTiterCells", "own clipboard payload, shape-validated cell block", "COPY_CELL_LIMIT"),
  parser("src/views/tables/table-data.ts:parseTiterCellsFull", "own clipboard payload, shape-validated cell block + marks", "COPY_CELL_LIMIT"),
  parser("src/store/recent-analyses.ts:parseRecentAnalyses", "own stored list, kept <= MAX_RECENT_ANALYSES (5)", "MAX_RECENT_ANALYSES"),
  parser("src/store/recents.ts:parseRecents", "own stored list, kept <= MAX_RECENTS (10)", "MAX_RECENTS"),
  parser("src/views/graphs/panel-controls.tsx:parseTicksText", "ticks kept <= MAX_TICKS (500)", "MAX_TICKS"),

  // ── Fetch hops ───────────────────────────────────────────────────
  {
    id: "src/lib/telemetry-send.ts:fetch",
    kind: "fetch",
    cap: "payload <= 16 KiB (telemetry MAX_PAYLOAD_BYTES)",
    timeout: "AbortSignal.timeout(5000)",
    evidence: "AbortSignal.timeout(5000)",
  },
  {
    id: "src/lib/version.ts:fetch",
    kind: "fetch",
    cap: "package.json body <= MAX_VERSION_BODY_BYTES (1 MiB), streamed with abort",
    timeout: "UPDATE_CHECK_TIMEOUT_MS via AbortController",
    evidence: "MAX_VERSION_BODY_BYTES",
  },
  {
    id: "src/lib/drawing-object-export.ts:fetch",
    kind: "fetch",
    cap: "data: URLs of own drawing objects (MAX_PICTURE_BYTES at import)",
    timeout: "in-memory data URL, no network",
    evidence: "fetch(o.src)",
  },
  {
    id: "src/store/mcp-export.ts:fetch",
    kind: "fetch",
    cap: "own generated blob: URLs; VECTOR_EXPORT_SHAPE_CAP",
    timeout: "in-memory blob URL, no network",
    evidence: "VECTOR_EXPORT_SHAPE_CAP",
  },
  {
    id: "src-tauri/src/plugin_fetch.rs:plugin_fetch_hop",
    kind: "rust",
    cap: "body <= 25 MiB (MAX_BODY_BYTES), decompression bounded by it",
    timeout: "default hop timeout, clamped to MAX_TIMEOUT_MS 300s",
    evidence: "MAX_BODY_BYTES",
  },
  {
    id: "src-tauri/src/ai_provider.rs:fetch",
    kind: "rust",
    cap: "chat payload <= 128 KiB (MAX_CHAT_BYTES), pages <= 20",
    timeout: "connect 5s, read 120s",
    evidence: "MAX_CHAT_BYTES",
  },
  {
    id: "src-tauri/src/cloud.rs:fetch",
    kind: "rust",
    cap: "provider file caps; cache write atomic",
    timeout: "read timeout 10s on callback socket",
    evidence: "set_read_timeout",
  },
  {
    id: "src-tauri/src/cloud_box.rs:fetch",
    kind: "rust",
    cap: "provider file caps (cloud.rs shared client)",
    timeout: "shared cloud client timeouts",
    evidence: "BROKER_PROBE_TIMEOUT_SECS",
  },
  {
    id: "src-tauri/src/file_io.rs:read",
    kind: "rust",
    cap: "MAX_READ_BYTES 64 MiB; MAX_PROJECT_READ_BYTES 512 MiB",
    timeout: "local disk, stat-then-bounded-read",
    evidence: "MAX_PROJECT_READ_BYTES",
  },
  {
    id: "src-tauri/src/flow_store.rs:import",
    kind: "rust",
    cap: "MAX_FLOW_FILE_BYTES 2 GiB; event-store byte budget",
    timeout: "local disk",
    evidence: "MAX_FLOW_FILE_BYTES",
  },

  {
    id: "src/marketplace/store.ts:fetch",
    kind: "fetch",
    cap: "index <= MAX_MARKETPLACE_INDEX_BYTES (8 MiB); plugin zip <= MAX_PLUGIN_DOWNLOAD_BYTES (64 MiB), streamed",
    timeout: "AbortSignal.timeout 30s index / 120s download",
    evidence: "readResponseBytesCapped",
  },
  {
    id: "src/marketplace/wiring.ts:fetch",
    kind: "fetch",
    cap: "own bundled plugin zip asset (BUNDLED_ZIPS), hash-verified at install",
    timeout: "local bundled asset, no network host",
    evidence: "BUNDLED_ZIPS",
  },
  {
    id: "src/stats/webr.ts:fetch",
    kind: "fetch",
    cap: "CRAN PACKAGES index text from the configured repo",
    timeout: "AbortSignal.timeout(10_000)",
    evidence: "AbortSignal.timeout(10_000)",
  },
  {
    id: "src/views/figures/figure-export.ts:fetch",
    kind: "fetch",
    cap: "own Plotly data: URLs + validated linked-panel image data",
    timeout: "in-memory data URL, no network",
    evidence: "fetch(url)",
  },
  {
    id: "src/views/graphs/graph-export.ts:fetch",
    kind: "fetch",
    cap: "own Plotly data: URLs, raster size-capped before render",
    timeout: "in-memory data URL, no network",
    evidence: "fetch(url)",
  },
  {
    id: "src/views/graphs/script-graph-export.ts:fetch",
    kind: "fetch",
    cap: "own Plotly data: URLs, raster size-capped before render",
    timeout: "in-memory data URL, no network",
    evidence: "fetch(url)",
  },
  {
    id: "src-tauri/src/mcp/clients.rs:post_feedback_entry",
    kind: "rust",
    cap: "one saved feedback entry POST; issue_url string read back",
    timeout: "FEEDBACK_POST_TIMEOUT_SECS (10s) client timeout",
    evidence: "FEEDBACK_POST_TIMEOUT_SECS",
  },

  // ── MCP surfaces ─────────────────────────────────────────────────
  {
    id: "src-tauri/src/mcp/readers.rs:activity_payload",
    kind: "mcp",
    cap: "tool payload <= 64 KiB (MAX_TOOL_PAYLOAD_BYTES), linear build",
    timeout: "local dispatch",
    evidence: "MAX_TOOL_PAYLOAD_BYTES",
  },
  {
    id: "src-tauri/src/ai_chat_tools.rs:truncate_table_page",
    kind: "mcp",
    cap: "page truncation terminates (sweep-131 paging fix)",
    timeout: "local dispatch",
    evidence: "truncate_table_page",
  },
  {
    id: "src/store/mcp-dispatch.ts:dispatch",
    kind: "mcp",
    cap: "per-tool payload caps in Rust readers; table pages bounded",
    timeout: "local dispatch",
    evidence: "mcp-run-job",
  },
];

/** Exported parse/import functions whose input is a single cell, key,
 *  setting, or already-validated value — bounded by the caller, no
 *  file/network surface. A new parser must be added here with that
 *  justification or declared in CAP_REGISTRY with a real cap. */
export const SMALL_INPUT_PARSERS: Readonly<Record<string, string>> = {
  "src/lib/cell-colors.ts:parseResultCellBackgroundKey": "one result-cell key",
  "src/lib/enzyme-assay-prep.ts:parseStrictFinite": "one panel field",
  "src/stats/column/fdr-qvalue-suite.ts:parseFdrTable": "one pasted panel table",
  "src/stats/contingency/weighted-kappa.ts:parseConfusionMatrix": "one pasted panel matrix",
  "src/stats/xy/deming-method-suite.ts:parseDemingPairs": "one pasted panel list",
  "src/lib/strict-numeric-list.ts:parseStrictNumberList": "one pasted panel list",
  "src/lib/strict-numeric-list.ts:parseStrictNumber": "one panel field",
  "src/lib/columns.ts:parsePointKey": "one point key",
  "src/lib/date-time.ts:parseDateCell": "one cell",
  "src/lib/date-time.ts:parseElapsedCell": "one cell",
  "src/lib/figure.ts:parseFigurePreset": "one preset value",
  "src/lib/formula-engine.ts:parseA1": "one cell reference",
  "src/lib/guidance.ts:parseGuidanceAnswers": "own stored answers object",
  "src/lib/journal-presets.ts:parseJournalSizeValue": "one setting value",
  "src/lib/note-format.ts:parseNoteFormat":
    "one note's text, typed or loaded from a capped project file; recursion depth-bounded (≤3, one level per marker kind — first-close truncation)",
  "src/lib/numeric.ts:parseCell": "one cell",
  "src/lib/office-export.ts:parseOfficeInsert": "one setting value",
  "src/lib/office-export.ts:parseOfficeDisplay": "one setting value",
  "src/lib/office-export.ts:parseOfficeSendOptions": "one settings object",
  "src/lib/ollama.ts:parseOllamaVersion": "one version string",
  "src/lib/prism.ts:parseExcludedRows": "one keyword value",
  "src/lib/prism.ts:parsePrismDate": "one cell",
  "src/lib/project-parse.ts:parseWorthWorker": "length check only",
  "src/lib/release-verify.ts:parseSiteCards": "own release site HTML, CI-side",
  "src/lib/saved-layouts.ts:parseSavedLayouts": "own stored layouts",
  "src/lib/saved-graph-examples.ts:parseSavedExamples": "own stored examples, capped at 24",
  "src/lib/search.ts:parseQuery": "one search box query",
  "src/lib/startup-guide.ts:parseGuideSeen": "one stored flag",
  "src/lib/table-folders.ts:parseTableFolders": "folders inside a capped project file",
  "src/lib/template.ts:parseTemplateInfo": "template inside a capped project file",
  "src/lib/templates.ts:parseWelcomeSetting": "one stored setting",
  "src/lib/templates.ts:parseTemplateFolders": "own stored folder list",
  "src/lib/vector-export-color.ts:parseColor": "one color value",
  "src/lib/vector-export-svg.ts:parseLength": "one length value",
  "src/lib/vector-export-svg.ts:parsePathData": "path data in own generated SVG",
  // Sweep 146: outside src/lib + src/flow, same one-value justification.
  "src/marketplace/semver.ts:parseSemver": "one version value",
  "src/plugins/manifest.ts:parseSemver": "one version value",
  "src/plugins/registry.ts:parsePluginAnalysisId": "one analysis id string",
  "src/stats/column/transform-data.ts:parseUserFormula": "one formula text the user typed",
  "src/stats/xy/enzyme-inhibition.ts:parseInhibitorConcentration": "one column title",
  "src/stats/xy/nonlinear-fit.ts:parseFit": "already-parsed R vector + model spec",
  "src/stats/xy/user-defined.ts:parseUserEquation": "one equation the user typed",
  "src/stats/xy/user-defined.ts:parseCustomParameters": "one parameter-list text the user typed",
  "src/store/mcp-document.ts:parseSaveFormat": "one format string",
  "src/store/mcp-document.ts:importWarnings": "already-built conversion report object",
  "src/views/analyses/wizards/types.ts:parseUnknowns": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseExpectedValues": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseSpar": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseOptionalPositive": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseOptionalNumber": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseOptionalPositiveInteger": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseHookableNumber": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseHookableRequiredNumber": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseHookableBounds": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseHookableRequiredPositive": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseRequiredPositive": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseRequiredNonNegative": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseGroupLevels": "one wizard field text",
  "src/views/analyses/wizards/types.ts:parseSelectTransformEquation": "one wizard field text",
  "src/views/tables/import-dialog.tsx:importSheetKeyAction": "one keyboard event, not a parser",
};

/** Files whose text matches the fetch pattern without a fetch call
 *  site (a detection pattern or a comment). The audit skips exactly
 *  these, with the reason recorded — a real call added to one of them
 *  must remove its exemption and declare the site instead. */
export const FETCH_SITE_EXEMPTIONS: Readonly<Record<string, string>> = {
  "src/lib/cap-registry.ts": "the registry names fetch sites, it is not one",
  "src/lib/channel.ts": "comment prose only; manifest fetch is the shell curl (updater.rs)",
  "src/plugins/gates.ts": "fetch detection pattern for plugin code, not a call",
  "src/plugins/plugin-host.ts": "comment prose only; plugin fetch hops go through plugin_fetch.rs",
};
