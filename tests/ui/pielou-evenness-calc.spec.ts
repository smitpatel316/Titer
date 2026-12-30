import { expect, test } from "./fixtures";
test("PielouEvennessCalcPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pielou-evenness-calc.html");
  await expect(page.getByTestId("pie-output")).toContainText("J=1.0000", { timeout: 25_000 });
  await page.getByTestId("pie-input").fill("10 0");
  await expect(page.getByTestId("pie-error")).toBeVisible();
  await page.getByTestId("pie-input").fill("25 25 25 25");
  await expect(page.getByTestId("pie-output")).toContainText("H=");
  await page.getByTestId("pie-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Pielou Evenness Metric,Value,Notes");
});
