import { expect, test } from "./fixtures";

test("OutlierSuitePanel flags 50 across methods and clears when removed", async ({ page }) => {
  await page.goto("/tests/ui/outlier-suite.html");
  await expect(page.getByTestId("os-count")).toHaveText("1 outlier flagged", { timeout: 25_000 });
  await expect(page.getByTestId("os-after-mean")).toHaveText("10.00");

  await page.getByTestId("os-method-tukey").click();
  await expect(page.getByTestId("os-count")).toHaveText("1 outlier flagged");

  await page.getByTestId("os-method-modified-z").click();
  await expect(page.getByTestId("os-count")).toHaveText("1 outlier flagged");

  await page.getByTestId("os-input").fill("10, 10.2, 9.8, 10.1, 9.9, 10");
  await expect(page.getByTestId("os-count")).toHaveText("0 outliers flagged");
});
