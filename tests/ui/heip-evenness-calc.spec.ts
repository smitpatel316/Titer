import { expect, test } from "./fixtures";
test("HeipEvennessCalcPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/heip-evenness-calc.html");
  await expect(page.getByTestId("heip-output")).toContainText("Heip=1.0000", { timeout: 25_000 });
  await page.getByTestId("heip-input").fill("10 0");
  await expect(page.getByTestId("heip-error")).toBeVisible();
  await page.getByTestId("heip-input").fill("25 25 25 25");
  await expect(page.getByTestId("heip-output")).toContainText("BG=1.0000");
  await page.getByTestId("heip-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Evenness Metric,Value,Notes");
});
