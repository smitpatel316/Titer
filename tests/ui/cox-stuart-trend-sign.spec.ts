import { expect, test } from "./fixtures";
test("CoxStuartTrendSignPanel computes signs & exact p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cox-stuart-trend-sign.html");
  await expect(page.getByTestId("cs-output")).toContainText("n+=7", { timeout: 25_000 });
  await page.getByTestId("cs-input").fill("1 2 3");
  await expect(page.getByTestId("cs-error")).toBeVisible();
  await page.getByTestId("cs-input").fill("1 2 3 4 5 6 7 8 9 10 11 12 13 14");
  await expect(page.getByTestId("cs-output")).toContainText("p=");
  await page.getByTestId("cs-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Cox-Stuart Trend Sign Test,Value,Note");
});
