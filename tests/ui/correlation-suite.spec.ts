import { expect, test } from "./fixtures";

test("CorrelationSuitePanel switches methods, displays partial r, and emits matrix table", async ({ page }) => {
  await page.goto("/tests/ui/correlation-suite.html");
  await expect(page.getByTestId("corr-cell-0-1")).toHaveText("1.000", { timeout: 25_000 });
  await expect(page.getByTestId("corr-partial")).toContainText("r(X, Y | Z)");

  await page.getByTestId("corr-m-kendall").click();
  await expect(page.getByTestId("corr-cell-0-1")).toHaveText("1.000");

  const xInput = page.getByTestId("corr-x");
  await xInput.fill(`${await xInput.inputValue()} `);
  await page.getByTestId("corr-create-table").click();
  await expect(page.locator("#created")).toHaveText("Variable,X,Y,Z");
});
