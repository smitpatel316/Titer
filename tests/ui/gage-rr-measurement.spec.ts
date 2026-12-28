import { expect, test } from "./fixtures";
test("GageRrMeasurementPanel computes %StudyVar, validates bad rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/gage-rr-measurement.html");
  await expect(page.getByTestId("grr-output")).toContainText("Acceptable (<10%)", { timeout: 25_000 });
  await page.getByTestId("grr-tol").fill("-5");
  await expect(page.getByTestId("grr-error")).toBeVisible();
  await page.getByTestId("grr-tol").fill("15");
  await page.getByTestId("grr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Source / Metric,Value,Note");
});