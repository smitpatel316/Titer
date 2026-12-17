import { expect, test } from "./fixtures";
import { openHeadlessApp, expectNoUnhandledBridgeCalls } from "./headless-helpers";

test("a workspace extension opens beside the sheet and closes without changing it", async ({ page }) => {
  await page.addInitScript(() => {
    if (window.top !== window) return;
    localStorage.setItem("titer.whats-new-seen", "2.6.4");
    const record = {
      manifest: {
        id: "example.companion",
        name: "Test companion",
        version: "1.0.0",
        apiVersion: "3.0",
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
      source: { kind: "zip", name: "test.zip" },
      entrySource: "document.body.textContent = 'Workspace ready';",
    };
    localStorage.setItem("titer.marketplace.installed.v1", JSON.stringify([record]));
  });
  const decline = page.getByRole("button", { name: "Don't share", exact: true });
  await page.addLocatorHandler(decline, async () => { await decline.click(); });
  await openHeadlessApp(page);
  const toggle = page.getByRole("button", { name: "Test companion", exact: true });
  await expect(toggle).toBeVisible();
  await toggle.click();
  const panel = page.getByRole("complementary", { name: "Test companion" });
  await expect(panel.frameLocator("iframe").getByText("Workspace ready")).toBeVisible();
  await expect(page.locator("main[data-pane=sheet]")).toBeVisible();
  await panel.getByRole("button", { name: "Close Test companion" }).click();
  await expect(panel).toHaveCount(0);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(await expectNoUnhandledBridgeCalls(page)).toEqual([]);
});
