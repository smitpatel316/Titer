import { expect, test } from "./fixtures";
test("BrillouinDiversityCalcPanel computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/brillouin-diversity-calc.html");
  await expect(page.getByTestId("bril-output")).toContainText("E=1.0000", { timeout: 25_000 });
  await page.getByTestId("bril-input").fill("10.5 20");
  await expect(page.getByTestId("bril-error")).toBeVisible();
  await page.getByTestId("bril-input").fill("10 10 10 10");
  await expect(page.getByTestId("bril-output")).toContainText("HB=");
  await page.getByTestId("bril-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Brillouin Metric,Value,Notes");
});
