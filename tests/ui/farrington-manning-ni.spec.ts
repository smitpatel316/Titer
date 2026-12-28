import { expect, test } from "./fixtures";
test("FarringtonManningNiPanel switches metrics, validates margin, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/farrington-manning-ni.html");
  await expect(page.getByTestId("fmni-output")).toContainText("PASS", { timeout: 25_000 });
  await page.getByTestId("fmni-metric").selectOption("risk-ratio");
  await expect(page.getByTestId("fmni-output")).toContainText("PASS");
  await page.getByTestId("fmni-margin").fill("1.5");
  await expect(page.getByTestId("fmni-error")).toBeVisible();
  await page.getByTestId("fmni-margin").fill("0.80");
  await page.getByTestId("fmni-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});