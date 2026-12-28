import { expect, test } from "./fixtures";
test("SkillingsMackBlocksPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/skillings-mack-blocks.html");
  await expect(page.getByTestId("smack-output")).toContainText('SM=', { timeout: 25_000 });
  await page.getByTestId("smack-input").fill('1,2,NA\n3,4');
  await expect(page.getByTestId("smack-error")).toBeVisible();
  await page.getByTestId("smack-input").fill('5.1,6.2,7.4,NA\n4.8,6.0,NA,8.1\n5.5,NA,7.1,8.4\n5.0,6.4,7.0,8.0');
  await page.getByTestId("smack-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Skillings-Mack,Value');
});
