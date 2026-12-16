// Warm the Vite dev server before the UI suite runs: the first load of a
// fixture page pays the slow transform of its whole module graph (the
// gallery fixture pulls in the stats index + webR), and under full-suite
// load that cold transform outran the gallery spec's 5 s thumbnail poll
// (2/2 pass in isolation, 2/2 fail under load). Loading the gallery page
// once here — against the already-started webServer — transforms the heavy
// graph up front, so every spec's first load hits Vite's warm cache.
//
// Best-effort only: a warm-up failure must never fail the suite — the
// specs' own (raised) timeouts are the real fix, this just makes the
// suite reproducibly fast. Logs and continues on any error.
import { chromium, type FullConfig } from "@playwright/test";

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL ?? "http://127.0.0.1:4178";
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto(`${baseURL}/tests/ui/gallery.html`);
    await page.waitForFunction(
      () => {
        const img = document.querySelector("img");
        return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0;
      },
      { timeout: 60000 },
    );
    // eslint-disable-next-line no-console
    console.log("globalSetup: Vite server warmed (gallery thumbnail painted).");
    // Same for the grid-a11y fixture (#604): its TableView module graph
    // (store + table-view + grid) is a second cold transform, and under
    // full-suite load it outran the spec's grid poll the same way.
    await page.goto(`${baseURL}/tests/ui/grid-a11y.html`);
    await page.waitForFunction(() => document.querySelector('[role="grid"]') !== null, { timeout: 120000 });
    // eslint-disable-next-line no-console
    console.log("globalSetup: Vite server warmed (grid-a11y grid rendered).");
    // Same for the headless app-shell fixture: the full AppShell graph
    // is the heaviest transform in the suite.
    await page.goto(`${baseURL}/tests/ui/headless-app.html`);
    await page.waitForFunction(
      () => (window as unknown as { __TITER_E2E_APP__?: unknown }).__TITER_E2E_APP__ !== undefined,
      { timeout: 120000 },
    );
    // eslint-disable-next-line no-console
    console.log("globalSetup: Vite server warmed (headless app shell mounted).");
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(
      `globalSetup: warm-up failed, continuing (specs carry their own timeouts): ${err instanceof Error ? err.message : String(err)}`,
    );
  } finally {
    await browser?.close().catch(() => {});
  }
}
