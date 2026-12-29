import { expect, test } from "./fixtures";
test("JonckheereTerpstraPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/jonckheere-terpstra-trend.html");
  await expect(page.getByTestId("jttrend-output")).toContainText('J=', { timeout: 25_000 });
  await page.getByTestId("jttrend-input").fill('1,abc\n3,4');
  await expect(page.getByTestId("jttrend-error")).toBeVisible();
  await page.getByTestId("jttrend-input").fill('1,2\n3,4\n5,6');
  await page.getByTestId("jttrend-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Jonckheere-Terpstra trend,Value');
});
