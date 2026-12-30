import { expect, test } from "./fixtures";
test("ClsiEp30CommutableCalPanel computes matrix bias, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep30-commutable-cal.html");
  await expect(page.getByTestId("ep30-output")).toContainText("COMMUTABLE (strict)", { timeout: 25_000 });
  await page.getByTestId("ep30-allow").fill("0");
  await expect(page.getByTestId("ep30-error")).toBeVisible();
  await page.getByTestId("ep30-allow").fill("2.0");
  await expect(page.getByTestId("ep30-output")).toContainText("Bias=0.70");
  await page.getByTestId("ep30-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP30 Calibrator Metric,Value,Criterion");
});
