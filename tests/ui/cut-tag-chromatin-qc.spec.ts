import { expect, test } from "./fixtures";

test("CutTagChromatinQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cut-tag-chromatin-qc.html");
  await expect(page.getByTestId("ct-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("ct-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("ct-tab-ct-frip-qc").click();
  await expect(page.getByTestId("ct-output")).toContainText("36.0%");
  await page.getByTestId("ct-tab-ct-spike-qc").click();
  await expect(page.getByTestId("ct-output")).toContainText("0.8000");
  await page.getByLabel("E. coli spike-in reads").fill("0");
  await expect(page.getByTestId("ct-error")).toBeVisible();
});
