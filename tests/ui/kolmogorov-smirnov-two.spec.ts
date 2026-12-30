import { expect, test } from "./fixtures";
test("KolmogorovSmirnovTwoPanel computes D/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/kolmogorov-smirnov-two.html");
  await expect(page.getByTestId("ks2-output")).toContainText("D=1.00", { timeout: 25_000 });
  await page.getByTestId("ks2-input").fill("1 2 3");
  await expect(page.getByTestId("ks2-error")).toBeVisible();
  await page.getByTestId("ks2-input").fill("1 2 3 4 5 6\n10 11 12 13 14 15");
  await expect(page.getByTestId("ks2-output")).toContainText("p=");
  await page.getByTestId("ks2-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Two-Sample KS Metric,Value,Note");
});
