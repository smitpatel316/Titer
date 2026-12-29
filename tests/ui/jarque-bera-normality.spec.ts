import { expect, test } from "./fixtures";
test("JarqueBeraPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/jarque-bera-normality.html");
  await expect(page.getByTestId("jarquebera-output")).toContainText('JB=', { timeout: 25_000 });
  await page.getByTestId("jarquebera-input").fill('1,abc');
  await expect(page.getByTestId("jarquebera-error")).toBeVisible();
  await page.getByTestId("jarquebera-input").fill('1,2,3,4,5,6,7,8');
  await page.getByTestId("jarquebera-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Jarque-Bera normality,Value');
});
