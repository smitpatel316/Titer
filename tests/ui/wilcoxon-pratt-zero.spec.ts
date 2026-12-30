import { expect, test } from "./fixtures";
test("WilcoxonPrattZeroPanel computes T+/n0/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/wilcoxon-pratt-zero.html");
  await expect(page.getByTestId("wp-output")).toContainText("T+=25.0", { timeout: 25_000 });
  await page.getByTestId("wp-input").fill("1 1\n2 2");
  await expect(page.getByTestId("wp-error")).toBeVisible();
  await page.getByTestId("wp-input").fill("10 10\n12 10\n15 10\n11 10\n14 10\n10 10\n13 10");
  await expect(page.getByTestId("wp-output")).toContainText("n0=2");
  await page.getByTestId("wp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Wilcoxon-Pratt Metric,Value,Note");
});
