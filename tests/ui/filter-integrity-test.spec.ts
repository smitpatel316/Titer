import { expect, test } from "./fixtures";
test("FilterIntegrityTestDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/filter-integrity-test.html");
  await expect(page.getByTestId("filterint-output")).toContainText('Bubble point=', { timeout: 25_000 });
  await page.getByTestId("filterint-input-0").fill('0');
  await expect(page.getByTestId("filterint-error")).toBeVisible();
  await page.getByTestId("filterint-input-0").fill("0.22");
  await page.getByTestId("filterint-tab-diffusive-flow").click();
  await expect(page.getByTestId("filterint-output")).toContainText('Limit=');
  await page.getByTestId("filterint-tab-pressure-hold").click();
  await expect(page.getByTestId("filterint-output")).toContainText('Leak=');
  await page.getByTestId("filterint-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Filter pressure-hold leak rate,Value');
});
