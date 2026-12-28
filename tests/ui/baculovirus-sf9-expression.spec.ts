import { expect, test } from "./fixtures";
test("BaculovirusSf9ExpressionDialog switches tabs, validates MOI, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/baculovirus-sf9-expression.html");
  await expect(page.getByTestId("sf9-output")).toContainText("Virus=", { timeout: 25_000 });
  await page.getByTestId("sf9-moi").fill("0");
  await expect(page.getByTestId("sf9-error")).toBeVisible();
  await page.getByTestId("sf9-tab-sf9-culture-split").click();
  await expect(page.getByTestId("sf9-output")).toContainText("Seed=");
  await page.getByTestId("sf9-tab-harvest-yield-qc").click();
  await expect(page.getByTestId("sf9-output")).toContainText("Yield=");
  await page.getByTestId("sf9-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Expression Yield QC,Value");
});