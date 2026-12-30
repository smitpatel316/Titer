import { expect, test } from "./fixtures";
test("TsallisEntropyDiscretePanel computes Sq/Norm, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tsallis-entropy-discrete.html");
  await expect(page.getByTestId("tsa-output")).toContainText("Sq=", { timeout: 25_000 });
  await page.getByTestId("tsa-input").fill("-1 2");
  await expect(page.getByTestId("tsa-error")).toBeVisible();
  await page.getByTestId("tsa-input").fill("10 20 30 40");
  await expect(page.getByTestId("tsa-output")).toContainText("Norm=");
  await page.getByTestId("tsa-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Tsallis Entropy Metric,Value,Notes");
});
