import { expect, test } from "./fixtures";
test("AdditiveInteractionReriPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/additive-interaction-reri.html");
  await expect(page.getByTestId("reri-output")).toContainText('RERI=', { timeout: 25_000 });
  await page.getByTestId("reri-input").fill('00,10,1000\n10,30,1000');
  await expect(page.getByTestId("reri-error")).toBeVisible();
  await page.getByTestId("reri-input").fill('00,10,1000\n10,30,1000\n01,40,1000\n11,100,1000');
  await page.getByTestId("reri-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Additive interaction (RERI),Value');
});
