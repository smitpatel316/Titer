import { expect, test } from "./fixtures";
test("PointBiserialPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/point-biserial-correlation.html");
  await expect(page.getByTestId("pointbiserial-output")).toContainText('r_pb=', { timeout: 25_000 });
  await page.getByTestId("pointbiserial-input").fill('0,abc\n0,2\n1,3\n1,4');
  await expect(page.getByTestId("pointbiserial-error")).toBeVisible();
  await page.getByTestId("pointbiserial-input").fill('0,1\n0,2\n1,3\n1,4');
  await page.getByTestId("pointbiserial-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Point-biserial correlation,Value');
});
