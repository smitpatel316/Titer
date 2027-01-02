import { expect, test } from "./fixtures";

test("CutRunChromatinQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cut-run-chromatin-qc.html");
  await expect(page.getByTestId("cr-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("cr-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("cr-tab-cr-frag-qc").click();
  await expect(page.getByTestId("cr-output")).toContainText("FRiP=35.0%");
  await page.getByTestId("cr-tab-cr-spike-qc").click();
  await expect(page.getByTestId("cr-output")).toContainText("0.5000");
  await page.getByLabel("Spike-in mapped reads").fill("0");
  await expect(page.getByTestId("cr-error")).toBeVisible();
});
