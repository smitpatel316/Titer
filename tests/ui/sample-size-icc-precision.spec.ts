import { expect, test } from "./fixtures";
test("SampleSizeIccPrecisionPanel computes Bonett n & power, validates ICC, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/sample-size-icc-precision.html");
  await expect(page.getByTestId("icc-output")).toContainText("subjects", { timeout: 25_000 });
  await page.getByTestId("icc-target").fill("1.5");
  await expect(page.getByTestId("icc-error")).toBeVisible();
  await page.getByTestId("icc-target").fill("0.8");
  await page.getByTestId("icc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");
});
