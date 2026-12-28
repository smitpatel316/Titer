import { expect, test } from "./fixtures";
test("BootstrapBcaRatioPanel computes BCa CI, switches stat, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/bootstrap-bca-ratio.html");
  await expect(page.getByTestId("bca-output")).toContainText("BCa 95% CI:", { timeout: 25_000 });
  await page.getByTestId("bca-stat").selectOption("gmr");
  await expect(page.getByTestId("bca-output")).toContainText("Ratio:");
  await page.getByTestId("bca-input").fill("0, 1, 2\n2, 4, 6");
  await expect(page.getByTestId("bca-error")).toBeVisible();
  await page.getByTestId("bca-input").fill("Control: 10, 12, 9, 11\nTreated: 20, 22, 19, 24");
  await page.getByTestId("bca-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value");
});