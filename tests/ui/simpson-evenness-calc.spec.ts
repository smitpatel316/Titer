import { expect, test } from "./fixtures";
test("SimpsonEvennessCalcPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/simpson-evenness-calc.html");
  await expect(page.getByTestId("se-output")).toContainText("E=1.0000", { timeout: 25_000 });
  await page.getByTestId("se-input").fill("10 0");
  await expect(page.getByTestId("se-error")).toBeVisible();
  await page.getByTestId("se-input").fill("25 25 25 25");
  await expect(page.getByTestId("se-output")).toContainText("Inv=4.00");
  await page.getByTestId("se-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Simpson Evenness Metric,Value,Notes");
});
