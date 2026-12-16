// Shared driver helpers for the headless E2E specs (docs/headless-e2e.md).
// Adding a case is meant to be trivial: import { openHeadlessApp, e2e }
// and write plain Playwright assertions against the real app shell on
// the mocked Tauri bridge. Per-lane spec files only — never a shared
// checks file.
import type { Page } from "@playwright/test";
import { test } from "./fixtures";

/** Load the headless app fixture and wait for the shell to mount. */
export async function openHeadlessApp(page: Page, platform: "macos" | "windows" = "macos"): Promise<void> {
  // The full app-shell module graph is the heaviest fixture transform;
  // on a cold Vite server under parallel load it outruns the 60s
  // default (observed: shell mounted, driver handle just late).
  test.setTimeout(180000);
  // The mock app is the macOS build: present a Mac platform so
  // platform-gated paths (clipboard, updater wording) take the Mac leg.
  await page.addInitScript((plat) => {
    Object.defineProperty(navigator, "platform", { get: () => plat.platform });
    Object.defineProperty(navigator, "userAgent", { get: () => plat.ua });
  }, platform === "windows"
    ? { platform: "Win32", ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Titer-E2E" }
    : { platform: "MacIntel", ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Titer-E2E" });
  await page.goto("/tests/ui/headless-app.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => (window as unknown as { __TITER_E2E_APP__?: unknown }).__TITER_E2E_APP__ !== undefined,
  );
  // The shell renders its main landmark once providers settle.
  await page.locator("main, [role='main']").first().waitFor({ state: "attached", timeout: 30000 });
}

/**
 * Run `fn` in the page with the E2E driver handles. `fn` receives
 * `{ mock, native, dialogGate, DialogGate, SharedProcessGate,
 * projectFile, telemetry }` (see headless-app-fixture.tsx) plus `arg`.
 * Keep the function self-contained — Playwright serializes it.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function e2e<T, A = undefined>(page: Page, fn: (app: any, arg: A) => Promise<T> | T, arg?: A): Promise<T> {
  return page.evaluate(
    async ([fnSource, argValue]) => {
      const app = (window as unknown as { __TITER_E2E_APP__: unknown }).__TITER_E2E_APP__;
      // eslint-disable-next-line no-eval
      const run = eval(`(${fnSource})`) as (app: unknown, arg: unknown) => Promise<unknown>;
      return run(app, argValue);
    },
    [fn.toString(), arg] as const,
  ) as Promise<T>;
}

/** Bridge calls recorded so far, as command names in order. */
export async function bridgeCommands(page: Page): Promise<string[]> {
  return e2e(page, (app) => app.mock.calls.map((c: { command: string }) => c.command));
}

/** Fail if the app called a native command the mock does not know. */
export async function expectNoUnhandledBridgeCalls(page: Page): Promise<string[]> {
  return e2e(page, (app) => [...app.mock.unhandled]);
}
