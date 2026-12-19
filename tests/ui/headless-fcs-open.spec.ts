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

// ── FCS Lane C: flow-off on every entry path + .wsp reachability ──
// Simulated Tauri bridge, as above. Pre-fix: the Import FCS picker
// opened while the module was off (pick first, refusal after), and a
// .wsp workspace had no entry path at all (drop alerted "Can't Open
// File"; the reader was unreachable despite What's New claiming
// ".wsp workspaces open").
const wspXml = `<?xml version="1.0" encoding="UTF-8"?>
<Workspace version="20.0" flowJoVersion="10.8">
<SampleList><Sample>
<DataSet uri="file:fortessa-mock-comp.fcs"/>
<Keywords>
<Keyword name="$PAR" value="5"/><Keyword name="$TOT" value="10000"/>
<Keyword name="$P1N" value="FSC-A"/><Keyword name="$P2N" value="SSC-A"/>
<Keyword name="$P3N" value="FITC-A"/><Keyword name="$P4N" value="PE-A"/>
<Keyword name="$P5N" value="APC-A"/>
</Keywords>
<SampleNode name="Workspace Sample" count="10000"><Subpopulations>
<Population name="FITC+" count="3000"><Gate><RectangleGate eventsInside="1">
<dimension><parameter name="FITC-A"/><min>1000</min><max>262144</max></dimension>
</RectangleGate></Gate></Population>
</Subpopulations></SampleNode>
</Sample></SampleList></Workspace>`;

async function seedWsp(page: import("@playwright/test").Page) {
  await e2e(page, (app, xml) => app.mock.setFile("/mock/home/workspace.wsp", xml), wspXml);
}

test("flow module off: Open With and Import picker explain, import nothing, picker never opens", async ({ page }) => {
  await openWithFlow(page, false);
  await e2e(page, (app) => app.mock.emitEvent("open-in-tab", { path: "/mock/home/SAMPLE.FCS", untitled: false }));
  await page.waitForFunction(() => {
    const app = (window as unknown as { __TITER_E2E_APP__: { mock: { shownDialogs: { title: unknown }[] } } }).__TITER_E2E_APP__;
    return app.mock.shownDialogs.some((d) => String(d.title).includes("FlowJo"));
  });
  await e2e(page, async (app) => { await app.doc.importFcs(); });
  await page.waitForTimeout(500);
  const calls = await e2e(page, (app) => ({
    imports: app.mock.callsFor("flow_import_fcs").length,
    pickers: app.mock.callsFor("choose_fcs_file").length,
    dialogs: app.mock.shownDialogs.map((d: { title: unknown }) => String(d.title)),
  }));
  expect(calls.imports).toBe(0);
  expect(calls.pickers).toBe(0);
  expect(calls.dialogs).not.toContain("Couldn't Open Project");
});

test("drag-drop .wsp imports its sample with gates; flow-off .wsp explains", async ({ page }) => {
  await openWithFlow(page);
  await seedWsp(page);
  await e2e(page, (app) => app.mock.emitEvent("tauri://drag-drop", { paths: ["/mock/home/workspace.wsp"], position: { x: 0, y: 0 } }));
  await expect(page.getByText(/10,000 events/).first()).toBeVisible({ timeout: 30000 });
  const calls = await importCalls(page);
  // The relative DataSet uri resolved against the workspace folder.
  expect(calls.imports).toEqual([PATH]);
  expect(calls.dialogs).not.toContain("Can't Open File");
  expect(calls.dialogs).not.toContain("Couldn't Open Project");
  expect(calls.unhandled).toEqual([]);
});

test("File > Import FlowJo Workspace picker imports the workspace", async ({ page }) => {
  await openWithFlow(page);
  await seedWsp(page);
  await e2e(page, async (app) => { await app.doc.importWsp(); });
  await page.waitForFunction(() => {
    const app = (window as unknown as { __TITER_E2E_APP__: { mock: { callsFor: (c: string) => unknown[] } } }).__TITER_E2E_APP__;
    return app.mock.callsFor("choose_wsp_file").length === 1;
  });
  await e2e(page, (app) => app.mock.emitEvent("wsp-file-picked", "/mock/home/workspace.wsp"));
  await expect(page.getByText(/10,000 events/).first()).toBeVisible({ timeout: 30000 });
  expect((await importCalls(page)).imports).toEqual([PATH]);
});

test("flow module off: .wsp drop and Import picker explain, import nothing", async ({ page }) => {
  await openWithFlow(page, false);
  await seedWsp(page);
  await e2e(page, (app) => app.mock.emitEvent("tauri://drag-drop", { paths: ["/mock/home/workspace.wsp"], position: { x: 0, y: 0 } }));
  await page.waitForFunction(() => {
    const app = (window as unknown as { __TITER_E2E_APP__: { mock: { shownDialogs: { title: unknown }[] } } }).__TITER_E2E_APP__;
    return app.mock.shownDialogs.some((d) => String(d.title).includes("FlowJo"));
  });
  await e2e(page, async (app) => { await app.doc.importWsp(); });
  await page.waitForTimeout(500);
  const calls = await e2e(page, (app) => ({
    imports: app.mock.callsFor("flow_import_fcs").length,
    pickers: app.mock.callsFor("choose_wsp_file").length,
    dialogs: app.mock.shownDialogs.map((d: { title: unknown }) => String(d.title)),
  }));
  expect(calls.imports).toBe(0);
  expect(calls.pickers).toBe(0);
  expect(calls.dialogs).not.toContain("Can't Open File");
  expect(calls.dialogs).not.toContain("Couldn't Open Project");
});
