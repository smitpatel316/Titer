import { existsSync, lstatSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { defineConfig } from "@playwright/test";

/** The only dirs Playwright may recursively delete at startup
 *  (sweep 171): <cwd>/test-results or test-results-<port>, no
 *  symlink. TITER_E2E_OUTPUT_DIR was interpolated unchecked, so
 *  =../../x (or an absolute path elsewhere, or a symlink to one)
 *  turned Playwright's startup cleanup into a traversal delete —
 *  same shape guard as safeCoverageRawDir in
 *  scripts/run-headless-e2e.mjs. */
export function safeOutputDir(cwd: string, dir: string): string {
  const resolved = resolve(cwd, dir);
  if (dirname(resolved) !== resolve(cwd) || !/^test-results(-\d+)?$/.test(basename(resolved))) {
    throw new Error(
      `refusing TITER_E2E_OUTPUT_DIR ${dir} — it must be test-results or ` +
      `test-results-<port> under ${cwd} (traversal guard)`);
  }
  if (existsSync(resolved) && lstatSync(resolved).isSymbolicLink()) {
    throw new Error(`refusing TITER_E2E_OUTPUT_DIR through symlink ${resolved}`);
  }
  return resolved;
}

// Parallel lanes/shards on one box each need their own Vite server:
// TITER_E2E_PORT=4187 npx playwright test … (default unchanged).
// Before this, a second lane's suite died instantly with "4178 is
// already used" — the hardcoded port made the one full run per
// release impossible to parallelize or shard locally.
const port = Number(process.env.TITER_E2E_PORT ?? 4178);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error(`TITER_E2E_PORT must be a port number, got ${process.env.TITER_E2E_PORT}`);
}
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/ui",
  // Parallel runs on distinct ports must not share failure
  // diagnostics: Playwright startup cleanup would delete the other
  // run's traces/screenshots. Default port keeps test-results/.
  outputDir: safeOutputDir(process.cwd(),
    process.env.TITER_E2E_OUTPUT_DIR ?? (port === 4178 ? "test-results" : `test-results-${port}`)),
  // The fixture mounts the real panel, whose module graph (stats index +
  // webR) is slow to transform on a cold Vite server on this box.
  timeout: 60000,
  // Warm the server before the suite (tests/ui/global-setup.ts): the first
  // fixture load pays the slow transform once, up front, instead of inside
  // a spec's expect timeout under full-suite load.
  globalSetup: "./tests/ui/global-setup.ts",
  // Sweep 167 C2: was CI-only, so a local gate (the gate that
  // actually ships releases) PASSed on a test.only subset while
  // reporting the whole suite. A focused test is never a gate pass,
  // locally or in CI; run it by name/grep instead.
  forbidOnly: true,
  retries: 0,
  use: {
    baseURL,
    browserName: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `npm run web -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
  },
});
