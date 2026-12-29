import { expect, test } from "./fixtures";
test("ChowBreakPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/chow-structural-break.html");
  await expect(page.getByTestId("chow-output")).toContainText('F=', { timeout: 25_000 });
  await page.getByTestId("chow-input").fill('1,abc,0');
  await expect(page.getByTestId("chow-error")).toBeVisible();
  await page.getByTestId("chow-input").fill('1,2.1,0\n2,3.9,0\n3,6.2,0\n4,7.8,0\n5,10.1,0\n1,5.2,1\n2,7.1,1\n3,8.9,1\n4,11.2,1\n5,12.8,1');
  await page.getByTestId("chow-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Chow structural-break test,Value');
});
