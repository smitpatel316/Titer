import { expect, test } from "./fixtures";

test("PlacSeqLoopQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/plac-seq-loop-qc.html");
  await expect(page.getByTestId("ps-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("ps-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("ps-tab-ps-cis-qc").click();
  await expect(page.getByTestId("ps-output")).toContainText("48.0%");
  await page.getByTestId("ps-tab-ps-dup-qc").click();
  await expect(page.getByTestId("ps-output")).toContainText("PASS");
  await page.getByLabel("PCR duplication (%)").fill("140");
  await expect(page.getByTestId("ps-error")).toBeVisible();
});
