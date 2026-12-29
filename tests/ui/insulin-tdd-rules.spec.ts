import { expect, test } from "./fixtures";
test("InsulinTddDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/insulin-tdd-rules.html");
  await expect(page.getByTestId("insulin-output")).toContainText('mg/dL per unit', { timeout: 25_000 });
  await page.getByTestId("insulin-input-0").fill('0');
  await expect(page.getByTestId("insulin-error")).toBeVisible();
  await page.getByTestId("insulin-input-0").fill("50");
  await page.getByTestId("insulin-tab-carb").click();
  await expect(page.getByTestId("insulin-output")).toContainText('g per unit');
  await page.getByTestId("insulin-tab-basal").click();
  await expect(page.getByTestId("insulin-output")).toContainText('units/day');
  await page.getByTestId("insulin-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Insulin basal share of TDD,Value');
});
