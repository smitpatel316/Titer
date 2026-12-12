import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const NONLINEAR_FILES = [
  "src/stats/xy/nonlinear-regression.ts",
  "src/stats/xy/nonlinear-helpers.ts",
  "src/stats/xy/nonlinear-global.ts",
] as const;

const MCP_DISPATCH_FILES = [
  "src/store/mcp-dispatch.ts",
  "src/store/mcp-dispatch-types.ts",
  "src/store/mcp-dispatch-analyses.ts",
  "src/store/mcp-dispatch-tables.ts",
  "src/store/mcp-dispatch-project.ts",
] as const;

const USE_DOCUMENT_FILES = [
  "src/store/use-document.ts",
  "src/store/document-helpers.ts",
  "src/store/document-import.ts",
] as const;

const FORMAT_SECTIONS_FILES = [
  "src/views/graphs/format-sections.tsx",
  "src/views/graphs/format-sections-shared.tsx",
  "src/views/graphs/format-sections-stats.tsx",
  "src/views/graphs/format-sections-data.tsx",
  "src/views/graphs/format-sections-style.tsx",
] as const;

function readConcatenated(files: readonly string[], rootDir: string): string {
  return files.map((rel) => readFileSync(join(rootDir, rel), "utf8")).join("\n");
}

/** Concatenates `nonlinear-regression.ts` and its extracted submodules for source-pin checks. */
export function readNonlinearRegressionSource(rootDir: string = REPO_ROOT): string {
  return readConcatenated(NONLINEAR_FILES, rootDir);
}

/** Concatenates `mcp-dispatch.ts` and its extracted handler submodules for source-pin checks. */
export function readMcpDispatchSource(rootDir: string = REPO_ROOT): string {
  return readConcatenated(MCP_DISPATCH_FILES, rootDir);
}

/** Concatenates `use-document.ts` and its extracted helper submodules for source-pin checks. */
export function readUseDocumentSource(rootDir: string = REPO_ROOT): string {
  return readConcatenated(USE_DOCUMENT_FILES, rootDir);
}

/** Concatenates `format-sections.tsx` and its extracted section modules for source-pin checks. */
export function readFormatSectionsSource(rootDir: string = REPO_ROOT): string {
  return readConcatenated(FORMAT_SECTIONS_FILES, rootDir);
}
