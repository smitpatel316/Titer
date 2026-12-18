// FCS open routing E2E (Smit live QA Dec 17 2026): every entry path —
// drag-drop, Open With (open-in-tab), launch opening, File ▸ Import FCS
// picker — imports the sample instead of reading it as a project.
// Simulated Tauri bridge; fixture tests/testdata/flow/fortessa-mock-comp.fcs
// (10,000 events). Pre-fix: drop alerted "Can't Open File", opening
// alerted "Couldn't Open Project … may be damaged".
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

const fcsBytes = Array.from(readFileSync("tests/testdata/flow/fortessa-mock-comp.fcs"));
const PATH = "/mock/home/fortessa-mock-comp.fcs";

async function openWithFlow(page: import("@playwright/test").Page, flowOn = true) {
  if (flowOn) {
    await page.addInitScript(() => localStorage.setItem("titer.flow.enabled", "1"));
  }
  await openHeadlessApp(page);
  await e2e(page, (app, bytes) => {
    app.mock.setFileBytes("/mock/home/fortessa-mock-comp.fcs", bytes);
    app.mock.setFileBytes("/mock/home/SAMPLE.FCS", bytes);
  }, fcsBytes);
  // Wait until the document effects subscribed (observable bridge state).
  await page.waitForFunction(() => {
    const app = (window as unknown as { __TITER_E2E_APP__: { mock: { calls: { command: string; args: { event?: string } }[] } } }).__TITER_E2E_APP__;
    return app.mock.calls.some((c) => c.command === "plugin:event|listen" && c.args?.event === "open-in-tab");
  });
}

async function importCalls(page: import("@playwright/test").Page) {
  return e2e(page, (app) => ({
    imports: app.mock.callsFor("flow_import_fcs").map((c: { args: { path: string } }) => c.args.path),
    dialogs: app.mock.shownDialogs.map((d: { title: unknown }) => String(d.title)),
    unhandled: [...app.mock.unhandled],
  }));
}

test("drag-drop .fcs imports a flow sample", async ({ page }) => {
  await openWithFlow(page);
  await e2e(page, (app) => app.mock.emitEvent("tauri://drag-drop", { paths: ["/mock/home/fortessa-mock-comp.fcs"], position: { x: 0, y: 0 } }));
  await expect(page.getByText(/10,000 events/).first()).toBeVisible({ timeout: 30000 });
  const calls = await importCalls(page);
  expect(calls.imports).toEqual([PATH]);
  expect(calls.dialogs).not.toContain("Couldn't Open Project");
  expect(calls.unhandled).toEqual([]);
  await page.screenshot({ path: "test-results/fcs-open-drop.png" });
});

test("Open With (open-in-tab) .FCS imports into current project, no new tab", async ({ page }) => {
  await openWithFlow(page);
  const tabsBefore = await page.locator("[role='tab']").count();
  await e2e(page, (app) => app.mock.emitEvent("open-in-tab", { path: "/mock/home/SAMPLE.FCS", untitled: false }));
  await expect(page.getByText(/10,000 events/).first()).toBeVisible({ timeout: 30000 });
  expect(await page.locator("[role='tab']").count()).toBe(tabsBefore);
  const calls = await importCalls(page);
  expect(calls.imports).toEqual(["/mock/home/SAMPLE.FCS"]);
});

test("launch opening .fcs imports, never claims damaged", async ({ page }) => {
  await openWithFlow(page);
  await e2e(page, (app) => {
    app.mock.queueOpening({ path: "/mock/home/fortessa-mock-comp.fcs", untitled: false });
    app.mock.emitEvent("opening");
  });
  await expect(page.getByText(/10,000 events/).first()).toBeVisible({ timeout: 30000 });
  const calls = await importCalls(page);
  expect(calls.imports).toEqual([PATH]);
  expect(calls.dialogs).not.toContain("Couldn't Open Project");
});

test("File > Import FCS picker imports; cancel imports nothing", async ({ page }) => {
  await openWithFlow(page);
  await e2e(page, async (app) => { await app.doc.importFcs(); });
  await page.waitForFunction(() => {
    const app = (window as unknown as { __TITER_E2E_APP__: { mock: { callsFor: (c: string) => unknown[] } } }).__TITER_E2E_APP__;
    return app.mock.callsFor("choose_fcs_file").length === 1;
  });
  await e2e(page, (app) => app.mock.emitEvent("fcs-file-picked", "/mock/home/fortessa-mock-comp.fcs"));
  await expect(page.getByText(/10,000 events/).first()).toBeVisible({ timeout: 30000 });
  expect((await importCalls(page)).imports).toEqual([PATH]);

  await e2e(page, async (app) => { await app.doc.importFcs(); });
  await e2e(page, (app) => app.mock.emitEvent("fcs-file-picked", null));
  await page.waitForTimeout(500);
  expect((await importCalls(page)).imports).toEqual([PATH]);
});

test("flow module off: drop explains, imports nothing", async ({ page }) => {
  await openWithFlow(page, false);
  await e2e(page, (app) => app.mock.emitEvent("tauri://drag-drop", { paths: ["/mock/home/fortessa-mock-comp.fcs"], position: { x: 0, y: 0 } }));
  await page.waitForFunction(() => {
    const app = (window as unknown as { __TITER_E2E_APP__: { mock: { shownDialogs: { title: unknown }[] } } }).__TITER_E2E_APP__;
    return app.mock.shownDialogs.some((d) => String(d.title).includes("FlowJo"));
  });
  const calls = await importCalls(page);
  expect(calls.imports).toEqual([]);
  expect(calls.dialogs).not.toContain("Couldn't Open Project");
});
