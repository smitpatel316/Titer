// 2.15.12 batch E2E (seq 954/961): table folders in the sidebar and
// bold/italic/underline note runs, through the real app shell on the
// mocked bridge. Seq 956's classifier is unit-pinned in
// tests/checks/batch-21512.ts (Plotly SVG classes have no headless seam).
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { openHeadlessApp } from "./headless-helpers";

const packageVersion: string = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
).version;

test.beforeEach(async ({ page }) => {
  await page.addInitScript((version) => {
    localStorage.setItem("titer.whats-new-seen", version);
  }, packageVersion);
  await openHeadlessApp(page);
  // Answer the first-run feedback prompt up front: the locator-handler
  // version intercepted later actions and looped until the test timed
  // out even though the folder had already been created.
  const decline = page.getByRole("button", { name: "Don't share", exact: true });
  await decline.waitFor({ state: "visible", timeout: 30000 });
  await decline.click();
  await expect(decline).toBeHidden();
});

test("seq 954: New Folder creates a folder row that renames inline", async ({ page }) => {
  await page.getByRole("button", { name: "New Folder…" }).click();
  const field = page.getByLabel("Name", { exact: true });
  await field.fill("Assays");
  await field.press("Enter");
  await expect(page.getByText("Assays", { exact: true })).toBeVisible();
  await expect(page.getByText("(0)", { exact: true })).toBeVisible();
});

test("seq 961: inspector note renders bold/italic/underline preview", async ({ page }) => {
  await page.getByRole("button", { name: "Show Notes" }).click();
  const notes = page.getByLabel("Notes", { exact: true });
  await notes.fill("**bold** *italic* __under__");
  const preview = page.getByLabel("Note preview");
  await expect(preview.locator("strong")).toHaveText("bold");
  await expect(preview.locator("em")).toHaveText("italic");
  await expect(preview.locator("u")).toHaveText("under");
  // Toolbar wraps the selection.
  await notes.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(0, 8);
  });
  await page
    .getByRole("group", { name: "Note formatting" })
    .getByRole("button", { name: "Italic", exact: true })
    .click();
  await expect(notes).toHaveValue("***bold*** *italic* __under__");
});
