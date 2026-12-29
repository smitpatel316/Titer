import { expect, test } from "./fixtures";
test("News2Dialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/news2-early-warning.html");
  await expect(page.getByTestId("news2-output")).toContainText('Band:', { timeout: 25_000 });
  await page.getByTestId("news2-input-0").fill('21');
  await expect(page.getByTestId("news2-error")).toBeVisible();
  await page.getByTestId("news2-input-0").fill("7");
  await page.getByTestId("news2-tab-red-flag").click();
  await expect(page.getByTestId("news2-output")).toContainText('Band:');
  await page.getByTestId("news2-tab-monitoring").click();
  await expect(page.getByTestId("news2-output")).toContainText('Band:');
  await page.getByTestId("news2-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('NEWS2 monitoring frequency,Value');
});
