import { expect, test } from "./fixtures";
test("McIntoshDiversityCalcPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mcintosh-diversity-calc.html");
  await expect(page.getByTestId("mc-output")).toContainText("E=1.0000", { timeout: 25_000 });
  await page.getByTestId("mc-input").fill("0.5 0.5");
  await expect(page.getByTestId("mc-error")).toBeVisible();
  await page.getByTestId("mc-input").fill("25 25 25 25");
  await expect(page.getByTestId("mc-output")).toContainText("D=");
  await page.getByTestId("mc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("McIntosh Metric,Value,Notes");
});
