import { expect, test } from "./fixtures";

test("ChiaPetLoopQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/chia-pet-loop-qc.html");
  await expect(page.getByTestId("cp-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("cp-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("cp-tab-cp-pet-qc").click();
  await expect(page.getByTestId("cp-output")).toContainText("30.0%");
  await page.getByTestId("cp-tab-cp-anchor-qc").click();
  await expect(page.getByTestId("cp-output")).toContainText("PASS");
  await page.getByLabel("PCR duplication (%)").fill("120");
  await expect(page.getByTestId("cp-error")).toBeVisible();
});
