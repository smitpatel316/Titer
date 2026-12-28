import { expect, test } from "./fixtures";
test("PageTrendRepeatedPanel computes L/Z/p, validates matrix, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/page-trend-repeated.html");
  await expect(page.getByTestId("pt-output")).toContainText("L=", { timeout: 25_000 });
  await page.getByTestId("pt-input").fill("1,2\n3,4");
  await expect(page.getByTestId("pt-error")).toBeVisible();
  await page.getByTestId("pt-input").fill("1,2,3\n1,2,4\n2,3,5");
  await page.getByTestId("pt-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric / Condition,Value,Note");
});