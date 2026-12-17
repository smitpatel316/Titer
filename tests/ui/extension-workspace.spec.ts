import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp, expectNoUnhandledBridgeCalls } from "./headless-helpers";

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

test("Flow QC reads only sample metadata and closes when returning to a sheet", async ({ page }) => {
  const base = "src/plugins/examples/flow-qc/";
  const manifest = JSON.parse(readFileSync(base + "plugin.json", "utf8"));
  const entrySource = readFileSync(base + manifest.entry, "utf8");
  await page.addInitScript(({ manifest, entrySource }) => {
    if (window.top !== window) return;
    localStorage.setItem("titer.flow.enabled", "1");
    localStorage.setItem("titer.whats-new-seen", "2.6.4");
    localStorage.setItem("titer.marketplace.installed.v1", JSON.stringify([{
      manifest, entrySource, status: "enabled", grantedPermissions: ["read-flow-summary"],
      analyses: [], installedAt: new Date().toISOString(), source: { kind: "zip", name: "flow.zip" },
    }]));
  }, { manifest, entrySource });
  const decline = page.getByRole("button", { name: "Don't share", exact: true });
  await page.addLocatorHandler(decline, async () => { await decline.click(); });
  await openHeadlessApp(page);
  const toggle = page.getByRole("button", { name: "Flow QC", exact: true });
  await expect(toggle).toHaveCount(0);
  const bytes = Array.from(readFileSync("tests/testdata/flow/fortessa-mock-comp.fcs"));
  const sample = await e2e(page, async (app, data) => {
    const file = "/mock/home/fortessa-mock-comp.fcs";
    app.mock.setFileBytes(file, data);
    const summary = await app.flow.importFcs(file, "fortessa-qc");
    const previous = app.flow.selectSample(app.flow.buildFlowSampleRef(summary));
    const channels: string[] = summary.parameters.map((p: { name: string }) => p.name);
    return { previous, channels, eventCount: summary.eventCount as number };
  }, bytes);
  expect(sample.eventCount).toBe(10000);
  expect(sample.channels).toContain("FITC-A");
  await toggle.click();
  const panel = page.getByRole("complementary", { name: "Flow QC" });
  const frame = panel.frameLocator("iframe");
  await expect(frame.getByRole("heading")).toContainText("recorded events");
  await expect(frame.getByRole("listitem")).toHaveText(sample.channels);
  const reply = await frame.locator("body").evaluate(async () => {
    const api = (window as unknown as { titer: {
      flowSummary(args: object): Promise<unknown>;
      readTable(args: object): Promise<unknown>;
    } }).titer;
    const metadata = await api.flowSummary({});
    const denied = await api.readTable({}).then(() => false, () => true);
    return { metadata, denied };
  });
  expect(reply).toEqual({ denied: true, metadata: { eventCount: sample.eventCount, channels: sample.channels } });
  await e2e(page, (app, previous) => app.flow.selectNode(previous), sample.previous);
  await expect(panel).toHaveCount(0);
  await expect(toggle).toHaveCount(0);
  expect(await expectNoUnhandledBridgeCalls(page)).toEqual([]);
});
