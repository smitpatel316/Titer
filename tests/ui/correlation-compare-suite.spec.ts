import { expect, test } from "./fixtures";

test("CorrelationComparePanel switches all 3 tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/correlation-compare-suite.html");
  await expect(page.getByTestId("cc-decision")).toHaveText("Significant", { timeout: 25_000 });

  await page.getByTestId("cc-tab-independent").click();
  const zVal = Number(await page.getByTestId("cc-fisher-z").textContent());
  expect(zVal).toBeGreaterThan(2);

  await page.getByTestId("cc-tab-attenuation").click();
  await expect(page.getByTestId("cc-rcorr")).toHaveText("0.8333");

  await page.getByTestId("cc-robs-input").fill("");
  await expect(page.getByTestId("cc-error")).toBeVisible();

  await page.getByTestId("cc-robs-input").fill("0.60");
  await page.getByTestId("cc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
