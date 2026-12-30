import { expect, test } from "./fixtures";
test("CamargoEvennessCalcPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/camargo-evenness-calc.html");
  await expect(page.getByTestId("cam-output")).toContainText("E'=1.0000", { timeout: 25_000 });
  await page.getByTestId("cam-input").fill("10 0");
  await expect(page.getByTestId("cam-error")).toBeVisible();
  await page.getByTestId("cam-input").fill("25 25 25 25");
  await expect(page.getByTestId("cam-output")).toContainText("S=4");
  await page.getByTestId("cam-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Camargo Evenness Metric,Value,Notes");
});
