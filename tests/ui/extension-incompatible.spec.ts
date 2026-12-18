import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { openHeadlessApp, expectNoUnhandledBridgeCalls } from "./headless-helpers";

const packageVersion: string = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version;

// M7/M11: a workspace extension this build cannot run (minAppVersion
// above the app) must surface in the dock actions bar as an alert
// naming the reason — not vanish silently with no toggle and no
// explanation. The seeded record is enabled with a future
// minAppVersion, so startup rehydration marks it incompatible.
test("an incompatible workspace extension alerts in the dock bar instead of vanishing", async ({ page }) => {
  await page.addInitScript((version) => {
    if (window.top !== window) return;
    localStorage.setItem("titer.whats-new-seen", version);
    const record = {
      manifest: {
        id: "example.future-companion",
        name: "Future companion",
        version: "1.0.0",
        apiVersion: "3.0",
        minAppVersion: "99.0.0",
        author: "Test",
        license: "MIT",
        workspacePanel: "project",
        permissions: ["read-table"],
        entry: "index.js",
      },
      status: "enabled",
      grantedPermissions: ["read-table"],
      analyses: [],
      installedAt: new Date().toISOString(),
      source: { kind: "zip", name: "future.zip" },
      entrySource: "document.body.textContent = 'should never run';",
    };
    localStorage.setItem("titer.marketplace.installed.v1", JSON.stringify([record]));
  }, packageVersion);
  const decline = page.getByRole("button", { name: "Don't share", exact: true });
  await page.addLocatorHandler(decline, async () => { await decline.click(); });
  await openHeadlessApp(page);
  const alert = page.getByRole("alert").filter({ hasText: "99.0.0" });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("Future companion");
  // No dock toggle and no panel for an extension that cannot run.
  await expect(page.getByRole("button", { name: "Future companion", exact: true })).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Future companion" })).toHaveCount(0);
  expect(await expectNoUnhandledBridgeCalls(page)).toEqual([]);
});
