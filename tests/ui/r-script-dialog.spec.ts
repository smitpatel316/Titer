import { expect, test } from "./fixtures";

test("RScriptDialog displays pinned engine badges, downloads supported script, and disables actions on refusal", async ({ page }) => {
  await page.goto("/tests/ui/r-script-dialog.html");
  await expect(page.getByRole("heading", { name: "Reproducible R Script Export" })).toBeVisible();
  await expect(page.getByTestId("r-script-r-version")).toContainText("R ");
  await expect(page.getByTestId("r-script-webr-version")).toContainText("webR ");
  await expect(page.getByTestId("r-script-counts")).toHaveText("1 reproducible, 1 unsupported");
  await expect(page.getByTestId("r-script-code")).toContainText("#!/usr/bin/env Rscript");

  await page.getByTestId("r-script-download").click();
  await expect(page.locator("#downloaded")).toHaveText("baseline-stats.R:true");

  await page.getByTestId("r-script-tab-u1").click();
  await expect(page.getByTestId("r-script-refusal")).toBeVisible();
  await expect(page.getByTestId("r-script-copy")).toBeDisabled();
  await expect(page.getByTestId("r-script-download")).toBeDisabled();
});
