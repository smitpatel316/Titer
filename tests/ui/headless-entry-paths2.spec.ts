// Entry-paths 2 (successor Lane E): the remainder of the entry matrix
// headless-entry-paths.spec.ts started — delimited siblings (.tsv/.txt),
// case-insensitive extensions, launch-opening a real .hlx (only the
// missing/damaged launch legs were pinned), Open With a missing .hlx,
// and a genuinely damaged .hlx on drag-drop (truthfully called damaged,
// unlike the Prism/missing legs that must never be). Simulated Tauri
// bridge; synthetic fixtures only.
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
    app.mock.setFile("/mock/home/dose.tsv", "Dose\tResponse\n0\t10\n1\t42\n");
    app.mock.setFile("/mock/home/notes.txt", "Dose,Response\n0,10\n1,42\n");
    app.mock.setFile("/mock/home/UPPER.CSV", arg.csv);
    app.mock.setFile("/mock/home/broken.hlx", "{not a project");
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


test("drag-drop .tsv opens the import dialog and Import lands the values", async ({ page }) => {
  await openApp(page);
  await drop(page, ["/mock/home/dose.tsv"]);
  const dialog = page.getByRole("dialog").filter({ hasText: "dose.tsv" });
  await expect(dialog).toBeVisible({ timeout: 30000 });
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Response").first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("42").first()).toBeVisible();
});

test("drag-drop .txt routes to the data import dialog, not unknown", async ({ page }) => {
  await openApp(page);
  await drop(page, ["/mock/home/notes.txt"]);
  await expect(page.getByRole("dialog").filter({ hasText: "notes.txt" })).toBeVisible({ timeout: 30000 });
  const { dialogs: shown } = await dialogs(page);
  expect(shown.map((d) => d.title)).not.toContain("Can't Open File");
});

test("drag-drop uppercase .CSV routes case-insensitively to import", async ({ page }) => {
  await openApp(page);
  await drop(page, ["/mock/home/UPPER.CSV"]);
  await expect(page.getByRole("dialog").filter({ hasText: "UPPER.CSV" })).toBeVisible({ timeout: 30000 });
  const { dialogs: shown } = await dialogs(page);
  expect(shown.map((d) => d.title)).not.toContain("Can't Open File");
});

test("launch opening a real .hlx opens its table", async ({ page }) => {
  await openApp(page);
  await e2e(page, (app) => {
    app.mock.queueOpening({ path: "/mock/home/entry.hlx", untitled: false });
    app.mock.emitEvent("opening");
  });
  await expect(page.getByText("Entry Table").first()).toBeVisible({ timeout: 30000 });
  const { dialogs: shown, unhandled } = await dialogs(page);
  expect(shown.map((d) => d.title)).not.toContain("Couldn't Open Project");
  expect(unhandled).toEqual([]);
});

test("Open With (open-in-tab) a missing .hlx says couldn't be found, not damaged", async ({ page }) => {
  await openApp(page);
  await e2e(page, (app) => app.mock.emitEvent("open-in-tab", { path: "/mock/home/gone.hlx", untitled: false }));
  await expect
    .poll(async () => (await dialogs(page)).dialogs)
    .toContainEqual(
      expect.objectContaining({ message: expect.stringContaining("couldn't be found") }),
    );
  const { dialogs: shown } = await dialogs(page);
  expect(JSON.stringify(shown)).not.toMatch(/damaged/i);
});

test("drag-drop a genuinely damaged .hlx is truthfully called damaged", async ({ page }) => {
  await openApp(page);
  const tabsBefore = await page.locator("[aria-label='Open projects'] [role='tab']").count();
  await drop(page, ["/mock/home/broken.hlx"]);
  await expect
    .poll(async () => (await dialogs(page)).dialogs)
    .toContainEqual(
      expect.objectContaining({
        title: "Couldn't Open Project",
        message: expect.stringContaining("damaged"),
      }),
    );
  expect(await page.locator("[aria-label='Open projects'] [role='tab']").count()).toBe(tabsBefore);
});
