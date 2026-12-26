import { expect, test } from "./fixtures";

test("ScriptPreviewPanel drafts workflow, shows dry-run preview, and applies only on click", async ({ page }) => {
  await page.goto("/tests/ui/script-drafter.html");
  await expect(page.locator("#applied")).toHaveText("none");
  await page.getByLabel("Describe workflow").fill("Duplicate table and export");
  await page.getByRole("button", { name: "Draft Script" }).click();
  await expect(page.getByText(/Created:/)).toBeVisible();
  await expect(page.locator("#applied")).toHaveText("none");
  await page.getByRole("button", { name: "Apply Script" }).click();
  await expect(page.locator("#applied")).toHaveText("3");
});
