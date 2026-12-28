import { expect, test } from "./fixtures";
test("MetaHksjPredictionPanel computes HKSJ CI, switches estimator, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/meta-hksj-prediction.html");
  await expect(page.getByTestId("hksj-output")).toContainText("HKSJ CI:", { timeout: 25_000 });
  await page.getByTestId("hksj-est").selectOption("dl");
  await expect(page.getByTestId("hksj-output")).toContainText("I²=");
  await page.getByTestId("hksj-input").fill("NaN,0.2,0.1\nS2,0.5,0.1");
  await expect(page.getByTestId("hksj-error")).toBeVisible();
  await page.getByTestId("hksj-input").fill("S1,0.2,0.1\nS2,0.5,0.12\nS3,0.35,0.11");
  await page.getByTestId("hksj-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});