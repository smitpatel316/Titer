import { expect, test } from "./fixtures";
test("VanElterenStratifiedWilcoxonPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/van-elteren-stratified-wilcoxon.html");
  await expect(page.getByTestId("velteren-output")).toContainText('z=', { timeout: 25_000 });
  await page.getByTestId("velteren-input").fill('A: 1,2\nB: 3,4');
  await expect(page.getByTestId("velteren-error")).toBeVisible();
  await page.getByTestId("velteren-input").fill('A: 1,2,3\nB: 4,5,6\nA: 7,8,9\nB: 10,11,12');
  await page.getByTestId("velteren-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Van Elteren stratified Wilcoxon,Value');
});
