import { expect, test } from "./fixtures";
test("GrubbDixonRosnerPanel switches tabs, validates tokens, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/grubb-dixon-rosner.html");
  await expect(page.getByTestId("out-output")).toContainText("Outliers found: 1", { timeout: 25_000 });
  await page.getByTestId("out-tab-dixon-q").click();
  await expect(page.getByTestId("out-output")).toContainText("Outlier");
  await page.getByTestId("out-input").fill("1, 2, bad");
  await expect(page.getByTestId("out-error")).toBeVisible();
  await page.getByTestId("out-input").fill("10, 10.2, 10.1, 25");
  await page.getByTestId("out-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");
});