// Marketplace index fetch resilience (Dec 25, 2026): the installed
// app showed a red "Error: Could not fetch the marketplace index:
// Could not fetch the marketplace index (503 raw.githubusercontent
// ...)" over the bundled Hello Analysis listing, persistently, while
// the same URL answered 200 to curl.
//
// The dialog now refreshes on open with retry + cache-bust + jsDelivr
// mirror fallback, and a total failure over usable listings is a
// subtle stale notice, never a red error. fetch is stubbed in-page
// (a real 503 response would trip the zero-console-error fixture
// with Chromium's resource-load log, which is the browser's, not
// the app's); the store/dialog path under test is the real one.
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

const SHA = "a".repeat(64);
const listing = (id: string, name: string) => ({
  id,
  name,
  version: "1.0.0",
  apiVersion: "3.0",
  author: "Titer example author",
  license: "MIT",
  downloadUrl: `https://raw.githubusercontent.com/smitpatel316/titer-marketplace/main/plugins/${id}/1.0.0/${id}.zip`,
  sha256: SHA,
  versions: [{
    version: "1.0.0",
    publishedAt: "2026-11-25T00:00:00Z",
    changelog: "x",
    downloadUrl: `https://raw.githubusercontent.com/smitpatel316/titer-marketplace/main/plugins/${id}/1.0.0/${id}.zip`,
    sha256: SHA,
  }],
});
const mirrorIndex = JSON.stringify({
  formatVersion: 1,
  listings: [listing("example.hello-analysis", "Hello Analysis"), listing("example.mirror-only", "Mirror Only Plugin")],
});

/** Stub window.fetch for the two index hosts; everything else passes through. */
async function stubIndexHosts(page: import("@playwright/test").Page, mirrorOk: boolean) {
  await page.addInitScript(
    ({ mirrorBody, mirrorOk: ok }) => {
      const realFetch = window.fetch.bind(window);
      const calls: string[] = [];
      (window as unknown as { __indexFetchCalls: string[] }).__indexFetchCalls = calls;
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.startsWith("https://raw.githubusercontent.com/smitpatel316/titer-marketplace/")) {
          calls.push(url);
          return new Response("Service Unavailable", { status: 503 });
        }
        if (url.startsWith("https://cdn.jsdelivr.net/gh/smitpatel316/titer-marketplace@")) {
          calls.push(url);
          return ok
            ? new Response(mirrorBody, { status: 200, headers: { "Content-Type": "application/json" } })
            : new Response("Service Unavailable", { status: 503 });
        }
        return realFetch(input, init);
      };
    },
    { mirrorBody: mirrorIndex, mirrorOk },
  );
}

test("marketplace loads from the mirror when the canonical index host answers 503", async ({ page }) => {
  test.setTimeout(180000);
  await stubIndexHosts(page, true);
  await openHeadlessApp(page);
  await e2e(page, (app) => app.flow.openMarketplace());
  const dialog = page.getByRole("dialog", { name: "Marketplace" });
  await expect(dialog.getByText("Mirror Only Plugin")).toBeVisible();
  await expect(dialog.getByText(/Index loaded from the mirror/)).toBeVisible();
  await expect(dialog.getByText(/Error:/)).toHaveCount(0);
  const calls = await page.evaluate(
    () => (window as unknown as { __indexFetchCalls: string[] }).__indexFetchCalls,
  );
  expect(calls).toHaveLength(3);
  expect(calls[0]).toContain("raw.githubusercontent.com");
  expect(calls[1]).toContain("titer-retry=");
  expect(calls[2]).toContain("cdn.jsdelivr.net");
});

test("marketplace shows a stale notice, not a red error, when every index host fails", async ({ page }) => {
  test.setTimeout(180000);
  await stubIndexHosts(page, false);
  await openHeadlessApp(page);
  await e2e(page, (app) => app.flow.openMarketplace());
  const dialog = page.getByRole("dialog", { name: "Marketplace" });
  // Bundled sample stays browsable under a subtle notice.
  await expect(dialog.getByText("Hello Analysis")).toBeVisible();
  await expect(dialog.getByText(/Couldn.t refresh the marketplace index/)).toBeVisible();
  await expect(dialog.getByText(/bundled sample/)).toBeVisible();
  await expect(dialog.getByText(/Error:/)).toHaveCount(0);
  await expect(dialog.getByText(/Could not fetch the marketplace index: Could not fetch/)).toHaveCount(0);
});
