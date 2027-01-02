import { expect, test } from "./fixtures";

test("HiChipLoopQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hi-chip-loop-qc.html");
  await expect(page.getByTestId("hc-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("hc-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("hc-tab-hc-enrich-qc").click();
  await expect(page.getByTestId("hc-output")).toContainText("45.0%");
  await page.getByTestId("hc-tab-hc-artifact-qc").click();
  await expect(page.getByTestId("hc-output")).toContainText("PASS");
  await page.getByLabel("PCR duplication (%)").fill("150");
  await expect(page.getByTestId("hc-error")).toBeVisible();
});
