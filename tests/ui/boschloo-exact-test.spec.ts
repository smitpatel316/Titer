import { expect, test } from "./fixtures";
test("BoschlooExactTestPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/boschloo-exact-test.html");
  await expect(page.getByTestId("boschloo-output")).toContainText('Boschloo p=', { timeout: 25_000 });
  await page.getByTestId("boschloo-input").fill('8,2');
  await expect(page.getByTestId("boschloo-error")).toBeVisible();
  await page.getByTestId("boschloo-input").fill('8,2\n3,7');
  await page.getByTestId("boschloo-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Boschloo exact test,Value');
});
