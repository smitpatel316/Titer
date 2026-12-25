import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const MAIN_SUBMODULES = [
  "src-tauri/src/main.rs",
  "src-tauri/src/session.rs",
  "src-tauri/src/file_io.rs",
  "src-tauri/src/clipboard.rs",
  "src-tauri/src/cloud_commands.rs",
  "src-tauri/src/platform.rs",
  "src-tauri/src/r_engine.rs",
] as const;

const MCP_SUBMODULES = [
  "src-tauri/src/mcp.rs",
  "src-tauri/src/mcp/settings.rs",
  "src-tauri/src/mcp/clients.rs",
  "src-tauri/src/mcp/args.rs",
  "src-tauri/src/mcp/tools_read.rs",
  "src-tauri/src/mcp/tools_tables.rs",
  "src-tauri/src/mcp/tools_analyses.rs",
  "src-tauri/src/mcp/tools_graphs.rs",
  "src-tauri/src/mcp/tools_settings.rs",
  "src-tauri/src/mcp/tools_repro.rs",
  "src-tauri/src/mcp/readers.rs",
] as const;

const MCP_TEST_SUBMODULES = [
  "src-tauri/src/mcp/tests/mod.rs",
  "src-tauri/src/mcp/tests/readers.rs",
  "src-tauri/src/mcp/tests/tools_and_jobs.rs",
  "src-tauri/src/mcp/tests/http_smoke.rs",
  "src-tauri/src/mcp/tests/allowlist_and_settings.rs",
  "src-tauri/src/mcp/tests/feedback_and_backup.rs",
] as const;

/** Concatenates `src-tauri/src/main.rs` and its extracted submodules in logical order
 *  (with `main_tests.rs` last under a `#[cfg(test)]` marker so code/test splits stay valid). */
export function readRustMainSource(rootDir: string = REPO_ROOT): string {
  const parts = MAIN_SUBMODULES.map((rel) => readFileSync(join(rootDir, rel), "utf8"));
  const tests = readFileSync(join(rootDir, "src-tauri/src/main_tests.rs"), "utf8");
  parts.push(`#[cfg(test)]\nmod main_tests {\n${tests}\n}`);
  return parts.join("\n");
}

/** Concatenates `src-tauri/src/mcp.rs` and its extracted submodules in logical order
 *  (with `mcp/tests/` last under a `#[cfg(test)]` marker so code/test splits stay valid). */
export function readRustMcpSource(rootDir: string = REPO_ROOT): string {
  const parts = MCP_SUBMODULES.map((rel) => readFileSync(join(rootDir, rel), "utf8"));
  const tests = MCP_TEST_SUBMODULES.map((rel) => readFileSync(join(rootDir, rel), "utf8")).join("\n");
  parts.push(`#[cfg(test)]\nmod tests {\n${tests}\n}`);
  return parts.join("\n");
}
