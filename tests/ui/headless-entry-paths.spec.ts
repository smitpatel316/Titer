// Entry-path E2E for every non-FCS file type (E2E effectiveness lane,
// Dec 22 2026). FCS/.wsp already had this matrix (headless-fcs-open,
// headless-flowjo-chain31); .hlx/.pzt/.pzfx/.prism/.csv/unknown reached
// the app only through MCP jobs or internal calls, so a routing break
// on drag-drop / Open With (open-in-tab) / launch opening / Open
// Recent — the paths users actually take — passed the whole suite.
// Simulated Tauri bridge; synthetic fixtures only (public corpus
// survival.pzfx, an in-spec serialized .hlx, inline CSV).
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

type Page = import("@playwright/test").Page;

const pzfxBytes = Array.from(readFileSync("tests/testdata/survival.pzfx"));
const CSV = "Dose,Response\n0,10\n1,42\n2,87\n";

async function openApp(page: Page) {
  // Launch dialogs (feedback consent) overlay the shell and would
  // block the import dialog's Import button — decline as a user would.
  const packageVersion: string = JSON.parse(readFileSync("package.json", "utf8")).version;
  await page.addInitScript((version) => {
    // What's New would overlay the shell on a fresh profile.
    localStorage.setItem("titer.whats-new-seen", version);
  }, packageVersion);
  await openHeadlessApp(page);
  // Answer the first-run feedback prompt up front (the mock consent
  // record sticks), so no launch dialog overlays the import flow.
  const decline = page.getByRole("button", { name: "Don't share", exact: true });
  await decline.waitFor({ state: "visible", timeout: 30000 });
  await decline.click();
  await expect(decline).toBeHidden();
  // Wait until the document effects subscribed (observable bridge state).
  await page.waitForFunction(() => {
    const app = (window as unknown as { __TITER_E2E_APP__: { mock: { calls: { command: string; args: { event?: string } }[] } } }).__TITER_E2E_APP__;
    return app.mock.calls.some((c) => c.command === "plugin:event|listen" && c.args?.event === "open-in-tab");
  });
  await e2e(page, (app, arg: { pzfx: number[]; csv: string }) => {
    app.mock.setFileBytes("/mock/home/survival.pzfx", arg.pzfx);
    app.mock.setFile("/mock/home/dose.csv", arg.csv);
    app.mock.setFile("/mock/home/second.csv", "A,B\n1,2\n");
    app.mock.setFile("/mock/home/notes.docx", "not a titer file");
    // A real .hlx, serialized by the production serializer.
    const text = app.projectFile.serializeProjectFile({
      nodes: {
        t1: {
          id: "t1", type: "table", parentId: null, name: "Entry Table", tableType: "xy",
          data: { columns: ["X", "Y"], rows: [["1", "2.5"], ["2", "3.5"]] },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: [] },
      activeNodeId: "t1",
      projectName: "Entry Project",
    });
    app.mock.setFile("/mock/home/entry.hlx", text);
  }, { pzfx: pzfxBytes, csv: CSV });
}

async function dialogs(page: Page): Promise<{
  dialogs: { title: string; message: string }[];
  unhandled: string[];
}> {
  return e2e(page, (app) => ({
    dialogs: app.mock.shownDialogs.map((d: { title: unknown; message: unknown }) => ({
      title: String(d.title),
      message: String(d.message),
    })),
    unhandled: [...app.mock.unhandled] as string[],
  }));
}

const drop = (page: Page, paths: string[]) =>
  e2e(page, (app, p: string[]) => app.mock.emitEvent("tauri://drag-drop", { paths: p, position: { x: 0, y: 0 } }), paths);

test("drag-drop .pzfx imports the Prism table, never claims damaged", async ({ page }) => {
  await openApp(page);
  await drop(page, ["/mock/home/survival.pzfx"]);
  await expect(page.getByText("Three groups").first()).toBeVisible({ timeout: 30000 });
  const { dialogs: shown, unhandled } = await dialogs(page);
  expect(shown.map((d) => d.title)).not.toContain("Couldn't Open Project");
  expect(JSON.stringify(shown)).not.toMatch(/damaged/i);
  expect(unhandled).toEqual([]);
});

test("drag-drop .csv opens the import dialog and Import lands the values", async ({ page }) => {
  await openApp(page);
  await drop(page, ["/mock/home/dose.csv"]);
  const dialog = page.getByRole("dialog").filter({ hasText: "dose.csv" });
  await expect(dialog).toBeVisible({ timeout: 30000 });
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Response").first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("87").first()).toBeVisible();
  const { dialogs: shown } = await dialogs(page);
  expect(shown.map((d) => d.title)).not.toContain("Couldn't Open Project");
});

test("drag-drop two .csv files imports the first and names the skipped second", async ({ page }) => {
  await openApp(page);
  await drop(page, ["/mock/home/dose.csv", "/mock/home/second.csv"]);
  await expect(page.getByRole("dialog").filter({ hasText: "dose.csv" })).toBeVisible({ timeout: 30000 });
  await expect
    .poll(async () => (await dialogs(page)).dialogs)
    .toContainEqual(
      expect.objectContaining({
        title: "Imported One Data File",
        message: expect.stringContaining("second.csv"),
      }),
    );
});

test("drag-drop unknown type explains what Titer opens and changes nothing", async ({ page }) => {
  await openApp(page);
  const tabsBefore = await page.locator("[aria-label='Open projects'] [role='tab']").count();
  await drop(page, ["/mock/home/notes.docx"]);
  await expect
    .poll(async () => (await dialogs(page)).dialogs)
    .toContainEqual(
      expect.objectContaining({
        title: "Can't Open File",
        message: expect.stringContaining(".hlx"),
      }),
    );
  const { dialogs: shown } = await dialogs(page);
  expect(JSON.stringify(shown)).not.toMatch(/damaged/i);
  expect(await page.locator("[aria-label='Open projects'] [role='tab']").count()).toBe(tabsBefore);
});

test("drag-drop mixed .hlx + unknown opens the project and still explains the unknown", async ({ page }) => {
  await openApp(page);
  await drop(page, ["/mock/home/entry.hlx", "/mock/home/notes.docx"]);
  await expect(page.getByText("Entry Table").first()).toBeVisible({ timeout: 30000 });
  await expect
    .poll(async () => (await dialogs(page)).dialogs.map((d) => d.title))
    .toContain("Can't Open File");
});

test("Open With (open-in-tab) .hlx opens a tab; the same file again dedupes", async ({ page }) => {
  await openApp(page);
  const tabsBefore = await page.locator("[aria-label='Open projects'] [role='tab']").count();
  await e2e(page, (app) => app.mock.emitEvent("open-in-tab", { path: "/mock/home/entry.hlx", untitled: false }));
  await expect(page.getByText("Entry Table").first()).toBeVisible({ timeout: 30000 });
  await expect.poll(() => page.locator("[aria-label='Open projects'] [role='tab']").count()).toBe(tabsBefore + 1);
  await e2e(page, (app) => app.mock.emitEvent("open-in-tab", { path: "/mock/home/entry.hlx", untitled: false }));
  // Dedupe is a no-op: give the handler a turn via an observable
  // round-trip, then the tab count must be unchanged.
  await e2e(page, (app) => app.mock.calls.length);
  expect(await page.locator("[aria-label='Open projects'] [role='tab']").count()).toBe(tabsBefore + 1);
  const { dialogs: shown } = await dialogs(page);
  expect(shown.map((d) => d.title)).not.toContain("Couldn't Open Project");
});

test("Open With (open-in-tab) .csv imports into the current project, no new tab", async ({ page }) => {
  await openApp(page);
  const tabsBefore = await page.locator("[aria-label='Open projects'] [role='tab']").count();
  await e2e(page, (app) => app.mock.emitEvent("open-in-tab", { path: "/mock/home/dose.csv", untitled: false }));
  await expect(page.getByRole("dialog").filter({ hasText: "dose.csv" })).toBeVisible({ timeout: 30000 });
  expect(await page.locator("[aria-label='Open projects'] [role='tab']").count()).toBe(tabsBefore);
});

test("Open With (open-in-tab) .pzfx points at Import/Convert, never damaged", async ({ page }) => {
  await openApp(page);
  await e2e(page, (app) => app.mock.emitEvent("open-in-tab", { path: "/mock/home/survival.pzfx", untitled: false }));
  // FF-F15 by design: a Prism file handed to the project opener is
  // pointed at File > Import Prism File / Convert — truthfully, and
  // never called damaged. (Drag-drop and the Import picker import it
  // directly; those legs are pinned above / in headless-core.)
  await expect
    .poll(async () => (await dialogs(page)).dialogs)
    .toContainEqual(
      expect.objectContaining({ message: expect.stringContaining("Import Prism File") }),
    );
  const { dialogs: shown } = await dialogs(page);
  expect(JSON.stringify(shown)).not.toMatch(/damaged/i);
});

test("launch opening .pzfx points at Import/Convert, never damaged", async ({ page }) => {
  await openApp(page);
  await e2e(page, (app) => {
    app.mock.queueOpening({ path: "/mock/home/survival.pzfx", untitled: false });
    app.mock.emitEvent("opening");
  });
  await expect
    .poll(async () => (await dialogs(page)).dialogs)
    .toContainEqual(
      expect.objectContaining({ message: expect.stringContaining("Import Prism File") }),
    );
  const { dialogs: shown } = await dialogs(page);
  expect(JSON.stringify(shown)).not.toMatch(/damaged/i);
});

test("launch opening a missing .hlx says couldn't be found, not damaged", async ({ page }) => {
  await openApp(page);
  await e2e(page, (app) => {
    app.mock.queueOpening({ path: "/mock/home/gone.hlx", untitled: false });
    app.mock.emitEvent("opening");
  });
  await expect
    .poll(async () => (await dialogs(page)).dialogs)
    .toContainEqual(
      expect.objectContaining({ message: expect.stringContaining("couldn't be found") }),
    );
  const { dialogs: shown } = await dialogs(page);
  expect(JSON.stringify(shown)).not.toMatch(/damaged/i);
});
