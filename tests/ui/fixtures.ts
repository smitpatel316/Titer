// Seq 740: the zero-error guard, shared by every Playwright spec.
//
// Before this, only a handful of tests hand-rolled a `pageerror`
// listener (6 of ~46 when seq 740 was filed) and no spec guarded
// `console.error` at all, so React console warnings and failed
// resource loads stayed invisible while ROADMAP claimed "zero-error
// Playwright fixtures". Every spec now imports `test`/`expect` from
// here instead of "@playwright/test": the auto fixture below attaches
// both listeners before the test body runs (so errors during the
// initial `page.goto` are caught too) and fails the test afterwards
// if either fired. No filtering or allowlist — a console.error that
// is expected in a scenario is a bug in the fixture or the app, and
// waiving it here would recreate the overclaim.
import { expect, test as base, type Page } from "@playwright/test";
import { writeCoverageRaw } from "./coverage-raw";

// Coverage (docs/headless-e2e.md): with TITER_COVERAGE=1 each test's
// Chromium JS coverage is written to coverage/raw/ for
// scripts/coverage-report.mjs, deduplicated + size-capped
// (tests/ui/coverage-raw.ts — the inline-source shape wrote 19 GB
// and crashed the Mac disk). Off by default — zero cost in the gate;
// coverage runs nightly/RC only (docs/gate.md).

export interface PageDiagnostics {
  pageErrors: string[];
  consoleErrors: string[];
  /** Coverage collection failures (sweep 167 C7): a failed start or
   *  raw write used to vanish, so the ratchet measured a silent
   *  subset — or the write throw masked the test's own result. */
  coverageErrors: string[];
  stopCoverage: () => Promise<void>;
}

/** Attach the zero-error listeners + optional JS coverage to any page
 * (seq 923 multi-window: guest pages created via context.newPage()
 * bypass the auto fixture, which only sees the primary `page`). */
export async function registerPageDiagnostics(page: Page): Promise<PageDiagnostics> {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.stack ?? err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  const collectCoverage = process.env.TITER_COVERAGE === "1";
  const coverageErrors: string[] = [];
  if (collectCoverage) {
    await page.coverage.startJSCoverage({ resetOnNavigation: false }).catch((err: unknown) => {
      coverageErrors.push(`startJSCoverage failed: ${err instanceof Error ? err.message : String(err)}`);
    });
  }
  return {
    pageErrors,
    consoleErrors,
    coverageErrors,
    stopCoverage: async () => {
      if (!collectCoverage) return;
      const entries = await page.coverage.stopJSCoverage().catch((err: unknown) => {
        coverageErrors.push(`stopJSCoverage failed: ${err instanceof Error ? err.message : String(err)}`);
        return [];
      });
      try {
        writeCoverageRaw(entries, process.env.TITER_COVERAGE_RAW_DIR || undefined);
      } catch (err) {
        coverageErrors.push(`writeCoverageRaw failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
  };
}

export const test = base.extend<{ zeroErrors: void }>({
  zeroErrors: [
    async ({ page }, use) => {
      // The first-run telemetry ask (2.6.0) would intercept keyboard
      // input in every app-shell spec; mark it answered by default.
      // The telemetry consent spec clears this in its own seed.
      // Lane F: same for the queued launch dialogs behind it — the
      // startup-guide tour and What's New mount on a fresh profile
      // and intercept clicks/keyboard whenever their queue turn lands
      // mid-test (pinned-followups8 783 flake). Mark both seen; no
      // E2E spec asserts either dialog (dialogs-a11y mounts them
      // directly), and specs that seed whats-new themselves still win
      // (their init script runs after this one).
      await page.addInitScript(() => {
        try {
          localStorage.setItem("titer.telemetry.asked", "1");
          localStorage.setItem("titer.startup-guide-seen", "true");
          localStorage.setItem("titer.whats-new-seen", "999.0.0");
        } catch { /* storage unavailable */ }
      });
      const diag = await registerPageDiagnostics(page);
      await use();
      await diag.stopCoverage();
      expect(diag.pageErrors, "zero pageerror exceptions").toEqual([]);
      expect(diag.consoleErrors, "zero console.error messages").toEqual([]);
      expect(diag.coverageErrors, "coverage collection must not silently subset").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect, type Page };
