import { expect, test } from "./fixtures";
test("GiniInequalitySuitePanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/gini-inequality-suite.html");
  await expect(page.getByTestId("gini-output")).toContainText('Gini=', { timeout: 25_000 });
  await page.getByTestId("gini-input").fill('1, -2, 3, 4');
  await expect(page.getByTestId("gini-error")).toBeVisible();
  await page.getByTestId("gini-input").fill('10, 20, 30, 40, 50');
  await page.getByTestId("gini-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Inequality index,Value');
});
