import { expect, test } from "./fixtures";
test("Usp905ContentUniformityDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/usp905-content-uniformity.html");
  await expect(page.getByTestId("usp905-output")).toContainText('AV=', { timeout: 25_000 });
  await page.getByTestId("usp905-input-0").fill('0');
  await expect(page.getByTestId("usp905-error")).toBeVisible();
  await page.getByTestId("usp905-input-0").fill("100");
  await page.getByTestId("usp905-tab-max-sd").click();
  await expect(page.getByTestId("usp905-output")).toContainText('Max SD=');
  await page.getByTestId("usp905-tab-unit-deviation").click();
  await expect(page.getByTestId("usp905-output")).toContainText('Deviation=');
  await page.getByTestId("usp905-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('USP <905> unit deviation (stage 2),Value');
});
