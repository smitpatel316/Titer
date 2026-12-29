import { expect, test } from "./fixtures";
test("CfseDivisionPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cfse-division-index.html");
  await expect(page.getByTestId("cfse-output")).toContainText('DI=', { timeout: 25_000 });
  await page.getByTestId("cfse-input").fill('0,abc\n1,100');
  await expect(page.getByTestId("cfse-error")).toBeVisible();
  await page.getByTestId("cfse-input").fill('0,100\n1,100\n2,100');
  await page.getByTestId("cfse-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('CFSE division index,Value');
});
