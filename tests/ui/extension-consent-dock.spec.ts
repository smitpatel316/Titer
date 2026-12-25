// Plane 31 lane B (#373 M5/M9/M10 residuals). Simulated-bridge
// evidence only: the plugin-import fixture mounts the REAL host
// router and renders each consent dialog's title+message; the
// headless app mounts the real shell/dock on the mocked Tauri bridge.
import { createHash, } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp, expectNoUnhandledBridgeCalls } from "./headless-helpers";

const packageVersion: string = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version;

test("capture and import dialogs name the extension and purpose (M5)", async ({ page }) => {
  test.setTimeout(180000);
  await page.goto("/tests/ui/plugin-import.html");
  const frame = page.frameLocator("iframe");
  await expect(frame.getByText("Ready")).toBeVisible();
  await page.getByText("Create plate").click();
  const csv = Buffer.from("Sample,A,B\nS1,1,2\n");
  const done = frame.locator("body").evaluate(async (_, digest) => {
    const host = (window as unknown as { titer: {
      captureTable: (a: object) => Promise<unknown>;
      importCsv: (a: object) => Promise<{ operationId: string }>;
    } }).titer;
    await host.captureTable({ action: "capture" });
    const { operationId } = await host.importCsv({ action: "target" });
    return host.importCsv({ action: "confirm", operationId, name: "Results",
      releaseSource: { origin: "https://test.invalid", labId: "lab", runId: "run",
        packageId: "pkg", version: 1, csvSha256: digest } });
  }, createHash("sha256").update(csv).digest("hex"));
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading")).toHaveText("Share table with CSV test");
  await expect(dialog).toContainText("so it can work on that copy in its panel");
  await expect(dialog).toContainText("Selected plate");
  await dialog.getByText("Share", { exact: true }).click();
  await expect(dialog.getByRole("heading")).toHaveText("Import CSV from CSV test");
  await expect(dialog).not.toContainText("approved");
  await expect(dialog).toContainText("https://test.invalid");
  await dialog.getByText("Import", { exact: true }).click();
  await done;
});

test("readColumns stateId round-trips and is not a projectId (M10)", async ({ page }) => {
  test.setTimeout(180000);
  await page.goto("/tests/ui/plugin-import.html");
  const frame = page.frameLocator("iframe");
  await expect(frame.getByText("Ready")).toBeVisible();
  await page.getByText("Create plate").click();
  const out = await frame.locator("body").evaluate(async () => {
    const host = (window as unknown as { titer: {
      readColumns: (a: object) => Promise<Record<string, unknown>>;
    } }).titer;
    const first = await host.readColumns({});
    const echo = await host.readColumns({ stateId: first.stateId });
    const asProject = await host.readColumns({ projectId: first.stateId })
      .then(() => "accepted", () => "denied");
    return { first, echo, asProject };
  });
  expect(typeof out.first.stateId).toBe("string");
  expect(out.first).not.toHaveProperty("projectId");
  expect(out.echo.stateId).toBe(out.first.stateId);
  expect(out.asProject).toBe("denied");
});

async function seedTablePanel(page: import("@playwright/test").Page) {
  await page.addInitScript((version) => {
    if (window.top !== window) return;
    localStorage.setItem("titer.whats-new-seen", version);
    localStorage.setItem("titer.marketplace.installed.v1", JSON.stringify([{
      manifest: { id: "example.table", name: "Table companion", version: "1.0.0",
        apiVersion: "3.0", author: "Test", license: "MIT", workspacePanel: "table",
        permissions: ["read-table"], entry: "index.js" },
      status: "enabled", grantedPermissions: ["read-table"], analyses: [],
      installedAt: new Date().toISOString(), source: { kind: "zip", name: "test.zip" },
      entrySource: "document.body.textContent = 'Dock ready';",
    }]));
  }, packageVersion);
  const decline = page.getByRole("button", { name: "Don't share", exact: true });
  await page.addLocatorHandler(decline, async () => { await decline.click(); });
  await openHeadlessApp(page);
}

test("dock survives child graph navigation and marketplace selector (M9)", async ({ page }) => {
  await seedTablePanel(page);
  const toggle = page.getByRole("button", { name: "Table companion", exact: true });
  await expect(toggle).toBeVisible();
  await toggle.click();
  const panel = page.getByRole("complementary", { name: "Table companion" });
  const frameBody = panel.frameLocator("iframe").locator("body");
  await expect(frameBody).toHaveText("Dock ready");
  await frameBody.evaluate(() => { document.body.dataset.marker = "kept"; });
  const graphId = await e2e(page, (app) => app.flow.createChildGraph());
  await e2e(page, (app, id) => app.flow.selectNode(id), graphId);
  await expect(panel).toBeVisible();
  await expect(frameBody).toHaveText("Dock ready");
  expect(await frameBody.evaluate(() => document.body.dataset.marker)).toBe("kept");
  // The marketplace selector fetches the live index; serve an empty
  // one locally so the spec never depends on (or logs) the network.
  await page.route(/raw\.githubusercontent\.com|cdn\.jsdelivr\.net/, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 1, plugins: [] }) }),
  );
  await e2e(page, (app) => app.flow.openMarketplace());
  await page.waitForTimeout(500);
  await e2e(page, (app) => app.flow.closeSelector());
  await expect(panel).toBeVisible();
  expect(await frameBody.evaluate(() => document.body.dataset.marker)).toBe("kept");
  expect(await expectNoUnhandledBridgeCalls(page)).toEqual([]);
});

test("sidebar menu opens dock after an unrelated update (M9)", async ({ page }) => {
  await seedTablePanel(page);
  const row = page.getByRole("treeitem").first();
  await expect(row).toBeVisible();
  await row.click({ button: "right" });
  const item = page.getByText("Open Table companion…", { exact: true });
  await expect(item).toBeVisible();
  // Unrelated project update while the menu is open.
  await e2e(page, (app) => app.flow.createChildGraph());
  await item.click();
  const panel = page.getByRole("complementary", { name: "Table companion" });
  await expect(panel.frameLocator("iframe").getByText("Dock ready")).toBeVisible();
  await expect(page.getByText(/Could not open Table companion/)).toHaveCount(0);
});
